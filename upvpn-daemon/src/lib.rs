use daemon::Daemon;
use shutdown::ShutdownManager;
use talpid_core::tunnel_state_machine;
use talpid_core::tunnel_state_machine::LockdownMode;
use talpid_dns::DnsConfig;
use talpid_routing::RouteManagerHandle;
use talpid_types::net::{AllowedClients, AllowedEndpoint, Connectivity, Endpoint};
use tokio::sync::oneshot;

pub mod account_storage;
pub mod api_address;
pub mod cleanup;
pub mod controller;
pub mod daemon;
pub mod db;
pub mod device;
pub mod location_storage;
pub mod logging;
#[cfg(target_os = "macos")]
pub mod macos;
pub mod runtime;
pub mod settings;
pub mod shutdown;
pub mod state;
#[cfg(windows)]
pub mod system_service;
pub mod token_storage;
pub mod tunnel;
pub mod unique;
pub mod vpn_session;
#[cfg(any(target_os = "macos", target_os = "linux"))]
use crate::cleanup::remove_old_socket_file;
use tokio_stream::StreamExt;
use upvpn_config::config;

pub type ResponseTx<T, E> = oneshot::Sender<Result<T, E>>;
pub type AckTx = oneshot::Sender<()>;

use std::{error::Error, net::SocketAddr, path::PathBuf};

use crate::{
    api_address::ApiAddressStorage,
    controller::ControllerServer,
    daemon::{DaemonCommandChannel, DaemonEventSender},
    db::Db,
    device::{handler::DeviceHandler, init::initialize_device, storage::DeviceStorage},
    location_storage::LocationStorage,
    token_storage::TokenStorage,
    tunnel::ParameterGenerator,
    unique::already_running,
    vpn_session::{
        handler::VpnSessionHandler, reclaimer::ReclaimerCreator, storage::VpnSessionStorage,
    },
};

fn print_error(e: &dyn Error) {
    tracing::error!("error: {}", e);
    let mut cause = e.source();
    while let Some(e) = cause {
        tracing::error!("caused by: {}", e);
        cause = e.source();
    }
}

pub async fn create_daemon(shutdown_manager: &ShutdownManager) -> Result<Daemon, String> {
    if already_running().await {
        return Err("Upvpn Daemon is already running".to_owned());
    }

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    remove_old_socket_file().await;

    // root user is required otherwise vpn setup will fail
    user_check();

    let db = Db::new().await?;
    // Run DB migrations
    tracing::info!("Running DB migration");
    db.migrate().await?;

    // Initialize device
    let _ = initialize_device(db.connection()).await?;

    let device_handler = DeviceHandler::start(db.connection())
        .await
        .map_err(|e| format!("failed to start device handler: {e:#?}"))?;

    // The daemon is no longer put in the upvpn-exclusion group: the firewall lets the
    // traffic of root to the allowed endpoint through, and the daemon runs as root.
    #[cfg(target_os = "macos")]
    macos::bump_filehandle_limit();

    let config = config();
    let daemon_command_channel = DaemonCommandChannel::new();
    let controller_server_and_event_broadcaster = ControllerServer::start(
        daemon_command_channel.sender(),
        shutdown_manager,
        device_handler.clone(),
    )
    .await
    .map_err(|e| e.to_string())?;

    let token_storage = TokenStorage::new(db.connection());
    let device_storage = DeviceStorage::new(db.connection());
    let location_storage = LocationStorage::new(db.connection());
    let settings_storage = settings::SettingsStorage::new(db.connection());
    let vpn_session_storage = VpnSessionStorage::new(db.connection());

    // Reclaim old sessions which were not gracefully ended completely
    vpn_session_storage
        .reclaim()
        .await
        .map_err(|e| format!("failed to reclaim {e}"))?;

    let vpn_session_handler =
        VpnSessionHandler::start(daemon_command_channel.sender().into(), token_storage).await;

    // start reclaimer
    ReclaimerCreator::start(
        vpn_session_storage.clone(),
        device_storage.clone(),
        vpn_session_handler.clone(),
        shutdown_manager.new_shutdown(),
    )
    .await;

    let (offline_state_tx, mut offline_state_rx) =
        futures_channel::mpsc::unbounded::<Connectivity>();

    // The daemon is told when the network is back: the API's host is resolved again then,
    // which a daemon that started without network could not do.
    let mut offline_watcher_shutdown = shutdown_manager.new_shutdown();
    let online_event_sender = DaemonEventSender::from(daemon_command_channel.sender());
    tokio::spawn(async move {
        let mut was_offline = false;
        while !offline_watcher_shutdown.is_shutdown() {
            tokio::select! {
                Some(connectivity) = offline_state_rx.next() => {
                    tracing::info!("Connectivity: {connectivity:?}");
                    if was_offline && connectivity.is_online() {
                        let _ = online_event_sender.send(daemon::DaemonEvent::Online);
                    }
                    was_offline = connectivity.is_offline();
                },
                _  = offline_watcher_shutdown.recv() => {
                    tracing::info!("shutting down offline watcher");
                    break;
                }
            }
        }
    });

    let api_address_storage = ApiAddressStorage::new(db.connection());
    let tunnel_parameters_generator = ParameterGenerator::new(db);

    #[cfg(target_os = "windows")]
    let (_volume_update_tx, volume_update_rx) = futures::channel::mpsc::unbounded();

    // The address of the API as its host resolves now; it is resolved again whenever a
    // session is started. Without network yet, the address saved when the host was last
    // resolved stands in until then, and the configured one where none was ever saved.
    api_address_storage.restore().await;
    let api_address = match api_address_storage.resolve().await {
        Some(address) => address,
        None => {
            let port = upvpn_server::endpoint::api_host_port()
                .map(|(_, port)| port)
                .unwrap_or(443);
            match upvpn_server::endpoint::pinned() {
                Some(ip) => {
                    tracing::warn!("could not resolve the API's host, the firewall allows its last known address until it is");
                    SocketAddr::new(ip, port)
                }
                None => {
                    tracing::warn!("could not resolve the API's host, the firewall allows the configured address until it is");
                    SocketAddr::new(*config.allowed_endpoint_ipv4(), port)
                }
            }
        }
    };
    let allowed_endpoint = allowed_endpoint(api_address);

    let resource_dir: PathBuf = std::env::current_exe()
        .expect("error getting current_exe path")
        .parent()
        .expect("cannot obtain parent path for current_exe")
        .into();

    #[cfg(windows)]
    tracing::info!("Resource dir: {}", resource_dir.display());

    let route_manager = RouteManagerHandle::spawn(
        #[cfg(target_os = "linux")]
        upvpn_types::TUNNEL_FWMARK,
        #[cfg(target_os = "linux")]
        upvpn_types::TUNNEL_TABLE_ID,
    )
    .await
    .map_err(|e| {
        print_error(&e);
        e.to_string()
    })?;

    let tunnel_state_machine_handle = tunnel_state_machine::spawn(
        tunnel_state_machine::InitialTunnelState {
            allow_lan: true,
            lockdown_mode: LockdownMode::no(),
            // the resolver used in the tunnel
            dns_config: DnsConfig::from_addresses(&["1.1.1.1".parse().unwrap()], &[]),
            allowed_endpoint,
            reset_firewall: true,
            // no split tunneling
            #[cfg(any(target_os = "windows", target_os = "macos"))]
            exclude_paths: vec![],
        },
        tunnel_parameters_generator,
        Some(config.log_dir().into()),
        resource_dir,
        DaemonEventSender::from(daemon_command_channel.sender()),
        offline_state_tx,
        route_manager,
        #[cfg(target_os = "windows")]
        volume_update_rx,
        #[cfg(target_os = "linux")]
        tunnel_state_machine::LinuxNetworkingIdentifiers {
            fwmark: upvpn_types::TUNNEL_FWMARK,
            table_id: upvpn_types::TUNNEL_TABLE_ID,
            // no split tunneling
            excluded_cgroup2: None,
            net_cls: None,
        },
    )
    .await
    .map_err(|e| {
        print_error(&e);
        e.to_string()
    })?;
    Ok(Daemon::new(
        daemon_command_channel,
        device_handler,
        vpn_session_storage,
        device_storage,
        vpn_session_handler,
        controller_server_and_event_broadcaster,
        tunnel_state_machine_handle,
        location_storage,
        api_address_storage,
        settings_storage,
        Some(shutdown_manager.new_shutdown()),
    ))
}

/// The API, as the one endpoint the firewall never blocks for the daemon: sessions can
/// be ended on the server while a tunnel is being set up or has failed.
pub(crate) fn allowed_endpoint(address: SocketAddr) -> AllowedEndpoint {
    AllowedEndpoint {
        // the daemon alone: on Windows by its executable, elsewhere as what runs as root
        #[cfg(windows)]
        clients: AllowedClients::from(vec![
            std::env::current_exe().expect("daemon executable path not available")
        ]),
        #[cfg(unix)]
        clients: AllowedClients::Root,
        endpoint: Endpoint::new(
            address.ip(),
            address.port(),
            talpid_types::net::TransportProtocol::Tcp,
        ),
    }
}

fn user_check() {
    #[cfg(unix)]
    {
        if !nix::unistd::getuid().is_root() {
            tracing::warn!("Running as non-root user, vpn setup will fail")
        }
    }
}
