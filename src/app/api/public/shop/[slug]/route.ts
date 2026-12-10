import { NextResponse } from 'next/server';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { DEFAULT_MAX_FILE_MB, DEFAULT_MAX_ORDER_MB } from '@/lib/constants';
import { recordTraffic } from '@/lib/daily-summary';
import { ensureCleanupScheduler } from '@/lib/cleanup';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  await ensurePrismaWal();
  ensureCleanupScheduler();

  const { slug: rawSlug } = await params;
  const slug = (rawSlug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  const shop = await prisma.shop.findUnique({
    where: { slug },
  });

  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  // Record view in traffic metrics (throttled per IP/shop so bots cannot inflate stats)
  const ip = getClientIp(req);
  if (checkRateLimit(`shop-view:${ip}:${shop.id}`, 10, 60 * 1000)) {
    void recordTraffic(shop.id, 'view');
  }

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
