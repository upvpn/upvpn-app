use talpid_core::tunnel_state_machine::TunnelParametersGenerator;
use talpid_types::net::{
    wireguard::{
        ConnectionConfig, PeerConfig, PublicKey, TunnelConfig, TunnelOptions, TunnelParameters,
    },
    GenericTunnelOptions, IpAvailability, IpVersion,
};
use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use upvpn_entity::device::Entity as Device;
use upvpn_entity::vpn_session::Entity as VpnSession;
use upvpn_migration::sea_orm::{ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter};
use upvpn_types::{device::DeviceDetails, settings::EndpointIpVersion};

use crate::db::Db;

pub struct ParameterGenerator {
    db: Db,
}

impl ParameterGenerator {
    pub fn new(db: Db) -> Self {
        Self { db }
    }
}

/// The resolver of a session, and the same one over IPv6 for a session that has IPv6. Both
/// are outside what the server keeps a tunnel from reaching.
pub const DNS_IPV4: IpAddr = IpAddr::V4(std::net::Ipv4Addr::new(1, 1, 1, 1));
pub const DNS_IPV6: IpAddr =
    IpAddr::V6(Ipv6Addr::new(0x2606, 0x4700, 0x4700, 0, 0, 0, 0, 0x1111));

/// IPv6 of a session, as the tunnel uses it
#[derive(Debug, Clone, PartialEq)]
pub struct SessionIpv6 {
    /// The server's WireGuard endpoint over IPv6
    pub endpoint: SocketAddr,
    /// The device's address inside the tunnel
    pub device_address: Ipv6Addr,
    /// The server's address inside the tunnel: the gateway
    pub server_address: Ipv6Addr,
}

impl SessionIpv6 {
    /// None for a session that has no IPv6 (its server has none), one whose IPv6 cannot be
    /// read, and on a device where IPv6 is turned off: the session is then IPv4 only, as
    /// every session was.
    pub fn of(vpn_session: &upvpn_entity::vpn_session::Model) -> Option<Self> {
        Self::parse(vpn_session).filter(|_| is_ipv6_enabled_in_os())
    }

    fn parse(vpn_session: &upvpn_entity::vpn_session::Model) -> Option<Self> {
        let endpoint: SocketAddr = vpn_session.server_ipv6_endpoint.as_ref()?.parse().ok()?;
        if !endpoint.is_ipv6() {
            return None;
        }
        Some(Self {
            endpoint,
            device_address: vpn_session.device_ipv6_address.as_ref()?.parse().ok()?,
            server_address: vpn_session.server_private_ipv6.as_ref()?.parse().ok()?,
        })
    }
}

/// Whether the operating system has IPv6: a tunnel with IPv6 fails to start where it has
/// been turned off. The same checks as talpid's before it starts a tunnel.
fn is_ipv6_enabled_in_os() -> bool {
    #[cfg(target_os = "linux")]
    {
        std::fs::read_to_string("/proc/sys/net/ipv6/conf/all/disable_ipv6")
            .map(|disable_ipv6| disable_ipv6.trim() == "0")
            .unwrap_or(false)
    }
    #[cfg(target_os = "windows")]
    {
        const IPV6_DISABLED_ON_TUNNELS_MASK: u32 = 0x01;
        windows_registry::LOCAL_MACHINE
            .open(r"SYSTEM\CurrentControlSet\Services\Tcpip6\Parameters")
            .and_then(|ipv6_config| ipv6_config.get_u32("DisabledComponents"))
            .map(|disabled: u32| (disabled & IPV6_DISABLED_ON_TUNNELS_MASK) == 0)
            .unwrap_or(true)
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        true
    }
}

/// The resolvers of the tunnel for the session in progress: the IPv6 one only for a session
/// whose tunnel has IPv6, where it can be reached.
pub async fn dns_addresses(db: &DatabaseConnection) -> Vec<IpAddr> {
    let vpn_session = VpnSession::find()
        .filter(upvpn_entity::vpn_session::Column::MarkForDeletion.eq(false))
        .one(db)
        .await
        .ok()
        .flatten();

    match vpn_session.as_ref().and_then(SessionIpv6::of) {
        Some(_) => vec![DNS_IPV4, DNS_IPV6],
        None => vec![DNS_IPV4],
    }
}

async fn generate_parameter(db: DatabaseConnection) -> Result<TunnelParameters, String> {
    // The session in progress: a record marked for deletion is of an earlier session, kept
    // until the server has ended it, and has the server and the keys of that one or none.
    let vpn_session = VpnSession::find()
        .filter(upvpn_entity::vpn_session::Column::MarkForDeletion.eq(false))
        .one(&db)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("no vpn session found during parameter generation")?;

    let device = Device::find()
        .one(&db)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("no device found during parameter generation")?;

    let device_details = DeviceDetails::try_from(device)?;

    let ipv6 = SessionIpv6::of(&vpn_session);

    let mut addresses = vec![IpAddr::V4(
        device_details
            .wireguard_meta
            .device_addresses
            .ok_or("no device addresses found in wireguard metadata")?
            .ipv4_address,
    )];
    // all of the IPv4 internet, and of the IPv6 one for a session that has an IPv6 address
    let mut allowed_ips = vec!["0.0.0.0/0".parse().expect("valid network")];
    if let Some(ipv6) = &ipv6 {
        addresses.push(IpAddr::V6(ipv6.device_address));
        allowed_ips.push("::/0".parse().expect("valid network"));
    }

    let ipv4_endpoint: SocketAddr = vpn_session
        .server_ipv4_endpoint
        .ok_or("no server ipv4 endpoint found in vpn session model")?
        .parse()
        .map_err(|e| format!("failed to parse server ipv4 endpoint in vpn session model: {e:?}"))?;

    // What the server is reached over: as asked when the session was requested. A session
    // that has no IPv6 is reached over IPv4 whatever was asked.
    let over_ipv6 =
        vpn_session.endpoint_ip_version.as_deref() == Some(EndpointIpVersion::Ipv6.as_str());
    let endpoint = match &ipv6 {
        Some(ipv6) if over_ipv6 => ipv6.endpoint,
        _ => {
            if over_ipv6 {
                tracing::info!("session has no IPv6, its server is reached over IPv4");
            }
            ipv4_endpoint
        }
    };

    Ok(TunnelParameters {
        connection: ConnectionConfig {
            tunnel: TunnelConfig {
                private_key: device_details.wireguard_meta.private_key,
                addresses,
            },
            peer: PeerConfig {
                public_key: PublicKey::from_base64(
                    &vpn_session
                        .server_public_key
                        .ok_or("no server public key found in vpn session model")?,
                )
                .map_err(|e| format!("failed to convert public key from base64: {e:?}"))?,
                allowed_ips,
                endpoint,
                // the session's preshared key, mixed into the handshake on top of the
                // key exchange; a session without one connects as before
                psk: vpn_session
                    .server_preshared_key
                    .map(|key| preshared_key_from_base64(&key))
                    .transpose()?,
                constant_packet_size: false,
            },
            exit_peer: None,
            ipv4_gateway: vpn_session
                .server_private_ipv4
                .ok_or("no server private ipv4 found in vpn session model")?
                .parse()
                .map_err(|e| format!("failed to parse server ipv4 in vpn session model: {e:?}"))?,
            ipv6_gateway: ipv6.as_ref().map(|ipv6| ipv6.server_address),
            // those of the allowed ips of the peer: all traffic
            routes: None,
            #[cfg(target_os = "linux")]
            fwmark: Some(upvpn_types::TUNNEL_FWMARK),
        },
        options: TunnelOptions {
            mtu: None,
            quantum_resistant: false,
            daita: false,
            // WireGuard of the kernel on Linux and WireGuardNT on Windows, where there is
            // one; macOS has only the userspace implementation
            userspace: false,
        },
        // Only for a session whose device has an IPv6 address in the tunnel. With IPv6 enabled
        // a default IPv6 route is added to the tunnel interface, which macOS refuses for an
        // interface that has no IPv6 address, and the tunnel never comes up. For a session
        // without, IPv6 is blocked by the firewall while the tunnel is up instead.
        generic_options: GenericTunnelOptions {
            enable_ipv6: ipv6.is_some(),
        },
        obfuscation: None,
    })
}

impl TunnelParametersGenerator for ParameterGenerator {
    fn generate(
        &mut self,
        _retry_attempt: u32,
        ip_availability: IpAvailability,
    ) -> std::pin::Pin<
        Box<
            dyn futures::Future<
                Output = Result<TunnelParameters, talpid_types::tunnel::ParameterGenerationError>,
            >,
        >,
    > {
        let db = self.db.connection();
        Box::pin(async move {
            let parameters = generate_parameter(db).await;

            match parameters {
                // The server is to be reached over IPv6 and the network has none: the
                // tunnel would go on connecting without end. An error the user is told of
                // instead, with which the session is ended.
                Ok(parameters)
                    if parameters.connection.peer.endpoint.is_ipv6()
                        && ip_availability == IpAvailability::Ipv4 =>
                {
                    tracing::error!("TunnelParameterGenerator: the network has no IPv6");
                    Err(
                        talpid_types::tunnel::ParameterGenerationError::IpVersionUnavailable {
                            family: IpVersion::V6,
                        },
                    )
                }
                Ok(parameters) => Ok(parameters),
                Err(e) => {
                    tracing::error!("TunnelParameterGenerator: {e}");
                    // return placeholder error
                    Err(talpid_types::tunnel::ParameterGenerationError::NoMatchingRelay)
                }
            }
        })
    }
}

/// A WireGuard preshared key from the base64 the server gives it in: 32 bytes
fn preshared_key_from_base64(
    key: &str,
) -> Result<talpid_types::net::wireguard::PresharedKey, String> {
    use base64::Engine as _;
    let bytes: [u8; 32] = base64::engine::general_purpose::STANDARD
        .decode(key)
        .map_err(|e| format!("failed to decode preshared key from base64: {e}"))?
        .try_into()
        .map_err(|_| "preshared key is not 32 bytes".to_string())?;
    Ok(talpid_types::net::wireguard::PresharedKey::from(Box::new(
        bytes,
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session(
        endpoint: Option<&str>,
        device: Option<&str>,
        server: Option<&str>,
    ) -> upvpn_entity::vpn_session::Model {
        upvpn_entity::vpn_session::Model {
            request_id: "r".into(),
            location_code: "c".into(),
            location_city: "c".into(),
            location_city_code: "c".into(),
            location_country: "c".into(),
            location_country_code: "c".into(),
            location_state: None,
            location_state_code: None,
            server_status: None,
            session_uuid: None,
            server_ipv4_endpoint: Some("203.0.113.7:45678".into()),
            server_private_ipv4: Some("100.88.0.1".into()),
            server_public_key: None,
            server_preshared_key: None,
            server_ipv6_endpoint: endpoint.map(Into::into),
            device_ipv6_address: device.map(Into::into),
            server_private_ipv6: server.map(Into::into),
            endpoint_ip_version: None,
            requested_at: "".into(),
            mark_for_deletion: false,
        }
    }

    #[test]
    fn a_session_has_ipv6_only_with_all_of_it() {
        let endpoint = "[2a01:4f8:c17:1234::1]:45678";
        let device = "fd62:1f24:2ea5:1::6450:102";
        let server = "fd62:1f24:2ea5:2::6458:1";

        let ipv6 = SessionIpv6::parse(&session(Some(endpoint), Some(device), Some(server)))
            .expect("a session with IPv6");
        assert_eq!(ipv6.endpoint, endpoint.parse().unwrap());
        assert_eq!(ipv6.device_address, device.parse::<Ipv6Addr>().unwrap());
        assert_eq!(ipv6.server_address, server.parse::<Ipv6Addr>().unwrap());

        assert_eq!(SessionIpv6::parse(&session(None, None, None)), None);
        assert_eq!(
            SessionIpv6::parse(&session(Some(endpoint), None, Some(server))),
            None
        );
        // an IPv4 endpoint is not one to reach the server over IPv6
        assert_eq!(
            SessionIpv6::parse(&session(Some("203.0.113.7:45678"), Some(device), Some(server))),
            None
        );
        assert_eq!(
            SessionIpv6::parse(&session(Some(endpoint), Some("not an address"), Some(server))),
            None
        );
    }

    #[test]
    fn a_preshared_key_is_32_bytes_of_base64() {
        let key = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
        assert_eq!(
            preshared_key_from_base64(key).unwrap().as_bytes(),
            b"0123456789abcdef0123456789abcdef"
        );
        assert!(preshared_key_from_base64("not base64").is_err());
        assert!(preshared_key_from_base64("c2hvcnQ=").is_err());
    }
}
