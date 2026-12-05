#!/usr/bin/env bash
# Unified Mail Box — deploy / update the live VPS install.
# Run on the VPS from the repo root:  bash deploy/deploy.sh
# First deploy: complete deploy/README.md steps 1-3 first (DNS, .env files).
set -e
cd "$(dirname "$0")/.."

BRANCH="${BRANCH:-testing}"

echo "==> Pulling $BRANCH ..."
git fetch origin
git checkout "$BRANCH"
git pull origin "$BRANCH"

# .env files are never committed — they must exist on the VPS already.
if [ ! -f backend/.env ]; then
  echo "ERROR: backend/.env is missing. Copy deploy/.env.backend.example to backend/.env and fill it in."
  exit 1
fi
if [ ! -f frontend/.env.production ]; then
  echo "ERROR: frontend/.env.production is missing. Copy deploy/.env.frontend.example to frontend/.env.production and fill it in."
  exit 1
fi

echo "==> Backend: install + Prisma + build ..."
cd backend
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:push
pnpm build
cd ..

echo "==> Frontend: install + build ..."
cd frontend
pnpm install --frozen-lockfile
# NEXT_PUBLIC_API_URL=/api comes from frontend/.env.production (build-time).
pnpm build
cd ..

echo "==> Restarting with PM2 ..."
pm2 startOrReload deploy/ecosystem.config.js --update-env
pm2 save

echo "==> Reloading Nginx ..."
sudo nginx -t && sudo systemctl reload nginx

echo "==> Done. Check:"
echo "    https://tpanel.techsolutionor.com"
echo "    https://mail.techsolutionor.com"
echo "    https://superadminpanel.techsolutionor.com"
echo "    Backend health: curl http://127.0.0.1:7070/health"
echo "    Backend direct: https://mailbackend.techsolutionor.com/health"
