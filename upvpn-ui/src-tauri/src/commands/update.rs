//! Updates of the app, installed from within the app.
//!
//! The Tauri updater finds the update, downloads its installer and checks the signature of
//! it against the public key in tauri.conf.json. The installer is the package of the
//! platform, the one a user downloads: it stops the daemon, replaces it and the app, and
//! starts the daemon again.
//!  - Linux: the deb or the rpm, installed with apt-get or rpm as root (pkexec asks)
//!  - Windows: the msi, which the updater runs as it exits the app
//!  - macOS: the pkg, opened in Installer. The updater itself only replaces an app bundle,
//!    which would leave the daemon of the old version running.
//!
//! Where the app cannot install the update (no public key in this build, or an install
//! that is not from one of these packages), the user is told of a new version and sent
//! to the download page.

use std::{sync::Arc, time::Duration};

use log::{debug, info, warn};
use semver::Version;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};
use upvpn_config::config;
use upvpn_server::ServerApiNoAuth;
use upvpn_types::vpn_session::VpnStatus;

use crate::error::Error;

/// Of the request for the manifest as a whole. Not of the download: see download_update
const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// Of each read of the download, which as a whole takes as long as the installer is large
const READ_TIMEOUT: Duration = Duration::from_secs(30);

/// Sent to the UI as the installer is downloaded: the percentage, or nothing when the
/// server does not say how large the installer is
const UPDATE_PROGRESS_EVENT: &str = "update_progress";

/// The update found by the last check, with its installer once it is downloaded
#[derive(Default)]
pub struct PendingUpdate(tokio::sync::Mutex<Option<Pending>>);

struct Pending {
    update: Update,
    installer: Option<Arc<Vec<u8>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum UpdateCheck {
    /// No newer version is known of
    UpToDate,
    /// A newer version, which the user downloads and installs
    Manual,
    /// A newer version, which the app installs
    InApp { version: String },
}

#[derive(Debug, Clone, Serialize)]
pub enum UpdateInstall {
    /// The update is installed, and the app starts again as the new version
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Restarting,
    /// The installer is open: the user goes on there, and it opens the app again
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    InstallerOpened,
}

#[derive(Debug, Clone, Serialize)]
struct UpdateProgress {
    percent: Option<u64>,
}

fn has_public_key(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|updater| updater.get("pubkey"))
        .and_then(|pubkey| pubkey.as_str())
        .is_some_and(|pubkey| !pubkey.trim().is_empty())
}

/// The deb or the rpm this app was installed from, as the Tauri bundler marked the binary.
/// None for a build which is not from the bundler: there is no package to update then.
#[cfg(target_os = "linux")]
fn linux_package() -> Option<LinuxPackage> {
    use tauri::utils::{config::BundleType, platform::bundle_type};

    match bundle_type() {
        Some(BundleType::Deb) => Some(LinuxPackage {
            extension: "deb",
            install: if std::path::Path::new(APT_GET[0]).exists() {
                APT_GET
            } else {
                DPKG
            },
        }),
        Some(BundleType::Rpm) => Some(LinuxPackage {
            extension: "rpm",
            install: RPM,
        }),
        _ => None,
    }
}

/// Installs a deb with what it depends on. A dependency that this version adds and that
/// cannot be had ends the installation before any script of the package is run, with the
/// daemon of the installed version left as it is: dpkg would stop it, unpack the package,
/// and then leave it not configured. Nothing else is removed to make way for the update, and
/// another apt or dpkg at work is waited for.
#[cfg(target_os = "linux")]
const APT_GET: &[&str] = &[
    "/usr/bin/apt-get",
    "install",
    "--yes",
    "--no-remove",
    "-o",
    "DPkg::Lock::Timeout=60",
];

/// Upgrades to the rpm, and fails on a dependency that is missing. The rpm has no signature
/// of its own, and rpm refuses such a package where it enforces signatures (Fedora 45): the
/// check of the signature is left out, as the updater has checked its own signature of this
/// very file. The digests of the package are still checked.
#[cfg(target_os = "linux")]
const RPM: &[&str] = &["/usr/bin/rpm", "-U", "--nosignature"];

/// Where there is no apt-get: installs the deb, and fails on a dependency that is missing
#[cfg(target_os = "linux")]
const DPKG: &[&str] = &["/usr/bin/dpkg", "-i"];

#[cfg(target_os = "linux")]
struct LinuxPackage {
    extension: &'static str,
    /// What installs a package of this kind, to which its path is added
    install: &'static [&'static str],
}

/// What the installer of this platform is called in the manifest, after the system and
/// the architecture: "linux-x86_64-deb", "darwin-aarch64-pkg", "windows-x86_64-msi"
fn installer_kind() -> Option<&'static str> {
    #[cfg(target_os = "linux")]
    return linux_package().map(|package| package.extension);
    #[cfg(target_os = "macos")]
    return Some("pkg");
    #[cfg(target_os = "windows")]
    return Some("msi");
}

/// The updater, where this app can install an update
fn in_app_updater(app: &AppHandle) -> Option<Updater> {
    if !has_public_key(app) {
        return None;
    }

    let target = format!("{}-{}", tauri_plugin_updater::target()?, installer_kind()?);
    let endpoint = upvpn_server::rest::desktop_update_manifest_url();
    let current_version = Version::parse(config().version()).ok()?;

    let updater = url::Url::parse(&endpoint)
        .map_err(tauri_plugin_updater::Error::from)
        .and_then(|endpoint| app.updater_builder().endpoints(vec![endpoint]))
        .and_then(|builder| {
            builder
                .target(target)
                .timeout(CHECK_TIMEOUT)
                // The version of the app is the one of upvpn-packages, as it is for the
                // daemon. The version in the Tauri config is only set by the builds of the
                // bundler, and is not what an update is compared with.
                .version_comparator(move |_, release| release.version > current_version)
                .configure_client(|client| {
                    client
                        .min_tls_version(reqwest::tls::Version::TLS_1_3)
                        .https_only(!cfg!(debug_assertions))
                        .connect_timeout(CONNECT_TIMEOUT)
                        .read_timeout(READ_TIMEOUT)
                })
                .build()
        });

    match updater {
        Ok(updater) => Some(updater),
        Err(err) => {
            warn!("updates are not installed by the app, ({endpoint}): {err}");
            None
        }
    }
}

/// Whether a version newer than this one is released, from what the API says is the latest.
/// False when that cannot be found out: no update is offered then.
async fn newer_version_released() -> bool {
    let current_version = config().version();

    let latest_version = match ServerApiNoAuth::new().latest_app_version().await {
        Ok(latest_version) => latest_version,
        Err(err) => {
            debug!("could not get the latest app version: {err}");
            return false;
        }
    };

    info!("current {current_version}, latest {latest_version}");

    match (
        Version::parse(current_version),
        Version::parse(latest_version.trim().trim_start_matches('v')),
    ) {
        (Ok(current_version), Ok(latest_version)) => latest_version > current_version,
        _ => false,
    }
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<UpdateCheck, Error> {
    if let Some(updater) = in_app_updater(&app) {
        match updater.check().await {
            Ok(Some(update)) => {
                info!("update to {}: {}", update.version, update.download_url);
                let version = update.version.clone();

                let mut pending = pending.0.lock().await;
                // an installer downloaded earlier is kept if it is still the one of the update
                let installer = pending
                    .take()
                    .filter(|earlier| earlier.update.signature == update.signature)
                    .and_then(|earlier| earlier.installer);
                *pending = Some(Pending { update, installer });

                return Ok(UpdateCheck::InApp { version });
            }
            Ok(None) => {
                *pending.0.lock().await = None;
                return Ok(UpdateCheck::UpToDate);
            }
            // No answer, no manifest, or no installer for this platform in it: there may
            // still be a new version to tell of.
            Err(err) => debug!("could not check for an update to install: {err}"),
        }
    }

    Ok(if newer_version_released().await {
        UpdateCheck::Manual
    } else {
        UpdateCheck::UpToDate
    })
}

/// Downloads the installer of the update and checks its signature. Nothing is installed.
#[tauri::command]
pub async fn download_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<(), Error> {
    let mut update = match pending.0.lock().await.as_ref() {
        Some(Pending {
            installer: Some(_), ..
        }) => return Ok(()),
        Some(Pending { update, .. }) => update.clone(),
        None => return Err(Error::update("There is no update to download.")),
    };
    // The update has the timeout of the check that found it, which the updater would put on
    // the download as a whole: an installer takes longer than that on a slow connection. A
    // download that stalls is ended by the timeout of each read.
    update.timeout = None;

    let mut downloaded: u64 = 0;
    let mut sent: Option<Option<u64>> = None;
    let installer = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                let percent = total
                    .filter(|total| *total > 0)
                    .map(|total| (downloaded.saturating_mul(100) / total).min(100));
                if sent != Some(percent) {
                    sent = Some(percent);
                    let _ = app.emit(UPDATE_PROGRESS_EVENT, UpdateProgress { percent });
                }
            },
            || {},
        )
        .await
        .map_err(|err| {
            warn!("update {} was not downloaded: {err}", update.version);
            use tauri_plugin_updater::Error::*;
            match err {
                Minisign(_)
                | Base64(_)
                | SignatureUtf8(_)
                | SignedVersionMismatch { .. }
                | MissingSignedVersion => Error::update(
                    "The update was downloaded, but it is not signed by UpVPN. It was not installed.",
                ),
                _ => Error::update("The update could not be downloaded. Please try again."),
            }
        })?;

    info!("update {} is downloaded and verified", update.version);

    if let Some(pending) = pending.0.lock().await.as_mut() {
        // not that of another update, found by a check made during the download
        if pending.update.signature == update.signature {
            pending.installer = Some(Arc::new(installer));
        }
    }

    Ok(())
}

/// Whether the daemon has a session, at any stage. A daemon that does not answer has none
/// that could be ended first: the update may be what gets it to answer again.
async fn session_in_progress() -> bool {
    let Ok(mut client) = upvpn_controller::new_grpc_client().await else {
        return false;
    };

    match client.get_vpn_status(()).await {
        Ok(vpn_status) => VpnStatus::from(vpn_status.into_inner()) != VpnStatus::Disconnected,
        Err(_) => false,
    }
}

/// Installs the downloaded update. The installer stops the daemon, so this is refused
/// during a session: the session is ended first, by the user, and not cut by the update.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<UpdateInstall, Error> {
    let (update, installer) = match pending.0.lock().await.as_ref() {
        Some(Pending {
            update,
            installer: Some(installer),
        }) => (update.clone(), installer.clone()),
        _ => return Err(Error::update("The update is not downloaded yet.")),
    };

    if session_in_progress().await {
        return Err(Error::update("End the VPN session to install the update."));
    }

    info!("installing update {}", update.version);
    install(app, update, installer).await
}

/// Runs what is blocking, off the threads of the async runtime
async fn blocking<T, F>(f: F) -> Result<T, Error>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, Error> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|err| {
            warn!("the installation of the update did not run to its end: {err}");
            Error::update("The update was not installed.")
        })?
}

/// Writes the installer to a new directory that only this user can read, in the directory
/// for temporary files, and gives its path.
#[cfg(unix)]
fn save_installer(installer: &[u8], file_name: &str) -> std::io::Result<std::path::PathBuf> {
    use rand::RngCore;
    use std::{
        io::Write,
        os::unix::fs::{DirBuilderExt, OpenOptionsExt},
    };

    let mut random = [0u8; 8];
    rand::rng().fill_bytes(&mut random);
    let random: String = random.iter().map(|byte| format!("{byte:02x}")).collect();

    // fails if there is anything of that name already: nobody had this directory before
    let dir = std::env::temp_dir().join(format!("upvpn-update-{random}"));
    std::fs::DirBuilder::new().mode(0o700).create(&dir)?;

    let path = dir.join(file_name);
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&path)?;
    file.write_all(installer)?;
    file.sync_all()?;

    Ok(path)
}

/// apt-get or rpm installs the package as root, which pkexec asks the user to allow. The
/// scripts of the package stop the daemon and start the new one, and leave this app
/// running (upvpn-packages/linux/scripts/preinst.sh): it starts again as the new version.
#[cfg(target_os = "linux")]
async fn install(
    app: AppHandle,
    update: Update,
    installer: Arc<Vec<u8>>,
) -> Result<UpdateInstall, Error> {
    let package =
        linux_package().ok_or_else(|| Error::update("This install cannot update itself."))?;

    blocking(move || {
        let file_name = format!("UpVPN-{}.{}", update.version, package.extension);
        let path = save_installer(&installer, &file_name).map_err(|err| {
            warn!("could not write the package of the update: {err}");
            Error::update("The update could not be saved to be installed.")
        })?;

        // With their full paths: what runs as root is not looked up in the PATH of the user.
        // Only pkexec asks: the app does not take a password to give to sudo.
        // Nothing is asked on the terminal the app may have been started from: what would
        // ask fails instead of waiting for an answer nobody sees.
        let status = std::process::Command::new("/usr/bin/pkexec")
            .args(package.install)
            .arg(&path)
            .stdin(std::process::Stdio::null())
            .status();

        if let Some(dir) = path.parent() {
            let _ = std::fs::remove_dir_all(dir);
        }

        match status {
            Ok(status) if status.success() => Ok(()),
            // of pkexec: the user closed its dialog (126), or was not authorized (127)
            Ok(status) if matches!(status.code(), Some(126 | 127)) => Err(Error::update(
                "The update was not installed: it needs the password of an administrator.",
            )),
            Ok(status) => {
                warn!("{:?} of the update failed: {status}", package.install);
                Err(Error::update(
                    "The update could not be installed. You can download it from upvpn.app.",
                ))
            }
            Err(err) => {
                warn!("could not run pkexec: {err}");
                Err(Error::update(
                    "The update could not be installed from the app here. You can download it from upvpn.app.",
                ))
            }
        }
    })
    .await?;

    info!("update is installed, starting the app again");
    app.request_restart();

    Ok(UpdateInstall::Restarting)
}

/// The pkg is opened in Installer, where the user goes on. Its scripts quit this app,
/// replace it and the daemon, and open the app again (upvpn-packages/macos/pkg/scripts).
#[cfg(target_os = "macos")]
async fn install(
    app: AppHandle,
    update: Update,
    installer: Arc<Vec<u8>>,
) -> Result<UpdateInstall, Error> {
    use tauri_plugin_opener::OpenerExt;

    let path = blocking(move || {
        save_installer(&installer, &format!("UpVPN-{}.pkg", update.version)).map_err(|err| {
            warn!("could not write the package of the update: {err}");
            Error::update("The update could not be saved to be installed.")
        })
    })
    .await?;

    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|err| {
            warn!("could not open {}: {err}", path.display());
            Error::update("The installer of the update could not be opened.")
        })?;

    Ok(UpdateInstall::InstallerOpened)
}

/// The updater starts the msi with msiexec and exits this app at once. The installer stops
/// the daemon, closes what is left of the app, and opens the new version when it is done
/// (upvpn-packages/windows/upvpn.wsx).
#[cfg(target_os = "windows")]
async fn install(
    _app: AppHandle,
    update: Update,
    installer: Arc<Vec<u8>>,
) -> Result<UpdateInstall, Error> {
    blocking(move || {
        // does not return when the installer is started
        update.install(installer.as_slice()).map_err(|err| {
            warn!("could not start the installer of the update: {err}");
            Error::update("The installer of the update could not be started.")
        })
    })
    .await?;

    Ok(UpdateInstall::Restarting)
}
