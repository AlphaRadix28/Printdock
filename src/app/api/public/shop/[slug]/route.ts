import { NextResponse } from 'next/server';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { DEFAULT_MAX_FILE_MB, DEFAULT_MAX_ORDER_MB } from '@/lib/constants';
import { recordTraffic } from '@/lib/daily-summary';
import { ensureCleanupScheduler } from '@/lib/cleanup';

export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  await ensurePrismaWal();
  ensureCleanupScheduler();

  const shop = await prisma.shop.findUnique({
    where: { slug: params.slug },
  });

  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  // Record view in traffic metrics
  void recordTraffic(shop.id, 'view');

  const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  let paperSizes: string[] = ['A4', 'Passport Size'];
  try {
    paperSizes = JSON.parse(shop.allowedPaperSizes);
  } catch {
    // keep default
  }

  return NextResponse.json({
    id: shop.id,
    name: shop.name,
    cityArea: shop.cityArea,
    slug: shop.slug,
    logoPath: shop.logoPath,
    status: shop.status, // ACTIVE | DISABLED | PENDING
    isPaused: shop.isPaused,
    maxFileSizeMb: shop.maxFileSizeMb ?? globalSettings?.defaultMaxFileMb ?? DEFAULT_MAX_FILE_MB,
    maxOrderSizeMb: shop.maxOrderSizeMb ?? globalSettings?.defaultMaxOrderMb ?? DEFAULT_MAX_ORDER_MB,
    paperSizes,
  });
}
