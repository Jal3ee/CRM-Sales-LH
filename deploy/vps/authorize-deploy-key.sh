#!/usr/bin/env bash
# Run from the provider console as ubuntu (with sudo) or root.
# Appends this public key; it does not remove existing keys or enable password SSH.
set -euo pipefail
key='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKj38oIzzEiblWealpIqZpeAdSOg0GN/ADF8AED64bxE crm-sales-lh-deploy'
home=$(getent passwd ubuntu | cut -d: -f6)
if [[ "$home" != /home/ubuntu ]]; then
  printf 'Unexpected ubuntu home; inspect the account before continuing.\n' >&2
  exit 1
fi
if [[ $EUID -eq 0 ]]; then
  install -d -m 700 -o ubuntu -g ubuntu "$home/.ssh"
  touch "$home/.ssh/authorized_keys"
  if ! grep -qxF "$key" "$home/.ssh/authorized_keys"; then printf '%s\n' "$key" >> "$home/.ssh/authorized_keys"; fi
  chown ubuntu:ubuntu "$home/.ssh/authorized_keys"
  chmod 600 "$home/.ssh/authorized_keys"
else
  if [[ $(id -un) != ubuntu ]]; then printf 'Run as ubuntu or root.\n' >&2; exit 1; fi
  install -d -m 700 "$home/.ssh"
  touch "$home/.ssh/authorized_keys"
  if ! grep -qxF "$key" "$home/.ssh/authorized_keys"; then printf '%s\n' "$key" >> "$home/.ssh/authorized_keys"; fi
  chmod 600 "$home/.ssh/authorized_keys"
fi
printf 'CRM deployment public key installed; other SSH keys retained.\n'
