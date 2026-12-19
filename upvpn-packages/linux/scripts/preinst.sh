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

# The app that installs this package as an update of itself runs apt-get or rpm, and with them
# this script, below it: its process id, or nothing when the package is installed otherwise.
app_installing_this() {
    pid=$$
    while [ "${pid:-0}" -gt 1 ]; do
        if [ "$(cat "/proc/${pid}/comm" 2> /dev/null || true)" = "upvpn-ui" ]; then
            echo "${pid}"
            return 0
        fi
        pid=$(sed -n 's/^PPid:[[:space:]]*//p' "/proc/${pid}/status" 2> /dev/null || true)
    done
    return 0
}

# Stop the app: it is started again by the user. The one that installs this package is left
# to run: it waits for the installation to end, and then starts again as the new version.
# Up to 1.1.0 the app was installed as /opt/upvpn/upvpn.
updating_app=$(app_installing_this)
for pid in $(pgrep -x upvpn-ui || true); do
    if [ "${pid}" != "${updating_app}" ]; then
        kill "${pid}" 2> /dev/null || true
    fi
done
pkill -x -f /opt/upvpn/upvpn || true
