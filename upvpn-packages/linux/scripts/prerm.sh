#!/bin/sh
# Before the files of the package are removed.
# deb: prerm remove | upgrade <new version> | deconfigure | failed-upgrade
# rpm: %preun 0 (removal) | 1 (upgrade)
set -eu

has_systemd() {
    command -v systemctl > /dev/null 2>&1 && [ -d /run/systemd/system ]
}

# On upgrade the pre install script of the new version stops the daemon, and the daemon stays
# enabled.
case "${1:-}" in
    upgrade | failed-upgrade | [1-9]*)
        exit 0
        ;;
esac

pkill -x upvpn-ui || true

# The daemon disconnects and takes its firewall rules down as it stops. The user may have
# stopped or disabled it already.
if has_systemd; then
    systemctl stop upvpn-daemon.service || true
    systemctl disable upvpn-daemon.service || true
fi
