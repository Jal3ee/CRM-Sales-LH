#!/usr/bin/env bash
# Read-only inventory, before any package/configuration changes.
set -euo pipefail
printf '\nOS\n'; cat /etc/os-release
printf '\nIdentity\n'; id
printf '\nArchitecture\n'; uname -m
printf '\nMemory\n'; free -m
printf '\nDisk\n'; df -h /
printf '\nListening ports\n'; sudo -n ss -ltnp
printf '\nExisting service state\n'
systemctl is-active nginx apache2 caddy postgresql docker 2>/dev/null || true
if command -v pg_lsclusters >/dev/null; then pg_lsclusters; fi
if command -v node >/dev/null; then node --version; fi
if command -v npm >/dev/null; then npm --version; fi
if command -v ufw >/dev/null; then sudo -n ufw status; fi
