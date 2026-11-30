import { NextResponse } from 'next/server';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { ensureCleanupScheduler } from '@/lib/cleanup';

export async function GET() {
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
        adminEmail: globalSettings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.in',
      },
      { status: 403 }
    );
  }

  const [activeRaw, completedRaw, announcements] = await Promise.all([
    prisma.printOrder.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['new', 'accepted', 'printing'] },
      },
      include: { files: true },
      orderBy: [{ queuePosition: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.printOrder.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['done', 'rejected', 'cancelled'] },
      },
      include: { files: true },
      orderBy: { updatedAt: 'desc' },
      take: 40,
    }),
    prisma.announcement.findMany({
      where: {
        isActive: true,
        startsAt: { lte: new Date() },
        AND: [
          { OR: [{ targetShopId: null }, { targetShopId: shop.id }] },
          { OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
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
    filesDeleted: o.filesDeleted,
    deleteFilesAt: o.deleteFilesAt,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    files: o.files.map((f) => ({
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
    })),
  });

  const activeOrders = activeRaw.map(serializeOrder);
  const completedOrders = completedRaw.map(serializeOrder);
  const unreadCount = activeOrders.filter((o) => !o.isRead).length;

  return NextResponse.json({
    activeOrders,
    completedOrders,
    unreadCount,
    isPaused: shop.isPaused,
    announcements,
  });
}
