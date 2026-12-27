#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

MODE="${1:-all}"

usage() {
  cat <<'EOF'
Usage: ./start.sh [all|hub|dashboard|website|--help]

Starts the Drip-Sense prototype services locally (not a medical device).

Modes:
  all         Start Hub API (:8080), Ward Dashboard (:5173), and Website (:3000) [default]
  hub         Start Hub API + Simulator only (:8080)
  dashboard   Start Hub API (:8080) + Ward Dashboard (:5173)
  website     Start Public Showcase Website only (:3000)

Local dev dashboard accounts (simulator defaults):
  nurse / nurse12345
  admin / admin12345
EOF
}

case "$MODE" in
  -h|--help|help)
    usage
    exit 0
    ;;
  all|hub|dashboard|website)
    ;;
  *)
    echo "Unknown mode: $MODE" >&2
    usage
    exit 1
    ;;
esac

if ! command -v node >/dev/null 2>&1; then
  echo "Error: node is not installed. Please install Node.js 22.5+ (Node 24 LTS recommended)." >&2
  exit 1
fi

NODE_OK="$(node -e 'const [maj,min]=process.versions.node.split(".").map(Number); console.log(maj>22 || (maj===22 && min>=5) ? "1" : "0");')"
if [[ "$NODE_OK" != "1" ]]; then
  echo "Error: Node.js $(node -v) detected. Node.js 22.5+ is required for built-in node:sqlite." >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/node_modules" ]]; then
  echo "Installing workspace dependencies..."
  npm install --no-audit --no-fund
fi

# Build shared packages if any dist folder is missing
if [[ ! -f "$ROOT_DIR/packages/contracts/dist/index.js" || ! -f "$ROOT_DIR/packages/sim-core/dist/index.js" || ! -f "$ROOT_DIR/packages/ui/dist/index.js" ]]; then
  echo "Building shared packages (@drip-sense/contracts, sim-core, ui)..."
  npm --workspace @drip-sense/contracts run build
  npm --workspace @drip-sense/sim-core run build
  npm --workspace @drip-sense/ui run build
fi

# Optional local hub env overrides (parse KEY=VALUE lines without executing shell code)
if [[ -f "$ROOT_DIR/apps/hub/.env" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    if [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]]; then
      key="${BASH_REMATCH[1]}"
      val="${BASH_REMATCH[2]}"
      if [[ "$val" =~ ^\"(.*)\"$ || "$val" =~ ^\'(.*)\'$ ]]; then
        val="${BASH_REMATCH[1]}"
      fi
      export "$key=$val"
    fi
  done < "$ROOT_DIR/apps/hub/.env"
fi

PIDS=()

cleanup() {
  local code=$?
  trap - INT TERM EXIT
  if [[ ${#PIDS[@]} -gt 0 ]]; then
    echo ""
    echo "Stopping Drip-Sense services..."
    for pid in "${PIDS[@]}"; do
      kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    done
    wait "${PIDS[@]}" 2>/dev/null || true
  fi
  exit "$code"
}

trap cleanup INT TERM EXIT

set -m

start_service() {
  local name="$1"
  local color="$2"
  shift 2
  local reset
  reset="$(printf '\033[0m')"
  (
    "$@" 2>&1 | awk -v prefix="${color}[${name}]${reset} " '{print prefix $0; fflush()}'
  ) &
  PIDS+=("$!")
}

BLUE="$(printf '\033[0;36m')"
GREEN="$(printf '\033[0;32m')"
MAGENTA="$(printf '\033[0;35m')"

echo ""
echo "=============================================================="
echo "  Drip-Sense Local Dev Launcher (prototype — not for patients)"
echo "=============================================================="

if [[ "$MODE" == "all" || "$MODE" == "hub" || "$MODE" == "dashboard" ]]; then
  echo "  • Hub API & Simulator : http://127.0.0.1:${PORT:-8080}  (/healthz, /openapi.json)"
  start_service "hub" "$BLUE" npm run dev:hub
fi

if [[ "$MODE" == "all" || "$MODE" == "dashboard" ]]; then
  echo "  • Ward Dashboard      : http://localhost:5173"
  echo "    Dev logins          : nurse / nurse12345  |  admin / admin12345"
  start_service "dashboard" "$GREEN" npm run dev:dashboard
fi

if [[ "$MODE" == "all" || "$MODE" == "website" ]]; then
  echo "  • Showcase Website    : http://localhost:3000"
  echo "    Interactive Sandbox : http://localhost:3000/demo"
  echo "    3D Hardware CAD     : http://localhost:3000/hardware"
  start_service "website" "$MAGENTA" npm run dev:website
fi

echo "=============================================================="
echo "  Press Ctrl+C to stop all running services."
echo ""

wait
