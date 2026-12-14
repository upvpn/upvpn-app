#!/bin/sh
# Before the files of the package are unpacked, on install and on upgrade.
# deb: preinst install|upgrade <old version>    rpm: %pre 1 (install) | 2 (upgrade)
set -eu

has_systemd() {
    command -v systemctl > /dev/null 2>&1 && [ -d /run/systemd/system ]
}

# On upgrade the daemon of the installed version is still running: stop it, so its binary is
# replaced while nothing runs from it. The post install script starts the new one.
if has_systemd && systemctl is-active --quiet upvpn-daemon.service; then
    systemctl stop upvpn-daemon.service || echo "Failed to stop upvpn-daemon.service"
    cp /var/log/upvpn/upvpn-daemon.log /var/log/upvpn/previous-upvpn-daemon.log 2> /dev/null \
        || echo "Failed to copy previous daemon log file"
fi

# Stop the app: it is started again by the user. Up to 1.1.0 it was installed as /opt/upvpn/upvpn.
pkill -x upvpn-ui || true
pkill -x -f /opt/upvpn/upvpn || true
