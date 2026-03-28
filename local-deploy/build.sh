#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

echo "▶ Compilando frontend..."
# PORT y BASE_PATH son requeridos por vite.config.ts aunque solo sea para compilar
PORT=9999 BASE_PATH=/ pnpm --filter @workspace/trading-hub run build

echo "▶ Compilando servidor API..."
pnpm --filter @workspace/api-server run build

echo "▶ Copiando frontend al servidor..."
mkdir -p artifacts/api-server/public
rm -rf artifacts/api-server/public/*
cp -r artifacts/trading-hub/dist/public/* artifacts/api-server/public/

echo "✔ Build completado"
