use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

/// WireGuard's preshared key of a session, given with ServerReady: kept with the session as
/// the server's public key is, for the tunnel's parameters.
#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .alter_table(
                Table::alter()
                    .table(VpnSession::Table)
                    .add_column(ColumnDef::new(VpnSession::ServerPresharedKey).string())
                    .to_owned(),
            )
            .await
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .alter_table(
                Table::alter()
                    .table(VpnSession::Table)
                    .drop_column(VpnSession::ServerPresharedKey)
                    .to_owned(),
            )
            .await
    }
}

#[derive(Iden)]
enum VpnSession {
    Table,
    ServerPresharedKey,
}
