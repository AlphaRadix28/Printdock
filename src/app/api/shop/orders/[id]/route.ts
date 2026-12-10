import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { FILES_DIR, RETENTION_MS, THUMBS_DIR } from '@/lib/constants';
import { safeDeleteFile } from '@/lib/file-processor';
import { upsertTrackingStatus } from '@/lib/tracking-db';
import { recordOrderStatusChangeInSummary } from '@/lib/daily-summary';
import { getIstDateString } from '@/lib/time';
import {
  ACTIVE_ORDER_STATUSES,
  canTransitionOrder,
  finalizeOrderDoneInTx,
  isOrderTerminal,
} from '@/lib/order-transitions';

const actionSchema = z.object({
  action: z.enum([
    'open',
    'mark_done',
    'reject_order',
    'mark_file_printed',
    'mark_idcard_printed',
    'reject_file',
  ]),
  fileId: z.string().optional(),
  reason: z.string().max(240).optional(),
});

function deleteOrderDiskFiles(
  orderType: string,
  idCardMergedPdf: string | null,
  files: Array<{
    storedName: string;
    printableName: string | null;
    thumbnailName: string | null;
  }>
) {
  const isIdCard = orderType === 'id_card';
  for (const f of files) {
    safeDeleteFile(FILES_DIR, f.storedName);
    if (f.printableName && f.printableName !== f.storedName && f.printableName !== idCardMergedPdf) {
      safeDeleteFile(FILES_DIR, f.printableName);
    }
    if (isIdCard) {
      safeDeleteFile(THUMBS_DIR, f.thumbnailName);
    }
  }
  safeDeleteFile(FILES_DIR, idCardMergedPdf);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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
      where: { id, shopId: shop.id },
      include: { files: true },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const now = new Date();
    const { action, fileId, reason } = parsed.data;

    if (action === 'open') {
      if (isOrderTerminal(order.status)) {
        return NextResponse.json({ ok: true, status: order.status, unchanged: true });
      }

      if (order.status === 'new' && canTransitionOrder('new', 'accepted')) {
        const res = await prisma.printOrder.updateMany({
          where: { id: order.id, shopId: shop.id, status: 'new' },
          data: {
            isRead: true,
            openedAt: order.openedAt ?? now,
            status: 'accepted',
          },
        });
        if (res.count === 1 && shop.slug) {
          upsertTrackingStatus({
            trackingToken: order.trackingToken,
            orderId: order.id,
            shopSlug: shop.slug,
            orderNumber: order.orderNumber,
            status: 'accepted',
            rejectReason: order.rejectReason,
            fileCount: order.files.length,
          });
        }
        const latest =
          res.count === 1
            ? 'accepted'
            : (await prisma.printOrder.findFirst({ where: { id: order.id }, select: { status: true } }))
                ?.status || order.status;
        return NextResponse.json({ ok: true, status: latest });
      }

      if (!order.isRead || !order.openedAt) {
        await prisma.printOrder.updateMany({
          where: { id: order.id, shopId: shop.id, status: { in: ACTIVE_ORDER_STATUSES } },
          data: { isRead: true, openedAt: order.openedAt ?? now },
        });
      }
      return NextResponse.json({ ok: true, status: order.status });
    }

    if (action === 'mark_done') {
      if (order.status === 'done') {
        return NextResponse.json({ ok: true, status: 'done', filesDeleted: true, idempotent: true });
      }
      if (!canTransitionOrder(order.status, 'done')) {
        return NextResponse.json(
          { error: `Order is already ${order.status}`, status: order.status },
          { status: 409 }
        );
      }

      const isIdCard = order.orderType === 'id_card';
      const transitioned = await prisma.$transaction(async (tx) => {
        const ok = await finalizeOrderDoneInTx(tx, {
          orderId: order.id,
          shopId: shop.id,
          previousStatus: order.status,
          openedAt: order.openedAt,
          createdAt: order.createdAt,
          now,
        });
        if (!ok) return false;

        await tx.orderFile.updateMany({
          where: { orderId: order.id },
          data: { isDeleted: true, ...(isIdCard ? { thumbnailName: null } : {}) },
        });
        return true;
      });

      if (!transitioned) {
        const fresh = await prisma.printOrder.findFirst({
          where: { id: order.id, shopId: shop.id },
          select: { status: true, filesDeleted: true },
        });
        if (fresh?.status === 'done') {
          return NextResponse.json({
            ok: true,
            status: 'done',
            filesDeleted: fresh.filesDeleted,
            idempotent: true,
          });
        }
        return NextResponse.json(
          { error: `Order is already ${fresh?.status || 'updated'}`, status: fresh?.status },
          { status: 409 }
        );
      }

      deleteOrderDiskFiles(order.orderType, order.idCardMergedPdf, order.files);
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
      return NextResponse.json({ ok: true, status: 'done', filesDeleted: true });
    }

    if (action === 'reject_order') {
      if (order.status === 'rejected') {
        return NextResponse.json({ ok: true, status: 'rejected', idempotent: true });
      }
      if (!canTransitionOrder(order.status, 'rejected')) {
        return NextResponse.json(
          { error: `Cannot reject order because it is already ${order.status}`, status: order.status },
          { status: 409 }
        );
      }

      const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
      const rejectReason = reason?.trim() || 'Rejected by shopkeeper';

      const transitioned = await prisma.$transaction(async (tx) => {
        const res = await tx.printOrder.updateMany({
          where: { id: order.id, shopId: shop.id, status: order.status },
          data: {
            status: 'rejected',
            rejectReason,
            isRead: true,
            openedAt: order.openedAt ?? now,
            deleteFilesAt: deleteAt,
          },
        });
        if (res.count !== 1) return false;

        await recordOrderStatusChangeInSummary(
          {
            shopId: shop.id,
            dateIst: getIstDateString(order.createdAt),
            previousStatus: order.status,
            newStatus: 'rejected',
          },
          tx
        );
        return true;
      });

      if (!transitioned) {
        const fresh = await prisma.printOrder.findFirst({
          where: { id: order.id, shopId: shop.id },
          select: { status: true },
        });
        if (fresh?.status === 'rejected') {
          return NextResponse.json({ ok: true, status: 'rejected', idempotent: true });
        }
        return NextResponse.json(
          { error: `Order is already ${fresh?.status || 'updated'}`, status: fresh?.status },
          { status: 409 }
        );
      }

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

    if (action === 'mark_idcard_printed') {
      if (order.orderType !== 'id_card') {
        return NextResponse.json({ error: 'Not an ID card order' }, { status: 400 });
      }
      if (order.status === 'done') {
        return NextResponse.json({ ok: true, allPrinted: true, status: 'done', idempotent: true });
      }
      if (isOrderTerminal(order.status)) {
        return NextResponse.json(
          { error: `Order is already ${order.status}`, status: order.status },
          { status: 409 }
        );
      }

      const result = await prisma.$transaction(async (tx) => {
        const freshOrder = await tx.printOrder.findFirst({
          where: { id: order.id, shopId: shop.id },
        });
        if (!freshOrder || isOrderTerminal(freshOrder.status)) {
          return { conflictStatus: freshOrder?.status ?? null, changed: false, allPrinted: false, finalStatus: freshOrder?.status ?? order.status };
        }

        const fileRes = await tx.orderFile.updateMany({
          where: { orderId: order.id, status: 'pending' },
          data: {
            status: 'printed',
            printedAt: now,
            isDeleted: true,
            thumbnailName: null,
          },
        });

        const refreshedFiles = await tx.orderFile.findMany({ where: { orderId: order.id } });
        const activeFiles = refreshedFiles.filter((f) => f.status !== 'rejected');
        const allPrinted = activeFiles.length > 0 && activeFiles.every((f) => f.status === 'printed');

        if (fileRes.count === 0 && !allPrinted) {
          return { conflictStatus: null, changed: false, allPrinted: false, finalStatus: freshOrder.status };
        }

        if (allPrinted) {
          const completed = await finalizeOrderDoneInTx(tx, {
            orderId: order.id,
            shopId: shop.id,
            previousStatus: freshOrder.status,
            openedAt: freshOrder.openedAt,
            createdAt: freshOrder.createdAt,
            now,
          });
          return {
            conflictStatus: null,
            changed: completed || fileRes.count > 0,
            allPrinted: true,
            finalStatus: completed ? 'done' : freshOrder.status,
            fileCount: refreshedFiles.length,
          };
        }

        const nextStatus =
          canTransitionOrder(freshOrder.status, 'printing') ? 'printing' : freshOrder.status;
        await tx.printOrder.updateMany({
          where: { id: order.id, shopId: shop.id, status: freshOrder.status },
          data: {
            status: nextStatus,
            isRead: true,
            openedAt: freshOrder.openedAt ?? now,
          },
        });
        return {
          conflictStatus: null,
          changed: fileRes.count > 0,
          allPrinted: false,
          finalStatus: nextStatus,
          fileCount: refreshedFiles.length,
        };
      });

      if (result.conflictStatus === 'done') {
        return NextResponse.json({ ok: true, allPrinted: true, status: 'done', idempotent: true });
      }
      if (result.conflictStatus) {
        return NextResponse.json(
          { error: `Order is already ${result.conflictStatus}`, status: result.conflictStatus },
          { status: 409 }
        );
      }

      if (result.changed) {
        deleteOrderDiskFiles(order.orderType, order.idCardMergedPdf, order.files);
        if (shop.slug) {
          upsertTrackingStatus({
            trackingToken: order.trackingToken,
            orderId: order.id,
            shopSlug: shop.slug,
            orderNumber: order.orderNumber,
            status: result.finalStatus,
            rejectReason: null,
            fileCount: result.fileCount ?? order.files.length,
          });
        }
      }

      return NextResponse.json({
        ok: true,
        allPrinted: result.allPrinted,
        status: result.finalStatus,
        ...(result.changed ? {} : { idempotent: true }),
      });
    }

    if (action === 'mark_file_printed') {
      if (!fileId) {
        return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });
      }
      if (order.status === 'done') {
        return NextResponse.json({ ok: true, allPrinted: true, status: 'done', idempotent: true });
      }
      if (isOrderTerminal(order.status)) {
        return NextResponse.json(
          { error: `Order is already ${order.status}`, status: order.status },
          { status: 409 }
        );
      }

      const targetFile = order.files.find((f) => f.id === fileId);
      if (!targetFile) {
        return NextResponse.json({ error: 'File not found in this order' }, { status: 404 });
      }
      if (targetFile.status === 'rejected') {
        return NextResponse.json({ error: 'Cannot mark a rejected file as printed' }, { status: 409 });
      }
      if (targetFile.status === 'printed') {
        const activeFiles = order.files.filter((f) => f.status !== 'rejected');
        const allPrinted = activeFiles.length > 0 && activeFiles.every((f) => f.status === 'printed');
        return NextResponse.json({
          ok: true,
          allPrinted,
          status: order.status,
          idempotent: true,
        });
      }

      const isIdCardFile =
        order.orderType === 'id_card' ||
        targetFile.fileRole === 'id_front' ||
        targetFile.fileRole === 'id_back';

      const result = await prisma.$transaction(async (tx) => {
        const freshOrder = await tx.printOrder.findFirst({
          where: { id: order.id, shopId: shop.id },
        });
        if (!freshOrder || isOrderTerminal(freshOrder.status)) {
          return { conflictStatus: freshOrder?.status ?? null, changed: false, allPrinted: false, finalStatus: freshOrder?.status ?? order.status };
        }

        const fileRes = await tx.orderFile.updateMany({
          where: { id: fileId, orderId: order.id, status: 'pending' },
          data: {
            status: 'printed',
            printedAt: now,
            isDeleted: true,
            ...(isIdCardFile ? { thumbnailName: null } : {}),
          },
        });

        const refreshedFiles = await tx.orderFile.findMany({ where: { orderId: order.id } });
        const activeFiles = refreshedFiles.filter((f) => f.status !== 'rejected');
        const allPrinted = activeFiles.length > 0 && activeFiles.every((f) => f.status === 'printed');

        if (fileRes.count === 0) {
          return {
            conflictStatus: null,
            changed: false,
            allPrinted,
            finalStatus: freshOrder.status,
            fileCount: refreshedFiles.length,
          };
        }

        if (allPrinted) {
          const completed = await finalizeOrderDoneInTx(tx, {
            orderId: order.id,
            shopId: shop.id,
            previousStatus: freshOrder.status,
            openedAt: freshOrder.openedAt,
            createdAt: freshOrder.createdAt,
            now,
          });
          return {
            conflictStatus: null,
            changed: true,
            allPrinted: true,
            finalStatus: completed ? 'done' : freshOrder.status,
            fileCount: refreshedFiles.length,
          };
        }

        const nextStatus =
          canTransitionOrder(freshOrder.status, 'printing') ? 'printing' : freshOrder.status;
        if (nextStatus !== freshOrder.status || !freshOrder.isRead || !freshOrder.openedAt) {
          await tx.printOrder.updateMany({
            where: { id: order.id, shopId: shop.id, status: freshOrder.status },
            data: {
              status: nextStatus,
              isRead: true,
              openedAt: freshOrder.openedAt ?? now,
            },
          });
        }

        return {
          conflictStatus: null,
          changed: true,
          allPrinted: false,
          finalStatus: nextStatus,
          fileCount: refreshedFiles.length,
        };
      });

      if (result.conflictStatus === 'done') {
        return NextResponse.json({ ok: true, allPrinted: true, status: 'done', idempotent: true });
      }
      if (result.conflictStatus) {
        return NextResponse.json(
          { error: `Order is already ${result.conflictStatus}`, status: result.conflictStatus },
          { status: 409 }
        );
      }

      if (result.changed) {
        safeDeleteFile(FILES_DIR, targetFile.storedName);
        if (
          targetFile.printableName &&
          targetFile.printableName !== targetFile.storedName &&
          targetFile.printableName !== order.idCardMergedPdf
        ) {
          safeDeleteFile(FILES_DIR, targetFile.printableName);
        }
        if (isIdCardFile) {
          safeDeleteFile(THUMBS_DIR, targetFile.thumbnailName);
        }
        if (result.allPrinted) {
          safeDeleteFile(FILES_DIR, order.idCardMergedPdf);
        }

        if (shop.slug) {
          upsertTrackingStatus({
            trackingToken: order.trackingToken,
            orderId: order.id,
            shopSlug: shop.slug,
            orderNumber: order.orderNumber,
            status: result.finalStatus,
            rejectReason: null,
            fileCount: result.fileCount ?? order.files.length,
          });
        }
      }

      return NextResponse.json({
        ok: true,
        allPrinted: result.allPrinted,
        status: result.finalStatus,
        ...(result.changed ? {} : { idempotent: true }),
      });
    }

    if (action === 'reject_file') {
      if (!fileId) {
        return NextResponse.json({ error: 'Missing fileId' }, { status: 400 });
      }
      const targetFile = order.files.find((f) => f.id === fileId);
      if (!targetFile) {
        return NextResponse.json({ error: 'File not found in this order' }, { status: 404 });
      }
      if (targetFile.status === 'rejected') {
        return NextResponse.json({ ok: true, status: order.status, idempotent: true });
      }
      if (targetFile.status === 'printed') {
        return NextResponse.json({ error: 'Cannot reject a file that is already printed' }, { status: 409 });
      }
      if (isOrderTerminal(order.status)) {
        return NextResponse.json(
          { error: `Order is already ${order.status}`, status: order.status },
          { status: 409 }
        );
      }

      const rejectReason = reason?.trim() || 'Skipped by shopkeeper';
      const result = await prisma.$transaction(async (tx) => {
        const freshOrder = await tx.printOrder.findFirst({
          where: { id: order.id, shopId: shop.id },
        });
        if (!freshOrder || isOrderTerminal(freshOrder.status)) {
          return { conflictStatus: freshOrder?.status ?? null, changed: false, finalStatus: freshOrder?.status ?? order.status };
        }

        const fileRes = await tx.orderFile.updateMany({
          where: { id: fileId, orderId: order.id, status: 'pending' },
          data: { status: 'rejected', rejectReason },
        });
        if (fileRes.count === 0) {
          return { conflictStatus: null, changed: false, finalStatus: freshOrder.status };
        }

        const refreshedFiles = await tx.orderFile.findMany({ where: { orderId: order.id } });
        const nonRejected = refreshedFiles.filter((f) => f.status !== 'rejected');

        if (nonRejected.length === 0) {
          const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
          const rejRes = await tx.printOrder.updateMany({
            where: { id: order.id, shopId: shop.id, status: freshOrder.status },
            data: {
              status: 'rejected',
              rejectReason: reason?.trim() || 'All files rejected',
              isRead: true,
              openedAt: freshOrder.openedAt ?? now,
              deleteFilesAt: deleteAt,
            },
          });
          if (rejRes.count === 1) {
            await recordOrderStatusChangeInSummary(
              {
                shopId: shop.id,
                dateIst: getIstDateString(freshOrder.createdAt),
                previousStatus: freshOrder.status,
                newStatus: 'rejected',
              },
              tx
            );
          }
          return {
            conflictStatus: null,
            changed: true,
            finalStatus: 'rejected',
            orderRejectReason: reason?.trim() || 'All files rejected',
            fileCount: refreshedFiles.length,
          };
        }

        // If every remaining active file was already printed, complete the order cleanly
        if (nonRejected.every((f) => f.status === 'printed')) {
          const completed = await finalizeOrderDoneInTx(tx, {
            orderId: order.id,
            shopId: shop.id,
            previousStatus: freshOrder.status,
            openedAt: freshOrder.openedAt,
            createdAt: freshOrder.createdAt,
            now,
          });
          return {
            conflictStatus: null,
            changed: true,
            allRemainingPrinted: completed,
            finalStatus: completed ? 'done' : freshOrder.status,
            fileCount: refreshedFiles.length,
          };
        }

        return {
          conflictStatus: null,
          changed: true,
          finalStatus: freshOrder.status,
          fileCount: refreshedFiles.length,
        };
      });

      if (result.conflictStatus) {
        return NextResponse.json(
          { error: `Order is already ${result.conflictStatus}`, status: result.conflictStatus },
          { status: 409 }
        );
      }

      if (result.allRemainingPrinted) {
        deleteOrderDiskFiles(order.orderType, order.idCardMergedPdf, [targetFile]);
      }

      if (result.changed && shop.slug && (result.finalStatus === 'rejected' || result.finalStatus === 'done')) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: shop.slug,
          orderNumber: order.orderNumber,
          status: result.finalStatus,
          rejectReason: result.orderRejectReason ?? null,
          fileCount: result.fileCount ?? order.files.length,
        });
      }

      return NextResponse.json({
        ok: true,
        status: result.finalStatus,
        ...(result.changed ? {} : { idempotent: true }),
      });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('Order PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
