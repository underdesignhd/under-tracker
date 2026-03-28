#!/bin/bash
# ============================================================
#  Under Tracker — Desinstalacion completa
#  Uso: bash local-deploy/uninstall.sh
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="$PROJECT_DIR/.env.local"
SERVICE_NAME="undertracker"

DB_USER="undertracker"
DB_NAME="undertracker"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

ok()   { echo -e "${GREEN}✔${NC}  $*"; }
info() { echo -e "${YELLOW}▶${NC}  $*"; }
warn() { echo -e "${RED}⚠${NC}   $*"; }

echo ""
echo "  ╔══════════════════════════════════════╗"
echo "  ║   Under Tracker — Desinstalacion     ║"
echo "  ╚══════════════════════════════════════╝"
echo ""
echo -e "${YELLOW}ADVERTENCIA: Esta accion eliminara la aplicacion y todos sus datos.${NC}"
echo ""
read -rp "  ¿Estas seguro? Escribe 'SI' para confirmar: " CONFIRMAR

if [ "$CONFIRMAR" != "SI" ]; then
  echo ""
  echo "  Desinstalacion cancelada."
  echo ""
  read -r
  exit 0
fi

echo ""

# ── 1. Detener y desactivar el servicio ───────────────────────
info "Deteniendo el servicio..."
if systemctl is-active --quiet "$SERVICE_NAME" 2>/dev/null; then
  sudo systemctl stop "$SERVICE_NAME" 2>/dev/null || true
  ok "Servicio detenido"
else
  ok "El servicio no estaba activo"
fi

if systemctl is-enabled --quiet "$SERVICE_NAME" 2>/dev/null; then
  sudo systemctl disable "$SERVICE_NAME" 2>/dev/null || true
  ok "Servicio desactivado del arranque"
fi

# ── 2. Eliminar el archivo de servicio ───────────────────────
if [ -f "/etc/systemd/system/${SERVICE_NAME}.service" ]; then
  sudo rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
  sudo systemctl daemon-reload 2>/dev/null || true
  ok "Archivo de servicio eliminado"
fi

# ── 3. Eliminar base de datos ────────────────────────────────
info "Eliminando base de datos..."
sudo -u postgres psql -c "DROP DATABASE IF EXISTS $DB_NAME;" 2>/dev/null && ok "Base de datos '$DB_NAME' eliminada" || warn "No se pudo eliminar la base de datos"
sudo -u postgres psql -c "DROP USER IF EXISTS $DB_USER;" 2>/dev/null && ok "Usuario '$DB_USER' eliminado" || warn "No se pudo eliminar el usuario de BD"

# ── 4. Eliminar configuracion ────────────────────────────────
if [ -f "$ENV_FILE" ]; then
  rm -f "$ENV_FILE"
  ok "Configuracion .env.local eliminada"
fi

# ── 5. Preguntar si eliminar la carpeta del proyecto ─────────
echo ""
read -rp "  ¿Eliminar tambien la carpeta del proyecto ($PROJECT_DIR)? Escribe 'SI' para confirmar: " BORRAR_DIR

if [ "$BORRAR_DIR" = "SI" ]; then
  rm -rf "$PROJECT_DIR"
  echo ""
  echo "  ╔══════════════════════════════════════╗"
  echo "  ║   Under Tracker completamente        ║"
  echo "  ║   desinstalado y carpeta eliminada   ║"
  echo "  ╚══════════════════════════════════════╝"
  echo ""
  echo "  Presiona Enter para cerrar..."
  read -r
  exit 0
fi

echo ""
echo "  ╔══════════════════════════════════════╗"
echo "  ║   Under Tracker desinstalado         ║"
echo "  ║   La carpeta del proyecto se conserva║"
echo "  ╚══════════════════════════════════════╝"
echo ""
echo "  Para reinstalar: bash local-deploy/deploy-zorinos18.sh"
echo ""
echo "  Presiona Enter para cerrar..."
read -r
