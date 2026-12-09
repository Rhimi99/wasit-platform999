#!/usr/bin/env bash
# EDGE-01 — توليد نطاقات Cloudflare الرسمية والتحقق منها.
#
# قراءة فقط افتراضيًا: يجلب القائمتين الرسميتين، يتحقق من صحتهما، ويكتب ملفًا
# نصيًا + بصمة. لا يعدّل nginx ولا جدارًا ناريًا ولا أي إعداد إنتاجي.
#
# الاستخدام:
#   ./deploy/edge/sync-cloudflare-ranges.sh                 # اكتب إلى /tmp وقارن
#   ./deploy/edge/sync-cloudflare-ranges.sh --out DIR       # حدّد مجلد الإخراج
#   ./deploy/edge/sync-cloudflare-ranges.sh --compare FILE  # قارن بقائمة مُثبَّتة
#
# الخروج: 0 = نجح ولا فرق · 10 = نجح وهناك فرق · 1 = فشل جلب/تحقق
set -uo pipefail

OUT_DIR="${TMPDIR:-/tmp}/wasit-edge"
COMPARE_FILE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT_DIR="${2:?--out needs a directory}"; shift 2 ;;
    --compare) COMPARE_FILE="${2:?--compare needs a file}"; shift 2 ;;
    -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 1 ;;
  esac
done

mkdir -p "$OUT_DIR" || exit 1

fetch() {
  curl -fsS --max-time 20 --retry 2 "$1" || return 1
}

V4="$(fetch https://www.cloudflare.com/ips-v4)" || { echo "failed: ips-v4" >&2; exit 1; }
V6="$(fetch https://www.cloudflare.com/ips-v6)" || { echo "failed: ips-v6" >&2; exit 1; }

# تحقق: كل سطر CIDR صالح، والعدد داخل نطاق معقول (يمنع استجابة HTML/خطأ صفحة).
validate() {
  local label="$1" body="$2" min="$3"
  local count=0 line
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    if ! printf '%s' "$line" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}/[0-9]{1,2}$|^[0-9a-fA-F:]+/[0-9]{1,3}$'; then
      echo "invalid $label entry: $line" >&2
      return 1
    fi
    count=$((count + 1))
  done <<< "$body"
  if [ "$count" -lt "$min" ]; then
    echo "$label looks incomplete: $count entries (< $min)" >&2
    return 1
  fi
  echo "$count"
}

V4_COUNT="$(validate v4 "$V4" 10)" || exit 1
V6_COUNT="$(validate v6 "$V6" 5)" || exit 1

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
V4_FILE="$OUT_DIR/cloudflare-ips-v4.txt"
V6_FILE="$OUT_DIR/cloudflare-ips-v6.txt"
NGINX_FILE="$OUT_DIR/cloudflare-real-ip.conf"

printf '%s\n' "$V4" | sed '/^$/d' > "$V4_FILE"
printf '%s\n' "$V6" | sed '/^$/d' > "$V6_FILE"

{
  echo "# generated $STAMP from https://www.cloudflare.com/ips-v4 and /ips-v6"
  sed '/^$/d' "$V4_FILE" | sed 's/^/set_real_ip_from /; s/$/;/'
  sed '/^$/d' "$V6_FILE" | sed 's/^/set_real_ip_from /; s/$/;/'
  echo "real_ip_header CF-Connecting-IP;"
  echo "real_ip_recursive on;"
} > "$NGINX_FILE"

SHA="$(cat "$V4_FILE" "$V6_FILE" | sha256sum | awk '{print $1}')"
{
  echo "generated_at=$STAMP"
  echo "ipv4_count=$V4_COUNT"
  echo "ipv6_count=$V6_COUNT"
  echo "sha256=$SHA"
} > "$OUT_DIR/cloudflare-ranges.meta"

echo "ipv4=$V4_COUNT ipv6=$V6_COUNT sha256=$SHA"
echo "wrote: $V4_FILE $V6_FILE $NGINX_FILE"

if [ -n "$COMPARE_FILE" ]; then
  if [ ! -r "$COMPARE_FILE" ]; then
    echo "cannot read --compare file: $COMPARE_FILE" >&2
    exit 1
  fi
  if diff -u "$COMPARE_FILE" "$V4_FILE" >/dev/null 2>&1; then
    echo "no drift against $COMPARE_FILE"
    exit 0
  fi
  echo "DRIFT detected against $COMPARE_FILE — review before touching production:" >&2
  diff -u "$COMPARE_FILE" "$V4_FILE" >&2 || true
  exit 10
fi

exit 0
