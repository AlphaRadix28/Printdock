import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { getIstDateString, getIstHourString } from './time';

type SummaryDbClient = Prisma.TransactionClient | typeof prisma;

function parseHourly(jsonStr: string | null | undefined): Record<string, number> {
  try {
    return JSON.parse(jsonStr || '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

export async function recordOrderCreatedInSummary(params: {
  shopId: number;
  fileCount: number;
  bytes: number;
  bwPages: number;
  colorPages: number;
}) {
  const dateIst = getIstDateString();
  const hour = getIstHourString();

  await prisma.$transaction(async (tx) => {
    const row = await tx.dailySummary.upsert({
      where: { shopId_dateIst: { shopId: params.shopId, dateIst } },
      create: {
        shopId: params.shopId,
        dateIst,
        totalOrders: 1,
        pendingOrders: 1,
        totalFiles: params.fileCount,
        totalBytes: BigInt(params.bytes),
        bwPages: params.bwPages,
        colorPages: params.colorPages,
        hourlyCounts: JSON.stringify({ [hour]: 1 }),
      },
      update: {
        totalOrders: { increment: 1 },
        pendingOrders: { increment: 1 },
        totalFiles: { increment: params.fileCount },
        totalBytes: { increment: BigInt(params.bytes) },
        bwPages: { increment: params.bwPages },
        colorPages: { increment: params.colorPages },
      },
    });

    // Only increment hourly bucket when row already existed (upsert create already initialized count=1)
    if (row.totalOrders > 1) {
      const hourly = parseHourly(row.hourlyCounts);
      hourly[hour] = (hourly[hour] || 0) + 1;
      await tx.dailySummary.update({
        where: { id: row.id },
        data: { hourlyCounts: JSON.stringify(hourly) },
      });
    }
  });
}

export async function recordOrderStatusChangeInSummary(
  params: {
    shopId: number;
    dateIst: string;
    previousStatus: string;
    newStatus: 'done' | 'rejected' | 'cancelled';
  },
  dbClient: SummaryDbClient = prisma
) {
  const existing = await dbClient.dailySummary.findUnique({
    where: { shopId_dateIst: { shopId: params.shopId, dateIst: params.dateIst } },
  });
  if (!existing) return;

  const wasPending = ['new', 'accepted', 'printing'].includes(params.previousStatus);
  await dbClient.dailySummary.update({
    where: { id: existing.id },
    data: {
      pendingOrders: wasPending && existing.pendingOrders > 0 ? { decrement: 1 } : undefined,
      completedOrders: params.newStatus === 'done' ? { increment: 1 } : undefined,
      rejectedOrders: params.newStatus === 'rejected' ? { increment: 1 } : undefined,
    },
  });
}

export async function recordTraffic(shopId: number | null, type: 'view' | 'upload') {
  const dateIst = getIstDateString();

  if (shopId !== null) {
    await prisma.trafficMetric.upsert({
      where: { shopId_dateIst: { shopId, dateIst } },
      create: {
        shopId,
        dateIst,
        views: type === 'view' ? 1 : 0,
        uploads: type === 'upload' ? 1 : 0,
      },
      update: {
        views: type === 'view' ? { increment: 1 } : undefined,
        uploads: type === 'upload' ? { increment: 1 } : undefined,
      },
    });
    return;
  }

  const existing = await prisma.trafficMetric.findFirst({
    where: { shopId: null, dateIst },
  });
  if (!existing) {
    await prisma.trafficMetric.create({
      data: {
        shopId: null,
        dateIst,
        views: type === 'view' ? 1 : 0,
        uploads: type === 'upload' ? 1 : 0,
      },
    });
    return;
  }
  await prisma.trafficMetric.update({
    where: { id: existing.id },
    data: {
      views: type === 'view' ? { increment: 1 } : undefined,
      uploads: type === 'upload' ? { increment: 1 } : undefined,
    },
  });
}

export function getBusiestHour(hourlyCountsJson: string): string {
  try {
    const parsed = JSON.parse(hourlyCountsJson || '{}') as Record<string, number>;
    let bestHour = '';
    let bestCount = 0;
    for (const [h, count] of Object.entries(parsed)) {
      if (count > bestCount) {
        bestCount = count;
        bestHour = h;
      }
    }
    if (!bestHour) return 'N/A';
    const hrNum = Number(bestHour);
    const suffix = hrNum >= 12 ? 'PM' : 'AM';
    const hr12 = hrNum % 12 === 0 ? 12 : hrNum % 12;
    return `${hr12}:00 ${suffix} (${bestCount} orders)`;
  } catch {
    return 'N/A';
  }
}
