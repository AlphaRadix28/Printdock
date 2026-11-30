import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './db';
import { FILES_DIR, RETENTION_MS, TUS_DIR } from './constants';
import { safeDeleteFile } from './file-processor';
import { purgeExpiredTracking, upsertTrackingStatus } from './tracking-db';
import { recordOrderStatusChangeInSummary } from './daily-summary';
import { getIstDateString } from './time';

const globalForCron = globalThis as unknown as {
  cleanupStarted?: boolean;
};

export async function runCleanupCycle() {
  const now = new Date();

  try {
    // 1. Delete files for orders 30 mins after printed or rejected (keep thumbnails & DB records!)
    const ordersToStripFiles = await prisma.printOrder.findMany({
      where: {
        filesDeleted: false,
        deleteFilesAt: { lte: now },
      },
      include: { files: true },
      take: 50,
    });

    for (const order of ordersToStripFiles) {
      for (const f of order.files) {
        safeDeleteFile(FILES_DIR, f.storedName);
        if (f.printableName && f.printableName !== f.storedName) {
          safeDeleteFile(FILES_DIR, f.printableName);
        }
      }
      safeDeleteFile(FILES_DIR, order.idCardMergedPdf);

      await prisma.$transaction([
        prisma.orderFile.updateMany({
          where: { orderId: order.id },
          data: { isDeleted: true },
        }),
        prisma.printOrder.update({
          where: { id: order.id },
          data: { filesDeleted: true },
        }),
      ]);
    }

    // 2. Auto-reject unread orders older than 2 hours
    const twoHoursAgo = new Date(now.getTime() - RETENTION_MS.AUTO_REJECT_UNREAD);
    const staleUnread = await prisma.printOrder.findMany({
      where: {
        status: 'new',
        openedAt: null,
        createdAt: { lte: twoHoursAgo },
      },
      include: { shop: true, files: true },
      take: 50,
    });

    for (const order of staleUnread) {
      const deleteAt = new Date(now.getTime() + RETENTION_MS.DELETE_AFTER_DONE_OR_REJECT);
      await prisma.printOrder.update({
        where: { id: order.id },
        data: {
          status: 'rejected',
          rejectReason: 'Auto-rejected: order was not opened within 2 hours',
          isRead: true,
          deleteFilesAt: deleteAt,
        },
      });
      await recordOrderStatusChangeInSummary({
        shopId: order.shopId,
        dateIst: getIstDateString(order.createdAt),
        previousStatus: order.status,
        newStatus: 'rejected',
      });
      if (order.shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: order.shop.slug,
          orderNumber: order.orderNumber,
          status: 'rejected',
          rejectReason: 'Auto-rejected: shopkeeper did not open within 2 hours',
          fileCount: order.files.length,
        });
      }
    }

    // 3. Delete abandoned unprinted orders after 12 hours
    const abandonedOrders = await prisma.printOrder.findMany({
      where: {
        filesDeleted: false,
        status: { in: ['new', 'accepted', 'printing'] },
        expiresAt: { lte: now },
      },
      include: { shop: true, files: true },
      take: 50,
    });

    for (const order of abandonedOrders) {
      for (const f of order.files) {
        safeDeleteFile(FILES_DIR, f.storedName);
        if (f.printableName && f.printableName !== f.storedName) {
          safeDeleteFile(FILES_DIR, f.printableName);
        }
      }
      safeDeleteFile(FILES_DIR, order.idCardMergedPdf);

      await prisma.$transaction([
        prisma.orderFile.updateMany({
          where: { orderId: order.id },
          data: { isDeleted: true },
        }),
        prisma.printOrder.update({
          where: { id: order.id },
          data: {
            status: 'rejected',
            rejectReason: 'Expired: unprinted order deleted after 12 hours',
            isRead: true,
            filesDeleted: true,
          },
        }),
      ]);

      await recordOrderStatusChangeInSummary({
        shopId: order.shopId,
        dateIst: getIstDateString(order.createdAt),
        previousStatus: order.status,
        newStatus: 'rejected',
      });
    }

    // 4. Clean up orphaned tus temp files older than 2 hours
    if (fs.existsSync(TUS_DIR)) {
      const entries = fs.readdirSync(TUS_DIR);
      const cutoff = Date.now() - 2 * 60 * 60 * 1000;
      for (const entry of entries) {
        const full = path.join(TUS_DIR, entry);
        try {
          const stat = fs.statSync(full);
          if (stat.mtimeMs < cutoff) {
            fs.unlinkSync(full);
          }
        } catch {
          // ignore
        }
      }
    }

    // 5. Purge separate fast tracking DB every 4 hours
    purgeExpiredTracking(false);
  } catch (err) {
    console.error('[Printdock Cleanup Error]', err);
  }
}

export function ensureCleanupScheduler() {
  if (globalForCron.cleanupStarted) return;
  globalForCron.cleanupStarted = true;

  // Run every minute
  cron.schedule('* * * * *', () => {
    void runCleanupCycle();
  });

  // Also run once shortly after boot
  setTimeout(() => {
    void runCleanupCycle();
  }, 5000);
}
