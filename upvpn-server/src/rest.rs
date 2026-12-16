use std::{fmt, sync::Arc, sync::OnceLock, time::Duration};

use serde::{de::DeserializeOwned, Serialize};
use upvpn_types::{
    location::Location,
    rest::*,
    upvpn_server::{
        Accepted, EndSession, Ended, NewSession, VpnSessionStatus, VpnSessionStatusRequest,
    },
};

use crate::endpoint::ApiResolver;

/// Of a request as a whole. Starting a session is the slow one: the server answers once
/// the session is accepted.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
/// Of the requests made over and over, where the next one is better than a late answer
const POLL_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Debug)]
pub enum RestError {
    /// No answer from the server that could be understood: it could not be reached, the
    /// request timed out or was cut, or what came back was not the API's
    Http(reqwest::Error),
    /// The server's answer
    Api {
        status: u16,
        error: ApiErrorResponse,
    },
}

impl RestError {
    /// Whether no answer came from the server: the server may or may not have handled the
    /// request. Any other error is the server's answer.
    pub fn is_unanswered(&self) -> bool {
        match self {
            RestError::Http(_) => true,
            // the answer of something in front of the server, or of a server that failed
            RestError::Api { status, .. } => matches!(status, 408 | 429 | 500..=599),
        }
    }

    /// Whether the device token was refused: the device has to sign in again
    pub fn is_unauthenticated(&self) -> bool {
        matches!(self, RestError::Api { status: 401, .. })
    }

    pub fn status(&self) -> Option<u16> {
        match self {
            RestError::Http(_) => None,
            RestError::Api { status, .. } => Some(*status),
        }
    }
}

impl fmt::Display for RestError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RestError::Http(e) => write!(f, "HTTP error: {e}"),
            RestError::Api { status, error } => {
                write!(
                    f,
                    "API error (status {status}): {}: {}",
                    error.error_type, error.message
                )
            }
        }
    }
}

impl std::error::Error for RestError {}

impl From<reqwest::Error> for RestError {
    fn from(e: reqwest::Error) -> Self {
        RestError::Http(e)
    }
}

/// Gives the device token: the bearer token of the calls that need sign in
#[async_trait::async_trait]
pub trait TokenProvider: Clone + Send + Sync {
    async fn bearer_token(&self) -> Option<String>;
}

/// A token already at hand
#[derive(Clone)]
pub struct StaticToken(pub String);

#[async_trait::async_trait]
impl TokenProvider for StaticToken {
    async fn bearer_token(&self) -> Option<String> {
        Some(self.0.clone())
    }
}

fn base_url() -> &'static str {
    upvpn_config::config()
        .rest_api_host_port()
        .trim_end_matches('/')
}

fn build_client() -> Result<reqwest::Client, reqwest::Error> {
    reqwest::Client::builder()
        .user_agent(format!(
            "upvpn-desktop/{} ({}; {})",
            upvpn_config::config().version(),
            std::env::consts::OS,
            std::env::consts::ARCH
        ))
        // TLS 1.3 only: with rustls it comes with the post-quantum hybrid key exchange
        // (X25519MLKEM768) whenever the server has it, see Cargo.toml
        .min_tls_version(reqwest::tls::Version::TLS_1_3)
        .https_only(base_url().starts_with("https://"))
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(REQUEST_TIMEOUT)
        // A connection per request, none kept: the route to the server changes whenever
        // the tunnel goes up or down, and a request on a connection made before that hangs
        // until it times out.
        .pool_max_idle_per_host(0)
        .dns_resolver(Arc::new(ApiResolver))
        .build()
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| build_client().expect("failed to build the http client"))
}

fn url(path: &str) -> String {
    format!("{}{}", base_url(), path)
}

/// Where the app asks for its updates: fetched by the updater of the app, not by this client
pub fn desktop_update_manifest_url() -> String {
    url(DESKTOP_UPDATE_MANIFEST_PATH)
}

async fn error_of(response: reqwest::Response) -> RestError {
    let status = response.status().as_u16();
    let body = response.text().await.unwrap_or_default();
    let error = serde_json::from_str::<ApiErrorResponse>(&body).unwrap_or(ApiErrorResponse {
        error_type: "unknown".into(),
        // not the body: it may be a whole web page of something in front of the server
        message: format!("The server could not handle the request ({status})"),
    });
    RestError::Api { status, error }
}

async fn json_response<Resp: DeserializeOwned>(
    request: reqwest::RequestBuilder,
) -> Result<Resp, RestError> {
    let response = request.send().await?;
    if !response.status().is_success() {
        return Err(error_of(response).await);
    }
    Ok(response.json::<Resp>().await?)
}

/// For the calls that answer with nothing
async fn empty_response(request: reqwest::RequestBuilder) -> Result<(), RestError> {
    let response = request.send().await?;
    if !response.status().is_success() {
        return Err(error_of(response).await);
    }
    Ok(())
}

/// The API that needs no sign in
#[derive(Default)]
pub struct ServerApiNoAuth;

impl ServerApiNoAuth {
    pub fn new() -> Self {
        Self
    }

    async fn post<Req: Serialize, Resp: DeserializeOwned>(
        &self,
        path: &str,
        request: &Req,
    ) -> Result<Resp, RestError> {
        json_response(client().post(url(path)).json(request)).await
    }

    /// Adds this device to the account of the email and password: sign in
    pub async fn add_device(
        &self,
        request: &AddDeviceRequest,
    ) -> Result<AddDeviceResponse, RestError> {
        self.post("/api/v1/devices", request).await
    }

    pub async fn sso_add_device(
        &self,
        request: &SsoAddDeviceRequest,
    ) -> Result<AddDeviceResponse, RestError> {
        self.post("/api/v1/sso/devices", request).await
    }

    pub async fn exchange_token(
        &self,
        request: &ExchangeTokenRequest,
    ) -> Result<ExchangeTokenResponse, RestError> {
        self.post("/api/v1/sso/exchange-token", request).await
    }

    /// The latest released version of the desktop app
    pub async fn latest_app_version(&self) -> Result<String, RestError> {
        let version: LatestAppVersion = json_response(
            client()
                .get(url(LATEST_APP_VERSION_PATH))
                .timeout(POLL_TIMEOUT),
        )
        .await?;
        Ok(version.into_version())
    }
}

/// The API with the device token as bearer token
pub struct ServerApi<P: TokenProvider> {
    token_provider: P,
}

impl ServerApi<StaticToken> {
    pub fn with_token(token: String) -> Self {
        Self::new(StaticToken(token))
    }
}

impl<P: TokenProvider> ServerApi<P> {
    pub fn new(token_provider: P) -> Self {
        Self { token_provider }
    }

    async fn authorized(&self, request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        match self.token_provider.bearer_token().await {
            Some(token) => request.bearer_auth(token),
            None => request,
        }
    }

    async fn get<Resp: DeserializeOwned>(&self, path: &str) -> Result<Resp, RestError> {
        json_response(self.authorized(client().get(url(path))).await).await
    }

    async fn post<Req: Serialize, Resp: DeserializeOwned>(
        &self,
        path: &str,
        request: &Req,
    ) -> Result<Resp, RestError> {
        json_response(
            self.authorized(client().post(url(path)).json(request))
                .await,
        )
        .await
    }

    /// Ends every session of the device on the server and invalidates its token
    pub async fn sign_out(&self) -> Result<(), RestError> {
        empty_response(
            self.authorized(client().post(url("/api/v1/sign-out")))
                .await,
        )
        .await
    }

    pub async fn list_locations(&self) -> Result<Vec<Location>, RestError> {
        let locations: Locations = self.get("/api/v2/locations").await?;
        Ok(locations
            .locations
            .into_iter()
            .map(Location::from)
            .collect())
    }

    /// v2: the session gets a WireGuard preshared key, given with ServerReady, which the
    /// client must configure
    pub async fn new_session(&self, new_session: &NewSession) -> Result<Accepted, RestError> {
        self.post("/api/v2/new-vpn-session", new_session).await
    }

    pub async fn end_session(&self, end_session: &EndSession) -> Result<Ended, RestError> {
        self.post("/api/v1/end-vpn-session", end_session).await
    }

    pub async fn get_status(
        &self,
        request: &VpnSessionStatusRequest,
    ) -> Result<VpnSessionStatus, RestError> {
        json_response(
            self.authorized(
                client()
                    .post(url("/api/v1/vpn-session-status"))
                    .json(request)
                    .timeout(POLL_TIMEOUT),
            )
            .await,
        )
        .await
    }

    pub async fn current_user_plan(&self) -> Result<UserPlan, RestError> {
        self.get("/api/v1/plan/current").await
    }

    pub async fn checkout(&self, purchase_plan: &PurchasePlan) -> Result<CheckoutUrl, RestError> {
        let checkout_request = CheckoutRequest {
            purchase_plan: purchase_plan.clone(),
            desktop: true,
        };
        self.post("/api/v1/checkout", &checkout_request).await
    }

    pub async fn dedicated_servers(&self) -> Result<DedicatedServers, RestError> {
        self.get("/api/v1/dedicated-servers").await
    }

    pub async fn dedicated_server_catalog(&self) -> Result<Vec<DedicatedOffering>, RestError> {
        self.get("/api/v1/dedicated-servers/catalog").await
    }

    pub async fn dedicated_server_checkout(
        &self,
        offering_code: &str,
        name: Option<String>,
    ) -> Result<CheckoutUrl, RestError> {
        let checkout_request = DedicatedCheckoutRequest {
            offering_code: offering_code.to_owned(),
            name,
            desktop: true,
        };
        self.post("/api/v1/dedicated-servers/checkout", &checkout_request)
            .await
    }
}

#[cfg(test)]
mod live {
    use super::*;

    /// Talks to the API: `cargo test -p upvpn-server -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn the_api_answers_over_tls_1_3() {
        // a token nobody has: locations are public, the plan of a user is not
        let api = ServerApi::with_token("not-a-token".to_owned());

        let locations = api.list_locations().await.unwrap();
        println!("{} locations", locations.len());
        assert!(!locations.is_empty());

        let err = api.current_user_plan().await.unwrap_err();
        println!("plan without a token: {err}");
        assert!(err.is_unauthenticated(), "{err}");

        println!(
            "latest app version: {:?}",
            ServerApiNoAuth::new().latest_app_version().await
        );
    }
}
