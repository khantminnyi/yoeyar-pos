#!/usr/bin/env bash
# gets the latest code and builds it. the server has to be stopped first.
# data/ is never touched.
cd "$(dirname "$0")/.." || exit 1
PORT="${PORT:-3000}"

if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo "The server is still running on port $PORT. Stop it first (sudo systemctl stop yoeyar), then run this again."
  exit 1
fi

if git pull --ff-only && pnpm install --frozen-lockfile && pnpm build; then
  echo
  echo "Updated. Now start the server again: sudo systemctl start yoeyar, or restart the laptop."
else
  echo
  echo "The update stopped, the error is above. Don't start the server until it's sorted. data/ wasn't touched."
  exit 1
fi
