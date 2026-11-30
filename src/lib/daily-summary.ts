import { prisma } from './db';
import { getIstDateString, getIstHourString } from './time';

export async function recordOrderCreatedInSummary(params: {
  shopId: number;
  fileCount: number;
  bytes: number;
  bwPages: number;
  colorPages: number;
}) {
  const dateIst = getIstDateString();
  const hour = getIstHourString();

  const existing = await prisma.dailySummary.findUnique({
    where: { shopId_dateIst: { shopId: params.shopId, dateIst } },
  });

  if (!existing) {
    const hourlyCounts: Record<string, number> = { [hour]: 1 };
    await prisma.dailySummary.create({
      data: {
        shopId: params.shopId,
        dateIst,
        totalOrders: 1,
        pendingOrders: 1,
        totalFiles: params.fileCount,
        totalBytes: BigInt(params.bytes),
        bwPages: params.bwPages,
        colorPages: params.colorPages,
        hourlyCounts: JSON.stringify(hourlyCounts),
      },
    });
    return;
  }

  let hourly: Record<string, number> = {};
  try {
    hourly = JSON.parse(existing.hourlyCounts || '{}');
  } catch {
    hourly = {};
  }
  hourly[hour] = (hourly[hour] || 0) + 1;

  await prisma.dailySummary.update({
    where: { id: existing.id },
    data: {
      totalOrders: { increment: 1 },
      pendingOrders: { increment: 1 },
      totalFiles: { increment: params.fileCount },
      totalBytes: { increment: BigInt(params.bytes) },
      bwPages: { increment: params.bwPages },
      colorPages: { increment: params.colorPages },
      hourlyCounts: JSON.stringify(hourly),
    },
  });
}

export async function recordOrderStatusChangeInSummary(params: {
  shopId: number;
  dateIst: string;
  previousStatus: string;
  newStatus: 'done' | 'rejected' | 'cancelled';
}) {
  const existing = await prisma.dailySummary.findUnique({
    where: { shopId_dateIst: { shopId: params.shopId, dateIst: params.dateIst } },
  });
  if (!existing) return;

  const wasPending = ['new', 'accepted', 'printing'].includes(params.previousStatus);
  await prisma.dailySummary.update({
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
  const existing = await prisma.trafficMetric.findFirst({
    where: { shopId, dateIst },
  });

  if (!existing) {
    await prisma.trafficMetric.create({
      data: {
        shopId,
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
