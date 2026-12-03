import { NextResponse } from 'next/server';
import fs from 'node:fs';
import { prisma } from '@/lib/db';
import { FILES_DIR, STORAGE_ROOT, TUS_DIR } from '@/lib/constants';
import { ensureStorageDirs } from '@/lib/file-processor';

export const dynamic = 'force-dynamic';

export async function GET() {
  let dbOk = false;
  let storageOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  try {
    ensureStorageDirs();
    fs.accessSync(STORAGE_ROOT, fs.constants.W_OK);
    fs.accessSync(FILES_DIR, fs.constants.W_OK);
    fs.accessSync(TUS_DIR, fs.constants.W_OK);
    storageOk = true;
  } catch {
    storageOk = false;
  }

  const healthy = dbOk && storageOk;
  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      db: dbOk,
      storage: storageOk,
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
