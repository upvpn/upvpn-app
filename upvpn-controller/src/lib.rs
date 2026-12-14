use std::future::Future;
#[cfg(windows)]
use std::{
    pin::Pin,
    task::{Context, Poll},
};

use auth::Auth;
use parity_tokio_ipc::Endpoint as IpcEndpoint;
use prost_types::Timestamp;
use thiserror::Error;
#[cfg(windows)]
use tokio::io::{AsyncRead, AsyncWrite, ReadBuf};
#[cfg(windows)]
use tonic::transport::server::Connected;
use tonic::transport::Channel;
use tonic::transport::Endpoint as TonicEndpoint;
use tonic::transport::Server;
use tonic::transport::Uri;
use tower::service_fn;

pub mod proto {
    tonic::include_proto!("upvpn.controller");
}

pub mod auth;
pub mod conversions;
#[cfg(unix)]
mod peer;

use chrono::{TimeZone, Utc};
pub use proto::controller_service_server::{ControllerService, ControllerServiceServer};
use upvpn_types::DateTimeUtc;

use crate::auth::ControllerAuthLayer;

pub type ControllerServiceClient =
    proto::controller_service_client::ControllerServiceClient<Channel>;

pub type GrpcServerJoinHandle = tokio::task::JoinHandle<Result<(), ControllerError>>;

#[derive(Debug, Error)]
pub enum ControllerError {
    #[error("{0}")]
    TonicTransportError(tonic::transport::Error),
    #[error("security attributes error {0:#?}")]
    SecurityAttributesError(std::io::Error),
    #[error("incoming connection error {0:#?}")]
    IncomingConnectionError(std::io::Error),
    #[error("control socket group {0}: {1}")]
    ControlSocketGroup(String, String),
}

pub async fn new_grpc_client() -> Result<ControllerServiceClient, ControllerError> {
    let ipc_path = upvpn_config::config().socket_path();

    // URI is unused
    let channel = TonicEndpoint::from_static("http://[::]:50051")
        .connect_with_connector(service_fn(move |_: Uri| async move {
            IpcEndpoint::connect(ipc_path)
                .await
                .map(hyper_util::rt::TokioIo::new)
        }))
        .await
        .map_err(ControllerError::TonicTransportError)?;

    Ok(ControllerServiceClient::new(channel))
}

pub async fn spawn_grpc_server<S, P, F>(
    service: S,
    auth: P,
    shutdown: F,
) -> std::result::Result<GrpcServerJoinHandle, ControllerError>
where
    S: proto::controller_service_server::ControllerService,
    F: Future<Output = ()> + Send + 'static,
    P: Auth + 'static,
{
    let config = upvpn_config::config();

    #[cfg(unix)]
    let incoming = tokio_stream::wrappers::UnixListenerStream::new(peer::bind(
        config.socket_path(),
        config.control_socket_group(),
    )?);

    // Clients on other machines are rejected by the pipe itself. Every user of this machine
    // can connect.
    #[cfg(windows)]
    let incoming = {
        use futures::stream::TryStreamExt;
        use parity_tokio_ipc::SecurityAttributes;

        let mut endpoint = IpcEndpoint::new(config.socket_path().to_string_lossy().to_string());
        endpoint.set_security_attributes(
            SecurityAttributes::allow_everyone_create()
                .map_err(ControllerError::SecurityAttributesError)?,
        );
        endpoint
            .incoming()
            .map_err(ControllerError::IncomingConnectionError)?
            .map_ok(StreamBox)
    };

    let peers = auth::Peers::of(config.control_socket_group());

    Ok(tokio::spawn(async move {
        Server::builder()
            .layer(ControllerAuthLayer::new(auth, peers))
            .add_service(ControllerServiceServer::new(service))
            .serve_with_incoming_shutdown(incoming, shutdown)
            .await
            .map_err(ControllerError::TonicTransportError)
    }))
}

#[cfg(windows)]
#[derive(Debug)]
struct StreamBox<T: AsyncRead + AsyncWrite>(pub T);

#[cfg(windows)]
impl<T: AsyncRead + AsyncWrite> Connected for StreamBox<T> {
    type ConnectInfo = Option<()>;

    fn connect_info(&self) -> Self::ConnectInfo {
        None
    }
}
#[cfg(windows)]
impl<T: AsyncRead + AsyncWrite + Unpin> AsyncRead for StreamBox<T> {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.0).poll_read(cx, buf)
    }
}
#[cfg(windows)]
impl<T: AsyncRead + AsyncWrite + Unpin> AsyncWrite for StreamBox<T> {
    fn poll_write(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<std::io::Result<usize>> {
        Pin::new(&mut self.0).poll_write(cx, buf)
    }

    fn poll_flush(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.0).poll_flush(cx)
    }

    fn poll_shutdown(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<std::io::Result<()>> {
        Pin::new(&mut self.0).poll_shutdown(cx)
    }
}

pub fn timestamp_to_datetime_utc(timestamp: Option<Timestamp>) -> Result<DateTimeUtc, String> {
    let timestamp = timestamp.ok_or(format!("no timestamp"))?;
    let date_time_utc = match Utc.timestamp_opt(timestamp.seconds, timestamp.nanos as u32) {
        chrono::LocalResult::Single(dtu) => dtu,
        chrono::LocalResult::None => Err("invalid utc time none")?,
        chrono::LocalResult::Ambiguous(a, _b) => {
            //Err(format!("ambiguous utc time {a} {b}"))?
            a
        }
    };
    Ok(date_time_utc)
}

pub fn datetime_utc_to_timestamp(datetime_utc: DateTimeUtc) -> Timestamp {
    let seconds = datetime_utc.timestamp();
    let nanos = std::cmp::max(datetime_utc.timestamp_subsec_nanos() as i32, 0);
    prost_types::Timestamp { seconds, nanos }
}
