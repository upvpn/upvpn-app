use std::task::{Context, Poll};

use hyper::Body;
use tonic::body::BoxBody;
use tower::{Layer, Service};

#[tonic::async_trait]
pub trait Auth: Clone + Send + Sync {
    async fn is_authenticated(&self) -> bool;
}

#[derive(Debug, Clone)]
pub struct ControllerAuthLayer<P: Auth> {
    auth: P,
    peers: Peers,
}

/// Who may use the daemon, of those that can connect to its control socket.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Peers {
    /// Root and the users of the machine, but not its system accounts: a service that was
    /// broken into can neither control the VPN nor read the token of the account.
    Users,
    /// Whoever can connect: the socket is left to the members of a group, or this is Windows.
    Connected,
}

impl Peers {
    pub fn of(control_socket_group: Option<&str>) -> Self {
        if cfg!(unix) && control_socket_group.is_none() {
            Peers::Users
        } else {
            Peers::Connected
        }
    }

    pub(crate) fn allows<B>(&self, _req: &hyper::Request<B>) -> bool {
        match self {
            Peers::Connected => true,
            #[cfg(unix)]
            Peers::Users => crate::peer::uid(_req).is_some_and(crate::peer::is_user),
            #[cfg(not(unix))]
            Peers::Users => true,
        }
    }
}

impl<P: Auth> ControllerAuthLayer<P> {
    pub fn new(auth: P, peers: Peers) -> Self {
        Self { auth, peers }
    }
}

const ALLOWED_UNAUTHORIZED_PATHS: [&str; 3] = [
    "/upvpn.controller.ControllerService/AccountSignIn",
    "/upvpn.controller.ControllerService/SsoSignIn",
    "/upvpn.controller.ControllerService/IsAuthenticated",
];

#[derive(Debug, Clone)]
pub struct ControllerAuthMiddleware<S, P: Auth> {
    auth: P,
    peers: Peers,
    inner: S,
}

impl<S, P: Auth> Layer<S> for ControllerAuthLayer<P> {
    type Service = ControllerAuthMiddleware<S, P>;
    fn layer(&self, inner: S) -> Self::Service {
        ControllerAuthMiddleware {
            auth: self.auth.clone(),
            peers: self.peers,
            inner,
        }
    }
}

impl<S, P> Service<hyper::Request<Body>> for ControllerAuthMiddleware<S, P>
where
    S: Service<hyper::Request<Body>, Response = hyper::Response<BoxBody>> + Clone + Send + 'static,
    S::Future: Send + 'static,
    P: Auth + 'static,
{
    type Response = S::Response;
    type Error = S::Error;
    type Future = futures::future::BoxFuture<'static, Result<Self::Response, Self::Error>>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.inner.poll_ready(cx)
    }

    fn call(&mut self, req: hyper::Request<Body>) -> Self::Future {
        // This is necessary because tonic internally uses `tower::buffer::Buffer`.
        // See https://github.com/tower-rs/tower/issues/547#issuecomment-767629149
        // for details on why this is necessary
        let clone = self.inner.clone();
        let mut inner = std::mem::replace(&mut self.inner, clone);

        let auth = self.auth.clone();
        let peer_allowed = self.peers.allows(&req);
        Box::pin(async move {
            if !peer_allowed {
                return Ok(
                    tonic::Status::permission_denied("this user may not use upvpn").to_http(),
                );
            }

            if ALLOWED_UNAUTHORIZED_PATHS.contains(&req.uri().path())
                || auth.is_authenticated().await
            {
                return inner.call(req).await;
            }

            Ok(tonic::Status::unauthenticated("please sign in first").to_http())
        })
    }
}
