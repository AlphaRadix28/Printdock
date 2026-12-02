import crypto from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { ensureCleanupScheduler } from '@/lib/cleanup';
import { OFFICE_EXTENSIONS } from '@/lib/constants';

export async function GET(req: Request) {
  await ensurePrismaWal();
  ensureCleanupScheduler();

  const shop = await getAuthenticatedShop();
  if (!shop) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (shop.status !== 'ACTIVE') {
    const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    return NextResponse.json(
      {
        error: 'Shop access disabled or pending.',
        code: shop.status === 'PENDING' ? 'ACCOUNT_PENDING' : 'ACCOUNT_DISABLED',
        adminPhone: globalSettings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210',
        adminEmail: globalSettings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech',
      },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const includeCompleted =
    searchParams.get('includeCompleted') === '1' || searchParams.get('includeCompleted') === 'true';
  const clientVersion = searchParams.get('version') || '';
  const ifNoneMatch = req.headers.get('if-none-match') || '';

  const now = new Date();

  // Fast metadata pass first so idle polls return tiny 304 / { changed: false }
  const [activeMeta, completedAgg, announcements] = await Promise.all([
    prisma.printOrder.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['new', 'accepted', 'printing'] },
      },
      select: {
        id: true,
        status: true,
        queuePosition: true,
        isRead: true,
        filesDeleted: true,
        idCardMergedPdf: true,
        updatedAt: true,
      },
      orderBy: [{ queuePosition: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.printOrder.aggregate({
      where: {
        shopId: shop.id,
        status: { in: ['done', 'rejected', 'cancelled'] },
      },
      _count: true,
      _max: { updatedAt: true },
    }),
    prisma.announcement.findMany({
      where: {
        isActive: true,
        startsAt: { lte: now },
        AND: [
          { OR: [{ targetShopId: null }, { targetShopId: shop.id }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const completedCount = completedAgg._count;
  const versionInput = JSON.stringify({
    ic: includeCompleted ? 1 : 0,
    p: shop.isPaused ? 1 : 0,
    a: activeMeta.map((o) => [
      o.id,
      o.status,
      o.queuePosition,
      o.isRead ? 1 : 0,
      o.filesDeleted ? 1 : 0,
      o.idCardMergedPdf ? 1 : 0,
      o.updatedAt.getTime(),
    ]),
    c: includeCompleted ? [completedCount, completedAgg._max.updatedAt?.getTime() ?? 0] : [completedCount],
    ann: announcements.map((a) => a.id),
  });
  const version = crypto.createHash('sha1').update(versionInput).digest('base64url');
  const etag = `"${version}"`;

  if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, 'Cache-Control': 'private, no-cache' },
    });
  }

  if (clientVersion && clientVersion === version) {
    return NextResponse.json(
      {
        changed: false,
        version,
        completedCount,
      },
      {
        headers: { ETag: etag, 'Cache-Control': 'private, no-cache' },
      }
    );
  }

  const [activeRaw, completedRaw] = await Promise.all([
    prisma.printOrder.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['new', 'accepted', 'printing'] },
      },
      include: { files: true },
      orderBy: [{ queuePosition: 'asc' }, { createdAt: 'asc' }],
    }),
    includeCompleted
      ? prisma.printOrder.findMany({
          where: {
            shopId: shop.id,
            status: { in: ['done', 'rejected', 'cancelled'] },
          },
          include: { files: true },
          orderBy: { updatedAt: 'desc' },
          take: 40,
        })
      : Promise.resolve(null),
  ]);

  const serializeOrder = (o: (typeof activeRaw)[number]) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    queuePosition: o.queuePosition,
    customerName: o.customerName,
    note: o.note,
    orderType: o.orderType,
    status: o.status,
    rejectReason: o.rejectReason,
    isRead: o.isRead,
    totalBytes: Number(o.totalBytes),
    totalPages: o.totalPages,
    bwPages: o.bwPages,
    colorPages: o.colorPages,
    idCardType: o.idCardType,
    idCardLayout: o.idCardLayout,
    idCardCopies: o.idCardCopies,
    idCardPrintMode: o.idCardPrintMode,
    hasMergedIdPdf: Boolean(o.idCardMergedPdf) && !o.filesDeleted,
    isIdCardPreparing: o.orderType === 'id_card' && !o.idCardMergedPdf && !o.filesDeleted,
    filesDeleted: o.filesDeleted,
    deleteFilesAt: o.deleteFilesAt,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    files: o.files.map((f) => {
      const ext = path.extname(f.storedName).replace('.', '').toLowerCase();
      const isConverting =
        !f.isDeleted &&
        !o.filesDeleted &&
        OFFICE_EXTENSIONS.has(ext) &&
        !f.printableName;
      return {
        id: f.id,
        originalName: f.originalName,
        mimeType: f.mimeType,
        sizeBytes: Number(f.sizeBytes),
        pageCount: f.pageCount,
        copies: f.copies,
        printMode: f.printMode,
        duplex: f.duplex,
        pageRange: f.pageRange,
        paperSize: f.paperSize,
        fileRole: f.fileRole,
        status: f.status,
        rejectReason: f.rejectReason,
        printedAt: f.printedAt,
        isDeleted: f.isDeleted,
        hasThumbnail: Boolean(f.thumbnailName),
        isConverting,
      };
    }),
  });

  const activeOrders = activeRaw.map(serializeOrder);
  const completedOrders = completedRaw ? completedRaw.map(serializeOrder) : undefined;
  const unreadCount = activeOrders.filter((o) => !o.isRead).length;

  return NextResponse.json(
    {
      changed: true,
      version,
      activeOrders,
      ...(completedOrders !== undefined ? { completedOrders } : {}),
      completedCount,
      unreadCount,
      isPaused: shop.isPaused,
      announcements,
    },
    {
      headers: { ETag: etag, 'Cache-Control': 'private, no-cache' },
    }
  );
}
