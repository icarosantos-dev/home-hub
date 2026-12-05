#!/usr/bin/env bash
# Installs a pinned gitleaks release (checksum verified) and scans the whole git history.
# --redact keeps matched secrets out of the public CI log (docs/12 > Dados pessoais).
set -euo pipefail

VERSION="8.30.1"
SHA256="551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"
ARCHIVE="gitleaks_${VERSION}_linux_x64.tar.gz"
WORKDIR="$(mktemp -d)"

curl --fail --silent --show-error --location \
  "https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/${ARCHIVE}" \
  --output "${WORKDIR}/${ARCHIVE}"
echo "${SHA256}  ${WORKDIR}/${ARCHIVE}" | sha256sum --check --quiet
tar -xzf "${WORKDIR}/${ARCHIVE}" -C "${WORKDIR}" gitleaks
"${WORKDIR}/gitleaks" git --redact --no-banner . || {
  echo "gitleaks found possible secrets (details redacted)"
  exit 1
}
echo "gitleaks ok"
