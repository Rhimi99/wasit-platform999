#!/usr/bin/env bash
# Verifies that every line added by a pre-existing uncommitted diff is still
# present, verbatim, in the working-tree file. Prevents silently losing work
# that was never committed.
#
# usage: verify-baseline.sh <file> <baseline-additions.txt>
set -u

file="${1:-}"
additions="${2:-}"

if [ -z "$file" ] || [ -z "$additions" ]; then
  echo "usage: $0 <file> <baseline-additions.txt>" >&2
  exit 2
fi
if [ ! -f "$file" ]; then echo "file not found: $file" >&2; exit 2; fi
if [ ! -f "$additions" ]; then echo "additions file not found: $additions" >&2; exit 2; fi

total=0
missing=0
while IFS= read -r line; do
  [ -z "$line" ] && continue
  total=$((total + 1))
  if ! grep -Fxq -- "$line" "$file"; then
    echo "MISSING: $line"
    missing=$((missing + 1))
  fi
done < "$additions"

if [ "$missing" -eq 0 ]; then
  echo "OK: all $total baseline lines present"
  exit 0
fi
echo "FAIL: $missing of $total baseline lines missing"
exit 1
