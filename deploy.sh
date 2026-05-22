#!/usr/bin/env bash
set -euo pipefail

# AI-Trader Deployment Script (Render or VPS)
# Deploy to Render: push to GitHub, Render auto-deploys via render.yaml
# Deploy to VPS: bash deploy.sh [--port 3000]
# Requires: Node.js 20+, git, npm

PORT="${2:-3000}"
APP_DIR="$HOME/trading-dashboard"
LOG_DIR="$HOME/logs"

echo "=== AI-Trader Deployment ==="
echo "Platform: ${RENDER:-"VPS/Manual"}"

# Skip build steps on Render — Render handles build via render.yaml
if [ -n "${RENDER:-}" ]; then
  echo "Render detected. Build is handled by Render's build pipeline."
  echo "Ensure RENDER=true is set in Render environment variables."
  echo "The background engine will start automatically via instrumentation.ts."
  exit 0
fi

# 1. Clone/pull latest code
if [ -d "$APP_DIR" ]; then
  echo "[1/5] Pulling latest code..."
  cd "$APP_DIR" && git pull
else
  echo "[1/5] Cloning repository..."
  git clone https://github.com/z4fwan/trading.git "$APP_DIR"
  cd "$APP_DIR"
fi

# 2. Install dependencies
echo "[2/5] Installing dependencies..."
npm ci --omit=dev

# 3. Create .env if missing
if [ ! -f .env ]; then
  echo "[3/5] Creating .env file..."
  cat > .env << 'ENVEOF'
# Required - Supabase for persistence
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_KEY=

# Auth - set both variants for compatibility
NEXT_PUBLIC_ADMIN_EMAIL=admin@example.com
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=your-secure-password
NEXT_PUBLIC_ADMIN_PASSWORD=your-secure-password
ENVEOF
  echo "  >> Edit .env with your credentials before running"
  exit 1
fi

# 4. Build
echo "[4/5] Building production bundle..."
npm run build

# 5. Start with PM2 (production process manager)
echo "[5/5] Starting server on port $PORT..."
mkdir -p "$LOG_DIR"
if command -v pm2 &>/dev/null; then
  pm2 delete ai-trader 2>/dev/null || true
  pm2 start node_modules/.bin/next --name "ai-trader" -- start --port "$PORT"
  pm2 save
else
  echo "  >> PM2 not found, installing..."
  npm install -g pm2
  pm2 start node_modules/.bin/next --name "ai-trader" -- start --port "$PORT"
  pm2 save
fi

echo ""
echo "=== Deployment Complete ==="
echo "  URL:      http://$(curl -s ifconfig.me):$PORT"
echo "  Health:   http://localhost:$PORT/api/health"
echo "  Logs:     pm2 logs ai-trader"
echo "  Monitor:  pm2 monit"
echo "  Restart:  pm2 restart ai-trader"
echo ""
echo "Set up PM2 to auto-start on boot:"
echo "  pm2 startup"
