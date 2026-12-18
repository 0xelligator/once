#!/usr/bin/env bash
# Identical entry point for local review and CI.
set -euo pipefail
cd "$(dirname "$0")/.."
py="${PYTHON:-python3}"
"$py" -B build.py --check
"$py" -B -m unittest discover -s tests
"$py" -B tests/cross.py
(cd ledger && "$py" -B -m unittest discover -s tests)
if [[ "${1:-}" == "--browser" ]]; then
  "$py" -B tests/browser.py
  (cd ledger && "$py" -B tests/browser.py)
elif [[ $# -ne 0 ]]; then
  echo 'usage: bash scripts/check.sh [--browser]' >&2
  exit 2
fi
