use upvpn_config::config;
#[cfg(unix)]
use upvpn_config::DB_FILENAME;
use upvpn_migration::{
    sea_orm::{ConnectOptions, Database, DatabaseConnection},
    Migrator, MigratorTrait,
};

#[derive(Debug, Clone)]
pub struct Db {
    connection: DatabaseConnection,
}

impl Db {
    pub async fn new() -> Result<Self, String> {
        let config = config();
        tokio::fs::create_dir_all(config.db_dir())
            .await
            .map_err(|e| format!("Error creating DB directory {e}"))?;

        // The database holds the token of the account and the private key of the device
        restrict_to_daemon(&config.db_dir())
            .map_err(|e| format!("Error restricting access to DB directory {e}"))?;

        let mut opts = ConnectOptions::new(config.db_url());
        opts.sqlx_logging(false);
        Ok(Self {
            connection: Database::connect(opts)
                .await
                .map_err(|e| format!("Error connecting to database {e}"))?,
        })
    }

    pub async fn migrate(&self) -> Result<(), String> {
        Migrator::up(&self.connection, None)
            .await
            .map_err(|e| format!("failed to run db migration {e}"))
    }

    pub fn connection(&self) -> DatabaseConnection {
        self.connection.clone()
    }
}

/// Leaves the database directory, and the database in it, to the user the daemon runs as: root.
/// A database made by a version without this was readable by every user of the machine, so
/// this is done on every start and not only when the directory is created.
#[cfg(unix)]
fn restrict_to_daemon(db_dir: &std::path::Path) -> std::io::Result<()> {
    use std::{
        fs::{self, OpenOptions, Permissions},
        os::unix::fs::{OpenOptionsExt, PermissionsExt},
    };

    fs::set_permissions(db_dir, Permissions::from_mode(0o700))?;

    // SQLite gives a database it creates the mode 0644, so it is created here. Its journal and
    // write ahead log take the mode of the database.
    OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(db_dir.join(DB_FILENAME))?;

    for entry in fs::read_dir(db_dir)? {
        let path = entry?.path();
        if path.is_file() {
            fs::set_permissions(path, Permissions::from_mode(0o600))?;
        }
    }

    Ok(())
}

/// Leaves the database directory to SYSTEM, which the daemon runs as, and to administrators.
/// Without it the directory inherits from ProgramData, where every user can read.
#[cfg(windows)]
fn restrict_to_daemon(db_dir: &std::path::Path) -> std::io::Result<()> {
    // well known SIDs, as the names of the accounts are localized
    const SYSTEM: &str = "*S-1-5-18:(OI)(CI)F";
    const ADMINISTRATORS: &str = "*S-1-5-32-544:(OI)(CI)F";

    let system_root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let icacls = std::path::Path::new(&system_root)
        .join("System32")
        .join("icacls.exe");

    let output = std::process::Command::new(icacls)
        .arg(db_dir)
        .args(["/inheritance:r", "/grant:r", SYSTEM, "/grant:r", ADMINISTRATORS])
        .output()?;

    if output.status.success() {
        Ok(())
    } else {
        Err(std::io::Error::other(format!(
            "icacls: {}",
            String::from_utf8_lossy(&output.stdout).trim()
        )))
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn mode(path: &std::path::Path) -> u32 {
        std::fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    fn temp_db_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("upvpn-db-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn database_is_left_to_the_daemon_and_migrates() {
        let dir = temp_db_dir("new");
        restrict_to_daemon(&dir).unwrap();

        let url = format!("sqlite://{}/{}?mode=rwc", dir.display(), DB_FILENAME);
        let db = Db {
            connection: Database::connect(ConnectOptions::new(url)).await.unwrap(),
        };
        db.migrate().await.unwrap();
        // nothing is pending the second time
        db.migrate().await.unwrap();

        assert_eq!(mode(&dir), 0o700);
        for entry in std::fs::read_dir(&dir).unwrap() {
            let path = entry.unwrap().path();
            assert_eq!(mode(&path), 0o600, "{}", path.display());
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn database_of_an_earlier_version_is_restricted() {
        let dir = temp_db_dir("old");
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o755)).unwrap();
        let db = dir.join(DB_FILENAME);
        std::fs::write(&db, b"").unwrap();
        std::fs::set_permissions(&db, std::fs::Permissions::from_mode(0o644)).unwrap();

        restrict_to_daemon(&dir).unwrap();

        assert_eq!(mode(&dir), 0o700);
        assert_eq!(mode(&db), 0o600);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
