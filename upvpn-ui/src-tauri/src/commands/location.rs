use upvpn_types::location::Location;

use crate::error::Error;

/// Locations as the API lists them now: which are offered, their estimate and their price
/// change, so they are asked for each time and the UI keeps the last answer
#[tauri::command]
pub async fn locations() -> Result<Vec<Location>, Error> {
    let mut client = upvpn_controller::new_grpc_client()
        .await
        .map_err(|_| Error::DaemonIsOffline)?;

    Ok(client.get_locations(()).await?.into_inner().into())
}

#[tauri::command]
pub async fn recent_locations() -> Result<Vec<Location>, Error> {
    let mut client = upvpn_controller::new_grpc_client()
        .await
        .map_err(|_| Error::DaemonIsOffline)?;

    Ok(client.recent_locations(()).await?.into_inner().into())
}
