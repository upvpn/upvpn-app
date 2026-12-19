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

        // Before the database directory in it, which is then restricted further. The daemon
        // starts without it, as it did before: the error says what is left open.
        #[cfg(windows)]
        if let Err(e) = restrict_config_dir(config.config_dir()) {
            tracing::error!("config directory is not restricted to administrators: {e}");
        }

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

// well known SIDs, as the names of the accounts are localized
#[cfg(windows)]
const SYSTEM_FULL: &str = "*S-1-5-18:(OI)(CI)F";
#[cfg(windows)]
const ADMINISTRATORS_FULL: &str = "*S-1-5-32-544:(OI)(CI)F";
#[cfg(windows)]
const ADMINISTRATORS: &str = "*S-1-5-32-544";
#[cfg(windows)]
const USERS_READ: &str = "*S-1-5-32-545:(OI)(CI)RX";

#[cfg(windows)]
fn icacls(args: &[&std::ffi::OsStr]) -> std::io::Result<()> {
    let system_root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let icacls = std::path::Path::new(&system_root)
        .join("System32")
        .join("icacls.exe");

    let output = std::process::Command::new(icacls).args(args).output()?;

    if output.status.success() {
        Ok(())
    } else {
        Err(std::io::Error::other(format!(
            "icacls: {}",
            String::from_utf8_lossy(&output.stdout).trim()
        )))
    }
}

/// Leaves the database directory to SYSTEM, which the daemon runs as, and to administrators.
/// Without it the directory inherits from ProgramData, where every user can read.
#[cfg(windows)]
fn restrict_to_daemon(db_dir: &std::path::Path) -> std::io::Result<()> {
    icacls(&[
        db_dir.as_os_str(),
        "/inheritance:r".as_ref(),
        "/grant:r".as_ref(),
        SYSTEM_FULL.as_ref(),
        "/grant:r".as_ref(),
        ADMINISTRATORS_FULL.as_ref(),
    ])
}

/// Leaves the configuration directory to be written by SYSTEM and administrators only; users
/// read it (the app and the CLI read the configuration, and the log in it).
///
/// As it inherits from ProgramData, every user can create files in it: the configuration file
/// of the daemon among them, which does not exist until someone makes it, and which says what
/// server the daemon talks to and where it writes. So this is done on every start, as for the
/// database: the directory of a version without this was open.
///
/// What a user put there before this ran is not undone by the new access alone, as the
/// creator of a file owns it and an owner can always give itself access again: everything in
/// the directory is given to administrators, and the configuration file takes its access from
/// the directory alone. A configuration file put there before the daemon first started with
/// this was still read by that start.
#[cfg(windows)]
fn restrict_config_dir(config_dir: &std::path::Path) -> std::io::Result<()> {
    // /T: all that is in the directory, /C: go on after a file that fails, /L: a link itself
    // and not what it leads to
    icacls(&[
        config_dir.as_os_str(),
        "/setowner".as_ref(),
        ADMINISTRATORS.as_ref(),
        "/T".as_ref(),
        "/C".as_ref(),
        "/L".as_ref(),
        "/Q".as_ref(),
    ])?;

    icacls(&[
        config_dir.as_os_str(),
        "/inheritance:r".as_ref(),
        "/grant:r".as_ref(),
        SYSTEM_FULL.as_ref(),
        "/grant:r".as_ref(),
        ADMINISTRATORS_FULL.as_ref(),
        "/grant:r".as_ref(),
        USERS_READ.as_ref(),
    ])?;

    let config_file = config_dir.join(upvpn_config::CONFIG_FILENAME);
    if config_file.exists() {
        icacls(&[config_file.as_os_str(), "/reset".as_ref(), "/L".as_ref()])?;
    }

    Ok(())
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

        let url = upvpn_config::db_url_in(&dir);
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
