#!/usr/bin/env bash
# runs the shop server and starts it again 5 seconds after it stops.
#   bash scripts/start-shop.sh             port 3000
#   PORT=3100 bash scripts/start-shop.sh
# the systemd unit in docs/shop-setup.md runs this on boot
cd "$(dirname "$0")/.." || exit 1
PORT="${PORT:-3000}"

if [ ! -f .next/BUILD_ID ]; then
  echo "There's no build yet. Run bash scripts/update-shop.sh or pnpm build first."
  exit 1
fi
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then
  echo "Something is already running on port $PORT. The server is probably already going (systemctl status yoeyar)."
  exit 1
fi

mkdir -p data
echo "yoeyar server on port $PORT. Log: data/server.log"

while true; do
  # keep one old log so it doesn't grow forever
  if [ "$(stat -c %s data/server.log 2>/dev/null || echo 0)" -gt 5000000 ]; then
    mv -f data/server.log data/server.old.log
  fi
  echo "$(date '+%F %T') starting on port $PORT" >> data/server.log
  pnpm start -p "$PORT" -H 0.0.0.0 >> data/server.log 2>&1
  code=$?
  echo "$(date '+%F %T') stopped with code $code, starting again in 5 seconds" >> data/server.log
  sleep 5
done
