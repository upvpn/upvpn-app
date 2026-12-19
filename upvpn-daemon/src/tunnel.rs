use talpid_core::tunnel_state_machine::TunnelParametersGenerator;
use talpid_types::net::{
    wireguard::{
        ConnectionConfig, PeerConfig, PublicKey, TunnelConfig, TunnelOptions, TunnelParameters,
    },
    GenericTunnelOptions, IpAvailability,
};
use upvpn_entity::device::Entity as Device;
use upvpn_entity::vpn_session::Entity as VpnSession;
use upvpn_migration::sea_orm::{ColumnTrait, DatabaseConnection, EntityTrait, QueryFilter};
use upvpn_types::device::DeviceDetails;

use crate::db::Db;

pub struct ParameterGenerator {
    db: Db,
}

impl ParameterGenerator {
    pub fn new(db: Db) -> Self {
        Self { db }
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

    Ok(TunnelParameters {
        connection: ConnectionConfig {
            tunnel: TunnelConfig {
                private_key: device_details.wireguard_meta.private_key,
                addresses: vec![std::net::IpAddr::V4(
                    device_details
                        .wireguard_meta
                        .device_addresses
                        .ok_or("no device addresses found in wireguard metadata")?
                        .ipv4_address,
                )],
            },
            peer: PeerConfig {
                public_key: PublicKey::from_base64(
                    &vpn_session
                        .server_public_key
                        .ok_or("no server public key found in vpn session model")?,
                )
                .map_err(|e| format!("failed to convert public key from base64: {e:?}"))?,
                // all of the IPv4 internet: a session has no IPv6 address
                allowed_ips: vec!["0.0.0.0/0".parse().expect("valid network")],
                endpoint: vpn_session
                    .server_ipv4_endpoint
                    .ok_or("no server ipv4 endpoint found in vpn session model")?
                    .parse()
                    .map_err(|e| {
                        format!("failed to parse server ipv4 endpoint in vpn session model: {e:?}")
                    })?,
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
            ipv6_gateway: None,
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
        // The device has only an IPv4 address in the tunnel. With IPv6 enabled a default
        // IPv6 route is added to the tunnel interface, which macOS refuses for an interface
        // that has no IPv6 address, and the tunnel never comes up. IPv6 is blocked by the
        // firewall while the tunnel is up instead.
        generic_options: GenericTunnelOptions { enable_ipv6: false },
        obfuscation: None,
    })
}

impl TunnelParametersGenerator for ParameterGenerator {
    fn generate(
        &mut self,
        _retry_attempt: u32,
        _ip_availability: IpAvailability,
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
