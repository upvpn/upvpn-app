#!/bin/sh
# After the files of the package are unpacked, on install and on upgrade.
# deb: postinst configure <old version>    rpm: %post 1 (install) | 2 (upgrade)
set -eu

has_systemd() {
    command -v systemctl > /dev/null 2>&1 && [ -d /run/systemd/system ]
}

# Without systemd running (a container, a chroot, an image being built) there is nothing to
# start: the unit is enabled by whoever boots that system.
if has_systemd; then
    systemctl daemon-reload || true
    systemctl enable upvpn-daemon.service || echo "Failed to enable upvpn-daemon.service"
    systemctl restart upvpn-daemon.service || echo "Failed to start upvpn-daemon.service"
fi
