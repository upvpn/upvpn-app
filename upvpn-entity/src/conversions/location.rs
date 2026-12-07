impl From<crate::vpn_session::Model> for upvpn_types::location::Location {
    fn from(value: crate::vpn_session::Model) -> Self {
        Self {
            code: value.location_code,
            country: value.location_country,
            country_code: value.location_country_code,
            city: value.location_city,
            city_code: value.location_city_code,
            state: value.location_state,
            state_code: value.location_state_code,
            estimate: None,
            // not stored: known again once the locations are listed
            price: None,
            is_default: false,
        }
    }
}

impl From<crate::recent_locations::Model> for upvpn_types::location::Location {
    fn from(value: crate::recent_locations::Model) -> Self {
        Self {
            code: value.code,
            country: value.country,
            country_code: value.country_code,
            city: value.city,
            city_code: value.city_code,
            state: value.state,
            state_code: value.state_code,
            estimate: None,
            // not stored: known again once the locations are listed
            price: None,
            is_default: false,
        }
    }
}
