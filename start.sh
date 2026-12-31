#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "Starting Daily Proof (Free API + Manim + Neural TTS)..."
exec .venv/bin/python server.py
