#!/bin/sh
set -e

mkdir -p /app/data /app/data/uploads/_tus /app/data/uploads/files /app/data/uploads/thumbnails /app/data/uploads/logos

FIRST_BOOT=0
if [ ! -f /app/data/printdock.db ]; then
  FIRST_BOOT=1
fi

echo "[Printdock] Syncing Prisma schema..."
npx prisma db push --skip-generate

if [ "$FIRST_BOOT" = "1" ]; then
  echo "[Printdock] First boot detected — running initial seed..."
  npx tsx prisma/seed.ts
fi

echo "[Printdock] Starting Next.js server on port ${PORT:-3000}..."
exec ./node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
