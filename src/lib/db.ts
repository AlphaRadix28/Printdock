import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaInitDone?: boolean;
};

function ensureDbDir() {
  const dbDir = path.resolve(process.cwd(), './data');
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
}

ensureDbDir();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export async function ensurePrismaWal() {
  if (globalForPrisma.prismaInitDone) return;
  globalForPrisma.prismaInitDone = true;
  try {
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
  } catch {
    // Ignore during build time when DB may not exist yet
  }
}
