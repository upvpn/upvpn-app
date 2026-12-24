use clap::{Args, Subcommand};
use console::style;
use upvpn_types::settings::{EndpointIpVersion, Settings as VpnSettings, SettingsUpdate};

use crate::cli::RunCommand;

use super::error::CliError;

#[derive(Debug, Args)]
pub struct Settings {
    #[clap(subcommand)]
    command: Option<SettingsCommand>,
}

#[derive(Debug, Subcommand)]
enum SettingsCommand {
    /// Show settings (default)
    Get,
    /// Change a setting
    Set(Set),
}

#[derive(Debug, Args)]
struct Set {
    #[clap(subcommand)]
    setting: Setting,
}

#[derive(Debug, Subcommand)]
enum Setting {
    /// How the VPN server is reached: ipv4 (default) or ipv6. Applies to the next
    /// connection. A server without IPv6 is reached over IPv4.
    EndpointIpVersion { version: EndpointIpVersion },
}

fn print(settings: &VpnSettings) {
    println!(
        "endpoint-ip-version: {}",
        style(settings.endpoint_ip_version.as_str()).yellow()
    );
}

#[async_trait::async_trait]
impl RunCommand for Settings {
    async fn run(self) -> Result<(), CliError> {
        let mut client = upvpn_controller::new_grpc_client()
            .await
            .map_err(|_| CliError::DaemonUnavailable)?;

        let settings: VpnSettings = match self.command {
            None | Some(SettingsCommand::Get) => client.get_settings(()).await?.into_inner().into(),
            Some(SettingsCommand::Set(Set { setting })) => {
                let update = match setting {
                    Setting::EndpointIpVersion { version } => SettingsUpdate {
                        endpoint_ip_version: Some(version),
                    },
                };
                client
                    .update_settings(upvpn_controller::proto::SettingsUpdate::from(update))
                    .await?
                    .into_inner()
                    .into()
            }
        };

        print(&settings);

        Ok(())
    }
}
