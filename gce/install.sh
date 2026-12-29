#!/bin/bash
# First install only. Run via sudo in the extracted, root-owned release.
set -euo pipefail
umask 077
cd /opt/opencielo
test "$(id -u)" = 0
test ! -e /var/lib/opencielo/opencielo.sqlite
test ! -e /etc/opencielo/runtime.cred
test -f src/server.js
test -f web/index.html
command -v systemd-creds >/dev/null
export DEBIAN_FRONTEND=noninteractive
apt-get -qq update
apt-get -qq install -y --no-install-recommends ca-certificates curl xz-utils
tmp=$(mktemp -d)
trap 'rm -f "$tmp/node.tar.xz"; rmdir "$tmp"' EXIT
curl -fsS --retry 3 --proto '=https' -o "$tmp/node.tar.xz" https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz
echo "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  $tmp/node.tar.xz" | sha256sum -c -
tar -xJf "$tmp/node.tar.xz" --strip-components=2 node-v24.24.0-linux-x64/bin/node
chown -R root:root /opt/opencielo
chmod -R u=rwX,go=rX /opt/opencielo
chmod 755 node
./node --version
if ! id opencielo >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/opencielo --shell /usr/sbin/nologin opencielo
fi
install -d -o opencielo -g opencielo -m 0700 /var/lib/opencielo
install -d -m 0700 /etc/opencielo
install -m 0644 gce/opencielo.service /etc/systemd/system/opencielo.service
systemctl daemon-reload
systemd-analyze verify opencielo.service
