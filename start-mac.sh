#!/usr/bin/env bash
set -e

PORT="${1:-8080}"
cd "$(dirname "$0")"

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')

echo "====================================================="
echo "  ⚽ 小球员第一视角足球闯关 Demo 已在 Mac 上启动！"
echo "-----------------------------------------------------"
echo "  💻 Mac 本机浏览器访问:  http://localhost:${PORT}"
if [ -n "$LAN_IP" ]; then
  echo "  📱 iPad Safari 访问:    http://${LAN_IP}:${PORT}  (连同一 Wi-Fi)"
fi
echo "  提示: 在 iPad Safari 打开后点 [分享 -> 添加到主屏幕] 即可全屏运行！"
echo "  按 Ctrl+C 停止服务。"
echo "====================================================="

python3 -m http.server "${PORT}" --bind 0.0.0.0
