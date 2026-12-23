//! Settings of the app, which the daemon keeps and its clients read and change.

use serde::{Deserialize, Serialize};

/// IP version of the connection to the VPN server (the WireGuard endpoint).
///
/// It does not change what is inside the tunnel: a session that has IPv6 carries both IPv4
/// and IPv6 whichever of the two the server is reached over.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EndpointIpVersion {
    #[default]
    Ipv4,
    Ipv6,
}

impl EndpointIpVersion {
    /// As it is stored and typed: must not change for a value there is
    pub fn as_str(&self) -> &'static str {
        match self {
            EndpointIpVersion::Ipv4 => "ipv4",
            EndpointIpVersion::Ipv6 => "ipv6",
        }
    }
}

impl std::fmt::Display for EndpointIpVersion {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            EndpointIpVersion::Ipv4 => "IPv4",
            EndpointIpVersion::Ipv6 => "IPv6",
        })
    }
}

impl std::str::FromStr for EndpointIpVersion {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.to_ascii_lowercase().as_str() {
            "ipv4" | "v4" | "4" => Ok(EndpointIpVersion::Ipv4),
            "ipv6" | "v6" | "6" => Ok(EndpointIpVersion::Ipv6),
            _ => Err(format!("unknown IP version '{s}': ipv4 or ipv6")),
        }
    }
}

/// Every setting, each with its default.
///
/// To add a setting: a field here with a default, its name in the daemon's settings storage,
/// an optional field in [`SettingsUpdate`] and in the two messages of the controller's proto.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub endpoint_ip_version: EndpointIpVersion,
}

/// A change of settings: those that are None stay as they are
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SettingsUpdate {
    pub endpoint_ip_version: Option<EndpointIpVersion>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_ip_version_is_parsed_from_what_is_stored_and_typed() {
        for version in [EndpointIpVersion::Ipv4, EndpointIpVersion::Ipv6] {
            assert_eq!(version.as_str().parse::<EndpointIpVersion>(), Ok(version));
        }
        assert_eq!("IPv6".parse::<EndpointIpVersion>(), Ok(EndpointIpVersion::Ipv6));
        assert!("ipv5".parse::<EndpointIpVersion>().is_err());
    }

    #[test]
    fn a_setting_that_is_missing_has_its_default() {
        let settings: Settings = serde_json::from_str("{}").unwrap();
        assert_eq!(settings, Settings::default());
        assert_eq!(settings.endpoint_ip_version, EndpointIpVersion::Ipv4);
    }
}
