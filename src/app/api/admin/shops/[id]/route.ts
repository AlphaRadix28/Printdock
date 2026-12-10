import { NextResponse } from 'next/server';
import path from 'node:path';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword, isAdminAuthenticated } from '@/lib/auth';
import { getBusiestHour } from '@/lib/daily-summary';
import { FILES_DIR, STORAGE_ROOT, THUMBS_DIR } from '@/lib/constants';
import { safeDeleteFile } from '@/lib/file-processor';

function parseShopId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const shopId = parseShopId(id);
  if (!shopId) {
    return NextResponse.json({ error: 'Invalid shop ID' }, { status: 400 });
  }
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  const [orders, history] = await Promise.all([
    prisma.printOrder.findMany({
      where: { shopId },
      include: { files: true },
      orderBy: { createdAt: 'desc' },
      take: 60,
    }),
    prisma.dailySummary.findMany({
      where: { shopId },
      orderBy: { dateIst: 'desc' },
    }),
  ]);

  return NextResponse.json({
    shop: {
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      ownerName: shop.ownerName,
      email: shop.email,
      phone: shop.phone,
      status: shop.status,
      createdAt: shop.createdAt,
    },
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customerName,
      note: o.note,
      orderType: o.orderType,
      status: o.status,
      rejectReason: o.rejectReason,
      totalBytes: Number(o.totalBytes),
      totalPages: o.totalPages,
      filesDeleted: o.filesDeleted,
      createdAt: o.createdAt,
      files: o.files.map((f) => ({
        id: f.id,
        originalName: f.originalName,
        mimeType: f.mimeType,
        sizeBytes: Number(f.sizeBytes),
        pageCount: f.pageCount,
        copies: f.copies,
        printMode: f.printMode,
        status: f.status,
        isDeleted: f.isDeleted,
      })),
    })),
    history: history.map((h) => ({
      dateIst: h.dateIst,
      totalOrders: h.totalOrders,
      completedOrders: h.completedOrders,
      rejectedOrders: h.rejectedOrders,
      pendingOrders: h.pendingOrders,
      bwPages: h.bwPages,
      colorPages: h.colorPages,
      totalFiles: h.totalFiles,
      totalBytes: Number(h.totalBytes),
      busiestHour: getBusiestHour(h.hourlyCounts),
    })),
  });
}

const patchSchema = z.object({
  action: z.enum(['approve', 'disable', 'enable', 'reset_password']),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, or hyphens')
    .optional(),
  newPassword: z.string().min(6).max(128).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const shopId = parseShopId(id);
  if (!shopId) {
    return NextResponse.json({ error: 'Invalid shop ID' }, { status: 400 });
  }
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { action, slug, newPassword } = parsed.data;

    if (action === 'approve') {
      const targetSlug = (slug || shop.slug || `shop-${shop.id}`).trim().toLowerCase();
      const dup = await prisma.shop.findFirst({
        where: { slug: targetSlug, id: { not: shopId } },
      });
      if (dup) {
        return NextResponse.json({ error: 'That URL slug is already taken!' }, { status: 409 });
      }
      await prisma.shop.update({
        where: { id: shopId },
        data: { status: 'ACTIVE', slug: targetSlug },
      });
      await prisma.adminLog.create({
        data: {
          action: 'APPROVE_SHOP',
          targetShopId: shopId,
          details: `Approved "${shop.name}" with slug /shop/${targetSlug}`,
        },
      });
      return NextResponse.json({ ok: true });
    }

    if (action === 'disable') {
      await prisma.shop.update({
        where: { id: shopId },
        data: { status: 'DISABLED', sessionVersion: { increment: 1 } },
      });
      await prisma.adminLog.create({
        data: {
          action: 'DISABLE_SHOP',
          targetShopId: shopId,
          details: `Disabled access for "${shop.name}"`,
        },
      });
      return NextResponse.json({ ok: true });
    }

    if (action === 'enable') {
      await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
      await prisma.adminLog.create({
        data: {
          action: 'ENABLE_SHOP',
          targetShopId: shopId,
          details: `Re-enabled access for "${shop.name}"`,
        },
      });
      return NextResponse.json({ ok: true });
    }

    if (action === 'reset_password') {
      if (!newPassword) {
        return NextResponse.json({ error: 'New password is required' }, { status: 400 });
      }
      const passwordHash = await hashPassword(newPassword);
      await prisma.shop.update({
        where: { id: shopId },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
      await prisma.adminLog.create({
        data: {
          action: 'RESET_PASSWORD',
          targetShopId: shopId,
          details: `Admin reset password for "${shop.name}"`,
        },
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('Admin shop PATCH error:', err);
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const shopId = parseShopId(id);
  if (!shopId) {
    return NextResponse.json({ error: 'Invalid shop ID' }, { status: 400 });
  }
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    include: { orders: { include: { files: true } } },
  });
  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  // Delete all uploaded files, thumbnails, merged PDFs, and shop logo on disk before DB cascade
  for (const order of shop.orders) {
    for (const f of order.files) {
      safeDeleteFile(FILES_DIR, f.storedName);
      if (f.printableName && f.printableName !== f.storedName) {
        safeDeleteFile(FILES_DIR, f.printableName);
      }
      safeDeleteFile(THUMBS_DIR, f.thumbnailName);
    }
    safeDeleteFile(FILES_DIR, order.idCardMergedPdf);
  }
  if (shop.logoPath) {
    const logoFile = path.basename(shop.logoPath);
    safeDeleteFile(path.join(STORAGE_ROOT, 'logos'), logoFile);
  }

  await prisma.shop.delete({ where: { id: shopId } });
  await prisma.adminLog.create({
    data: {
      action: 'DELETE_SHOP',
      targetShopId: shopId,
      details: `Deleted shop "${shop.name}" (${shop.email})`,
    },
  });

  return NextResponse.json({ ok: true });
}
