#!/bin/bash
set -e

echo "========================================"
echo "    UnderTracker - Actualizar (Ubuntu)"
echo "========================================"

cd "$(dirname "$0")"

# ─── pnpm en PATH ─────────────────────────────────────────────────────────────
export PNPM_HOME="$HOME/.local/share/pnpm"
export PATH="$PNPM_HOME:$PATH"

# ─── DATABASE_URL ─────────────────────────────────────────────────────────────
if [ -z "$DATABASE_URL" ]; then
    echo ""
    echo "Ingresa la contrasena de PostgreSQL que usaste al instalar"
    echo "(si fue con deploy-ubuntu.sh automatico, es: undertracker)"
    echo "Presiona Enter si no tiene contrasena:"
    read -r -s PG_PASS
    if [ -z "$PG_PASS" ]; then
        export DATABASE_URL="postgresql://postgres:@localhost:5432/undertracker"
    else
        export DATABASE_URL="postgresql://postgres:${PG_PASS}@localhost:5432/undertracker"
    fi
fi

# ─── Instalar nuevas dependencias (por si hay paquetes nuevos) ────────────────
echo ""
echo "[1/5] Instalando dependencias..."
pnpm install
echo "[OK] Dependencias actualizadas."

# ─── Actualizar schema de base de datos ──────────────────────────────────────
echo ""
echo "[2/5] Actualizando schema de la base de datos..."
pnpm --filter @workspace/db run push-force
echo "[OK] Schema actualizado."

# ─── Crear carpetas necesarias (backups, estrategias) ─────────────────────────
echo ""
echo "[3/5] Verificando carpetas de datos..."
mkdir -p artifacts/api-server/estrategias/backtesting
mkdir -p artifacts/api-server/estrategias/journal
mkdir -p artifacts/api-server/backups
echo "[OK] Carpetas listas."

# ─── Recompilar frontend ──────────────────────────────────────────────────────
echo ""
echo "[4/5] Recompilando frontend..."
NODE_ENV=production PORT=3000 BASE_PATH=/ pnpm --filter @workspace/trading-hub run build
rm -rf artifacts/api-server/public
mkdir -p artifacts/api-server/public
cp -r artifacts/trading-hub/dist/public/. artifacts/api-server/public/
echo "[OK] Frontend actualizado."

# ─── Recompilar servidor API ──────────────────────────────────────────────────
echo ""
echo "[5/5] Recompilando servidor API..."
pnpm --filter @workspace/api-server run build
echo "[OK] Servidor compilado."

# ─── SESSION_SECRET ───────────────────────────────────────────────────────────
ENV_FILE="$(dirname "$0")/.env"
if [ -z "$SESSION_SECRET" ]; then
    if [ -f "$ENV_FILE" ] && grep -q "SESSION_SECRET=" "$ENV_FILE"; then
        export SESSION_SECRET="$(grep 'SESSION_SECRET=' "$ENV_FILE" | cut -d'=' -f2-)"
        echo "[OK] SESSION_SECRET cargado desde .env"
    else
        export SESSION_SECRET="$(openssl rand -hex 48 2>/dev/null || cat /dev/urandom | tr -dc 'a-f0-9' | head -c 96)"
        echo "SESSION_SECRET=$SESSION_SECRET" >> "$ENV_FILE"
        echo "[OK] SESSION_SECRET generado y guardado en .env"
    fi
fi

APP_PORT="${PORT:-3000}"
echo ""
echo "========================================"
echo "  Arrancando en puerto $APP_PORT"
echo "  Abre: http://localhost:$APP_PORT"
echo "  Backups automaticos: artifacts/api-server/backups/"
echo "========================================"
echo ""
cd artifacts/api-server
NODE_ENV=production PORT="$APP_PORT" \
    DATABASE_URL="$DATABASE_URL" \
    SESSION_SECRET="$SESSION_SECRET" \
    node --enable-source-maps ./dist/index.mjs
