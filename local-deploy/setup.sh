#!/bin/bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "======================================"
echo "  Under Tracker — Instalación inicial"
echo "======================================"
echo ""

# ── 1. Node.js 24 ─────────────────────────────────────────────
if ! command -v node &>/dev/null || [[ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 20 ]]; then
  echo "▶ Instalando Node.js 24..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt install -y nodejs
else
  echo "✔ Node.js ya instalado: $(node -v)"
fi

# ── 2. pnpm ───────────────────────────────────────────────────
if ! command -v pnpm &>/dev/null; then
  echo "▶ Instalando pnpm (via corepack)..."
  # En Ubuntu 24.04 / Zorin OS 18, corepack es la forma recomendada
  sudo corepack enable
  corepack prepare pnpm@latest --activate 2>/dev/null || npm install -g pnpm
else
  echo "✔ pnpm ya instalado: $(pnpm -v)"
fi

# ── 3. PostgreSQL ─────────────────────────────────────────────
if ! command -v psql &>/dev/null; then
  echo "▶ Instalando PostgreSQL..."
  sudo apt install -y postgresql postgresql-contrib
  sudo systemctl enable postgresql
  sudo systemctl start postgresql
else
  echo "✔ PostgreSQL ya instalado"
  sudo systemctl start postgresql 2>/dev/null || true
fi

# ── 4. Base de datos ──────────────────────────────────────────
echo ""
echo "▶ Configurando base de datos..."

DB_USER="undertracker"
DB_PASS="undertracker2025"
DB_NAME="undertracker"

# set +e para que grep no interrumpa el script si no encuentra coincidencias
set +e
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" 2>/dev/null | grep -q 1
USER_EXISTS=$?
set -e

if [ $USER_EXISTS -ne 0 ]; then
  sudo -u postgres psql -c "CREATE USER $DB_USER WITH PASSWORD '$DB_PASS';"
  echo "✔ Usuario de base de datos creado"
else
  echo "✔ Usuario '$DB_USER' ya existe"
fi

set +e
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" 2>/dev/null | grep -q 1
DB_EXISTS=$?
set -e

if [ $DB_EXISTS -ne 0 ]; then
  sudo -u postgres psql -c "CREATE DATABASE $DB_NAME OWNER $DB_USER;"
  echo "✔ Base de datos '$DB_NAME' creada"
else
  echo "✔ Base de datos '$DB_NAME' ya existe"
fi

# ── 5. Archivo .env.local ─────────────────────────────────────
ENV_FILE="$PROJECT_DIR/.env.local"
if [ ! -f "$ENV_FILE" ]; then
  echo ""
  echo "▶ Creando archivo de configuración..."
  SECRET=$(openssl rand -hex 32 2>/dev/null || cat /dev/urandom | tr -dc 'a-f0-9' | head -c 64)
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgresql://$DB_USER:$DB_PASS@localhost:5432/$DB_NAME
SESSION_SECRET=$SECRET
COOKIE_SECURE=false
PORT=8080
NODE_ENV=production
EOF
  echo "✔ Creado: .env.local"
else
  echo "✔ .env.local ya existe, sin cambios"
fi

# Exportar variables del archivo .env.local a este proceso y a todos los subprocesos
set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a

# ── 6. Dependencias del proyecto ──────────────────────────────
echo ""
echo "▶ Instalando dependencias del proyecto..."
cd "$PROJECT_DIR"
# Desactivar NODE_ENV=production para que pnpm instale todas las dependencias (incluyendo devDeps)
NODE_ENV=development pnpm install

# ── 7. Tablas de la base de datos ─────────────────────────────
echo ""
echo "▶ Creando tablas..."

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
echo "✔ Tablas creadas"

# ── 8. Usuario inicial ────────────────────────────────────────
echo ""
echo "▶ Creando usuario inicial..."
# DATABASE_URL ya está exportado gracias al set -a anterior
pnpm --filter @workspace/scripts run seed-user
echo ""

# ── 9. Build inicial ──────────────────────────────────────────
echo "▶ Compilando proyecto (primera vez)..."
"$SCRIPT_DIR/build.sh"

echo ""
echo "======================================"
echo "  ✅ Instalación completada"
echo "======================================"
echo ""
echo "  Credenciales de acceso:"
echo "    Usuario:    under"
echo "    Contraseña: 1385Hdr1385*"
echo ""
echo "  Para iniciar la aplicación:"
echo "    ./local-deploy/start.sh"
echo ""
echo "  La app estará disponible en:"
echo "    http://localhost:8080"
echo ""
