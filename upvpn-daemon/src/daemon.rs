use std::{fmt::Display, time::Duration};

use talpid_core::tunnel_state_machine::{TunnelCommand, TunnelStateMachineHandle};
use talpid_types::tunnel::TunnelStateTransition;
use tokio::sync::oneshot;
use upvpn_controller::auth::Auth;
use upvpn_migration::DbErr;
use upvpn_types::{
    location::Location,
    notification::Notification,
    settings::{Settings, SettingsUpdate},
    upvpn_server::{Accepted, EndSession, NewSession, UserCredentials, VpnSessionStatus},
    vpn_session::VpnStatus,
};
use uuid::Uuid;

use crate::{
    api_address::ApiAddressStorage,
    controller::ControllerServerAndEventBroadcaster,
    device::{handler::DeviceHandler, storage::DeviceStorage, DeviceError},
    location_storage::LocationStorage,
    settings::SettingsStorage,
    shutdown::Shutdown,
    state::DaemonState,
    vpn_session::{
        handler::{VpnSessionError, VpnSessionHandler},
        storage::VpnSessionStorage,
    },
    ResponseTx,
};

pub struct Daemon {
    // in memory current state of the server + client side state
    state: DaemonState,
    controller_server_and_event_broadcaster: ControllerServerAndEventBroadcaster,
    daemon_command_sender: DaemonCommandSender,
    daemon_receiver: DaemonReceiver,
    device_handler: DeviceHandler,
    vpn_session_storage: VpnSessionStorage,
    device_storage: DeviceStorage,
    vpn_session_handler: VpnSessionHandler,
    tunnel_state_machine_handle: TunnelStateMachineHandle,
    location_storage: LocationStorage,
    api_address_storage: ApiAddressStorage,
    settings_storage: SettingsStorage,
    shutdown: Option<Shutdown>,
    /// request id of the new session the server is being asked for and has not answered yet
    requesting: Option<Uuid>,
}

#[derive(Debug, thiserror::Error)]
pub enum DaemonError {
    #[error("daemon is offline")]
    DaemonUnavailable,
    #[error("another vpn session in progress: {0}")]
    AnotherVpnSessionInProgress(Location),
    #[error("invalid op when vpn session in progress: {0}")]
    InvalidOpVpnSessionInProgress(String),
    #[error("")]
    DbErr(#[from] DbErr),
    #[error("device error: {0}")]
    DeviceError(#[from] DeviceError),
    #[error("vpn session error: {0}")]
    VpnSessionError(#[from] VpnSessionError),
}

#[derive(Debug)]
pub enum DaemonCommand {
    IsAuthenticated(ResponseTx<bool, DaemonError>),
    GetAccountInfo(ResponseTx<upvpn_types::account::AccountInfo, DaemonError>),
    AccountSignIn(ResponseTx<(), DaemonError>, UserCredentials),
    AccountSsoSignIn(ResponseTx<(), DaemonError>, String, String),
    AccountSignOut(ResponseTx<(), DaemonError>),
    ListLocations(ResponseTx<Vec<Location>, DaemonError>),
    RecentLocations(ResponseTx<Vec<Location>, DaemonError>),
    Connect(ResponseTx<VpnStatus, DaemonError>, Location),
    Disconnect(ResponseTx<VpnStatus, DaemonError>),
    GetVpnStatus(ResponseTx<VpnStatus, DaemonError>),
    GetNotifications(ResponseTx<Vec<Notification>, DaemonError>),
    AckNotification(ResponseTx<(), DaemonError>, String),
    GetSettings(ResponseTx<Settings, DaemonError>),
    UpdateSettings(ResponseTx<Settings, DaemonError>, SettingsUpdate),
}

pub type DaemonReceiver = tokio::sync::mpsc::UnboundedReceiver<DaemonEvent>;
pub type DaemonSender = tokio::sync::mpsc::UnboundedSender<DaemonEvent>;

pub struct DaemonCommandChannel {
    sender: DaemonCommandSender,
    receiver: DaemonReceiver,
}

impl DaemonCommandChannel {
    pub fn new() -> Self {
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        Self {
            sender: DaemonCommandSender(tx),
            receiver: rx,
        }
    }

    pub fn sender(&self) -> DaemonCommandSender {
        self.sender.clone()
    }

    pub fn destructure(self) -> (DaemonCommandSender, DaemonReceiver) {
        (self.sender, self.receiver)
    }
}

#[derive(Clone)]
pub struct DaemonCommandSender(DaemonSender);

#[derive(Clone)]
pub struct DaemonEventSender(DaemonSender);

impl DaemonCommandSender {
    pub fn send(&self, command: DaemonCommand) -> Result<(), DaemonError> {
        self.0
            .send(DaemonEvent::Command(command))
            .map_err(|_| DaemonError::DaemonUnavailable)
    }
}

impl DaemonEventSender {
    pub fn send(&self, event: DaemonEvent) -> Result<(), DaemonError> {
        self.0
            .send(event)
            .map_err(|_| DaemonError::DaemonUnavailable)
    }
}

impl<E> talpid_core::mpsc::Sender<E> for DaemonEventSender
where
    DaemonEvent: From<E>,
{
    fn send(&self, event: E) -> Result<(), talpid_core::mpsc::Error> {
        self.0
            .send(DaemonEvent::from(event))
            .map_err(|_| talpid_core::mpsc::Error::ChannelClosed)
    }
}

impl From<DaemonCommandSender> for DaemonEventSender {
    fn from(dcs: DaemonCommandSender) -> Self {
        Self(dcs.0)
    }
}

/// How many times the API's host is resolved when the network is back: the resolver of the
/// OS may not be ready the moment the network is.
const ONLINE_RESOLVE_ATTEMPTS: u32 = 3;
const RESOLVE_RETRY_DELAY: std::time::Duration = std::time::Duration::from_secs(5);

/// All possible events that can happen during the lifetime of a Daemon
#[derive(Debug)]
pub enum DaemonEvent {
    /// Command for the Daemon
    Command(DaemonCommand),
    /// Initiated by signals like ctrl-c, SIGINT or SIGTERM
    Shutdown,
    /// The server's answer, or the lack of one, to the new session asked for on connect
    NewSessionResult {
        request_id: Uuid,
        device_unique_id: Uuid,
        location: Location,
        result: Result<Accepted, VpnSessionError>,
    },
    /// Vpn Session Status received from Server
    VpnSessionStatus(VpnSessionStatus),
    /// Tunnel has changed state.
    TunnelStateTransition(TunnelStateTransition),
    /// The network is back after the machine was offline
    Online,
}

impl From<TunnelStateTransition> for DaemonEvent {
    fn from(tst: TunnelStateTransition) -> Self {
        DaemonEvent::TunnelStateTransition(tst)
    }
}

impl Display for DaemonEvent {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let event = match self {
            DaemonEvent::Command(command) => match command {
                DaemonCommand::IsAuthenticated(_) => "IsAuthenticated".into(),
                DaemonCommand::GetAccountInfo(_) => "GetAccountInfo".into(),
                DaemonCommand::AccountSignIn(_, user_creds) => {
                    format!("AccountSignIn: {}", user_creds.email)
                }
                DaemonCommand::AccountSsoSignIn(_, provider, _) => {
                    format!("AccountSsoSignIn: {provider}")
                }
                DaemonCommand::AccountSignOut(_) => "AccountSignOut".into(),
                DaemonCommand::ListLocations(_) => "ListLocations".into(),
                DaemonCommand::RecentLocations(_) => "RecentLocations".into(),
                DaemonCommand::Connect(_, location) => format!("Connect: {}", location.code),
                DaemonCommand::Disconnect(_) => "Disconnect".into(),
                DaemonCommand::GetVpnStatus(_) => "GetVpnStatus".into(),
                DaemonCommand::GetNotifications(_) => "GetNotifications".into(),
                DaemonCommand::AckNotification(_, id) => format!("AckNotification: {id}"),
                DaemonCommand::GetSettings(_) => "GetSettings".into(),
                DaemonCommand::UpdateSettings(_, update) => format!("UpdateSettings: {update:?}"),
            },
            DaemonEvent::NewSessionResult {
                request_id, result, ..
            } => match result {
                Ok(accepted) => format!("NewSessionResult: {accepted}"),
                Err(err) => format!("NewSessionResult: {request_id} failed: {err}"),
            },
            DaemonEvent::Shutdown => "Shutdown".into(),
            DaemonEvent::Online => "Online".into(),
            DaemonEvent::VpnSessionStatus(status) => format!("VpnSessionStatus: {status}"),
            DaemonEvent::TunnelStateTransition(transition) => match transition {
                TunnelStateTransition::Disconnected { .. } => {
                    "TunnelStateTransition: Disconnected".into()
                }
                TunnelStateTransition::Connecting(endpoint) => {
                    format!("TunnelStateTransition: {endpoint}")
                }
                TunnelStateTransition::Connected(endpoint) => {
                    format!("TunnelStateTransition: {endpoint}")
                }
                TunnelStateTransition::Disconnecting(action) => {
                    format!("TunnelStateTransition: {action:?}")
                }
                TunnelStateTransition::Error(e) => format!("TunnelStateTransition: {e:?}"),
            },
        };

        write!(f, "{event}")
    }
}

#[async_trait::async_trait]
pub trait EventListener {
    async fn send_vpn_status(&self, status: VpnStatus);

    async fn send_notification(&self, notification: Notification);

    //todo: add other events
}

impl Daemon {
    pub fn new(
        dc: DaemonCommandChannel,
        device_handler: DeviceHandler,
        vpn_session_storage: VpnSessionStorage,
        device_storage: DeviceStorage,
        vpn_session_handler: VpnSessionHandler,
        controller_server_and_event_broadcaster: ControllerServerAndEventBroadcaster,
        tunnel_state_machine_handle: TunnelStateMachineHandle,
        location_storage: LocationStorage,
        api_address_storage: ApiAddressStorage,
        settings_storage: SettingsStorage,
        shutdown: Option<Shutdown>,
    ) -> Self {
        let (daemon_command_sender, daemon_receiver) = dc.destructure();

        Daemon {
            state: DaemonState::new(),
            daemon_command_sender,
            daemon_receiver,
            device_handler,
            device_storage,
            vpn_session_storage,
            vpn_session_handler,
            controller_server_and_event_broadcaster,
            tunnel_state_machine_handle,
            location_storage,
            api_address_storage,
            settings_storage,
            shutdown,
            requesting: None,
        }
    }

    fn register_shutdown(&mut self) {
        let mut shutdown = self.shutdown.take().unwrap();
        let sender = DaemonEventSender::from(self.daemon_command_sender.clone());
        tokio::spawn(async move {
            shutdown.recv().await;
            if let Err(e) = sender.send(DaemonEvent::Shutdown) {
                //todo: Display trait
                tracing::error!("failed to send shutdown event to Daemon: {e:#?}");
            }
        });
    }

    pub async fn run(mut self) {
        self.register_shutdown();
        while let Some(event) = self.daemon_receiver.recv().await {
            if let DaemonEvent::Shutdown = event {
                break;
            }
            self.handle_event(event).await;
        }
        self.handle_shutdown().await;
    }

    async fn handle_shutdown(mut self) {
        tracing::info!("handling shutdown ...");

        // if any, disconnect and end existing session
        if let Err(err) = self.on_disconnect_inner("daemon shutdown".into()).await {
            tracing::error!("when ending session during shutdown: {err}");
        };

        // wait for tunnel state machine to stop
        self.tunnel_state_machine_handle.try_join().await;

        if let Err(err) = self.vpn_session_handler.shutdown().await {
            tracing::error!("error when vpn session handler was shutting down: {err}");
        };

        let ControllerServerAndEventBroadcaster {
            events_subscribers,
            controller_server_handle,
        } = self.controller_server_and_event_broadcaster;

        let mut guard = events_subscribers.write().await;
        guard.clear();

        drop(guard);
        drop(events_subscribers);

        let _ = tokio::join!(controller_server_handle);
        // device handler last as controller depends on it for auth
        if let Err(err) = self.device_handler.shutdown().await {
            tracing::error!("error when device handler was shutting down: {err}");
        };
    }

    async fn handle_event(&mut self, event: DaemonEvent) {
        tracing::debug!("daemon event: {event}");
        match event {
            DaemonEvent::Command(command) => self.handle_command(command).await,
            DaemonEvent::NewSessionResult {
                request_id,
                device_unique_id,
                location,
                result,
            } => {
                self.handle_new_session_result(request_id, device_unique_id, location, result)
                    .await
            }
            DaemonEvent::VpnSessionStatus(vpn_session_status) => {
                self.handle_vpn_session_status(vpn_session_status).await
            }
            DaemonEvent::TunnelStateTransition(transition) => {
                self.handle_tunnel_state_transition(transition).await
            }
            DaemonEvent::Online => self.refresh_allowed_endpoint(ONLINE_RESOLVE_ATTEMPTS),
            DaemonEvent::Shutdown => {}
        }
    }

    async fn handle_tunnel_state_transition(&mut self, transition: TunnelStateTransition) {
        tracing::info!("tunnel transition: {transition:?}");
        let processed = self
            .vpn_session_storage
            .tunnel_state_transition(transition.clone(), self.state.vpn_status())
            .await
            .expect("failed to process tunnel state transition");

        if let Some(tunnel_command) = processed.tunnel_command {
            tracing::info!("sending tunnel command after tunnel state transition");
            self.send_tunnel_command(tunnel_command);
        }

        if let Some(notification) = processed.notification {
            tracing::info!("sending notification after tunnel state transition {notification:?}");
            self.add_notification(notification).await;
        }

        if let Some(reason) = processed.end_session {
            tracing::info!("ending session after tunnel transition {reason}");
            if let Err(err) = self.end_session(reason).await {
                tracing::error!(
                    "failed to end session on state transition: {transition:?}: {err:?}"
                );
            };
        }

        // update vpn status and send device event
        self.set_vpn_status(processed.vpn_status).await;
    }

    async fn handle_vpn_session_status(&mut self, vpn_session_status: VpnSessionStatus) {
        // Update DB and get next set of actions
        let processed = self
            .vpn_session_storage
            .updated_server_status(vpn_session_status.clone())
            .await
            .map_err(|e| {
                tracing::error!(
                    "failed to process updated vpn session status {vpn_session_status}: {e}"
                )
            })
            .expect("unrecoverable db error in handle_vpn_session_status");

        if let Some(notification) = processed.notification {
            self.add_notification(notification).await;
        }

        if let Some(new_vpn_status) = processed.vpn_status {
            // Update in memory status and notify clients of new status
            self.set_vpn_status(new_vpn_status.clone()).await;

            // Start next state machine if this is ServerReady
            self.update_tunnel_on_new_status(new_vpn_status).await;
        }
    }

    async fn update_tunnel_on_new_status(&self, new_vpn_status: VpnStatus) {
        if let VpnStatus::ServerReady(_) = new_vpn_status {
            // the resolvers of this session, ahead of its tunnel: the IPv6 one only for a
            // session whose tunnel has IPv6
            let dns = crate::tunnel::dns_addresses(self.vpn_session_storage.db()).await;
            let (tx, _rx) = futures::channel::oneshot::channel();
            self.send_tunnel_command(TunnelCommand::Dns(
                talpid_dns::DnsConfig::from_addresses(&dns, &[]),
                tx,
            ));
            self.send_tunnel_command(TunnelCommand::Connect);
        }
    }

    async fn handle_command(&mut self, command: DaemonCommand) {
        match command {
            DaemonCommand::IsAuthenticated(tx) => self.is_authenticated(tx).await,
            DaemonCommand::GetAccountInfo(tx) => self.on_get_account_info(tx).await,
            DaemonCommand::AccountSignIn(tx, auth_input) => {
                self.on_account_sign_in(tx, auth_input).await
            }
            DaemonCommand::AccountSsoSignIn(tx, provider, id_token) => {
                self.on_account_sso_sign_in(tx, provider, id_token).await
            }
            DaemonCommand::AccountSignOut(tx) => self.on_account_sign_out(tx).await,
            DaemonCommand::ListLocations(tx) => self.on_list_locations(tx).await,
            DaemonCommand::RecentLocations(tx) => self.on_recent_locations(tx).await,
            DaemonCommand::Connect(tx, location) => self.on_connect(tx, location).await,
            DaemonCommand::Disconnect(tx) => self.on_disconnect(tx).await,
            DaemonCommand::GetVpnStatus(tx) => self.on_get_vpn_status(tx).await,
            DaemonCommand::GetNotifications(tx) => self.on_get_notifications(tx).await,
            DaemonCommand::AckNotification(tx, id) => self.on_ack_notification(tx, id).await,
            DaemonCommand::GetSettings(tx) => self.on_get_settings(tx).await,
            DaemonCommand::UpdateSettings(tx, update) => self.on_update_settings(tx, update).await,
        }
    }

    async fn on_get_notifications(&self, tx: ResponseTx<Vec<Notification>, DaemonError>) {
        let notifications = self.state.notifications();
        tokio::spawn(async move {
            Self::oneshot_send(tx, Ok(notifications), "on_get_notifications");
        });
    }

    async fn on_ack_notification(&mut self, tx: ResponseTx<(), DaemonError>, id: String) {
        self.state.remove_notification(id);
        tokio::spawn(async move {
            Self::oneshot_send(tx, Ok(()), "on_ack_notification");
        });
    }

    async fn add_notification(&mut self, notification: Notification) {
        // save in current state
        self.state.add_notification(notification.clone());
        // notify event listeners
        self.controller_server_and_event_broadcaster
            .send_notification(notification)
            .await;
    }

    async fn set_vpn_status(&mut self, vpn_status: upvpn_types::vpn_session::VpnStatus) {
        // save current state
        self.state.set_vpn_status(vpn_status.clone());
        // and notify event listeners,
        {
            // todo: make broadcaster clone-able and send event on spawned task
            self.controller_server_and_event_broadcaster
                .send_vpn_status(vpn_status.into())
                .await;
        }
    }

    /// Starts a new session: the server is asked for it in a task of its own, and the
    /// daemon goes on handling events (a disconnect, a status request) while it answers.
    /// The answer comes back as [`DaemonEvent::NewSessionResult`].
    async fn on_connect_inner(&mut self, location: Location) -> Result<VpnStatus, DaemonError> {
        if let Some(location) = self.state.vpn_session_in_progress() {
            tracing::warn!("another vpn session in progress: {location}");
            return Err(DaemonError::AnotherVpnSessionInProgress(location));
        }

        // before the record of the session: nothing is left behind if there is no device
        let device_unique_id = self.device_storage.get_device_unique_id().await?;

        // what the server of this session is reached over: the setting as it is now, kept
        // with the session, so that changing it applies to the next one
        let endpoint_ip_version = self.settings_storage.get().await?.endpoint_ip_version;

        let request_id = self
            .vpn_session_storage
            .new_session(location.clone(), endpoint_ip_version)
            .await?;

        self.requesting = Some(request_id);
        let vpn_status = VpnStatus::Requesting(location.clone());
        self.set_vpn_status(vpn_status.clone()).await;

        // the network is open now: the firewall of the session to come lets the API
        // through at the address its host has at this time
        self.refresh_allowed_endpoint(1);

        let new_session = NewSession {
            request_id,
            device_unique_id,
            location_code: location.code.clone(),
        };

        let vpn_session_handler = self.vpn_session_handler.clone();
        let sender = DaemonEventSender::from(self.daemon_command_sender.clone());
        tokio::spawn(async move {
            let result = vpn_session_handler.new_session(new_session).await;
            if let Err(e) = sender.send(DaemonEvent::NewSessionResult {
                request_id,
                device_unique_id,
                location,
                result,
            }) {
                tracing::error!("failed to send new session result to Daemon: {e}");
            }
        });

        Ok(vpn_status)
    }

    async fn handle_new_session_result(
        &mut self,
        request_id: Uuid,
        device_unique_id: Uuid,
        location: Location,
        result: Result<Accepted, VpnSessionError>,
    ) {
        if self.requesting != Some(request_id) {
            // Disconnected while the server was being asked: the record is marked, and the
            // request is ended on the server by its request id (see end_session), which the
            // vpn session service does after this request, in the order they were made.
            tracing::info!("dropping result of new session request {request_id}: no longer wanted");
            return;
        }
        self.requesting = None;

        match result {
            Ok(accepted) => {
                // update local record
                if let Err(err) = self.vpn_session_storage.update_on_accepted(accepted).await {
                    // the session goes on without its uuid: it is ended by its request id
                    tracing::error!("failed to save accepted session {request_id}: {err}");
                }
                // the watcher may already have brought a later status
                if let VpnStatus::Requesting(_) = self.state.vpn_status() {
                    self.set_vpn_status(VpnStatus::Accepted(location)).await;
                }
            }
            Err(err) => {
                tracing::error!("cannot connect: {err}");
                // The server may have accepted the session though the request failed here (no
                // answer came back): the record is kept and marked, and the request is ended
                // on the server by its request id. Now, without holding up the failure; and
                // if that does not get through, by the reclaimer.
                if let Err(err) = self.vpn_session_storage.mark_for_deletion(request_id).await {
                    tracing::error!("failed to mark {request_id} for deletion: {err}");
                }
                let vpn_session_storage = self.vpn_session_storage.clone();
                let vpn_session_handler = self.vpn_session_handler.clone();
                tokio::spawn(async move {
                    let end_session = EndSession {
                        request_id,
                        device_unique_id,
                        // none was given: ended by request id
                        vpn_session_uuid: Uuid::nil(),
                        reason: "new session failed".into(),
                    };
                    match vpn_session_handler.end_session(end_session).await {
                        Ok(_) => {
                            let _ = vpn_session_storage.delete(request_id).await;
                        }
                        Err(err) => {
                            tracing::warn!(
                                "couldn't end failed request {request_id} on server, left to the reclaimer: {err}"
                            );
                        }
                    }
                });
                // add notification about it
                let notification = self
                    .state
                    .add_notification_for_failed_new_session(request_id, location, err);
                self.add_notification(notification).await;
                self.set_vpn_status(VpnStatus::Disconnected).await;
            }
        }
    }

    /// Resolves the API's host and has the tunnel state machine let that address through
    /// the firewall, in a task: the address is in place by the time the tunnel is set up.
    /// An address that is new is saved, for the next start of the daemon. The host is
    /// resolved up to `attempts` times, [`RESOLVE_RETRY_DELAY`] apart.
    fn refresh_allowed_endpoint(&self, attempts: u32) {
        let command_tx = self.tunnel_state_machine_handle.command_tx().clone();
        let api_address_storage = self.api_address_storage.clone();
        tokio::spawn(async move {
            for attempt in 1..=attempts {
                if let Some(addr) = api_address_storage.resolve().await {
                    let (tx, _rx) = futures::channel::oneshot::channel();
                    let _ = command_tx.unbounded_send(TunnelCommand::AllowEndpoint(
                        crate::allowed_endpoint(addr),
                        tx,
                    ));
                    return;
                }
                if attempt < attempts {
                    tokio::time::sleep(RESOLVE_RETRY_DELAY).await;
                }
            }
        });
    }

    async fn on_connect(
        &mut self,
        tx: ResponseTx<VpnStatus, DaemonError>,
        location: upvpn_types::location::Location,
    ) {
        tracing::info!("Connection requested to {location}");
        // dedicated servers are listed on their own, not in recent locations
        if !location.is_dedicated_server() {
            let location_storage = self.location_storage.clone();
            let location_to_add = location.clone();
            tokio::spawn(async move {
                if let Err(e) = location_storage.add_recent(location_to_add).await {
                    tracing::error!("failed to save recent location: {e}");
                }
            });
        }
        Self::oneshot_send(tx, self.on_connect_inner(location).await, "on_connect");
    }

    async fn tunnel_command_on_disconnect(&self) {
        let current_state = self.state.vpn_status();
        match &current_state {
            VpnStatus::ServerReady(_) | VpnStatus::Connecting(_) | VpnStatus::Connected(_, _) => {
                self.send_tunnel_command(TunnelCommand::Disconnect)
            }
            VpnStatus::Requesting(_)
            | VpnStatus::Accepted(_)
            | VpnStatus::ServerCreated(_)
            | VpnStatus::ServerRunning(_)
            | VpnStatus::Disconnecting(_)
            | VpnStatus::Disconnected => {
                tracing::info!("Not sending tunnel command to disconnect. State: {current_state}");
            }
        }
    }

    async fn end_session(&mut self, end_reason: String) -> Result<(), DaemonError> {
        // Get session info and mark for deletion in DB
        let session_info = self.vpn_session_storage.end_session().await?;

        let device_storage = self.device_storage.clone();
        let vpn_session_storage = self.vpn_session_storage.clone();
        let vpn_session_handler = self.vpn_session_handler.clone();

        // For better user experience end session in separate task
        tokio::spawn(async move {
            // this function gets called in two scenarios
            // 1. When user requests disconnect
            // 2. Tunnel transitioned to error - which is then asked to disconnect - which then leads to end_session here.
            // In both cases wait for tunnel to disconnect so that end session API call can succeed
            tokio::time::sleep(Duration::from_millis(100)).await;

            match session_info {
                Some(session_info) => {
                    if let Ok(device_unique_id) = device_storage.get_device_unique_id().await {
                        let end_session = EndSession {
                            request_id: session_info.request_id,
                            device_unique_id,
                            vpn_session_uuid: session_info.vpn_session_id,
                            reason: end_reason,
                        };

                        // make api call to server to end session,
                        // ignore errors as reclaimer should eventually cleanup
                        match vpn_session_handler.end_session(end_session.clone()).await {
                            Ok(ended) => {
                                tracing::info!("vpn session successfully ended on server: {ended}");
                                // on success delete record from DB
                                let _ = vpn_session_storage.delete(session_info.request_id).await;
                            }
                            Err(err) => {
                                tracing::error!(
                                    "couldn't end session on server {end_session}: {err}"
                                );
                            }
                        };
                    }
                }
                None => {
                    tracing::warn!("No existing vpn session found in DB in end_session");
                }
            }
        });

        Ok(())
    }

    async fn on_disconnect_inner(&mut self, end_reason: String) -> Result<VpnStatus, DaemonError> {
        self.tunnel_command_on_disconnect().await;
        // an answer to a new session request still on its way is no longer wanted
        self.requesting = None;
        self.end_session(end_reason).await?;
        let status = self.state.update_state_on_disconnect();
        self.controller_server_and_event_broadcaster
            .send_vpn_status(status.clone())
            .await;
        Ok(status)
    }

    async fn on_disconnect(&mut self, tx: ResponseTx<VpnStatus, DaemonError>) {
        tracing::info!("Disconnect requested");
        Self::oneshot_send(
            tx,
            self.on_disconnect_inner("client requested".into()).await,
            "on_disconnect",
        );
    }

    async fn on_get_vpn_status(&self, tx: ResponseTx<VpnStatus, DaemonError>) {
        let vpn_status = self.state.vpn_status();
        tokio::spawn(async move {
            Self::oneshot_send(tx, Ok(vpn_status), "on_get_vpn_status_response")
        });
    }

    async fn is_authenticated(&self, tx: ResponseTx<bool, DaemonError>) {
        let device_handler = self.device_handler.clone();
        tokio::spawn(async move {
            Self::oneshot_send(
                tx,
                Ok(device_handler.is_authenticated().await),
                "is_authenticated_response",
            )
        });
    }

    async fn on_get_account_info(
        &self,
        tx: ResponseTx<upvpn_types::account::AccountInfo, DaemonError>,
    ) {
        let device_handler = self.device_handler.clone();
        tokio::spawn(async move {
            Self::oneshot_send(
                tx,
                device_handler
                    .account_info()
                    .await
                    .map_err(DaemonError::DeviceError),
                "on_get_account_info response",
            )
        });
    }

    async fn on_account_sign_in(
        &self,
        tx: ResponseTx<(), DaemonError>,
        user_creds: UserCredentials,
    ) {
        // if vpn session in progress do not sign in
        if let Some(location) = self.state.vpn_session_in_progress() {
            tracing::warn!("sign in attempt when vpn session in progress: {location}");
            Self::oneshot_send(
                tx,
                Err(DaemonError::InvalidOpVpnSessionInProgress(format!(
                    "cannot sign in when a vpn session is in progress (to city {})",
                    location.city
                ))),
                "on_account_sign_in error",
            );
        } else {
            let device_handler = self.device_handler.clone();
            tokio::spawn(async move {
                Self::oneshot_send(
                    tx,
                    device_handler
                        .sign_in(user_creds)
                        .await
                        .map_err(DaemonError::DeviceError),
                    "on_account_login response",
                )
            });
        }
    }

    async fn on_account_sso_sign_in(
        &self,
        tx: ResponseTx<(), DaemonError>,
        provider: String,
        id_token: String,
    ) {
        if let Some(location) = self.state.vpn_session_in_progress() {
            tracing::warn!("SSO sign in attempt when vpn session in progress: {location}");
            Self::oneshot_send(
                tx,
                Err(DaemonError::InvalidOpVpnSessionInProgress(format!(
                    "cannot sign in when a vpn session is in progress (to city {})",
                    location.city
                ))),
                "on_account_sso_sign_in error",
            );
        } else {
            let device_handler = self.device_handler.clone();
            tokio::spawn(async move {
                Self::oneshot_send(
                    tx,
                    device_handler
                        .sso_sign_in(provider, id_token)
                        .await
                        .map_err(DaemonError::DeviceError),
                    "on_account_sso_sign_in response",
                )
            });
        }
    }

    async fn on_account_sign_out(&self, tx: ResponseTx<(), DaemonError>) {
        // if vpn session in progress do not sign out
        if let Some(location) = self.state.vpn_session_in_progress() {
            tracing::warn!("sign out attempt when vpn session in progress: {location}");
            Self::oneshot_send(
                tx,
                Err(DaemonError::InvalidOpVpnSessionInProgress(format!(
                    "cannot sign out when a vpn session is in progress (to city {})",
                    location.city
                ))),
                "on_account_sign_out error",
            );
        } else {
            let device_handler = self.device_handler.clone();
            tokio::spawn(async move {
                Self::oneshot_send(
                    tx,
                    device_handler
                        .sign_out()
                        .await
                        .map_err(DaemonError::DeviceError),
                    "on_account_sign_out response",
                )
            });
        }
    }

    async fn on_list_locations(&self, tx: ResponseTx<Vec<Location>, DaemonError>) {
        let vpn_session_handler = self.vpn_session_handler.clone();
        tokio::spawn(async move {
            Self::oneshot_send(
                tx,
                vpn_session_handler
                    .list_locations()
                    .await
                    .map_err(DaemonError::VpnSessionError),
                "on_list_locations response",
            )
        });
    }

    async fn on_recent_locations(&self, tx: ResponseTx<Vec<Location>, DaemonError>) {
        let location_storage = self.location_storage.clone();
        tokio::spawn(async move {
            Self::oneshot_send(
                tx,
                location_storage.recent().await.map_err(DaemonError::DbErr),
                "on_recent_locations response",
            )
        });
    }

    async fn on_get_settings(&self, tx: ResponseTx<Settings, DaemonError>) {
        let settings_storage = self.settings_storage.clone();
        tokio::spawn(async move {
            Self::oneshot_send(
                tx,
                settings_storage.get().await.map_err(DaemonError::DbErr),
                "on_get_settings response",
            )
        });
    }

    // not in a task of its own: a session requested next reads what this one has written
    async fn on_update_settings(
        &self,
        tx: ResponseTx<Settings, DaemonError>,
        update: SettingsUpdate,
    ) {
        let result = self
            .settings_storage
            .update(update)
            .await
            .map_err(DaemonError::DbErr);
        Self::oneshot_send(tx, result, "on_update_settings response");
    }

    fn send_tunnel_command(&self, command: TunnelCommand) {
        self.tunnel_state_machine_handle
            .command_tx()
            .unbounded_send(command)
            .expect("Tunnel state machine has stopped");
    }

    fn oneshot_send<T>(tx: oneshot::Sender<T>, t: T, msg: &'static str) {
        if tx.send(t).is_err() {
            tracing::warn!("Unable to send {} to the daemon command sender", msg);
        }
    }
}
