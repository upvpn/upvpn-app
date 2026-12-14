#!/bin/sh
# After the files of the package are removed.
# deb: postrm remove | purge | upgrade <new version> | failed-upgrade | abort-install | ...
# rpm: %postun 0 (removal) | 1 (upgrade)
set -eu

has_systemd() {
    command -v systemctl > /dev/null 2>&1 && [ -d /run/systemd/system ]
}

# "apt remove" keeps logs and configuration and "apt purge" removes them. rpm has no purge, so
# removal of the package removes them.
case "${1:-}" in
    purge | 0)
        rm -rf /var/log/upvpn || echo "Failed to remove upvpn log files"
        rm -rf /etc/upvpn || echo "Failed to remove upvpn configuration files"
        ;;
esac

# rpm does not own the directory, and so leaves it
case "${1:-}" in
    remove | purge | 0)
        rmdir /opt/upvpn 2> /dev/null || true
        ;;
esac

# the unit file is gone on removal and may have changed on upgrade
if has_systemd; then
    systemctl daemon-reload || true
fi
