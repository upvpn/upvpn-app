use tokio::sync::{mpsc, oneshot};
use upvpn_controller::auth::Auth;
use upvpn_migration::sea_orm::DatabaseConnection;
use upvpn_server::{ServerApi, ServerApiNoAuth};
use upvpn_types::account::AccountInfo;
use upvpn_types::rest::{AddDeviceRequest, AddDeviceResponse, SsoAddDeviceRequest, SsoCredentials};
use upvpn_types::upvpn_server::UserCredentials;

use crate::{account_storage::AccountStorage, token_storage::TokenStorage, AckTx, ResponseTx};

use super::{storage::DeviceStorage, DeviceError};

#[derive(Debug, Clone)]
pub struct DeviceHandler {
    tx: mpsc::UnboundedSender<DeviceCommand>,
}

impl DeviceHandler {
    pub async fn start(db: DatabaseConnection) -> Result<Self, DeviceError> {
        let (sender, receiver) = mpsc::unbounded_channel();

        let mut device_service = DeviceService::new(db, receiver).await?;

        tokio::spawn(async move { device_service.run().await });

        Ok(Self { tx: sender })
    }

    pub async fn sign_in(&self, user_creds: UserCredentials) -> Result<(), DeviceError> {
        self.send_command(move |tx| DeviceCommand::SignIn(tx, user_creds))
            .await
    }

    pub async fn sso_sign_in(&self, provider: String, id_token: String) -> Result<(), DeviceError> {
        self.send_command(move |tx| DeviceCommand::SsoSignIn(tx, provider, id_token))
            .await
    }

    pub async fn sign_out(&self) -> Result<(), DeviceError> {
        self.send_command(move |tx| DeviceCommand::SignOut(tx))
            .await
    }

    pub async fn account_info(&self) -> Result<AccountInfo, DeviceError> {
        self.send_command(move |tx| DeviceCommand::AccountInfo(tx))
            .await
    }

    pub async fn shutdown(&self) -> Result<(), DeviceError> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(DeviceCommand::Shutdown(tx))
            .map_err(|_| DeviceError::DeviceServiceUnavailable)?;
        rx.await
            .map_err(|_| DeviceError::DeviceServiceUnavailable)?;
        Ok(())
    }

    pub async fn send_command<T>(
        &self,
        make_cmd: impl FnOnce(oneshot::Sender<Result<T, DeviceError>>) -> DeviceCommand,
    ) -> Result<T, DeviceError> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(make_cmd(tx))
            .map_err(|_| DeviceError::DeviceServiceUnavailable)?;
        rx.await
            .map_err(|_| DeviceError::DeviceServiceUnavailable)?
    }
}

#[async_trait::async_trait]
impl Auth for DeviceHandler {
    async fn is_authenticated(&self) -> bool {
        let response = self
            .send_command(|tx| DeviceCommand::IsAuthenticated(tx))
            .await
            .map_err(|e| tracing::error!("failed to check if device is authenticated: {e}"))
            .ok();

        response.is_some() && response.unwrap()
    }
}

pub enum DeviceCommand {
    SignIn(ResponseTx<(), DeviceError>, UserCredentials),
    SsoSignIn(ResponseTx<(), DeviceError>, String, String),
    SignOut(ResponseTx<(), DeviceError>),
    BearerToken(ResponseTx<Option<String>, DeviceError>),
    AccountInfo(ResponseTx<AccountInfo, DeviceError>),
    IsAuthenticated(ResponseTx<bool, DeviceError>),
    Shutdown(AckTx),
}

pub struct DeviceService {
    token: Option<String>,
    email: Option<String>,
    rx: mpsc::UnboundedReceiver<DeviceCommand>,
    device_storage: DeviceStorage,
    token_storage: TokenStorage,
    account_storage: AccountStorage,
}

impl DeviceService {
    pub async fn new(
        db: DatabaseConnection,
        rx: mpsc::UnboundedReceiver<DeviceCommand>,
    ) -> Result<Self, DeviceError> {
        let device_storage = DeviceStorage::new(db.clone());
        let token_storage = TokenStorage::new(db.clone());
        let account_storage = AccountStorage::new(db);
        let token = token_storage.get_token().await?;
        let email = account_storage.get_email().await?;
        Ok(Self {
            token,
            email,
            rx,
            device_storage,
            token_storage,
            account_storage,
        })
    }

    pub async fn run(&mut self) {
        let mut shutdown_tx = None;
        while let Some(msg) = self.rx.recv().await {
            if let DeviceCommand::Shutdown(tx) = msg {
                shutdown_tx = Some(tx);
                break;
            }
            self.handle_message(msg).await;
        }

        tracing::info!("Device service shutting down");
        if shutdown_tx.is_some() {
            let _ = shutdown_tx.unwrap().send(());
        }
    }

    async fn handle_message(&mut self, msg: DeviceCommand) {
        match msg {
            DeviceCommand::SignIn(tx, user_creds) => self.handle_sign_in(tx, user_creds).await,
            DeviceCommand::SsoSignIn(tx, provider, id_token) => {
                self.handle_sso_sign_in(tx, provider, id_token).await
            }
            DeviceCommand::SignOut(tx) => self.handle_sign_out(tx).await,
            DeviceCommand::BearerToken(tx) => self.handle_bearer_token(tx).await,
            DeviceCommand::AccountInfo(tx) => self.handle_account_info(tx).await,
            DeviceCommand::IsAuthenticated(tx) => self.handle_is_authenticated(tx).await,
            DeviceCommand::Shutdown(_) => {}
        }
    }

    /// What both ways of signing in end with: the device token and the address of the
    /// device in the VPN are saved, with the email of the account when it is known.
    async fn signed_in(
        &mut self,
        device_unique_id: uuid::Uuid,
        response: AddDeviceResponse,
        email: Option<String>,
    ) -> Result<(), DeviceError> {
        // save token
        self.token_storage
            .save_token(response.token.clone())
            .await?;

        // save account email
        if let Some(email) = email {
            self.account_storage.save_email(email.clone()).await?;
            self.email = Some(email);
        }

        // update device ip addresses
        let device_details = self
            .device_storage
            .update_ipv4_address(device_unique_id, response.device_addresses.ipv4_address)
            .await?;

        tracing::info!("Successfully signed in {device_details}");

        // keep this new token in memory
        self.token = Some(response.token);

        Ok(())
    }

    async fn handle_sign_in_inner(
        &mut self,
        user_creds: UserCredentials,
    ) -> Result<(), DeviceError> {
        self.device_storage
            .init()
            .await
            .map_err(DeviceError::InitError)?;
        let device_details = self.device_storage.get_device().await?.unwrap();
        let device_unique_id = device_details.unique_id;

        let email = user_creds.email.clone();

        let request = AddDeviceRequest {
            user_creds,
            device_info: device_details.into(),
        };

        let response = ServerApiNoAuth::new().add_device(&request).await?;

        self.signed_in(device_unique_id, response, Some(email))
            .await
    }

    async fn handle_sign_in(
        &mut self,
        tx: ResponseTx<(), DeviceError>,
        user_creds: UserCredentials,
    ) {
        Self::oneshot_send(
            tx,
            self.handle_sign_in_inner(user_creds).await,
            "handle_sign_in",
        );
    }

    // id_token is verified by the server; locally only the email claim is
    // read from its payload to know which account signed in
    fn email_from_id_token(id_token: &str) -> Option<String> {
        use base64::Engine;
        let payload = id_token.split('.').nth(1)?;
        let decoded = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(payload)
            .ok()?;
        let claims: serde_json::Value = serde_json::from_slice(&decoded).ok()?;
        claims
            .get("email")
            .and_then(|email| email.as_str())
            .map(|email| email.to_string())
    }

    async fn handle_sso_sign_in_inner(
        &mut self,
        provider: String,
        id_token: String,
    ) -> Result<(), DeviceError> {
        self.device_storage
            .init()
            .await
            .map_err(DeviceError::InitError)?;
        let device_details = self.device_storage.get_device().await?.unwrap();
        let device_unique_id = device_details.unique_id;

        let email = Self::email_from_id_token(&id_token);

        let request = SsoAddDeviceRequest {
            sso_credentials: SsoCredentials { provider, id_token },
            device_info: device_details.into(),
        };

        let response = ServerApiNoAuth::new().sso_add_device(&request).await?;

        self.signed_in(device_unique_id, response, email).await
    }

    async fn handle_sso_sign_in(
        &mut self,
        tx: ResponseTx<(), DeviceError>,
        provider: String,
        id_token: String,
    ) {
        Self::oneshot_send(
            tx,
            self.handle_sso_sign_in_inner(provider, id_token).await,
            "handle_sso_sign_in",
        );
    }

    async fn handle_sign_out_inner(&mut self) -> Result<(), DeviceError> {
        // make API call to invalidate token
        let result = ServerApi::new(self.token_storage.clone()).sign_out().await;

        // a token the server refuses is as good as signed out: any other error is handled
        if let Err(err) = result {
            if !err.is_unauthenticated() {
                return Err(DeviceError::Api(err));
            }
        }

        // reinitialize device
        self.device_storage.reinitialize("sign out").await?;
        // remove from DB and memory
        self.token_storage.remove_all().await?;
        self.token = None;
        self.account_storage.remove_all().await?;
        self.email = None;

        Ok(())
    }

    async fn handle_sign_out(&mut self, tx: ResponseTx<(), DeviceError>) {
        Self::oneshot_send(tx, self.handle_sign_out_inner().await, "handle_sign_out");
    }

    async fn handle_bearer_token(&self, tx: ResponseTx<Option<String>, DeviceError>) {
        let token = self.token.clone();
        tokio::spawn(async move {
            Self::oneshot_send(tx, Ok(token), "handle_bearer_token");
        });
    }

    async fn handle_account_info(&self, tx: ResponseTx<AccountInfo, DeviceError>) {
        let account_info = AccountInfo {
            email: self.email.clone(),
            token: self.token.clone(),
        };
        tokio::spawn(async move {
            Self::oneshot_send(tx, Ok(account_info), "handle_account_info");
        });
    }

    async fn handle_is_authenticated(&self, tx: ResponseTx<bool, DeviceError>) {
        let token = self.token.clone();
        tokio::spawn(async move {
            // If token is expired UI will get unauthenticated and it will drive the sign out and sign in again.
            Self::oneshot_send(tx, Ok(token.is_some()), "handle_is_authenticated")
        });
    }

    fn oneshot_send<T>(tx: oneshot::Sender<T>, t: T, msg: &'static str) {
        if tx.send(t).is_err() {
            tracing::warn!("Failed to respond from DeviceService {}", msg);
        }
    }
}
