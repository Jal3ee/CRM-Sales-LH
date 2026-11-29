#!/usr/bin/env bash
# Root-only maintenance for the dedicated PostgreSQL 16/crm cluster.
set -euo pipefail
tls=/etc/postgresql/16/crm/tls
pki=/etc/crm-sales-lh/pki
openssl x509 -checkend 5184000 -noout -in "$pki/ca.crt" >/dev/null || {
  echo 'CRM database CA expires within 60 days; administrator rotation required.' >&2
  exit 1
}
if openssl x509 -checkend 2592000 -noout -in "$tls/server.crt" >/dev/null; then
  echo 'CRM database certificate remains valid for more than 30 days.'
  exit 0
fi
work=$(mktemp -d "$pki/renew.XXXXXX")
trap 'rm -f -- "$work/server.csr" "$work/server.ext" "$work/server.crt"; rmdir -- "$work"' EXIT
openssl req -new -key "$tls/server.key" -subj '/CN=localhost' -out "$work/server.csr"
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > "$work/server.ext"
openssl x509 -req -in "$work/server.csr" -CA "$pki/ca.crt" -CAkey "$pki/ca.key" -CAcreateserial -days 365 -extfile "$work/server.ext" -out "$work/server.crt"
openssl verify -CAfile "$pki/ca.crt" -verify_hostname localhost "$work/server.crt"
install -o postgres -g postgres -m 644 "$work/server.crt" "$tls/server.crt.next"
mv -f -- "$tls/server.crt.next" "$tls/server.crt"
pg_ctlcluster 16 crm reload
echo 'CRM database TLS certificate renewed and configuration reloaded.'
