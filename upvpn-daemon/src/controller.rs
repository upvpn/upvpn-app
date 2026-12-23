use std::sync::Arc;

use tokio::{sync::oneshot, task::JoinHandle};
use tokio_stream::wrappers::UnboundedReceiverStream;
use tonic::{Request, Response, Status};
use upvpn_controller::{
    proto::{
        AccountInfo, Locations, Notifications, Settings, SettingsUpdate, SignInRequest,
        SsoSignInRequest, VpnStatus,
    },
    spawn_grpc_server, ControllerError, ControllerService,
};
use upvpn_migration::DbErr;
use upvpn_types::notification::Notification;

use crate::{
    daemon::{DaemonCommand, DaemonCommandSender, DaemonError, EventListener},
    device::handler::DeviceHandler,
    shutdown::ShutdownManager,
};

pub struct ControllerServer;

impl ControllerServer {
    pub async fn start(
        daemon_command_sender: DaemonCommandSender,
        shutdown_manager: &ShutdownManager,
        device_handler: DeviceHandler,
    ) -> Result<ControllerServerAndEventBroadcaster, ControllerError> {
        let events_subscribers =
            Arc::<tokio::sync::RwLock<Vec<DaemonEventsListenerSender>>>::default();

        let controller_service = ControllerServiceImpl {
            daemon_command_sender,
            events_subscribers: events_subscribers.clone(),
        };

        let handle = spawn_grpc_server(
            controller_service,
            device_handler,
            shutdown_manager.shutdown_received_future(),
        )
        .await?;

        let controller_server_handle = tokio::spawn(async move {
            if let Err(e) = handle.await {
                tracing::error!("Controller GRPC server error: {e}")
            }
            tracing::info!("Controller server shut down")
        });

        Ok(ControllerServerAndEventBroadcaster {
            events_subscribers,
            controller_server_handle,
        })
    }
}

pub struct ControllerServerAndEventBroadcaster {
    pub events_subscribers: Arc<tokio::sync::RwLock<Vec<DaemonEventsListenerSender>>>,
    pub controller_server_handle: JoinHandle<()>,
}

impl ControllerServerAndEventBroadcaster {
    async fn notify(&self, event: upvpn_controller::proto::DaemonEvent) {
        let mut subscribers = self.events_subscribers.write().await;

        subscribers.retain(|tx| tx.send(Ok(event.clone())).is_ok());
    }
}

#[async_trait::async_trait]
impl EventListener for ControllerServerAndEventBroadcaster {
    async fn send_vpn_status(&self, status: upvpn_types::vpn_session::VpnStatus) {
        tracing::debug!("notifying new vpn status");
        self.notify(upvpn_controller::proto::DaemonEvent {
            event: Some(upvpn_controller::proto::daemon_event::Event::VpnStatus(
                upvpn_controller::proto::VpnStatus::from(status),
            )),
        })
        .await
    }

    async fn send_notification(&self, notification: Notification) {
        tracing::debug!("sending new notification");
        self.notify(upvpn_controller::proto::DaemonEvent {
            event: Some(upvpn_controller::proto::daemon_event::Event::Notification(
                upvpn_controller::proto::Notification::from(notification),
            )),
        })
        .await
    }
}

pub struct ControllerServiceImpl {
    daemon_command_sender: DaemonCommandSender,
    events_subscribers: Arc<tokio::sync::RwLock<Vec<DaemonEventsListenerSender>>>,
}

pub type ServiceResult<T> = std::result::Result<Response<T>, Status>;
pub type VpnStatusListenerSender =
    tokio::sync::mpsc::UnboundedSender<Result<upvpn_controller::proto::VpnStatus, Status>>;
pub type VpnStatusListenerReceiver =
    UnboundedReceiverStream<Result<upvpn_controller::proto::VpnStatus, Status>>;

pub type DaemonEventsListenerSender =
    tokio::sync::mpsc::UnboundedSender<Result<upvpn_controller::proto::DaemonEvent, Status>>;

pub type DaemonEventsListenerReceiver =
    UnboundedReceiverStream<Result<upvpn_controller::proto::DaemonEvent, Status>>;

#[tonic::async_trait]
impl ControllerService for ControllerServiceImpl {
    type WatchEventsStream = DaemonEventsListenerReceiver;

    /// Locations served
    async fn get_locations(&self, _: Request<()>) -> ServiceResult<Locations> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::ListLocations(tx))?;
        self.wait_for_result(rx)
            .await?
            .map(|locations| Response::new(locations.into()))
            .map_err(map_daemon_error)
    }

    async fn recent_locations(&self, _: Request<()>) -> ServiceResult<Locations> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::RecentLocations(tx))?;
        self.wait_for_result(rx)
            .await?
            .map(|locations| Response::new(locations.into()))
            .map_err(map_daemon_error)
    }

    /// Account
    async fn is_authenticated(
        &self,
        _req: Request<()>,
    ) -> ServiceResult<upvpn_controller::proto::Authenticated> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::IsAuthenticated(tx))?;
        self.wait_for_result(rx)
            .await?
            .map(|value| Response::new(upvpn_controller::proto::Authenticated { value }))
            .map_err(map_daemon_error)
    }

    async fn account_sign_in(&self, req: Request<SignInRequest>) -> ServiceResult<()> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::AccountSignIn(tx, req.into_inner().into()))?;
        self.wait_for_result(rx)
            .await?
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn sso_sign_in(&self, req: Request<SsoSignInRequest>) -> ServiceResult<()> {
        let (tx, rx) = oneshot::channel();
        let inner = req.into_inner();
        self.send_command_to_daemon(DaemonCommand::AccountSsoSignIn(
            tx,
            inner.provider,
            inner.id_token,
        ))?;
        self.wait_for_result(rx)
            .await?
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn account_sign_out(&self, _: Request<()>) -> ServiceResult<()> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::AccountSignOut(tx))?;
        self.wait_for_result(rx)
            .await?
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn get_account_info(&self, _: Request<()>) -> ServiceResult<AccountInfo> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::GetAccountInfo(tx))?;
        let account_info = self.wait_for_result(rx).await?.map_err(map_daemon_error)?;

        if account_info.token.is_none() {
            return Err(Status::unauthenticated("please sign in first"));
        }

        Ok(Response::new(account_info.into()))
    }

    /// Control VPN
    async fn connect_vpn(
        &self,
        req: Request<upvpn_controller::proto::Location>,
    ) -> ServiceResult<VpnStatus> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::Connect(tx, req.into_inner().into()))?;

        self.wait_for_result(rx)
            .await?
            .map(upvpn_controller::proto::VpnStatus::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn disconnect_vpn(&self, _: Request<()>) -> ServiceResult<VpnStatus> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::Disconnect(tx))?;
        self.wait_for_result(rx)
            .await?
            .map(upvpn_controller::proto::VpnStatus::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn get_vpn_status(&self, _: Request<()>) -> ServiceResult<VpnStatus> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::GetVpnStatus(tx))?;

        self.wait_for_result(rx)
            .await?
            .map(upvpn_controller::proto::VpnStatus::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    /// Notifications
    async fn get_notifications(&self, _: Request<()>) -> ServiceResult<Notifications> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::GetNotifications(tx))?;

        self.wait_for_result(rx)
            .await?
            .map(upvpn_controller::proto::Notifications::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn ack_notification(&self, id: Request<String>) -> ServiceResult<()> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::AckNotification(tx, id.into_inner()))?;

        self.wait_for_result(rx)
            .await?
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    /// Settings
    async fn get_settings(&self, _: Request<()>) -> ServiceResult<Settings> {
        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::GetSettings(tx))?;

        self.wait_for_result(rx)
            .await?
            .map(Settings::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    async fn update_settings(&self, update: Request<SettingsUpdate>) -> ServiceResult<Settings> {
        let update = upvpn_types::settings::SettingsUpdate::try_from(update.into_inner())
            .map_err(Status::invalid_argument)?;

        let (tx, rx) = oneshot::channel();
        self.send_command_to_daemon(DaemonCommand::UpdateSettings(tx, update))?;

        self.wait_for_result(rx)
            .await?
            .map(Settings::from)
            .map(Response::new)
            .map_err(map_daemon_error)
    }

    /// Event stream
    async fn watch_events(&self, _: Request<()>) -> ServiceResult<Self::WatchEventsStream> {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();

        let mut subscribers = self.events_subscribers.write().await;
        subscribers.push(tx);
        Ok(Response::new(UnboundedReceiverStream::new(rx)))
    }
}

impl ControllerServiceImpl {
    fn send_command_to_daemon(&self, command: DaemonCommand) -> Result<(), Status> {
        self.daemon_command_sender
            .send(command)
            .map_err(|_| Status::internal("the daemon channel receiver has been dropped"))
    }

    async fn wait_for_result<T>(&self, rx: tokio::sync::oneshot::Receiver<T>) -> Result<T, Status> {
        rx.await.map_err(|_| Status::internal("sender was dropped"))
    }
}

fn map_db_error(_db_err: DbErr) -> Status {
    Status::internal("daemon is unable to manage its database")
}

pub const SERVER_UNAVAILABLE_PLEASE_TRY_AGAIN_LATER: &str =
    "server is unavailable, please try again later";
pub const VPN_SESSION_SERVICE_UNAVAILABLE: &str =
    "daemon is partially up: vpn session service unavailable";

/// The app signs the device out when it is told this
pub const UNAUTHENTICATED_PLEASE_SIGN_IN_AGAIN: &str = "Unauthenticated. Please sign in again.";

/// The server's answer as the status the apps get: the code tells them what to do (sign in
/// again when unauthenticated), the message is shown to the user.
fn map_rest_error(error: upvpn_server::RestError) -> Status {
    match error {
        upvpn_server::RestError::Http(_) => {
            Status::unavailable(SERVER_UNAVAILABLE_PLEASE_TRY_AGAIN_LATER)
        }
        upvpn_server::RestError::Api { status, error } => {
            let message = error.message;
            match status {
                400 | 422 => Status::invalid_argument(message),
                401 => Status::unauthenticated(message),
                403 => Status::permission_denied(message),
                404 => Status::not_found(message),
                409 | 412 => Status::failed_precondition(message),
                429 => Status::resource_exhausted(message),
                500..=599 => Status::unavailable(SERVER_UNAVAILABLE_PLEASE_TRY_AGAIN_LATER),
                _ => Status::unknown(message),
            }
        }
    }
}

fn map_daemon_error(error: DaemonError) -> Status {
    tracing::error!("{:?}", error);
    match error {
        DaemonError::DaemonUnavailable => Status::internal("daemon is unavailable"),
        DaemonError::AnotherVpnSessionInProgress(location) => Status::failed_precondition(format!(
            "cannot start a new vpn session when another is in progress (to city {})",
            location.city
        )),
        DaemonError::InvalidOpVpnSessionInProgress(message) => Status::failed_precondition(message),
        DaemonError::DbErr(db_err) => map_db_error(db_err),
        DaemonError::DeviceError(device_error) => match device_error {
            crate::device::DeviceError::DeviceServiceUnavailable => {
                Status::internal("daemon is partially up: device service unavailable")
            }
            crate::device::DeviceError::Api(error) => map_rest_error(error),
            crate::device::DeviceError::DbErr(db_err) => map_db_error(db_err),
            crate::device::DeviceError::InitError(_) => {
                Status::internal("failed to initialize device")
            }
        },
        DaemonError::VpnSessionError(vpn_session_error) => match vpn_session_error {
            crate::vpn_session::handler::VpnSessionError::VpnSessionServiceDown => {
                Status::internal(VPN_SESSION_SERVICE_UNAVAILABLE)
            }
            crate::vpn_session::handler::VpnSessionError::Api(error) => map_rest_error(error),
        },
    }
}
