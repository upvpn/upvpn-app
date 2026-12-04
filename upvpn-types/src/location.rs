use std::fmt::Display;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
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
}

impl Location {
    /// A dedicated server is connected to by sending its code as location code
    pub fn is_dedicated_server(&self) -> bool {
        self.code
            .starts_with(crate::rest::DEDICATED_SERVER_CODE_PREFIX)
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
