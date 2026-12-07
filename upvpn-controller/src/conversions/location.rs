impl From<upvpn_types::location::Location> for crate::proto::Location {
    fn from(value: upvpn_types::location::Location) -> Self {
        Self {
            code: value.code,
            country: value.country,
            country_code: value.country_code,
            city: value.city,
            city_code: value.city_code,
            state: value.state,
            state_code: value.state_code,
            estimate: value.estimate,
            price: value.price.map(|price| crate::proto::Price {
                per_gb: price.per_gb,
                per_hour: price.per_hour,
                tier: crate::proto::LocationTier::from(price.tier) as i32,
            }),
            is_default: value.is_default,
        }
    }
}

impl From<upvpn_types::location::LocationTier> for crate::proto::LocationTier {
    fn from(value: upvpn_types::location::LocationTier) -> Self {
        match value {
            upvpn_types::location::LocationTier::Free => crate::proto::LocationTier::Free,
            upvpn_types::location::LocationTier::Standard => crate::proto::LocationTier::Standard,
            upvpn_types::location::LocationTier::Premium => crate::proto::LocationTier::Premium,
        }
    }
}

impl From<crate::proto::LocationTier> for upvpn_types::location::LocationTier {
    fn from(value: crate::proto::LocationTier) -> Self {
        match value {
            crate::proto::LocationTier::Free => upvpn_types::location::LocationTier::Free,
            crate::proto::LocationTier::Standard => upvpn_types::location::LocationTier::Standard,
            crate::proto::LocationTier::Premium => upvpn_types::location::LocationTier::Premium,
        }
    }
}

impl From<crate::proto::Location> for upvpn_types::location::Location {
    fn from(value: crate::proto::Location) -> Self {
        Self {
            code: value.code,
            country: value.country,
            country_code: value.country_code,
            city: value.city,
            city_code: value.city_code,
            state: value.state,
            state_code: value.state_code,
            estimate: value.estimate,
            price: value.price.map(|price| upvpn_types::location::Price {
                per_gb: price.per_gb,
                per_hour: price.per_hour,
                // a tier this version does not know is billed as standard
                tier: crate::proto::LocationTier::from_i32(price.tier)
                    .unwrap_or(crate::proto::LocationTier::Standard)
                    .into(),
            }),
            is_default: value.is_default,
        }
    }
}

impl From<Vec<upvpn_types::location::Location>> for crate::proto::Locations {
    fn from(value: Vec<upvpn_types::location::Location>) -> Self {
        Self {
            location: value
                .into_iter()
                .map(crate::proto::Location::from)
                .collect(),
        }
    }
}

impl From<crate::proto::Locations> for Vec<upvpn_types::location::Location> {
    fn from(value: crate::proto::Locations) -> Self {
        value
            .location
            .into_iter()
            .map(upvpn_types::location::Location::from)
            .collect()
    }
}
