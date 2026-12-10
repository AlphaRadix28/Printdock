import { notFound } from 'next/navigation';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { DEFAULT_MAX_FILE_MB, DEFAULT_MAX_ORDER_MB } from '@/lib/constants';
import { recordTraffic } from '@/lib/daily-summary';
import { ensureCleanupScheduler } from '@/lib/cleanup';
import { CustomerPrintApp } from '@/components/customer/CustomerPrintApp';

export const dynamic = 'force-dynamic';

export default async function ShopCustomerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await ensurePrismaWal();
  ensureCleanupScheduler();

  const shop = await prisma.shop.findUnique({
    where: { slug },
  });

  if (!shop) {
    notFound();
  }

  void recordTraffic(shop.id, 'view');
  const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });

  let paperSizes: string[] = ['A4', 'Passport Size'];
  try {
    paperSizes = JSON.parse(shop.allowedPaperSizes);
  } catch {
    // ignore
  }

  return (
    <CustomerPrintApp
      shop={{
        id: shop.id,
        name: shop.name,
        cityArea: shop.cityArea,
        slug: shop.slug || slug,
        logoPath: shop.logoPath,
        status: shop.status,
        isPaused: shop.isPaused,
        maxFileSizeMb: shop.maxFileSizeMb ?? globalSettings?.defaultMaxFileMb ?? DEFAULT_MAX_FILE_MB,
        maxOrderSizeMb: shop.maxOrderSizeMb ?? globalSettings?.defaultMaxOrderMb ?? DEFAULT_MAX_ORDER_MB,
        paperSizes,
      }}
    />
  );
}
