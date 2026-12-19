#!/usr/bin/env bash

# Signs installers of the app for its updater: writes <installer>.sig beside each one.
#
# The app installs an update only when the signature of its installer is of the key whose
# public half is in upvpn-ui/src-tauri/tauri.conf.json, and is for the version the update
# is announced as.
#
# An installer is signed as the last thing that is done to it: the pkg after productsign,
# notarization and stapling, the msi after it is code signed. Whatever changes the file
# afterwards makes this signature wrong.
#
# The private key is given in TAURI_SIGNING_PRIVATE_KEY, or its path in
# TAURI_SIGNING_PRIVATE_KEY_PATH; its password in TAURI_SIGNING_PRIVATE_KEY_PASSWORD, or it
# is asked for.
#
# usage: sign-update.sh <version> <installer>...

set -eu

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

if [ $# -lt 2 ]; then
    echo "usage: $0 <version> <installer>..." >&2
    exit 1
fi

if [ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ] && [ -z "${TAURI_SIGNING_PRIVATE_KEY_PATH:-}" ]; then
    echo "TAURI_SIGNING_PRIVATE_KEY or TAURI_SIGNING_PRIVATE_KEY_PATH is needed to sign" >&2
    exit 1
fi

version=$1
shift

for installer in "$@"; do
    if [ ! -f "${installer}" ]; then
        echo "no such installer: ${installer}" >&2
        exit 1
    fi
    # the Tauri CLI runs in upvpn-ui: the path is given whole
    installer="$( cd "$( dirname "${installer}" )" && pwd )/$( basename "${installer}" )"
    npm --prefix "${SCRIPT_DIR}/../upvpn-ui" run --silent tauri -- \
        signer sign --app-version "${version}" "${installer}"
    echo "Signed: ${installer}.sig"
done
