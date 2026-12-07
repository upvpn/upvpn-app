use upvpn_migration::DbErr;

pub mod handler;
pub mod init;
pub mod name;
pub mod storage;

#[derive(Debug, thiserror::Error)]
pub enum DeviceError {
    #[error("device service is unavailable")]
    DeviceServiceUnavailable,
    #[error("server api: {0}")]
    Api(#[from] upvpn_server::RestError),
    #[error("db error: {0}")]
    DbErr(#[from] DbErr),
    #[error("failed to initialize device: {0}")]
    InitError(String),
}
