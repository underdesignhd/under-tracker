#!/bin/bash
set -e

echo "========================================"
echo "    UnderTracker - Deploy (Linux/macOS)"
echo "========================================"

# Move to script directory so relative paths work
cd "$(dirname "$0")"

# ─── Check Node.js ────────────────────────────────────────────────────────────
if ! command -v node &> /dev/null; then
    echo ""
    echo "ERROR: Node.js is not installed."
    echo "Install it from https://nodejs.org (v20+ recommended)"
    exit 1
fi

NODE_VER=$(node -v | sed 's/v//' | cut -d'.' -f1)
if [ "$NODE_VER" -lt 18 ]; then
    echo "ERROR: Node.js 18+ is required. Found: $(node -v)"
    exit 1
fi
echo "Node.js $(node -v) detected."

# ─── Check / install pnpm ─────────────────────────────────────────────────────
if ! command -v pnpm &> /dev/null; then
    echo "pnpm not found. Installing via npm..."
    npm install -g pnpm
fi
echo "pnpm $(pnpm -v) detected."

# ─── DATABASE_URL ─────────────────────────────────────────────────────────────
if [ -z "$DATABASE_URL" ]; then
    echo ""
    echo "PostgreSQL connection string required."
    echo "  Format:  postgresql://USER:PASSWORD@HOST:PORT/DATABASE"
    echo "  Example: postgresql://postgres:password@localhost:5432/undertracker"
    read -r -p "DATABASE_URL: " DATABASE_URL
    if [ -z "$DATABASE_URL" ]; then
        echo "ERROR: DATABASE_URL cannot be empty."
        exit 1
    fi
fi
export DATABASE_URL

# ─── PORT ─────────────────────────────────────────────────────────────────────
APP_PORT="${PORT:-3000}"
export PORT="$APP_PORT"

# ─── Install dependencies ─────────────────────────────────────────────────────
echo ""
echo "Installing dependencies..."
pnpm install

# ─── Push database schema ─────────────────────────────────────────────────────
echo ""
echo "Applying database schema..."
pnpm --filter @workspace/db run push

# ─── Build frontend ───────────────────────────────────────────────────────────
echo ""
echo "Building frontend..."
PORT=3000 BASE_PATH=/ pnpm --filter @workspace/trading-hub run build

# ─── Copy frontend dist into api-server/public ────────────────────────────────
echo ""
echo "Copying frontend files to server..."
rm -rf artifacts/api-server/public
mkdir -p artifacts/api-server/public
cp -r artifacts/trading-hub/dist/public/. artifacts/api-server/public/

# ─── Build API server ─────────────────────────────────────────────────────────
echo ""
echo "Building API server..."
pnpm --filter @workspace/api-server run build

# ─── Launch ───────────────────────────────────────────────────────────────────
echo ""
echo "========================================"
echo "  UnderTracker running on port $APP_PORT"
echo "  Open: http://localhost:$APP_PORT"
echo "========================================"
echo ""
cd artifacts/api-server
NODE_ENV=production PORT="$APP_PORT" DATABASE_URL="$DATABASE_URL" \
    node --enable-source-maps ./dist/index.mjs
