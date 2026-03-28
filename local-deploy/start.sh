#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
PID_FILE="$SCRIPT_DIR/server.pid"
LOG_FILE="$SCRIPT_DIR/server.log"
ENV_FILE="$PROJECT_DIR/.env.local"

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "⚠️  El servidor ya está corriendo (PID: $(cat "$PID_FILE"))"
  echo "   Usa ./local-deploy/stop.sh para detenerlo primero."
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "❌ No se encontró .env.local. Ejecuta primero: ./local-deploy/setup.sh"
  exit 1
fi

# Exportar todas las variables del .env.local al entorno
set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

cd "$PROJECT_DIR/artifacts/api-server"

echo "▶ Iniciando Under Tracker..."

PORT="${PORT:-8080}" \
NODE_ENV=production \
DATABASE_URL="$DATABASE_URL" \
SESSION_SECRET="$SESSION_SECRET" \
COOKIE_SECURE="${COOKIE_SECURE:-false}" \
node --enable-source-maps ./dist/index.mjs >> "$LOG_FILE" 2>&1 &

echo $! > "$PID_FILE"

sleep 1

if kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo ""
  echo "✅ Under Tracker iniciado correctamente"
  echo ""
  echo "   URL:     http://localhost:${PORT:-8080}"
  echo "   PID:     $(cat "$PID_FILE")"
  echo "   Logs:    $LOG_FILE"
  echo ""
  echo "   Para detener: ./local-deploy/stop.sh"
else
  echo "❌ El servidor no pudo iniciarse. Revisa los logs:"
  echo "   $LOG_FILE"
  rm -f "$PID_FILE"
  exit 1
fi
