import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { RETENTION_MS } from '@/lib/constants';
import { upsertTrackingStatus } from '@/lib/tracking-db';
import { recordOrderStatusChangeInSummary } from '@/lib/daily-summary';
import { getIstDateString } from '@/lib/time';

const actionSchema = z.object({
  action: z.enum(['open', 'mark_done', 'reject_order', 'mark_file_printed', 'reject_file']),
  fileId: z.string().optional(),
  reason: z.string().max(240).optional(),
});

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid action payload' }, { status: 400 });
    }

    const order = await prisma.printOrder.findFirst({
      where: { id: params.id, shopId: shop.id },
      include: { files: true },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const now = new Date();
    const { action, fileId, reason } = parsed.data;

    if (action === 'open') {
      const nextStatus = order.status === 'new' ? 'accepted' : order.status;
      const updated = await prisma.printOrder.update({
        where: { id: order.id },
        data: {
          isRead: true,
          openedAt: order.openedAt ?? now,
          status: nextStatus,
        },
      });
      if (shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: shop.slug,
          orderNumber: order.orderNumber,
          status: updated.status,
          rejectReason: updated.rejectReason,
          fileCount: order.files.length,
        });
      }
      return NextResponse.json({ ok: true, status: updated.status });
    }

    if (action === 'mark_done') {
      const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
      await prisma.printOrder.update({
        where: { id: order.id },
        data: {
          status: 'done',
          isRead: true,
          openedAt: order.openedAt ?? now,
          deleteFilesAt: deleteAt,
        },
      });
      await recordOrderStatusChangeInSummary({
        shopId: shop.id,
        dateIst: getIstDateString(order.createdAt),
        previousStatus: order.status,
        newStatus: 'done',
      });
      if (shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: shop.slug,
          orderNumber: order.orderNumber,
          status: 'done',
          rejectReason: null,
          fileCount: order.files.length,
        });
      }
      return NextResponse.json({ ok: true, status: 'done', deleteFilesAt: deleteAt });
    }

    if (action === 'reject_order') {
      const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
      const rejectReason = reason?.trim() || 'Rejected by shopkeeper';
      await prisma.printOrder.update({
        where: { id: order.id },
        data: {
          status: 'rejected',
          rejectReason,
          isRead: true,
          openedAt: order.openedAt ?? now,
          deleteFilesAt: deleteAt,
        },
      });
      await recordOrderStatusChangeInSummary({
        shopId: shop.id,
        dateIst: getIstDateString(order.createdAt),
        previousStatus: order.status,
        newStatus: 'rejected',
      });
      if (shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: shop.slug,
          orderNumber: order.orderNumber,
          status: 'rejected',
          rejectReason,
          fileCount: order.files.length,
        });
      }
      return NextResponse.json({ ok: true, status: 'rejected' });
    }

    if (action === 'mark_file_printed') {
      if (!fileId) {
        return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });
      }
      await prisma.orderFile.updateMany({
        where: { id: fileId, orderId: order.id },
        data: { status: 'printed', printedAt: now },
      });

      const refreshedFiles = await prisma.orderFile.findMany({ where: { orderId: order.id } });
      const activeFiles = refreshedFiles.filter((f) => f.status !== 'rejected');
      const allPrinted =
        activeFiles.length > 0 && activeFiles.every((f) => f.status === 'printed');

      const updateOrderData: Record<string, unknown> = {
        status: ['new', 'accepted'].includes(order.status) ? 'printing' : order.status,
        isRead: true,
        openedAt: order.openedAt ?? now,
      };

      // Start 30-minute timer as soon as the last active file in the order is printed!
      if (allPrinted && !order.deleteFilesAt) {
        updateOrderData.deleteFilesAt = new Date(
          now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT
        );
      }

      const updatedOrder = await prisma.printOrder.update({
        where: { id: order.id },
        data: updateOrderData,
      });

      if (shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: shop.slug,
          orderNumber: order.orderNumber,
          status: updatedOrder.status,
          rejectReason: updatedOrder.rejectReason,
          fileCount: refreshedFiles.length,
        });
      }

      return NextResponse.json({ ok: true, allPrinted, status: updatedOrder.status });
    }

    if (action === 'reject_file') {
      if (!fileId) {
        return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });
      }
      await prisma.orderFile.updateMany({
        where: { id: fileId, orderId: order.id },
        data: { status: 'rejected', rejectReason: reason?.trim() || 'Skipped by shopkeeper' },
      });

      const refreshedFiles = await prisma.orderFile.findMany({ where: { orderId: order.id } });
      const nonRejected = refreshedFiles.filter((f) => f.status !== 'rejected');
      if (nonRejected.length === 0) {
        // All files rejected -> reject entire order
        const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
        await prisma.printOrder.update({
          where: { id: order.id },
          data: {
            status: 'rejected',
            rejectReason: reason?.trim() || 'All files rejected',
            isRead: true,
            deleteFilesAt: deleteAt,
          },
        });
        await recordOrderStatusChangeInSummary({
          shopId: shop.id,
          dateIst: getIstDateString(order.createdAt),
          previousStatus: order.status,
          newStatus: 'rejected',
        });
        if (shop.slug) {
          upsertTrackingStatus({
            trackingToken: order.trackingToken,
            orderId: order.id,
            shopSlug: shop.slug,
            orderNumber: order.orderNumber,
            status: 'rejected',
            rejectReason: reason?.trim() || 'All files rejected',
            fileCount: refreshedFiles.length,
          });
        }
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('Order PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
