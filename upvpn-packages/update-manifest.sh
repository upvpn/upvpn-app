#!/usr/bin/env bash

# Prints the manifest of an update of the app: what the server gives at
# /api/v1/desktop-update/latest.json, where the app asks for its updates. It is the static
# JSON of the Tauri updater: one version, and for each platform the address of its installer
# and the signature made by sign-update.sh.
#
# The installers of all platforms, as their builds name them, are gathered in one directory
# with their .sig files, and are to be served under one address.
#
# usage: update-manifest.sh <version> <directory> <address>
#   update-manifest.sh 1.5.0 dist/release https://downloads.example.com/desktop/1.5.0

set -eu

if [ $# -ne 3 ]; then
    echo "usage: $0 <version> <directory of installers and .sig files> <address they are served under>" >&2
    exit 1
fi

version=$1
directory=$2
address=${3%/}

manifest=$(jq -n --arg version "${version}" '{version: $version, platforms: {}}')

for signature in "${directory}"/*.sig; do
    if [ ! -f "${signature}" ]; then
        echo "no .sig file in ${directory}" >&2
        exit 1
    fi

    installer=$(basename "${signature%.sig}")
    # every installer has its version in its name: one of another version is not of this update
    case "${installer}" in
        *[-_]"${version}"[-_.]*) ;;
        *)
            echo "not of version ${version}, left out: ${installer}" >&2
            continue
            ;;
    esac
    case "${installer}" in
        *_amd64.deb)   platform=linux-x86_64-deb ;;
        *_arm64.deb)   platform=linux-aarch64-deb ;;
        *.x86_64.rpm)  platform=linux-x86_64-rpm ;;
        *.aarch64.rpm) platform=linux-aarch64-rpm ;;
        *-x86_64.pkg)  platform=darwin-x86_64-pkg ;;
        *-arm64.pkg)   platform=darwin-aarch64-pkg ;;
        *-x64-*.msi)   platform=windows-x86_64-msi ;;
        *-arm64-*.msi) platform=windows-aarch64-msi ;;
        *)
            echo "not an installer of the app, left out: ${installer}" >&2
            continue
            ;;
    esac

    if [ ! -f "${directory}/${installer}" ]; then
        echo "signature without its installer: ${signature}" >&2
        exit 1
    fi

    manifest=$(jq \
        --arg platform "${platform}" \
        --arg url "${address}/${installer}" \
        --rawfile signature "${signature}" \
        '.platforms[$platform] = {url: $url, signature: ($signature | gsub("\\s+$"; ""))}' \
        <<< "${manifest}")
done

if [ "$(jq '.platforms | length' <<< "${manifest}")" -eq 0 ]; then
    echo "no signed installer of version ${version} in ${directory}" >&2
    exit 1
fi

echo "${manifest}"
