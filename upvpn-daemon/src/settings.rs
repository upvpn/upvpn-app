//! Settings of the app, kept in the daemon's database.
//!
//! The database is the daemon's alone (see `db.rs`), so settings are read and changed only
//! through the daemon: its clients ask over the controller. None of them is a secret.
//!
//! A setting is a row, by its name. One that has no row, or a value this daemon does not
//! know (written by a newer one), has its default: a new setting needs no migration.

use upvpn_entity::setting::{self, Entity as Setting};
use upvpn_migration::{
    sea_orm::{sea_query::OnConflict, DatabaseConnection, EntityTrait, Set},
    DbErr,
};
use upvpn_types::settings::{EndpointIpVersion, Settings, SettingsUpdate};

const ENDPOINT_IP_VERSION: &str = "endpoint_ip_version";

#[derive(Debug, Clone)]
pub struct SettingsStorage {
    db: DatabaseConnection,
}

impl SettingsStorage {
    pub fn new(db: DatabaseConnection) -> Self {
        Self { db }
    }

    async fn value(&self, name: &str) -> Result<Option<String>, DbErr> {
        Ok(Setting::find_by_id(name.to_owned())
            .one(&self.db)
            .await?
            .map(|setting| setting.value))
    }

    async fn set_value(&self, name: &str, value: &str) -> Result<(), DbErr> {
        let setting = setting::ActiveModel {
            name: Set(name.to_owned()),
            value: Set(value.to_owned()),
        };

        Setting::insert(setting)
            .on_conflict(
                OnConflict::column(setting::Column::Name)
                    .update_column(setting::Column::Value)
                    .to_owned(),
            )
            .exec(&self.db)
            .await?;

        Ok(())
    }

    pub async fn get(&self) -> Result<Settings, DbErr> {
        let endpoint_ip_version = self
            .value(ENDPOINT_IP_VERSION)
            .await?
            .and_then(|value| value.parse::<EndpointIpVersion>().ok())
            .unwrap_or_default();

        Ok(Settings {
            endpoint_ip_version,
        })
    }

    /// Changes the settings the update has, and answers with all of them as they are now
    pub async fn update(&self, update: SettingsUpdate) -> Result<Settings, DbErr> {
        if let Some(endpoint_ip_version) = update.endpoint_ip_version {
            self.set_value(ENDPOINT_IP_VERSION, endpoint_ip_version.as_str())
                .await?;
            tracing::info!("setting {ENDPOINT_IP_VERSION}: {endpoint_ip_version}");
        }

        self.get().await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use upvpn_migration::{sea_orm::Database, Migrator, MigratorTrait};

    async fn storage() -> SettingsStorage {
        let db = Database::connect("sqlite::memory:").await.unwrap();
        Migrator::up(&db, None).await.unwrap();
        SettingsStorage::new(db)
    }

    #[tokio::test]
    async fn settings_have_defaults_until_changed() {
        let storage = storage().await;
        assert_eq!(storage.get().await.unwrap(), Settings::default());

        let updated = storage
            .update(SettingsUpdate {
                endpoint_ip_version: Some(EndpointIpVersion::Ipv6),
            })
            .await
            .unwrap();
        assert_eq!(updated.endpoint_ip_version, EndpointIpVersion::Ipv6);
        assert_eq!(storage.get().await.unwrap(), updated);

        // an update that has nothing changes nothing
        let same = storage.update(SettingsUpdate::default()).await.unwrap();
        assert_eq!(same, updated);
    }

    #[tokio::test]
    async fn a_value_that_is_not_known_is_the_default() {
        let storage = storage().await;
        storage
            .set_value(ENDPOINT_IP_VERSION, "ipv9")
            .await
            .unwrap();
        assert_eq!(
            storage.get().await.unwrap().endpoint_ip_version,
            EndpointIpVersion::Ipv4
        );
    }
}
