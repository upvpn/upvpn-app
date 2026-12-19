#[cfg(unix)]
use std::str::FromStr;
use std::{
    net::{IpAddr, Ipv4Addr},
    path::{Path, PathBuf},
};

use figment::{
    providers::{Env, Format, Serialized, Toml},
    Figment,
};
use once_cell::sync::OnceCell;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("failed to create dir {0}: {1}")]
    CreateDirError(PathBuf, std::io::Error),
    #[error("failed to set permissions ({0:?}) on ({1}): {2:?}")]
    DirPermissionError(std::fs::Permissions, PathBuf, std::io::Error),
}

static CONFIG: OnceCell<Config> = OnceCell::new();
static CONFIG_DIR: OnceCell<PathBuf> = OnceCell::new();
static LOG_DIR: OnceCell<PathBuf> = OnceCell::new();
static SOCKET_PATH: OnceCell<PathBuf> = OnceCell::new();
pub const CONFIG_FILENAME: &str = "upvpn.conf.toml";
pub const DB_FILENAME: &str = "upvpn.db";

/// The connection string of the database in `db_dir`.
///
/// There is no `//` after the scheme: what follows it is read as a host and a port by the
/// `url` crate, which sea-orm validates the string with, and `C:\ProgramData\..` is not one.
pub fn db_url_in(db_dir: &std::path::Path) -> String {
    format!("sqlite:{}/{}?mode=rwc", db_dir.display(), DB_FILENAME)
}

pub fn config() -> &'static Config {
    #[cfg(windows)]
    let program_data_path = PathBuf::from(std::env::var("ProgramData").unwrap_or(
        std::env::var("PROGRAMDATA").expect("missing ProgramData and PROGRAMDATA env var"),
    ));

    let config_dir = CONFIG_DIR.get_or_init(|| {
        #[cfg(unix)]
        return PathBuf::from("/etc/upvpn");
        #[cfg(windows)]
        {
            return program_data_path.join("upvpn");
        }
    });

    let _ = LOG_DIR.get_or_init(|| {
        #[cfg(unix)]
        return PathBuf::from("/var/log/upvpn");
        #[cfg(windows)]
        return program_data_path.join("upvpn").join("log");
    });

    let _ = SOCKET_PATH.get_or_init(|| {
        #[cfg(unix)]
        return PathBuf::from("/var/run/upvpn.sock");
        #[cfg(windows)]
        return PathBuf::from("//./pipe/upvpn");
    });

    CONFIG.get_or_init(|| {
        Figment::from(Serialized::defaults(Config::default()))
            .merge(Toml::file(PathBuf::from(config_dir).join(CONFIG_FILENAME)))
            .merge(Toml::file(CONFIG_FILENAME))
            .merge(Env::prefixed("UPVPN_"))
            .extract()
            .unwrap()
    })
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Config {
    config_dir: PathBuf,
    log_dir: PathBuf,
    /// base url of the server's REST API
    rest_api_host_port: String,
    socket_path: PathBuf,
    /// Unix: name of a group whose members, and root, are the only users that can use the
    /// control socket of the daemon. Without it every user of the machine that is not a
    /// system account can.
    control_socket_group: Option<String>,
    daemon_log_filename: String,
    allowed_endpoint_ipv4: IpAddr,
    license_file_path: Option<PathBuf>,
    google_client_id: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            config_dir: CONFIG_DIR.get().unwrap().into(),
            log_dir: LOG_DIR.get().unwrap().into(),
            rest_api_host_port: "https://upvpn.app".into(),
            socket_path: SOCKET_PATH.get().unwrap().into(),
            control_socket_group: None,
            daemon_log_filename: "upvpn-daemon.log".into(),
            // The API is let through the firewall at the address its host resolves to, which
            // the daemon saves; this one is used only until the host is resolved for the
            // first time.
            allowed_endpoint_ipv4: IpAddr::V4(Ipv4Addr::new(213, 188, 207, 130)),
            license_file_path: None,
            google_client_id: Some(
                "829217973088-2ctli5t6skoehr97l9jnh9qg4bndmsh2.apps.googleusercontent.com".into(),
            ),
        }
    }
}

impl Config {
    pub fn config_dir(&self) -> &Path {
        self.config_dir.as_path()
    }

    pub fn db_dir(&self) -> PathBuf {
        self.config_dir.join("db")
    }

    pub fn db_url(&self) -> String {
        db_url_in(&self.db_dir())
    }

    pub fn rest_api_host_port(&self) -> &str {
        &self.rest_api_host_port
    }

    pub fn google_client_id(&self) -> Option<&str> {
        self.google_client_id.as_deref()
    }

    pub fn allowed_endpoint_ipv4(&self) -> &IpAddr {
        &self.allowed_endpoint_ipv4
    }

    pub fn log_dir(&self) -> &Path {
        self.log_dir.as_path()
    }

    pub fn daemon_log_filename(&self) -> &str {
        &self.daemon_log_filename
    }

    pub fn daemon_log_file_full_path(&self) -> PathBuf {
        self.log_dir().join(self.daemon_log_filename())
    }

    pub fn socket_path(&self) -> &Path {
        return &self.socket_path;
    }

    pub fn control_socket_group(&self) -> Option<&str> {
        self.control_socket_group.as_deref()
    }

    pub fn version(&self) -> &'static str {
        env!("UPVPN_VERSION")
    }

    pub fn license_file_path(&self) -> PathBuf {
        if self.license_file_path.is_some() {
            return self.license_file_path.clone().unwrap();
        }
        #[cfg(target_os = "linux")]
        return PathBuf::from_str("/opt/upvpn/upvpn-oss-licenses.html").unwrap();
        #[cfg(target_os = "macos")]
        return PathBuf::from_str(
            "/Applications/UpVPN Desktop.app/Contents/Resources/upvpn-oss-licenses.html",
        )
        .unwrap();
        #[cfg(target_os = "windows")]
        return PathBuf::from(std::env::var("PROGRAMFILES").unwrap_or(
            std::env::var("ProgramFiles").expect("missing PROGRAMFILES and ProgramFiles env var"),
        ))
        .join("upvpn")
        .join("upvpn-oss-licenses.html");
    }

    pub fn icon_path(&self) -> &'static str {
        #[cfg(target_os = "linux")]
        return "/usr/share/icons/hicolor/32x32/apps/upvpn.png";
        #[cfg(target_os = "macos")]
        return "/Applications/UpVPN Desktop.app/Contents/Resources/icon.icns";
        #[cfg(target_os = "windows")]
        return "";
    }
}
