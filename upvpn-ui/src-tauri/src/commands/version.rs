use log::{debug, info};
use semver::Version;
use upvpn_config::config;
use upvpn_server::ServerApiNoAuth;

#[tauri::command]
pub async fn current_app_version() -> String {
    config().version().into()
}

/// Whether a version newer than this one is released. False when that cannot be found
/// out: no update is offered then.
#[tauri::command]
pub async fn update_available() -> bool {
    let current_version = config().version();

    let latest_version = match ServerApiNoAuth::new().latest_app_version().await {
        Ok(latest_version) => latest_version,
        Err(err) => {
            debug!("could not get the latest app version: {err}");
            return false;
        }
    };

    info!("current {current_version}, latest {latest_version}");

    match (
        Version::parse(current_version),
        Version::parse(latest_version.trim().trim_start_matches('v')),
    ) {
        (Ok(current_version), Ok(latest_version)) => latest_version > current_version,
        _ => false,
    }
}
