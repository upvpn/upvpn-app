use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub struct Migration;

/// IPv6 of a session, given with ServerReady, and what its server is reached over: the
/// setting as it was when the session was requested. Kept with the session for the tunnel's
/// parameters, which are made again whenever the tunnel reconnects.
#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // one column at a time: SQLite does not add several in one statement
        for column in COLUMNS {
            manager
                .alter_table(
                    Table::alter()
                        .table(VpnSession::Table)
                        .add_column(ColumnDef::new(column).string())
                        .to_owned(),
                )
                .await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        for column in COLUMNS {
            manager
                .alter_table(
                    Table::alter()
                        .table(VpnSession::Table)
                        .drop_column(column)
                        .to_owned(),
                )
                .await?;
        }
        Ok(())
    }
}

const COLUMNS: [VpnSession; 4] = [
    VpnSession::ServerIpv6Endpoint,
    VpnSession::DeviceIpv6Address,
    VpnSession::ServerPrivateIpv6,
    VpnSession::EndpointIpVersion,
];

#[derive(Iden, Clone, Copy)]
enum VpnSession {
    Table,
    ServerIpv6Endpoint,
    DeviceIpv6Address,
    ServerPrivateIpv6,
    EndpointIpVersion,
}
