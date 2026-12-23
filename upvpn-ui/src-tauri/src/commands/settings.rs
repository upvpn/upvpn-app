use upvpn_types::settings::{Settings, SettingsUpdate};

use crate::error::Error;

/// Settings are the daemon's: the UI asks it for them, and to change them
#[tauri::command]
pub async fn get_settings() -> Result<Settings, Error> {
    let mut client = upvpn_controller::new_grpc_client()
        .await
        .map_err(|_| Error::DaemonIsOffline)?;

    Ok(client.get_settings(()).await?.into_inner().into())
}

/// Changes the settings the update has, and answers with all of them as they are now
#[tauri::command]
pub async fn update_settings(update: SettingsUpdate) -> Result<Settings, Error> {
    let mut client = upvpn_controller::new_grpc_client()
        .await
        .map_err(|_| Error::DaemonIsOffline)?;

    Ok(client
        .update_settings(upvpn_controller::proto::SettingsUpdate::from(update))
        .await?
        .into_inner()
        .into())
}
