#!/bin/bash
set -e

echo "========================================"
echo "    UnderTracker - Deploy (Ubuntu)"
echo "========================================"

# Moverse al directorio del script
cd "$(dirname "$0")"

# ─── Verificar Node.js ────────────────────────────────────────────────────────
if ! command -v node &> /dev/null; then
    echo ""
    echo "Node.js no encontrado. Instalando via NodeSource..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
fi
NODE_VER=$(node -v | sed 's/v//' | cut -d'.' -f1)
if [ "$NODE_VER" -lt 18 ]; then
    echo "ERROR: Node.js 18+ requerido. Version actual: $(node -v)"
    exit 1
fi
echo "[OK] Node.js $(node -v) detectado."

# ─── Asegurar que pnpm esté en el PATH si ya fue instalado antes ──────────────
export PNPM_HOME="$HOME/.local/share/pnpm"
export PATH="$PNPM_HOME:$PATH"

# ─── Verificar / instalar pnpm ────────────────────────────────────────────────
if ! command -v pnpm &> /dev/null; then
    echo "pnpm no encontrado. Instalando via instalador oficial..."
    curl -fsSL https://get.pnpm.io/install.sh | sh -
    export PNPM_HOME="$HOME/.local/share/pnpm"
    export PATH="$PNPM_HOME:$PATH"
    if ! command -v pnpm &> /dev/null; then
        echo "ERROR: No se pudo instalar pnpm. Intentalo manualmente: curl -fsSL https://get.pnpm.io/install.sh | sh -"
        exit 1
    fi
fi
echo "[OK] pnpm $(pnpm -v) detectado."

# ─── Si DATABASE_URL ya está definido, saltar instalación de PostgreSQL ───────
if [ -n "$DATABASE_URL" ]; then
    echo "[OK] DATABASE_URL ya configurado. Omitiendo instalacion de PostgreSQL."
    APP_PORT="${PORT:-3000}"
    export PORT="$APP_PORT"
    goto_build=true
fi

if [ -z "$goto_build" ]; then

# ─── Verificar si PostgreSQL está instalado ───────────────────────────────────
if command -v psql &> /dev/null; then
    echo "[OK] PostgreSQL detectado."
    echo ""
    echo "Ingresa la contrasena del usuario 'postgres' (Enter si no tiene):"
    read -r -s PG_PASS

    if [ -z "$PG_PASS" ]; then
        sudo -u postgres createdb undertracker 2>/dev/null || true
        export DATABASE_URL="postgresql://postgres:@localhost:5432/undertracker"
    else
        PGPASSWORD="$PG_PASS" createdb -U postgres undertracker 2>/dev/null || true
        export DATABASE_URL="postgresql://postgres:${PG_PASS}@localhost:5432/undertracker"
    fi
    echo "[OK] Base de datos lista."

else
    echo ""
    echo "PostgreSQL no encontrado. Instalando via apt..."
    sudo apt-get update -qq
    sudo apt-get install -y postgresql postgresql-contrib

    sudo systemctl start postgresql
    sudo systemctl enable postgresql

    PG_DEFAULT_PASS="undertracker"
    sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD '${PG_DEFAULT_PASS}';" 2>/dev/null
    sudo -u postgres createdb undertracker 2>/dev/null || true

    export DATABASE_URL="postgresql://postgres:${PG_DEFAULT_PASS}@localhost:5432/undertracker"
    echo "[OK] PostgreSQL instalado. Contrasena del superusuario: ${PG_DEFAULT_PASS}"
fi

# ─── Puerto ───────────────────────────────────────────────────────────────────
APP_PORT="${PORT:-3000}"
export PORT="$APP_PORT"

fi # fin bloque goto_build

# ─── Instalar dependencias ────────────────────────────────────────────────────
echo ""
echo "Instalando dependencias..."
pnpm install

# ─── Aplicar esquema de base de datos ─────────────────────────────────────────
echo ""
echo "Aplicando esquema de base de datos..."
pnpm --filter @workspace/db run push-force

# ─── Insertar usuario por defecto (si no existe) ──────────────────────────────
echo ""
echo "Verificando usuario inicial..."
DATABASE_URL="$DATABASE_URL" pnpm --filter @workspace/scripts run seed-user

# ─── Crear carpetas necesarias ────────────────────────────────────────────────
echo ""
echo "Creando carpetas de datos..."
mkdir -p artifacts/api-server/estrategias/backtesting
mkdir -p artifacts/api-server/estrategias/journal
mkdir -p artifacts/api-server/backups
echo "[OK] Carpetas listas."

# ─── Compilar frontend ────────────────────────────────────────────────────────
echo ""
echo "Compilando frontend..."
NODE_ENV=production PORT=3000 BASE_PATH=/ pnpm --filter @workspace/trading-hub run build

# ─── Copiar frontend al servidor API ──────────────────────────────────────────
echo ""
echo "Copiando archivos del frontend al servidor..."
rm -rf artifacts/api-server/public
mkdir -p artifacts/api-server/public
cp -r artifacts/trading-hub/dist/public/. artifacts/api-server/public/

# ─── Compilar servidor API ────────────────────────────────────────────────────
echo ""
echo "Compilando servidor API..."
pnpm --filter @workspace/api-server run build

# ─── SESSION_SECRET ───────────────────────────────────────────────────────────
# Se guarda en .env para que sea siempre el mismo (no invalida sesiones al reiniciar)
ENV_FILE="$(dirname "$0")/.env"
if [ -z "$SESSION_SECRET" ]; then
    if [ -f "$ENV_FILE" ] && grep -q "SESSION_SECRET=" "$ENV_FILE"; then
        export SESSION_SECRET="$(grep 'SESSION_SECRET=' "$ENV_FILE" | cut -d'=' -f2-)"
        echo "[OK] SESSION_SECRET cargado desde .env"
    else
        export SESSION_SECRET="$(openssl rand -hex 48 2>/dev/null || cat /dev/urandom | tr -dc 'a-f0-9' | head -c 96)"
        echo "SESSION_SECRET=$SESSION_SECRET" >> "$ENV_FILE"
        echo "[OK] SESSION_SECRET generado y guardado en .env (no borrar este archivo)"
    fi
fi

# ─── Arrancar ─────────────────────────────────────────────────────────────────
APP_PORT="${PORT:-3000}"
echo ""
echo "========================================"
echo "  UnderTracker corriendo en puerto $APP_PORT"
echo "  Abre: http://localhost:$APP_PORT"
echo "  Usuario: under"
echo "  Carpeta backups automaticos: artifacts/api-server/backups/"
echo "========================================"
echo ""
cd artifacts/api-server
NODE_ENV=production PORT="$APP_PORT" \
    DATABASE_URL="$DATABASE_URL" \
    SESSION_SECRET="$SESSION_SECRET" \
    node --enable-source-maps ./dist/index.mjs
