#!/usr/bin/env bash

set -euo pipefail

VERSION=${1:-latest}

mkdir -p ./packages

declare -a BINARIES=(
    "./pkg/root/Applications/UpVPN Desktop.app/Contents/Resources/upvpn"
    "./pkg/root/Applications/UpVPN Desktop.app/Contents/Resources/upvpn-daemon"
    "./pkg/root/Applications/UpVPN Desktop.app/Contents/MacOS/upvpn-ui"
)

sd "APP_VERSION" "${VERSION}" "./pkg/root/Applications/UpVPN Desktop.app/Contents/Info.plist"
sd "APP_VERSION" "${VERSION}" ./pkg/Distribution


if [[ ! -z "${APPLICATION_SIGNING_IDENTITY:-}" ]] && [[ ! -z "${APPLE_TEAM_ID:-}" ]]; then
    for binary in "${BINARIES[@]}"
    do
        echo "Signing: ${binary}"
        codesign \
            --options runtime \
            --sign "${APPLICATION_SIGNING_IDENTITY}" \
            "${binary}"
    done
fi

pkgbuild  \
    --install-location /Applications \
    --identifier app.upvpn.macos \
    --version "${VERSION}" \
    --scripts "./pkg/scripts" \
    --root "./pkg/root/Applications" \
    --component-plist "./pkg/component.plist" \
    ./packages/app.upvpn.macos.pkg

productbuild \
    --distribution "./pkg/Distribution" \
    --resources "./pkg/Resources" \
    --package-path ./packages \
    "UpVPN-${VERSION}-unsigned.pkg"

if [ ! -z "${INSTALLER_SIGNING_IDENTITY:-}" ]; then
    echo "Signing pkg"
    productsign \
        --sign "${INSTALLER_SIGNING_IDENTITY}" \
        "UpVPN-${VERSION}-unsigned.pkg" "UpVPN-${VERSION}.pkg"
else
    mv "UpVPN-${VERSION}-unsigned.pkg" "UpVPN-${VERSION}.pkg"
fi
