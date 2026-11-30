import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { getIstDateString, getIstLastNDates } from '@/lib/time';
import { getBusiestHour } from '@/lib/daily-summary';

export async function GET() {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const todayIst = getIstDateString();
  const last7 = getIstLastNDates(7);

  const summaries = await prisma.dailySummary.findMany({
    where: {
      shopId: shop.id,
      dateIst: { in: last7 },
    },
    orderBy: { dateIst: 'desc' },
  });

  const todayRow = summaries.find((s) => s.dateIst === todayIst);

  const formatRow = (s: (typeof summaries)[number]) => ({
    dateIst: s.dateIst,
    totalOrders: s.totalOrders,
    completedOrders: s.completedOrders,
    rejectedOrders: s.rejectedOrders,
    pendingOrders: s.pendingOrders,
    bwPages: s.bwPages,
    colorPages: s.colorPages,
    totalFiles: s.totalFiles,
    totalBytes: Number(s.totalBytes),
    busiestHour: getBusiestHour(s.hourlyCounts),
  });

  return NextResponse.json({
    today: todayRow
      ? formatRow(todayRow)
      : {
          dateIst: todayIst,
          totalOrders: 0,
          completedOrders: 0,
          rejectedOrders: 0,
          pendingOrders: 0,
          bwPages: 0,
          colorPages: 0,
          totalFiles: 0,
          totalBytes: 0,
          busiestHour: 'N/A',
        },
    history: summaries.map(formatRow),
  });
}
