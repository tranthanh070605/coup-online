#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-3000}"
TUNNEL_NAME="${TUNNEL_NAME:-coup-online}"
PUBLIC_URL="${PUBLIC_URL:-https://thanhgames0706.dpdns.org}"
CLOUDFLARED_PROTOCOL="${CLOUDFLARED_PROTOCOL:-}"

SERVER_PID=""
TUNNEL_PID=""

cleanup() {
  local code=$?
  echo ""
  echo "Đang dừng server và Cloudflare Tunnel..."
  if [[ -n "$TUNNEL_PID" ]] && kill -0 "$TUNNEL_PID" 2>/dev/null; then
    kill "$TUNNEL_PID" 2>/dev/null || true
    wait "$TUNNEL_PID" 2>/dev/null || true
  fi
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  echo "Đã dừng sạch."
  exit "$code"
}
trap cleanup INT TERM EXIT

if ! command -v node >/dev/null 2>&1; then
  echo "Lỗi: Chưa tìm thấy node trong PATH." >&2
  exit 1
fi
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Lỗi: Chưa tìm thấy cloudflared trong PATH." >&2
  exit 1
fi

echo "1) Đang khởi động game server tại http://localhost:${PORT} ..."
(cd "$APP_DIR" && PORT="$PORT" node server.js) &
SERVER_PID=$!

for _ in $(seq 1 20); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "Lỗi: node server.js đã thoát bất ngờ." >&2
    exit 1
  fi
  if curl -fsS --max-time 2 "http://localhost:${PORT}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

CF_ARGS=(tunnel)
if [[ -n "$CLOUDFLARED_PROTOCOL" ]]; then
  CF_ARGS+=(--protocol "$CLOUDFLARED_PROTOCOL")
fi
CF_ARGS+=(run "$TUNNEL_NAME")

echo "2) Đang mở Cloudflare Named Tunnel '${TUNNEL_NAME}' ..."
cloudflared "${CF_ARGS[@]}" &
TUNNEL_PID=$!

echo ""
echo "========================================================="
echo "  Game đang mở công khai tại: ${PUBLIC_URL}"
echo "  Kiểm tra sức khỏe server:   ${PUBLIC_URL}/health"
echo "  Nhấn Ctrl+C để tắt cả server lẫn tunnel."
echo "========================================================="
echo ""

wait -n "$SERVER_PID" "$TUNNEL_PID"
