use serde::{Deserialize, Serialize};
use uuid::Uuid;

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

/// POST /api/v1/sso/devices
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoCredentials {
    pub provider: String,
    pub id_token: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoDeviceInfo {
    pub name: String,
    pub version: String,
    pub arch: String,
    pub public_key: String,
    pub unique_id: Uuid,
    pub device_type: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoAddDeviceRequest {
    pub sso_credentials: SsoCredentials,
    pub device_info: SsoDeviceInfo,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoAddDeviceResponse {
    pub token: String,
    pub device_addresses: SsoDeviceAddresses,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SsoDeviceAddresses {
    pub ipv4_address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPlanPayAsYouGo {
    pub balance: i32,
}

// internally tagged so that AnnualSubscription ignores
// any content sent by server
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum UserPlan {
    PayAsYouGo { content: UserPlanPayAsYouGo },
    AnnualSubscription,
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
