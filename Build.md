# Building upvpn app

## Install build dependencies

### Common for all Platforms

Rust is installed by rustup in the version of `rust-toolchain.toml`, which is the version
the mullvadvpn-app fork builds with.

```
cargo install --force cargo-make
cargo install sd
cargo install ripgrep
cargo install cargo-about --features cli
```

### Setup Git

The talpid crates come from the mullvadvpn-app fork, a private repository that is cloned
over ssh:
```
export CARGO_NET_GIT_FETCH_WITH_CLI=true
```

### Linux

`upvpn-packages/Dockerfile` has everything that is needed and is the reference. On Debian
or Ubuntu:

```
sudo apt install build-essential \
    cmake \
    curl \
    file \
    jq \
    pkg-config \
    protobuf-compiler libprotobuf-dev \
    libdbus-1-dev \
    libmnl-dev \
    libnftnl-dev \
    libssl-dev \
    libgtk-3-dev \
    libsoup-3.0-dev \
    libjavascriptcoregtk-4.1-dev \
    libwebkit2gtk-4.1-dev \
    libayatana-appindicator3-dev \
    librsvg2-dev \
    libxdo-dev \
    rpm
```

### macOS
TODO

### Windows

- Install Git Bash (all commands are run in this bash terminal): https://git-scm.com/install/windows
- In Visual Studio 2022, From (Tools -> Get tools and features) install "Desktop development with C++"
- Setup for Tauri & UI:

```sh
cargo install tauri-cli --version "^2.0.0" --locked
winget install Volta.Volta # then restart shell
volta setup # then restart shell
volta install node@26.15.0
cd upvpn-ui && npm i
# With this "cargo tauri dev" should run the UI
```

- Setup for MSI:

Install Wix: https://github.com/wixtoolset/wix3/releases/tag/wix3141rtm

- Setup PATH

In `~/.bashrc`
```sh
export PATH="$PATH:/c/Program Files/Microsoft Visual Studio/2022/Community/MSBuild/Current/Bin:/c/Program Files (x86)/WiX Toolset v3.14/bin"
```

- Setup for Daemon:
```sh
cargo make cargo-config
cargo make setupupstream
cargo make winfw
```


## Build Debian and RPM packages

Both are made by the Tauri bundler, for the architecture of the machine, from
`upvpn-ui/src-tauri/tauri.linux.conf.json` and the files in `upvpn-packages/linux`:

```
cargo make linux-packages
```

The packages run on distributions with a glibc at least as new as the one of the machine
they are built on, so packages for release are built in the builder image, see below.

## Build macOS package

```
cargo make pkg
```

To codesign for distribution provide following environment variables:

```
APPLE_TEAM_ID=...
APPLICATION_SIGNING_IDENTITY=...
INSTALLER_SIGNING_IDENTITY=...
cargo make pkg
```

## Build installer for Windows

For the architecture of the machine, x64 or arm64:

```
cargo make msi
```

For the other one, with its Rust target and its Visual Studio build tools installed
(`rustup target add aarch64-pc-windows-msvc`, MSVC ARM64 build tools):

```
cargo make -e TARGET=aarch64-pc-windows-msvc msi
cargo make -e TARGET=x86_64-pc-windows-msvc msi
```

The installer is `upvpn-packages/windows/UpVPN-<x64|arm64>-<version>.msi`. An installer for
arm64 takes WiX 3.14 or later.

To codesign for distribution:

```
SIGN=true cargo make msi
```

## Building for Production for Linux

The builder image is Debian 12, the oldest distribution the packages are to run on. It
builds for the architecture it runs as, `amd64` or `arm64`, which is the architecture of the
machine unless `LINUX_ARCH` is given: there is no cross compiling.

### Build the Builder

```
cd upvpn-packages
cargo make builder
cargo make -e LINUX_ARCH=amd64 builder
```

The image is tagged with the hash of `upvpn-packages/Dockerfile` and the architecture, so the
tag is the same on every machine and changes only when the Dockerfile does. There is nothing
to commit.

### Build .deb and .rpm

This step uses the builder image tagged with the hash of `upvpn-packages/Dockerfile`: build
the builder again after a change to the Dockerfile. The packages
are stored in `dist/linux-<arch>`.

```
# For the architecture of the machine
cargo make linux

# For another one, emulated
cargo make -e LINUX_ARCH=amd64 linux
cargo make -e LINUX_ARCH=arm64 linux
```

## Updates installed by the app

The app finds an update at `/api/v1/desktop-update/latest.json` of the API, downloads the
installer of its platform (the deb, rpm, pkg or msi a user downloads), checks the signature
of it and installs it: see `upvpn-ui/src-tauri/src/commands/update.rs`.

### The key

Made once, and kept out of the repository:

```
cd upvpn-ui && npm run tauri -- signer generate -w ~/.tauri/upvpn-update.key
```

The public key it prints goes in `plugins.updater.pubkey` of
`upvpn-ui/src-tauri/tauri.conf.json`. A build without it does not install updates: it tells
of a new version and links to the download page.

### Sign the installers

An installer is signed as the last thing that is done to it: the pkg after it is notarized
and stapled, the msi after `SIGN=true cargo make msi`. Each gets a `.sig` file beside it.

```
export TAURI_SIGNING_PRIVATE_KEY_PATH=~/.tauri/upvpn-update.key
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=...

cargo make sign-update dist/linux-amd64/*.deb dist/linux-amd64/*.rpm
cargo make sign-update target/pkg/UpVPN-<version>-<arch>.pkg
cargo make sign-update upvpn-packages/windows/UpVPN-<x64|arm64>-<version>.msi
```

### The manifest

With the installers of all platforms and their `.sig` files in one directory, and the
address they are served under:

```
cargo make update-manifest dist/release https://downloads.example.com/desktop/<version>
```

writes to `dist/latest.json` what the API gives at `/api/v1/desktop-update/latest.json`: the version, and for
each of `{linux,darwin,windows}-{x86_64,aarch64}-{deb,rpm,pkg,msi}` the address of the
installer and its signature. The version is the same for every platform: an update is
published once the installers of all of them are uploaded.
