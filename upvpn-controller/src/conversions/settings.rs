use upvpn_types::settings::{EndpointIpVersion, Settings, SettingsUpdate};

impl From<EndpointIpVersion> for crate::proto::EndpointIpVersion {
    fn from(value: EndpointIpVersion) -> Self {
        match value {
            EndpointIpVersion::Ipv4 => Self::Ipv4,
            EndpointIpVersion::Ipv6 => Self::Ipv6,
        }
    }
}

impl From<crate::proto::EndpointIpVersion> for EndpointIpVersion {
    fn from(value: crate::proto::EndpointIpVersion) -> Self {
        match value {
            crate::proto::EndpointIpVersion::Ipv4 => Self::Ipv4,
            crate::proto::EndpointIpVersion::Ipv6 => Self::Ipv6,
        }
    }
}

impl From<Settings> for crate::proto::Settings {
    fn from(value: Settings) -> Self {
        Self {
            endpoint_ip_version: crate::proto::EndpointIpVersion::from(value.endpoint_ip_version)
                .into(),
        }
    }
}

impl From<crate::proto::Settings> for Settings {
    /// A value that is not known (of a newer daemon) is the default
    fn from(value: crate::proto::Settings) -> Self {
        Self {
            endpoint_ip_version: crate::proto::EndpointIpVersion::try_from(
                value.endpoint_ip_version,
            )
            .map(EndpointIpVersion::from)
            .unwrap_or_default(),
        }
    }
}

impl From<SettingsUpdate> for crate::proto::SettingsUpdate {
    fn from(value: SettingsUpdate) -> Self {
        Self {
            endpoint_ip_version: value
                .endpoint_ip_version
                .map(|version| crate::proto::EndpointIpVersion::from(version).into()),
        }
    }
}

impl TryFrom<crate::proto::SettingsUpdate> for SettingsUpdate {
    type Error = String;

    /// A value that is not known is refused: nothing is changed to something else than asked
    fn try_from(value: crate::proto::SettingsUpdate) -> Result<Self, Self::Error> {
        let endpoint_ip_version = value
            .endpoint_ip_version
            .map(|version| {
                crate::proto::EndpointIpVersion::try_from(version)
                    .map(EndpointIpVersion::from)
                    .map_err(|_| format!("unknown endpoint IP version: {version}"))
            })
            .transpose()?;

        Ok(Self {
            endpoint_ip_version,
        })
    }
}
