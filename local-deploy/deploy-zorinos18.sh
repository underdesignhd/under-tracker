#!/bin/bash
# ============================================================
#  Under Tracker — Deploy para Zorin OS 18 (Ubuntu 24.04)
#  Uso: bash local-deploy/deploy-zorinos18.sh
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_DIR/.env.local"
PID_FILE="$SCRIPT_DIR/server.pid"
LOG_FILE="$SCRIPT_DIR/server.log"

DB_USER="undertracker"
DB_PASS="undertracker2025"
DB_NAME="undertracker"
APP_PORT=8080

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

ok()   { echo -e "${GREEN}✔${NC}  $*"; }
info() { echo -e "${YELLOW}▶${NC}  $*"; }

# Mantiene el terminal abierto si algo falla
fallo() {
  echo ""
  echo -e "${RED}✘  ERROR en el paso: $1${NC}"
  echo ""
  echo "  Revisa el mensaje de error de arriba."
  echo "  Presiona Enter para cerrar..."
  read -r
  exit 1
}

# Si el script termina inesperadamente, no cerrar el terminal
trap 'echo ""; echo "El script terminó inesperadamente. Presiona Enter para cerrar..."; read -r' ERR

echo ""
echo "  ╔══════════════════════════════════════╗"
echo "  ║   Under Tracker — Zorin OS 18        ║"
echo "  ╚══════════════════════════════════════╝"
echo ""

# ── PASO 1: Node.js 24 ────────────────────────────────────────
NODE_OK=false
if command -v node &>/dev/null; then
  NODE_VER=$(node -v 2>/dev/null | cut -d. -f1 | tr -d 'v')
  [ "$NODE_VER" -ge 20 ] 2>/dev/null && NODE_OK=true
fi

if [ "$NODE_OK" = false ]; then
  info "Instalando Node.js 24..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - || fallo "descarga de NodeSource"
  sudo apt-get install -y nodejs || fallo "instalación de Node.js"
  ok "Node.js $(node -v) instalado"
else
  ok "Node.js ya instalado: $(node -v)"
fi

# ── PASO 2: pnpm ──────────────────────────────────────────────
if ! command -v pnpm &>/dev/null; then
  info "Instalando pnpm..."
  PNPM_OK=false
  if sudo corepack enable 2>/dev/null && corepack prepare pnpm@latest --activate 2>/dev/null; then
    PNPM_OK=true
    ok "pnpm instalado via corepack"
  fi
  if [ "$PNPM_OK" = false ]; then
    npm install -g pnpm || fallo "instalación de pnpm"
    ok "pnpm instalado via npm"
  fi
else
  ok "pnpm ya instalado: $(pnpm -v)"
fi

# ── PASO 3: PostgreSQL ────────────────────────────────────────
if ! command -v psql &>/dev/null; then
  info "Instalando PostgreSQL..."
  sudo apt-get install -y postgresql postgresql-contrib || fallo "instalación de PostgreSQL"
  ok "PostgreSQL instalado"
else
  ok "PostgreSQL ya instalado"
fi

info "Iniciando servicio PostgreSQL..."
sudo systemctl enable postgresql 2>/dev/null || true
sudo systemctl start  postgresql  2>/dev/null || true
sleep 2

# ── PASO 4: Usuario y base de datos ───────────────────────────
info "Configurando base de datos..."

USER_EXISTS=$(sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" 2>/dev/null | tr -d ' \n' || echo "")
if [ "$USER_EXISTS" != "1" ]; then
  sudo -u postgres psql -c "CREATE USER $DB_USER WITH PASSWORD '$DB_PASS';" || fallo "crear usuario de BD"
  ok "Usuario de base de datos creado"
else
  ok "Usuario '$DB_USER' ya existe"
fi

DB_EXISTS=$(sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" 2>/dev/null | tr -d ' \n' || echo "")
if [ "$DB_EXISTS" != "1" ]; then
  sudo -u postgres psql -c "CREATE DATABASE $DB_NAME OWNER $DB_USER;" || fallo "crear base de datos"
  ok "Base de datos '$DB_NAME' creada"
else
  ok "Base de datos '$DB_NAME' ya existe"
fi

# PostgreSQL 15+ cambió los permisos del schema public — hay que concederlos explícitamente
# Esto es necesario en Ubuntu 24.04 / Zorin OS 18 que trae PostgreSQL 16
sudo -u postgres psql -d "$DB_NAME" -c "GRANT ALL ON SCHEMA public TO $DB_USER;" 2>/dev/null || true
sudo -u postgres psql -d "$DB_NAME" -c "ALTER SCHEMA public OWNER TO $DB_USER;" 2>/dev/null || true
ok "Permisos de esquema concedidos"

# ── PASO 5: Archivo .env.local ────────────────────────────────
if [ ! -f "$ENV_FILE" ]; then
  info "Creando configuración..."
  SECRET=$(openssl rand -hex 32 2>/dev/null || cat /dev/urandom | tr -dc 'a-f0-9' | head -c 64)
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgresql://$DB_USER:$DB_PASS@localhost:5432/$DB_NAME
SESSION_SECRET=$SECRET
COOKIE_SECURE=false
PORT=$APP_PORT
NODE_ENV=production
EOF
  ok "Archivo .env.local creado"
else
  ok ".env.local ya existe"
fi

# Exportar todas las variables al entorno
set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

# ── PASO 6: Dependencias del proyecto ─────────────────────────
info "Instalando dependencias (puede tardar unos minutos)..."
cd "$PROJECT_DIR"
NODE_ENV=development pnpm install || fallo "instalación de dependencias"
ok "Dependencias instaladas"

# ── PASO 7: Tablas de la base de datos ────────────────────────
info "Creando tablas en la base de datos..."
psql "$DATABASE_URL" <<'SQL'
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS strategies (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  section TEXT NOT NULL DEFAULT 'backtesting',
  folder_path TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS trades (
  id SERIAL PRIMARY KEY,
  strategy_id INTEGER NOT NULL REFERENCES strategies(id) ON DELETE CASCADE,
  instrument TEXT NOT NULL,
  trade_date TEXT NOT NULL,
  trade_time TEXT NOT NULL,
  result TEXT NOT NULL,
  image_filename TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS session (
  sid VARCHAR NOT NULL COLLATE "default",
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL,
  CONSTRAINT session_pkey PRIMARY KEY (sid) NOT DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX IF NOT EXISTS IDX_session_expire ON session (expire);
SQL

# Conceder permisos sobre todas las tablas y secuencias al usuario de la app
# (necesario en PostgreSQL 15+ / Ubuntu 24.04 donde las tablas pueden haber
# sido creadas por el superusuario postgres antes de los permisos de esquema)
sudo -u postgres psql -d "$DB_NAME" -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO $DB_USER;" 2>/dev/null || true
sudo -u postgres psql -d "$DB_NAME" -c "GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO $DB_USER;" 2>/dev/null || true
sudo -u postgres psql -d "$DB_NAME" -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO $DB_USER;" 2>/dev/null || true
sudo -u postgres psql -d "$DB_NAME" -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO $DB_USER;" 2>/dev/null || true
ok "Tablas listas y permisos completos"

# ── PASO 8: Usuario inicial ────────────────────────────────────
info "Creando usuario inicial..."
pnpm --filter @workspace/scripts run seed-user || true
ok "Usuario listo"

# ── PASO 9: Compilar frontend ──────────────────────────────────
info "Compilando frontend (puede tardar un momento)..."
PORT=9999 BASE_PATH=/ pnpm --filter @workspace/trading-hub run build || fallo "compilar frontend"
ok "Frontend compilado"

# ── PASO 10: Compilar servidor ─────────────────────────────────
info "Compilando servidor API..."
pnpm --filter @workspace/api-server run build || fallo "compilar servidor"
ok "Servidor compilado"

# ── PASO 11: Copiar archivos estáticos ────────────────────────
info "Preparando archivos estáticos..."
mkdir -p "$PROJECT_DIR/artifacts/api-server/public"
rm -rf "$PROJECT_DIR/artifacts/api-server/public/"*
cp -r "$PROJECT_DIR/artifacts/trading-hub/dist/public/"* "$PROJECT_DIR/artifacts/api-server/public/"
ok "Archivos listos"

# ── PASO 12: Instalar servicio systemd (arranque automatico) ──
info "Instalando servicio de arranque automatico..."

# Si habia una instancia manual corriendo, detenerla
if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  info "Deteniendo instancia anterior..."
  kill "$(cat "$PID_FILE")" 2>/dev/null || true
  rm -f "$PID_FILE"
  sleep 1
fi

# Generar el archivo de servicio con las rutas reales de esta instalacion
CURRENT_USER="$(whoami)"
NODE_BIN="$(which node)"
sed \
  -e "s|__USER__|$CURRENT_USER|g" \
  -e "s|__PROJECT_DIR__|$PROJECT_DIR|g" \
  "$SCRIPT_DIR/undertracker.service" \
  > /tmp/undertracker.service

# Ajustar la ruta de node en el archivo generado
sed -i "s|/usr/bin/node|$NODE_BIN|g" /tmp/undertracker.service

# Instalar el servicio en systemd
sudo cp /tmp/undertracker.service /etc/systemd/system/undertracker.service
sudo systemctl daemon-reload
sudo systemctl enable undertracker || fallo "activar servicio systemd"
sudo systemctl restart undertracker || fallo "iniciar servicio systemd"
sleep 3

# Verificar que el servicio este corriendo
if systemctl is-active --quiet undertracker; then
  trap - ERR
  echo ""
  echo "  ╔══════════════════════════════════════╗"
  echo "  ║   ✅  Under Tracker instalado        ║"
  echo "  ╚══════════════════════════════════════╝"
  echo ""
  echo -e "  URL:          ${GREEN}http://localhost:$APP_PORT${NC}"
  echo "  Usuario:      under"
  echo "  Contrasena:   1385Hdr1385*"
  echo ""
  echo "  El servicio arranca automaticamente con Zorin OS."
  echo ""
  echo "  Comandos utiles:"
  echo "    Ver estado:     sudo systemctl status undertracker"
  echo "    Ver logs:       sudo journalctl -u undertracker -f"
  echo "    Detener:        sudo systemctl stop undertracker"
  echo "    Desinstalar:    bash $SCRIPT_DIR/uninstall.sh"
  echo ""
  echo "  Presiona Enter para cerrar esta ventana..."
  read -r
else
  echo ""
  echo -e "${RED}✘${NC}  El servicio no pudo iniciarse."
  echo "   Revisa los logs: sudo journalctl -u undertracker -n 50"
  echo ""
  echo "  Presiona Enter para cerrar..."
  read -r
  exit 1
fi
