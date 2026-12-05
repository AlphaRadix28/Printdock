import cron from 'node-cron';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './db';
import { FILES_DIR, RETENTION_MS, THUMBS_DIR, TUS_DIR } from './constants';
import { safeDeleteFile } from './file-processor';
import { purgeExpiredTracking, upsertTrackingStatus } from './tracking-db';
import { recordOrderStatusChangeInSummary } from './daily-summary';
import { getIstDateString } from './time';

const globalForCron = globalThis as unknown as {
  cleanupStarted?: boolean;
  cleanupRunning?: boolean;
  lastOrphanSweepAt?: number;
};

export async function runCleanupCycle() {
  if (globalForCron.cleanupRunning) return;
  globalForCron.cleanupRunning = true;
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
      const isIdCard = order.orderType === 'id_card';
      for (const f of order.files) {
        safeDeleteFile(FILES_DIR, f.storedName);
        if (f.printableName && f.printableName !== f.storedName) {
          safeDeleteFile(FILES_DIR, f.printableName);
        }
        if (isIdCard) {
          safeDeleteFile(THUMBS_DIR, f.thumbnailName);
        }
      }
      safeDeleteFile(FILES_DIR, order.idCardMergedPdf);

      await prisma.$transaction([
        prisma.orderFile.updateMany({
          where: { orderId: order.id },
          data: { isDeleted: true, ...(isIdCard ? { thumbnailName: null } : {}) },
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
      const transitioned = await prisma.$transaction(async (tx) => {
        const res = await tx.printOrder.updateMany({
          where: { id: order.id, status: 'new', openedAt: null },
          data: {
            status: 'rejected',
            rejectReason: 'Auto-rejected: order was not opened within 2 hours',
            isRead: true,
            deleteFilesAt: deleteAt,
          },
        });
        if (res.count !== 1) return false;

        await recordOrderStatusChangeInSummary(
          {
            shopId: order.shopId,
            dateIst: getIstDateString(order.createdAt),
            previousStatus: order.status,
            newStatus: 'rejected',
          },
          tx
        );
        return true;
      });
      if (transitioned && order.shop.slug) {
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
      const transitioned = await prisma.$transaction(async (tx) => {
        const res = await tx.printOrder.updateMany({
          where: {
            id: order.id,
            status: { in: ['new', 'accepted', 'printing'] },
            filesDeleted: false,
          },
          data: {
            status: 'rejected',
            rejectReason: 'Expired: unprinted order deleted after 12 hours',
            isRead: true,
            filesDeleted: true,
          },
        });
        if (res.count !== 1) return false;

        await tx.orderFile.updateMany({
          where: { orderId: order.id },
          data: { isDeleted: true, thumbnailName: null },
        });
        await recordOrderStatusChangeInSummary(
          {
            shopId: order.shopId,
            dateIst: getIstDateString(order.createdAt),
            previousStatus: order.status,
            newStatus: 'rejected',
          },
          tx
        );
        return true;
      });

      if (transitioned) {
        for (const f of order.files) {
          safeDeleteFile(FILES_DIR, f.storedName);
          if (f.printableName && f.printableName !== f.storedName) {
            safeDeleteFile(FILES_DIR, f.printableName);
          }
          safeDeleteFile(THUMBS_DIR, f.thumbnailName);
        }
        safeDeleteFile(FILES_DIR, order.idCardMergedPdf);
        if (order.shop.slug) {
          upsertTrackingStatus({
            trackingToken: order.trackingToken,
            orderId: order.id,
            shopSlug: order.shop.slug,
            orderNumber: order.orderNumber,
            status: 'rejected',
            rejectReason: 'Expired: unprinted order deleted after 12 hours',
            fileCount: order.files.length,
          });
        }
      }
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

    // 6. Purge thumbnails for completed/deleted orders older than 24 hours so thumbnails never accumulate forever
    const thumbCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const oldThumbFiles = await prisma.orderFile.findMany({
      where: {
        isDeleted: true,
        thumbnailName: { not: null },
        createdAt: { lte: thumbCutoff },
      },
      take: 100,
    });
    if (oldThumbFiles.length > 0) {
      for (const tf of oldThumbFiles) {
        safeDeleteFile(THUMBS_DIR, tf.thumbnailName);
      }
      await prisma.orderFile.updateMany({
        where: { id: { in: oldThumbFiles.map((x) => x.id) } },
        data: { thumbnailName: null },
      });
    }

    // 7. Periodically sweep unreferenced orphaned files in FILES_DIR / THUMBS_DIR older than 24h
    const lastSweep = globalForCron.lastOrphanSweepAt ?? 0;
    if (now.getTime() - lastSweep >= 15 * 60 * 1000) {
      globalForCron.lastOrphanSweepAt = now.getTime();
      const orphanCutoffMs = now.getTime() - 24 * 60 * 60 * 1000;

      const [referencedFiles, referencedOrders] = await Promise.all([
        prisma.orderFile.findMany({
          where: { OR: [{ isDeleted: false }, { thumbnailName: { not: null } }] },
          select: { storedName: true, printableName: true, thumbnailName: true },
        }),
        prisma.printOrder.findMany({
          where: { filesDeleted: false, idCardMergedPdf: { not: null } },
          select: { idCardMergedPdf: true },
        }),
      ]);

      const keepFiles = new Set<string>();
      const keepThumbs = new Set<string>();
      for (const rf of referencedFiles) {
        keepFiles.add(path.basename(rf.storedName));
        if (rf.printableName) keepFiles.add(path.basename(rf.printableName));
        if (rf.thumbnailName) keepThumbs.add(path.basename(rf.thumbnailName));
      }
      for (const ro of referencedOrders) {
        if (ro.idCardMergedPdf) keepFiles.add(path.basename(ro.idCardMergedPdf));
      }

      for (const [dir, keepSet] of [
        [FILES_DIR, keepFiles],
        [THUMBS_DIR, keepThumbs],
      ] as const) {
        if (!fs.existsSync(dir)) continue;
        for (const entry of fs.readdirSync(dir)) {
          if (keepSet.has(entry)) continue;
          const full = path.join(dir, entry);
          try {
            const stat = fs.statSync(full);
            if (stat.isFile() && stat.mtimeMs < orphanCutoffMs) {
              fs.unlinkSync(full);
            }
          } catch {
            // ignore
          }
        }
      }
    }
  } catch (err) {
    console.error('[Printdock Cleanup Error]', err);
  } finally {
    globalForCron.cleanupRunning = false;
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
