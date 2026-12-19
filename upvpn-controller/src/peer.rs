//! The control socket of the daemon on unix, and who is at the other end of a connection.

use std::{fs, os::unix::fs::PermissionsExt, path::Path};

use tokio::net::UnixListener;
use tonic::transport::server::UdsConnectInfo;

use crate::ControllerError;

/// First uid given to a user of the machine; system accounts are below it.
/// Linux: UID_MIN of login.defs. macOS: the first account made is 501.
const FIRST_USER_UID: u32 = if cfg!(target_os = "macos") { 501 } else { 1000 };

/// The account of services that have none of their own: 65534 on Linux and -2 on macOS.
const NOBODY_UIDS: [u32; 2] = [65534, u32::MAX - 1];

/// Root, or a user of the machine that is not a system account.
pub fn is_user(uid: u32) -> bool {
    uid == 0 || (uid >= FIRST_USER_UID && !NOBODY_UIDS.contains(&uid))
}

/// Uid of the process that made the connection the request came on, as the kernel reports it.
pub fn uid<B>(req: &http::Request<B>) -> Option<u32> {
    req.extensions()
        .get::<UdsConnectInfo>()
        .and_then(|info| info.peer_cred)
        .map(|cred| cred.uid())
}

/// Binds the control socket.
///
/// With a group, the socket is left to root and the members of the group. Without one every
/// user can connect, and those that may use the daemon are told apart per connection.
pub fn bind(path: &Path, group: Option<&str>) -> Result<UnixListener, ControllerError> {
    let listener = UnixListener::bind(path).map_err(ControllerError::IncomingConnectionError)?;

    // Connecting takes write access. With the umask of a service, 022, the socket was made
    // without it for anyone but root, so access is only ever widened from here.
    let mode = match group {
        Some(name) => {
            let group = nix::unistd::Group::from_name(name)
                .map_err(|e| ControllerError::ControlSocketGroup(name.into(), e.to_string()))?
                .ok_or_else(|| {
                    ControllerError::ControlSocketGroup(name.into(), "no such group".into())
                })?;
            nix::unistd::chown(path, None, Some(group.gid))
                .map_err(|e| ControllerError::ControlSocketGroup(name.into(), e.to_string()))?;
            0o660
        }
        None => 0o666,
    };

    fs::set_permissions(path, fs::Permissions::from_mode(mode))
        .map_err(ControllerError::SecurityAttributesError)?;

    Ok(listener)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::Peers;
    use tonic::transport::server::Connected;

    #[test]
    fn root_and_users_but_no_system_accounts() {
        assert!(is_user(0));
        assert!(is_user(FIRST_USER_UID));
        assert!(is_user(FIRST_USER_UID + 1));

        assert!(!is_user(1));
        assert!(!is_user(33)); // www-data
        assert!(!is_user(FIRST_USER_UID - 1));
        assert!(!is_user(65534));
        assert!(!is_user(u32::MAX - 1));
    }

    #[test]
    fn a_group_decides_by_itself() {
        assert_eq!(Peers::of(None), Peers::Users);
        assert_eq!(Peers::of(Some("upvpn")), Peers::Connected);
    }

    #[tokio::test]
    async fn socket_modes_and_the_uid_of_the_peer() {
        let dir = std::env::temp_dir().join(format!("upvpn-socket-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;

        // left to the members of a group: the group this test runs as
        let own_group = nix::unistd::Group::from_gid(nix::unistd::getgid())
            .unwrap()
            .unwrap();
        let path = dir.join("group.sock");
        let _listener = bind(&path, Some(&own_group.name)).unwrap();
        assert_eq!(mode(&path), 0o660);

        assert!(bind(&dir.join("none.sock"), Some("upvpn-no-such-group")).is_err());

        // open to all, and the peer is known per connection
        let path = dir.join("users.sock");
        let listener = bind(&path, None).unwrap();
        assert_eq!(mode(&path), 0o666);

        let _client = tokio::net::UnixStream::connect(&path).await.unwrap();
        let (server, _) = listener.accept().await.unwrap();

        let mut req = http::Request::new(());
        assert_eq!(uid(&req), None);
        assert!(!Peers::Users.allows(&req));

        req.extensions_mut().insert(server.connect_info());
        let own_uid = nix::unistd::getuid().as_raw();
        assert_eq!(uid(&req), Some(own_uid));
        assert_eq!(Peers::Users.allows(&req), is_user(own_uid));
        assert!(Peers::Connected.allows(&req));

        fs::remove_dir_all(dir).unwrap();
    }

    /// Stands in for the controller service and notes the uid of the peer of each request.
    #[derive(Clone, Default)]
    struct SeenUid(std::sync::Arc<std::sync::Mutex<Option<Option<u32>>>>);

    impl tonic::server::NamedService for SeenUid {
        const NAME: &'static str = "upvpn.controller.ControllerService";
    }

    impl tower::Service<http::Request<tonic::body::Body>> for SeenUid {
        type Response = http::Response<tonic::body::Body>;
        type Error = std::convert::Infallible;
        type Future = std::future::Ready<Result<Self::Response, Self::Error>>;

        fn poll_ready(
            &mut self,
            _: &mut std::task::Context<'_>,
        ) -> std::task::Poll<Result<(), Self::Error>> {
            std::task::Poll::Ready(Ok(()))
        }

        fn call(&mut self, req: http::Request<tonic::body::Body>) -> Self::Future {
            *self.0.lock().unwrap() = Some(uid(&req));
            std::future::ready(Ok(tonic::Status::unimplemented("test").into_http()))
        }
    }

    #[derive(Clone)]
    struct SignedIn;

    #[tonic::async_trait]
    impl crate::auth::Auth for SignedIn {
        async fn is_authenticated(&self) -> bool {
            true
        }
    }

    /// A request over the socket, through the layer the daemon serves with.
    async fn request(peers: Peers, name: &str) -> (tonic::Code, Option<Option<u32>>) {
        use crate::auth::ControllerAuthLayer;
        use tonic::transport::{Endpoint, Server, Uri};

        let dir = std::env::temp_dir().join(format!("upvpn-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("upvpn.sock");

        let seen = SeenUid::default();
        let incoming = tokio_stream::wrappers::UnixListenerStream::new(bind(&path, None).unwrap());
        let server = tokio::spawn(
            Server::builder()
                .layer(ControllerAuthLayer::new(SignedIn, peers))
                .add_service(seen.clone())
                .serve_with_incoming(incoming),
        );

        let channel = Endpoint::from_static("http://[::]:50051")
            .connect_with_connector(tower::service_fn(move |_: Uri| {
                let path = path.clone();
                async move {
                    tokio::net::UnixStream::connect(path)
                        .await
                        .map(hyper_util::rt::TokioIo::new)
                }
            }))
            .await
            .unwrap();
        let status = crate::ControllerServiceClient::new(channel)
            .get_vpn_status(())
            .await
            .unwrap_err();

        server.abort();
        fs::remove_dir_all(dir).unwrap();
        let seen = *seen.0.lock().unwrap();
        (status.code(), seen)
    }

    #[tokio::test]
    async fn the_daemon_is_told_the_uid_of_each_request() {
        let own_uid = nix::unistd::getuid().as_raw();

        // reaches the service, which knows who asked
        let (code, seen) = request(Peers::Connected, "connected").await;
        assert_eq!(code, tonic::Code::Unimplemented);
        assert_eq!(seen, Some(Some(own_uid)));

        // a system account is turned away before the service: tests run as one in some CI
        let (code, seen) = request(Peers::Users, "users").await;
        if is_user(own_uid) {
            assert_eq!(code, tonic::Code::Unimplemented);
            assert_eq!(seen, Some(Some(own_uid)));
        } else {
            assert_eq!(code, tonic::Code::PermissionDenied);
            assert_eq!(seen, None);
        }
    }
}
