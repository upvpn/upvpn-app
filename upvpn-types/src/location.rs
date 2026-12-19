use std::fmt::Display;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Location {
    pub code: String,
    pub country: String,
    pub country_code: String,
    pub city: String,
    pub city_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub state_code: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimate: Option<u32>,
    /// None for a location that is not from the list of locations: a dedicated server, or
    /// one restored from local storage (recent locations, the session in progress)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub price: Option<Price>,
    /// the location to start with when the user has not selected one
    #[serde(default)]
    pub is_default: bool,
}

/// Who pays for a session at a location.
///
/// - Free: never charged, subject to the free usage limits
/// - Standard: covered by a yearly plan, otherwise billed from the pay as you go balance
/// - Premium: always billed from the pay as you go balance, whatever the plan
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "lowercase")]
pub enum LocationTier {
    Free,
    Premium,
    // also what a tier added to the API later decodes as
    #[default]
    #[serde(other)]
    Standard,
}

/// The current price of a location, in cents
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Price {
    pub per_gb: u32,
    pub per_hour: u32,
    pub tier: LocationTier,
}

impl Location {
    /// A dedicated server is connected to by sending its code as location code
    pub fn is_dedicated_server(&self) -> bool {
        self.code
            .starts_with(crate::rest::DEDICATED_SERVER_CODE_PREFIX)
    }

    pub fn is_premium(&self) -> bool {
        matches!(&self.price, Some(price) if price.tier == LocationTier::Premium)
    }
}

impl Display for Location {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.state {
            Some(state) => {
                write!(f, "{}, {}, {}", self.city, state, self.country)
            }
            None => {
                write!(f, "{}, {}", self.city, self.country)
            }
        }
    }
}
