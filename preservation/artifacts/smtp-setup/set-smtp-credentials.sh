#!/usr/bin/env bash
# Write Gmail SMTP credentials into the git-ignored server env file.
# Nothing is echoed, nothing reaches shell history, nothing is committed.
#
#   bash /workspace/smtp-setup/set-smtp-credentials.sh
#
# Override the target with ENV_FILE=... (used by the self-test).
set -euo pipefail

ENV_FILE="${ENV_FILE:-/workspace/project/wasit-platform999/packages/server/.env}"

printf 'Gmail address (full, e.g. wasit.platform@gmail.com): '
read -r SMTP_USER_IN
printf 'App password (16 chars, input hidden): '
read -r -s SMTP_PASS_IN
printf '\n'

SMTP_USER_IN="$(printf '%s' "$SMTP_USER_IN" | tr -d '[:space:]')"
SMTP_PASS_IN="$(printf '%s' "$SMTP_PASS_IN" | tr -d '[:space:]')"

case "$SMTP_USER_IN" in
  *@gmail.com|*@googlemail.com) ;;
  *) echo "ERROR: not a Gmail address" >&2; exit 1 ;;
esac
if [ "${#SMTP_PASS_IN}" -ne 16 ]; then
  echo "ERROR: app password must be 16 characters (got ${#SMTP_PASS_IN})" >&2
  exit 1
fi

umask 077
mkdir -p "$(dirname "$ENV_FILE")"
[ -f "$ENV_FILE" ] || : > "$ENV_FILE"

TMP="$(mktemp "${ENV_FILE}.XXXXXX")"
grep -vE '^(MAIL_TRANSPORT|MAIL_FROM|SMTP_HOST|SMTP_PORT|SMTP_SECURE|SMTP_USER|SMTP_PASSWORD)=' "$ENV_FILE" > "$TMP" || true
cat >> "$TMP" <<EOF
# --- Gmail SMTP (added $(date -u +%Y-%m-%dT%H:%M:%SZ)) ---
# MAIL_TRANSPORT stays 'log' until the GM approves real delivery.
MAIL_TRANSPORT=log
MAIL_FROM=WASIT BUSINESS GLOBAL <${SMTP_USER_IN}>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=${SMTP_USER_IN}
SMTP_PASSWORD=${SMTP_PASS_IN}
EOF

mv "$TMP" "$ENV_FILE"
chmod 600 "$ENV_FILE"

echo "OK: credentials written to $ENV_FILE (mode 600, git-ignored)"
echo "MAIL_TRANSPORT=log → real delivery stays OFF"
echo "Next: node /workspace/smtp-setup/verify-smtp.cjs"
