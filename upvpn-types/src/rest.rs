use std::net::Ipv4Addr;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    location::{Location, LocationTier, Price},
    upvpn_server::UserCredentials,
};

/// Server error response format
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ApiErrorResponse {
    pub error_type: String,
    pub message: String,
}

/// POST /api/v1/sso/exchange-token
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeTokenRequest {
    pub code: String,
    pub redirect_uri: String,
    pub code_verifier: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExchangeTokenResponse {
    pub id_token: String,
}

/// A device as sent when it is added to an account
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub name: String,
    pub version: String,
    pub arch: String,
    pub public_key: String,
    pub unique_id: Uuid,
    /// "linux", "macos", "windows", ...
    pub device_type: String,
}

/// POST /api/v1/devices
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddDeviceRequest {
    pub user_creds: UserCredentials,
    pub device_info: DeviceInfo,
}

/// POST /api/v1/sso/devices
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoCredentials {
    pub provider: String,
    pub id_token: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoAddDeviceRequest {
    pub sso_credentials: SsoCredentials,
    pub device_info: DeviceInfo,
}

/// Response of both ways to add a device
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddDeviceResponse {
    /// device token: the bearer token of the calls that need sign in
    pub token: String,
    pub device_addresses: DeviceAddresses,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceAddresses {
    pub ipv4_address: Ipv4Addr,
}

/// GET /api/v2/locations: an object rather than a bare list so that fields can be added
/// next to locations later
#[derive(Debug, Deserialize)]
pub struct Locations {
    #[serde(default)]
    pub locations: Vec<ApiLocation>,
}

/// A location as the API sends it; [`Location`] is what the rest of the app uses
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiLocation {
    pub code: String,
    pub country: String,
    pub country_code: String,
    pub city: String,
    pub city_code: String,
    #[serde(default)]
    pub state: Option<String>,
    #[serde(default)]
    pub state_code: Option<String>,
    #[serde(default)]
    pub estimate: Option<u32>,
    #[serde(default)]
    pub price: Option<ApiPrice>,
    #[serde(default)]
    pub is_default: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiPrice {
    #[serde(default)]
    pub per_gb: u32,
    #[serde(default)]
    pub per_hour: u32,
    #[serde(default)]
    pub tier: LocationTier,
}

impl From<ApiLocation> for Location {
    fn from(value: ApiLocation) -> Self {
        Self {
            code: value.code,
            country: value.country,
            country_code: value.country_code,
            city: value.city,
            city_code: value.city_code,
            state: value.state,
            state_code: value.state_code,
            estimate: value.estimate,
            price: value.price.map(|price| Price {
                per_gb: price.per_gb,
                per_hour: price.per_hour,
                tier: price.tier,
            }),
            is_default: value.is_default,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPlanPayAsYouGo {
    pub balance: i32,
}

/// Every field has a default: a server that sends no content for the yearly plan still decodes
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserPlanAnnualSubscription {
    /// the pay as you go balance in cents, which pays for premium locations
    #[serde(default)]
    pub balance: i32,
    /// when the subscription started, ISO 8601
    #[serde(default)]
    pub started_at: Option<String>,
}

// internally tagged, with the content as a field, so that AnnualSubscription
// decodes with or without content
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum UserPlan {
    PayAsYouGo {
        content: UserPlanPayAsYouGo,
    },
    AnnualSubscription {
        #[serde(default)]
        content: UserPlanAnnualSubscription,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", content = "content")]
pub enum PurchasePlan {
    PayAsYouGo(u32),
    AnnualSubscription,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutRequest {
    pub purchase_plan: PurchasePlan,
    pub desktop: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutUrl {
    pub url: String,
}

/// GET: the updates of the desktop app, as the static JSON of the Tauri updater: one version,
/// and under "platforms" the url and the signature of its installer for each of
/// {linux,darwin,windows}-{x86_64,aarch64}-{deb,rpm,pkg,msi}
pub const DESKTOP_UPDATE_MANIFEST_PATH: &str = "/api/v1/desktop-update/latest.json";

/// GET: the latest released version of the desktop app, to tell the user of an update
pub const LATEST_APP_VERSION_PATH: &str = "/api/v1/latest-app-version";

/// The version as a bare JSON string ("1.2.0"), or in an object ({"version": "1.2.0"})
#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum LatestAppVersion {
    Bare(String),
    Object { version: String },
}

impl LatestAppVersion {
    pub fn into_version(self) -> String {
        match self {
            LatestAppVersion::Bare(version) | LatestAppVersion::Object { version } => version,
        }
    }
}

/// Code of a dedicated server is used in place of location code
/// when starting vpn session
pub const DEDICATED_SERVER_CODE_PREFIX: &str = "dedi_";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedCloud {
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub name: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedLocation {
    #[serde(default)]
    pub city: String,
    #[serde(default)]
    pub state: Option<String>,
    #[serde(default)]
    pub state_code: Option<String>,
    #[serde(default)]
    pub country: String,
    #[serde(default)]
    pub country_code: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedConnections {
    #[serde(default)]
    pub used: u32,
    #[serde(default)]
    pub max: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedData {
    #[serde(default)]
    pub used_bytes: u64,
    #[serde(default)]
    pub limit_bytes: u64,
    #[serde(default)]
    pub purchased_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedPeriod {
    #[serde(default)]
    pub ends_at: Option<String>,
    #[serde(default)]
    pub cancel_at_period_end: bool,
    #[serde(default)]
    pub delete_after: Option<String>,
}

// status is kept as string so that a status unknown to this
// version of app does not fail the whole list
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedServer {
    pub code: String,
    #[serde(default)]
    pub name: String,
    pub status: String,
    #[serde(default)]
    pub offering_code: String,
    #[serde(default)]
    pub cloud: DedicatedCloud,
    #[serde(default)]
    pub location: DedicatedLocation,
    #[serde(default)]
    pub ipv4: Option<String>,
    #[serde(default)]
    pub ipv6: Option<String>,
    #[serde(default)]
    pub connections: DedicatedConnections,
    #[serde(default)]
    pub data: DedicatedData,
    #[serde(default)]
    pub period: DedicatedPeriod,
    #[serde(default)]
    pub billing_source: String,
    #[serde(default)]
    pub created_at: Option<String>,
}

/// GET /api/v1/dedicated-servers
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedServers {
    #[serde(default)]
    pub servers: Vec<DedicatedServer>,
    #[serde(default)]
    pub limit: u32,
}

/// GET /api/v1/dedicated-servers/catalog
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedOffering {
    pub code: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub cloud: DedicatedCloud,
    #[serde(default)]
    pub location: DedicatedLocation,
    pub monthly_price_cents: u32,
    #[serde(default)]
    pub currency: String,
    #[serde(default)]
    pub data_allowance_bytes: u64,
    #[serde(default)]
    pub max_connections: u32,
}

/// POST /api/v1/dedicated-servers/checkout
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DedicatedCheckoutRequest {
    pub offering_code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub desktop: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locations_decode_with_and_without_what_v2_added() {
        let json = r#"{"locations":[
            {"code":"be_belgium","country":"Belgium","countryCode":"BE","city":"Belgium","cityCode":"europe-west1",
             "estimate":40,"price":{"perGb":24,"perHour":4,"tier":"premium"},
             "geo":{"latitude":50.8,"longitude":4.3},"isDefault":true},
            {"code":"us_va_ashburn","country":"USA","countryCode":"US","city":"Ashburn","cityCode":"iad",
             "state":"Virginia","stateCode":"VA","price":{"perGb":4,"perHour":2,"tier":"a_tier_from_the_future"}},
            {"code":"old","country":"Old","countryCode":"OL","city":"Old","cityCode":"old"}
        ]}"#;
        let locations: Vec<Location> = serde_json::from_str::<Locations>(json)
            .unwrap()
            .locations
            .into_iter()
            .map(Location::from)
            .collect();
        assert!(locations[0].is_premium());
        assert!(locations[0].is_default);
        assert_eq!(
            locations[1].price.as_ref().unwrap().tier,
            LocationTier::Standard
        );
        assert_eq!(locations[1].state_code.as_deref(), Some("VA"));
        assert!(locations[2].price.is_none());
        assert!(!locations[2].is_premium());
    }

    #[test]
    fn user_plan_decodes_every_shape_of_yearly() {
        let plan: UserPlan =
            serde_json::from_str(r#"{"type":"PayAsYouGo","content":{"balance":499}}"#).unwrap();
        assert!(matches!(plan, UserPlan::PayAsYouGo { content } if content.balance == 499));

        let plan: UserPlan = serde_json::from_str(
            r#"{"type":"AnnualSubscription","content":{"balance":250,"startedAt":"2026-01-15T10:00:00Z"}}"#,
        )
        .unwrap();
        assert!(
            matches!(plan, UserPlan::AnnualSubscription { content } if content.balance == 250 && content.started_at.is_some())
        );

        // as sent before the yearly plan had a balance
        let plan: UserPlan = serde_json::from_str(r#"{"type":"AnnualSubscription"}"#).unwrap();
        assert!(matches!(plan, UserPlan::AnnualSubscription { content } if content.balance == 0));
    }

    #[test]
    fn dedicated_servers_decode_leniently() {
        let json = r#"{ "servers": [ {
            "code": "dedi_k3x9a2m7qp", "name": "Office exit",
            "status": "active",
            "offeringCode": "ds-abc",
            "cloud": {"code": "hcloud", "name": "Hetzner"},
            "location": {"city": "Falkenstein", "state": null, "stateCode": null, "country": "Germany", "countryCode": "DE"},
            "ipv4": "203.0.113.7", "ipv6": null,
            "connections": {"used": 2, "max": 5},
            "data": {"usedBytes": 61203283968, "limitBytes": 107374182400, "purchasedBytes": 0},
            "period": {"endsAt": "2026-12-28T10:00:00Z", "cancelAtPeriodEnd": false, "deleteAfter": null},
            "billingSource": "stripe",
            "createdAt": "2026-11-28T10:00:00Z",
            "somethingNew": {"a": 1}
        }, {
            "code": "dedi_other", "status": "a_status_from_the_future"
        } ], "limit": 5 }"#;

        let decoded: DedicatedServers = serde_json::from_str(json).unwrap();
        assert_eq!(decoded.limit, 5);
        assert_eq!(decoded.servers.len(), 2);
        assert_eq!(decoded.servers[0].location.country_code, "DE");
        assert_eq!(decoded.servers[0].data.limit_bytes, 107374182400);
        assert_eq!(
            decoded.servers[0].period.ends_at.as_deref(),
            Some("2026-12-28T10:00:00Z")
        );
        assert_eq!(decoded.servers[1].status, "a_status_from_the_future");
    }

    #[test]
    fn dedicated_catalog_and_checkout() {
        let json = r#"[ { "code": "ds-abc", "displayName": "Frankfurt",
            "cloud": {"code": "hcloud", "name": "Hetzner"},
            "location": {"city": "Falkenstein", "state": null, "stateCode": null, "country": "Germany", "countryCode": "DE"},
            "monthlyPriceCents": 999, "currency": "usd", "dataAllowanceBytes": 1000000000000, "maxConnections": 5 } ]"#;
        let decoded: Vec<DedicatedOffering> = serde_json::from_str(json).unwrap();
        assert_eq!(decoded[0].monthly_price_cents, 999);
        assert_eq!(decoded[0].max_connections, 5);

        let request = DedicatedCheckoutRequest {
            offering_code: "ds-abc".into(),
            name: None,
            desktop: true,
        };
        assert_eq!(
            serde_json::to_string(&request).unwrap(),
            r#"{"offeringCode":"ds-abc","desktop":true}"#
        );
    }
}
