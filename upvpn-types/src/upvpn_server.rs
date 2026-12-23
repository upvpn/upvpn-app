use std::{
    fmt::Display,
    net::{Ipv4Addr, Ipv6Addr, SocketAddr},
};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Types of the server's REST API for vpn sessions: JSON with camelCase keys.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSession {
    pub request_id: Uuid,
    pub device_unique_id: Uuid,
    pub location_code: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EndSession {
    pub request_id: Uuid,
    pub device_unique_id: Uuid,
    /// The nil uuid when the server never gave one: left out of the request, and the
    /// session is then ended by its request id.
    #[serde(skip_serializing_if = "Uuid::is_nil")]
    pub vpn_session_uuid: Uuid,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientConnected {
    pub request_id: Uuid,
    pub device_unique_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Accepted {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerCreated {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Failed {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerRunning {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

// Debug is written by hand below: the preshared key is a secret and is never printed
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerReady {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
    pub public_key: String,
    pub ipv4_endpoint: SocketAddr,
    pub private_ipv4: Ipv4Addr,
    /// WireGuard's preshared key of the session, base64: configured for the peer. A session
    /// started with the v2 new session API has one.
    #[serde(default)]
    pub preshared_key: Option<String>,
    /// IPv6 of the session, in addition to the IPv4 above. Absent when the session has none:
    /// its server has no public IPv6 address.
    ///
    /// One that cannot be read is taken as absent: the session is then IPv4 only, as every
    /// session was, in place of failing.
    #[serde(default, deserialize_with = "ipv6_or_none")]
    pub ipv6: Option<ServerReadyIpv6>,
}

fn ipv6_or_none<'de, D>(deserializer: D) -> Result<Option<ServerReadyIpv6>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Ipv6OrNot {
        Ipv6(ServerReadyIpv6),
        Not(serde::de::IgnoredAny),
    }

    Ok(match Option::<Ipv6OrNot>::deserialize(deserializer)? {
        Some(Ipv6OrNot::Ipv6(ipv6)) => Some(ipv6),
        Some(Ipv6OrNot::Not(_)) | None => None,
    })
}

/// What is needed for IPv6 inside the tunnel (the two addresses) and to reach the server
/// over IPv6 instead of IPv4 (the endpoint)
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerReadyIpv6 {
    /// The server's WireGuard endpoint over IPv6: the same port as `ipv4_endpoint`
    pub endpoint: SocketAddr,
    /// The device's IPv6 address inside the tunnel, for its interface next to its IPv4 one
    pub device_address: Ipv6Addr,
    /// The server's IPv6 address inside the tunnel, as `private_ipv4` is its IPv4 one
    pub server_address: Ipv6Addr,
}

impl std::fmt::Debug for ServerReady {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ServerReady")
            .field("request_id", &self.request_id)
            .field("vpn_session_uuid", &self.vpn_session_uuid)
            .field("public_key", &self.public_key)
            .field("ipv4_endpoint", &self.ipv4_endpoint)
            .field("private_ipv4", &self.private_ipv4)
            .field(
                "preshared_key",
                &if self.preshared_key.is_some() {
                    "set"
                } else {
                    "none"
                },
            )
            .field("ipv6", &self.ipv6)
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ended {
    pub request_id: Uuid,
    pub vpn_session_uuid: Uuid,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnSessionStatusRequest {
    pub request_id: Uuid,
    pub device_unique_id: Uuid,
    pub vpn_session_uuid: Uuid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "content", rename_all = "camelCase")]
pub enum VpnSessionStatus {
    Accepted(Accepted),
    Failed(Failed),
    ServerCreated(ServerCreated),
    ServerRunning(ServerRunning),
    ServerReady(ServerReady),
    ClientConnected(ClientConnected),
    Ended(Ended),
}

#[derive(Clone, Serialize)]
pub struct UserCredentials {
    pub email: String,
    pub password: String,
}

// the password is never printed
impl std::fmt::Debug for UserCredentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("UserCredentials")
            .field("email", &self.email)
            .finish_non_exhaustive()
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum DeviceType {
    Linux,
    MacOS,
    Windows,
    IOS,
    Android,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct DeviceAddresses {
    pub ipv4_address: Ipv4Addr,
}

impl Display for DeviceAddresses {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "DeviceAddresses(ipv4_address = {})", self.ipv4_address)
    }
}

impl Display for VpnSessionStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "VpnSessionStatus: {}",
            match self {
                VpnSessionStatus::Accepted(accepted) => format!("{accepted}"),
                VpnSessionStatus::Failed(failed) => format!("{failed}"),
                VpnSessionStatus::ServerCreated(server_created) => format!("{server_created}"),
                VpnSessionStatus::ServerRunning(server_running) => format!("{server_running}"),
                VpnSessionStatus::ServerReady(server_ready) => format!("{server_ready}"),
                VpnSessionStatus::ClientConnected(client_connected) =>
                    format!("{client_connected}"),
                VpnSessionStatus::Ended(ended) => format!("{ended}"),
            }
        )
    }
}

impl Display for VpnSessionStatusRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "VpnSessionStatusRequest request_id: {}, device_unique_id: {}, vpn_session_uuid: {}",
            self.request_id, self.device_unique_id, self.vpn_session_uuid
        )
    }
}

impl Display for Accepted {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Accepted request_id: {}, vpn_session_uuid: {}",
            self.request_id, self.vpn_session_uuid
        )
    }
}

impl Display for Failed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Failed request_id: {} vpn_session_uuid: {}",
            self.request_id, self.vpn_session_uuid
        )
    }
}

impl Display for ServerCreated {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "ServerCreated request_id: {}, vpn_session_uuid: {}",
            self.request_id, self.vpn_session_uuid
        )
    }
}

impl Display for ServerRunning {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "ServerRunning request_id: {}, vpn_session_uuid: {}",
            self.request_id, self.vpn_session_uuid
        )
    }
}

impl Display for ServerReady {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "ServerReady request_id: {}, vpn_session_uuid: {}, ipv4_endpoint: {}, private_ipv4: {}, public_key: {}",
            self.request_id,
            self.vpn_session_uuid,
            self.ipv4_endpoint,
            self.private_ipv4,
            self.public_key
        )
    }
}

impl Display for Ended {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Ended request_id: {}, vpn_session_uuid: {}, reason: {}",
            self.request_id, self.vpn_session_uuid, self.reason
        )
    }
}

impl Display for ClientConnected {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "ClientConnected request_id: {}, device_unique_id: {}, vpn_session_uuid: {}",
            self.request_id, self.device_unique_id, self.vpn_session_uuid
        )
    }
}

impl Display for EndSession {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "EndSession: request_id: {}, vpn_session_uuid: {}, device_unique_id: {}, reason: {} ",
            self.request_id, self.vpn_session_uuid, self.device_unique_id, self.reason
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const REQUEST_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    const SESSION_ID: &str = "550e8400-e29b-41d4-a716-446655440000";

    #[test]
    fn vpn_session_status_decodes_as_the_api_sends_it() {
        let json = format!(
            r#"{{"type":"serverReady","content":{{"requestId":"{REQUEST_ID}","vpnSessionUuid":"{SESSION_ID}",
            "publicKey":"pk","ipv4Endpoint":"203.0.113.7:51820","privateIpv4":"10.0.0.1",
            "presharedKey":"c2VjcmV0","somethingNew":1}}}}"#
        );
        let VpnSessionStatus::ServerReady(ready) = serde_json::from_str(&json).unwrap() else {
            panic!("not server ready");
        };
        assert_eq!(ready.ipv4_endpoint.port(), 51820);
        assert_eq!(ready.preshared_key.as_deref(), Some("c2VjcmV0"));
        // a secret: not in what gets logged
        assert!(!format!("{ready:?}").contains("c2VjcmV0"));
        assert!(!format!("{ready}").contains("c2VjcmV0"));

        let json = format!(
            r#"{{"type":"accepted","content":{{"requestId":"{REQUEST_ID}","vpnSessionUuid":"{SESSION_ID}"}}}}"#
        );
        assert!(matches!(
            serde_json::from_str(&json).unwrap(),
            VpnSessionStatus::Accepted(_)
        ));
    }

    fn server_ready(ipv6: &str) -> ServerReady {
        let json = format!(
            r#"{{"type":"serverReady","content":{{"requestId":"{REQUEST_ID}","vpnSessionUuid":"{SESSION_ID}",
            "publicKey":"pk","ipv4Endpoint":"203.0.113.7:45678","privateIpv4":"100.88.0.1"{ipv6}}}}}"#
        );
        let VpnSessionStatus::ServerReady(ready) = serde_json::from_str(&json).unwrap() else {
            panic!("not server ready");
        };
        ready
    }

    #[test]
    fn server_ready_has_ipv6_when_the_api_sends_all_of_it() {
        let ready = server_ready(
            r#","ipv6":{"endpoint":"[2a01:4f8:c17:1234::1]:45678",
            "deviceAddress":"fd62:1f24:2ea5:1::6450:102","serverAddress":"fd62:1f24:2ea5:2::6458:1"}"#,
        );
        let ipv6 = ready.ipv6.expect("ipv6");
        assert!(ipv6.endpoint.is_ipv6());
        assert_eq!(ipv6.endpoint.port(), 45678);
        assert_eq!(ipv6.device_address.to_string(), "fd62:1f24:2ea5:1::6450:102");

        // none, null, or one that cannot be read: a session with IPv4 only, not a failure
        assert_eq!(server_ready("").ipv6, None);
        assert_eq!(server_ready(r#","ipv6":null"#).ipv6, None);
        assert_eq!(
            server_ready(r#","ipv6":{"endpoint":"[2a01:4f8::1]:45678"}"#).ipv6,
            None
        );
        assert_eq!(
            server_ready(
                r#","ipv6":{"endpoint":"not an endpoint","deviceAddress":"fd62::1","serverAddress":"fd62::2"}"#
            )
            .ipv6,
            None
        );
    }

    #[test]
    fn end_session_leaves_out_a_session_uuid_it_does_not_have() {
        let mut end_session = EndSession {
            request_id: Uuid::parse_str(REQUEST_ID).unwrap(),
            device_unique_id: Uuid::parse_str(SESSION_ID).unwrap(),
            vpn_session_uuid: Uuid::nil(),
            reason: "client requested".into(),
        };
        let json = serde_json::to_string(&end_session).unwrap();
        assert!(!json.contains("vpnSessionUuid"));
        assert!(json.contains(r#""deviceUniqueId""#));

        end_session.vpn_session_uuid = Uuid::parse_str(SESSION_ID).unwrap();
        assert!(serde_json::to_string(&end_session)
            .unwrap()
            .contains(r#""vpnSessionUuid""#));
    }
}
