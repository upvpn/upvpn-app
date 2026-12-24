pub use sea_orm_migration::prelude::*;

mod m20230603_133547_create_vpn_session;
mod m20230603_133704_create_device;
mod m20230603_133805_create_token;
mod m20230603_133832_create_recent_locations;
mod m20260802_000001_create_account;
mod m20261203_000001_vpn_session_preshared_key;
mod m20261217_000001_create_api_address;
mod m20261222_000001_create_setting;
mod m20261222_000002_vpn_session_ipv6;

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20230603_133547_create_vpn_session::Migration),
            Box::new(m20230603_133704_create_device::Migration),
            Box::new(m20230603_133805_create_token::Migration),
            Box::new(m20230603_133832_create_recent_locations::Migration),
            Box::new(m20260802_000001_create_account::Migration),
            Box::new(m20261203_000001_vpn_session_preshared_key::Migration),
            Box::new(m20261217_000001_create_api_address::Migration),
            Box::new(m20261222_000001_create_setting::Migration),
            Box::new(m20261222_000002_vpn_session_ipv6::Migration),
        ]
    }
}
