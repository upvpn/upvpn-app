//! The address of the API, kept across restarts of the daemon.
//!
//! The firewall lets the API through at the address its host resolves to. That address is
//! saved whenever it is resolved, so a daemon that starts while the host cannot be resolved
//! (no network yet) allows the last one known, and not only the configured one.

use std::net::{IpAddr, SocketAddr};

use upvpn_entity::api_address::{self, Entity as ApiAddress};
use upvpn_migration::{
    sea_orm::{sea_query::OnConflict, DatabaseConnection, EntityTrait, Set},
    DbErr,
};
use upvpn_server::endpoint;

#[derive(Debug, Clone)]
pub struct ApiAddressStorage {
    db: DatabaseConnection,
}

impl ApiAddressStorage {
    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    /// The address saved for the host, None also when what is saved is not an address
    pub async fn get(&self, host: &str) -> Result<Option<IpAddr>, DbErr> {
        let saved = ApiAddress::find_by_id(host.to_owned())
            .one(&self.db)
            .await?;

        Ok(saved.and_then(|saved| saved.ip.parse().ok()))
    }

    pub async fn save(&self, host: &str, ip: IpAddr) -> Result<(), DbErr> {
        let address = api_address::ActiveModel {
            host: Set(host.to_owned()),
            ip: Set(ip.to_string()),
        };

        ApiAddress::insert(address)
            .on_conflict(
                OnConflict::column(api_address::Column::Host)
                    .update_column(api_address::Column::Ip)
                    .to_owned(),
            )
            .exec(&self.db)
            .await?;

        tracing::info!("address of the API saved");

        Ok(())
    }

    /// Pins the address saved for the API's host, as the one known until the host is
    /// resolved: for the daemon that has just started.
    pub async fn restore(&self) {
        let Some((host, _)) = endpoint::api_host_port() else {
            return;
        };

        match self.get(&host).await {
            Ok(Some(ip)) => endpoint::pin(host, ip),
            Ok(None) => {}
            Err(e) => tracing::error!("failed to read the saved address of the API: {e}"),
        }
    }

    /// Resolves the API's host, pins the address and saves it when it is not the one
    /// saved already. None when the host cannot be resolved now.
    pub async fn resolve(&self) -> Option<SocketAddr> {
        let address = endpoint::resolve_and_pin().await?;

        if let Some((host, _)) = endpoint::api_host_port() {
            // an address that could not be read is saved again
            let saved = self.get(&host).await.ok().flatten();
            if saved != Some(address.ip()) {
                if let Err(e) = self.save(&host, address.ip()).await {
                    tracing::error!("failed to save the address of the API: {e}");
                }
            }
        }

        Some(address)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use upvpn_migration::{sea_orm::Database, Migrator, MigratorTrait};

    #[tokio::test]
    async fn address_is_saved_per_host_and_replaced() {
        let db = Database::connect("sqlite::memory:").await.unwrap();
        Migrator::up(&db, None).await.unwrap();
        let storage = ApiAddressStorage::new(db);

        assert_eq!(storage.get("api.example").await.unwrap(), None);

        storage
            .save("api.example", "192.0.2.1".parse().unwrap())
            .await
            .unwrap();
        storage
            .save("api.example", "192.0.2.2".parse().unwrap())
            .await
            .unwrap();

        assert_eq!(
            storage.get("api.example").await.unwrap(),
            Some("192.0.2.2".parse().unwrap())
        );
        assert_eq!(storage.get("other.example").await.unwrap(), None);
    }
}
