use upvpn_config::config;

#[tauri::command]
pub async fn current_app_version() -> String {
    config().version().into()
}
