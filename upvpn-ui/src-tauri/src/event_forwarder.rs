use std::{collections::HashSet, time::Duration};

use futures::future::abortable;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;
use tokio_stream::StreamExt;
use upvpn_controller::ControllerServiceClient;
use upvpn_types::{notification::Notification, vpn_session::VpnStatus};

use crate::state::{update_app_state, AppState};

/// How long to go without an event from the daemon before asking it where things stand,
/// while a session is being set up or ended: the statuses follow each other quickly then.
const SYNC_INTERVAL_IN_PROGRESS: Duration = Duration::from_secs(2);
/// And while nothing is expected to change: connected, or disconnected.
const SYNC_INTERVAL_SETTLED: Duration = Duration::from_secs(10);
/// The daemon answers from memory: one that takes longer than this is not answering.
const SYNC_TIMEOUT: Duration = Duration::from_secs(5);
const RECONNECT_DELAY: Duration = Duration::from_secs(2);

#[derive(Debug)]
pub struct EventForwarderHandler {
    _shutdown_tx: oneshot::Sender<()>,
}

impl EventForwarderHandler {
    pub async fn start(app_handle: AppHandle) -> Self {
        let (_shutdown_tx, shutdown_rx) = tokio::sync::oneshot::channel();
        let event_forwarder = EventForwarder::new(app_handle, shutdown_rx);
        tauri::async_runtime::spawn(async move {
            event_forwarder.run().await;
        });
        Self { _shutdown_tx }
    }
}

/// Forwards the daemon's events to the app (window and system tray).
///
/// The stream of events alone can leave the app behind the daemon: an event sent while the
/// stream was down (the daemon restarted, the app was started in the middle of a session)
/// is never seen. So the daemon is also asked where things stand, when the stream is
/// opened and whenever it has been quiet for a while, and what differs from what the app
/// knows is forwarded as the event that was missed.
struct EventForwarder {
    app_handle: AppHandle,
    shutdown_rx: oneshot::Receiver<()>,
}

/// The stream of events is no longer of use: it is opened again
struct StreamDown;

impl EventForwarder {
    fn new(app_handle: AppHandle, shutdown_rx: oneshot::Receiver<()>) -> Self {
        Self {
            app_handle,
            shutdown_rx,
        }
    }

    async fn forward_vpn_status(app_handle: &AppHandle, vpn_status: VpnStatus) {
        update_app_state(app_handle.clone(), vpn_status.clone()).await;
        let _ = app_handle.emit("vpn_status", vpn_status);
    }

    async fn known_vpn_status(app_handle: &AppHandle) -> Option<VpnStatus> {
        let state: tauri::State<'_, AppState> = app_handle.state();
        let state = state.lock().await;
        state.vpn_status.clone()
    }

    fn sync_interval(vpn_status: &Option<VpnStatus>) -> Duration {
        match vpn_status {
            None | Some(VpnStatus::Disconnected) | Some(VpnStatus::Connected(_, _)) => {
                SYNC_INTERVAL_SETTLED
            }
            Some(_) => SYNC_INTERVAL_IN_PROGRESS,
        }
    }

    /// Asks the daemon for the vpn status and the notifications, and forwards what the app
    /// does not know yet. `forwarded` are the ids of the notifications already forwarded.
    async fn sync(
        client: &mut ControllerServiceClient,
        app_handle: &AppHandle,
        forwarded: &mut HashSet<String>,
    ) -> Result<(), StreamDown> {
        let vpn_status: VpnStatus = tokio::time::timeout(SYNC_TIMEOUT, client.get_vpn_status(()))
            .await
            .map_err(|_| StreamDown)?
            .map_err(|status| {
                log::error!("cannot get vpn status: {}", status.message());
                StreamDown
            })?
            .into_inner()
            .into();

        if Self::known_vpn_status(app_handle).await.as_ref() != Some(&vpn_status) {
            log::info!("vpn status changed without an event: {vpn_status}");
            Self::forward_vpn_status(app_handle, vpn_status).await;
        }

        let notifications: Vec<Notification> =
            tokio::time::timeout(SYNC_TIMEOUT, client.get_notifications(()))
                .await
                .map_err(|_| StreamDown)?
                .map_err(|_| StreamDown)?
                .into_inner()
                .try_into()
                .unwrap_or_default();

        // an acked notification is forgotten: its id may be used again
        let current: HashSet<String> = notifications.iter().map(|n| n.id.clone()).collect();
        forwarded.retain(|id| current.contains(id));

        for notification in notifications {
            if forwarded.insert(notification.id.clone()) {
                let _ = app_handle.emit("notification", notification);
            }
        }

        Ok(())
    }

    async fn forward_until_stream_is_down(
        client: &mut ControllerServiceClient,
        app_handle: &AppHandle,
    ) -> Result<(), StreamDown> {
        let mut stream = client
            .watch_events(())
            .await
            .map_err(|status| {
                log::error!("cannot receive events: {}", status.message());
                StreamDown
            })?
            .into_inner();

        log::info!("listening to daemon events ...");

        let mut forwarded = HashSet::new();

        // what happened before the stream was open
        Self::sync(client, app_handle, &mut forwarded).await?;

        loop {
            let quiet_for = Self::sync_interval(&Self::known_vpn_status(app_handle).await);

            tokio::select! {
                event = stream.next() => {
                    let event = match event {
                        Some(Ok(event)) => event.event,
                        Some(Err(status)) => {
                            log::error!("event stream errored: {}", status.message());
                            return Err(StreamDown);
                        }
                        None => return Err(StreamDown),
                    };

                    match event {
                        Some(upvpn_controller::proto::daemon_event::Event::VpnStatus(vpn_status)) => {
                            Self::forward_vpn_status(app_handle, vpn_status.into()).await;
                        }
                        Some(upvpn_controller::proto::daemon_event::Event::Notification(notification)) => {
                            if let Ok(notification) = Notification::try_from(notification) {
                                if forwarded.insert(notification.id.clone()) {
                                    let _ = app_handle.emit("notification", notification);
                                }
                            }
                        }
                        None => {}
                    }
                }
                _ = tokio::time::sleep(quiet_for) => {
                    Self::sync(client, app_handle, &mut forwarded).await?;
                }
            }
        }
    }

    async fn event_watch_loop(app_handle: AppHandle) {
        loop {
            match upvpn_controller::new_grpc_client().await {
                Ok(mut client) => {
                    let _ = Self::forward_until_stream_is_down(&mut client, &app_handle).await;
                }
                Err(err) => {
                    log::error!("daemon is offline: {err}");
                }
            }
            tokio::time::sleep(RECONNECT_DELAY).await;
        }
    }

    async fn run(self) {
        let (event_watch_future, abort_handle) = abortable(Self::event_watch_loop(self.app_handle));

        tauri::async_runtime::spawn(event_watch_future);

        let _ = self.shutdown_rx.await;

        abort_handle.abort();

        log::info!("event forwarder shut down");
    }
}
