# Copyright (C) 2023 upvpn LLC, GPL-3.0
# Copyright (C) 2022 Mullvad VPN AB, GPL-3.0

# The image the Linux packages (deb, rpm) are built in.
#
# It builds for the architecture it runs on: an amd64 image makes amd64 packages and an arm64
# image makes arm64 packages. There is no cross-compiling of the app, because the Tauri bundler
# packages for the host and WebKitGTK cannot be installed for two architectures side by side.
#
# To build the image, from the root of the repository:
#   docker build -f upvpn-packages/Dockerfile --platform linux/amd64 -t upvpn-app-builder .
#   docker build -f upvpn-packages/Dockerfile --platform linux/arm64 -t upvpn-app-builder .
#
# The base is Debian 12 and must stay the oldest distribution the packages are to run on: a
# binary linked against a newer glibc does not start on an older one
# (https://tauri.app/distribute/debian/#limitations). Debian 12 is also the oldest with
# WebKitGTK 4.1, which Tauri 2 needs.
FROM debian@sha256:98f4b71de414932439ac6ac690d7060df1f27161073c5036a7553723881bffbe

LABEL org.opencontainers.image.source=https://github.com/upvpn/upvpn-app
LABEL org.opencontainers.image.description="upvpn app Linux build container"
LABEL org.opencontainers.image.licenses=GPL-3.0

# set by docker to the architecture of the image: amd64 or arm64
ARG TARGETARCH

ENV CARGO_TARGET_DIR=/root/.cargo/target

RUN apt-get update -y && apt-get install -y --no-install-recommends \
    ca-certificates \
    git \
    openssh-client \
    curl \
    jq \
    make \
    gcc g++ \
    pkg-config \
    file \
    xz-utils \
    zip unzip \
    # aws-lc (TLS of the API client)
    cmake \
    # the bundler makes the rpm itself, rpm is here to inspect what it made
    rpm \
    # daemon: firewall (nftables) and DNS (dbus)
    libdbus-1-dev \
    libmnl-dev \
    libnftnl-dev \
    # protobuf of the daemon's controller
    protobuf-compiler libprotobuf-dev \
    # Tauri
    libgtk-3-dev \
    libsoup-3.0-dev \
    libjavascriptcoregtk-4.1-dev \
    libwebkit2gtk-4.1-dev \
    libayatana-appindicator3-dev \
    librsvg2-dev \
    libssl-dev \
    libxdo-dev \
    xdg-utils \
    # for linting the Windows code of the daemon: cargo check --target x86_64-pc-windows-gnu
    gcc-mingw-w64-x86-64 nasm \
    && rm -rf /var/lib/apt/lists/*

# Update ssh client which supports post-quantum mlkem768x25519-sha256
RUN echo 'deb http://deb.debian.org/debian bookworm-backports main' \
        > /etc/apt/sources.list.d/backports.list && \
    apt-get update -y && \
    apt-get install -y --no-install-recommends -t bookworm-backports openssh-client && \
    rm -rf /var/lib/apt/lists/*

# === Rust ===

# The version in rust-toolchain.toml, which is the one the mullvadvpn-app fork builds with
ARG RUST_VERSION=1.97.1

RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | \
    sh -s -- -y \
    --default-toolchain ${RUST_VERSION} \
    --profile minimal \
    --component clippy \
    --target x86_64-pc-windows-gnu

ENV PATH=/root/.cargo/bin:$PATH

# === Cargo tools ===

RUN cargo install --locked cargo-make sd ripgrep && \
    cargo install --locked cargo-about --features cli && \
    mv /root/.cargo/bin/cargo-make /root/.cargo/bin/sd /root/.cargo/bin/rg \
       /root/.cargo/bin/cargo-about /usr/local/bin && \
    rm -rf /root/.cargo/git /root/.cargo/registry /root/.cargo/target

# === Node ===

ARG NODE_VERSION=26.15.0

RUN case "${TARGETARCH}" in \
        amd64) node_arch=x64 ;; \
        arm64) node_arch=arm64 ;; \
        *) echo "unsupported architecture: ${TARGETARCH}"; exit 1 ;; \
    esac && \
    curl --proto '=https' --tlsv1.2 -sSfL \
        "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${node_arch}.tar.xz" | \
    tar -xJ -C /usr/local --strip-components=1 && \
    node --version && npm --version && \
    npm config set update-notifier false

# crates taken from a git repository are fetched with git, which uses the ssh keys mounted in
ENV CARGO_NET_GIT_FETCH_WITH_CLI=true

WORKDIR /build
