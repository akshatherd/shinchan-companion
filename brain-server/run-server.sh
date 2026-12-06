#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ] || ! .venv/bin/python -c 'import sys' >/dev/null 2>&1; then python3 -m venv --clear .venv; fi
.venv/bin/python -m pip install --disable-pip-version-check -r requirements.txt
[ -f .env ] || cp .env.example .env
exec .venv/bin/python -m uvicorn main:app --host "${MUSE_HOST:-0.0.0.0}" --port "${MUSE_PORT:-8000}" --reload
