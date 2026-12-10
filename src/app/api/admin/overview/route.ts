import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '@/lib/db';
import { isAdminAuthenticated } from '@/lib/auth';
import { getIstDateString, getIstLastNDates } from '@/lib/time';
import { FILES_DIR } from '@/lib/constants';
import { ensureCleanupScheduler } from '@/lib/cleanup';

async function getDirSizeBytes(dir: string): Promise<number> {
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return 0;
  }

  let total = 0;
  const BATCH_SIZE = 32;
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = entries.slice(i, i + BATCH_SIZE);
    const stats = await Promise.all(
      batch.map((name) => fs.stat(path.join(dir, name)).catch(() => null))
    );
    for (const s of stats) {
      if (s?.isFile()) total += s.size;
    }
  }
  return total;
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  ensureCleanupScheduler();

  const todayIst = getIstDateString();
  const last14 = getIstLastNDates(14);

  const [shops, summaries, traffic, announcements, logs, settings, activeFilesCount, activeDiskBytes] =
    await Promise.all([
      prisma.shop.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { orders: true } },
        },
      }),
      prisma.dailySummary.findMany({
        where: { dateIst: { in: last14 } },
        orderBy: { dateIst: 'asc' },
      }),
      prisma.trafficMetric.findMany({
        where: { dateIst: { in: last14 } },
        orderBy: { dateIst: 'asc' },
      }),
      prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
      prisma.adminLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      prisma.globalSetting.findUnique({ where: { id: 1 } }),
      prisma.orderFile.count({ where: { isDeleted: false } }),
      getDirSizeBytes(FILES_DIR),
    ]);

  // Per-shop aggregates
  const shopTotals = await prisma.dailySummary.groupBy({
    by: ['shopId'],
    _sum: {
      totalOrders: true,
      completedOrders: true,
      rejectedOrders: true,
      bwPages: true,
      colorPages: true,
      totalFiles: true,
      totalBytes: true,
    },
  });

  const trafficByShop = await prisma.trafficMetric.groupBy({
    by: ['shopId'],
    _sum: { views: true, uploads: true },
  });

  const shopList = shops.map((s) => {
    const sum = shopTotals.find((t) => t.shopId === s.id)?._sum;
    const traf = trafficByShop.find((t) => t.shopId === s.id)?._sum;
    return {
      id: s.id,
      name: s.name,
      cityArea: s.cityArea,
      address: s.address,
      area: s.area,
      city: s.city,
      state: s.state,
      pincode: s.pincode,
      slug: s.slug,
      ownerName: s.ownerName,
      phone: s.phone,
      email: s.email,
      estDailyOrders: s.estDailyOrders,
      status: s.status,
      isPaused: s.isPaused,
      createdAt: s.createdAt,
      totalOrders: sum?.totalOrders ?? 0,
      completedOrders: sum?.completedOrders ?? 0,
      rejectedOrders: sum?.rejectedOrders ?? 0,
      totalPages: (sum?.bwPages ?? 0) + (sum?.colorPages ?? 0),
      totalFiles: sum?.totalFiles ?? 0,
      totalBytes: Number(sum?.totalBytes ?? 0),
      views: traf?.views ?? 0,
      uploads: traf?.uploads ?? 0,
    };
  });

  // Daily chart data (14 days)
  const chartData = [...last14].reverse().map((dateIst) => {
    const daySums = summaries.filter((s) => s.dateIst === dateIst);
    const dayTraf = traffic.filter((t) => t.dateIst === dateIst);
    return {
      dateIst,
      orders: daySums.reduce((acc, cur) => acc + cur.totalOrders, 0),
      pages: daySums.reduce((acc, cur) => acc + cur.bwPages + cur.colorPages, 0),
      views: dayTraf.reduce((acc, cur) => acc + cur.views, 0),
      uploads: dayTraf.reduce((acc, cur) => acc + cur.uploads, 0),
    };
  });

  const todayOrders = summaries
    .filter((s) => s.dateIst === todayIst)
    .reduce((acc, cur) => acc + cur.totalOrders, 0);
  const overallViews = shopList.reduce((a, b) => a + b.views, 0);
  const overallBytes = shopList.reduce((a, b) => a + b.totalBytes, 0);

  return NextResponse.json({
    stats: {
      totalShops: shops.length,
      activeShops: shops.filter((s) => s.status === 'ACTIVE').length,
      pendingShops: shops.filter((s) => s.status === 'PENDING').length,
      todayOrders,
      activeFilesOnDisk: activeFilesCount,
      activeDiskBytes,
      overallBytesProcessed: overallBytes,
      overallViews,
    },
    shops: shopList,
    chartData,
    announcements,
    logs,
    settings,
  });
}
