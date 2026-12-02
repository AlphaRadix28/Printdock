import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './db';
import { FILES_DIR, OFFICE_EXTENSIONS } from './constants';
import {
  convertOfficeToPdf,
  countPdfPages,
  createThumbnail,
  ensureStorageDirs,
  generateIdCardA4Pdf,
  safeDeleteFile,
} from './file-processor';

const globalForBg = globalThis as unknown as {
  activeOrderJobs?: Set<string>;
};

const activeOrderJobs = globalForBg.activeOrderJobs ?? new Set<string>();
if (!globalForBg.activeOrderJobs) {
  globalForBg.activeOrderJobs = activeOrderJobs;
}

/**
 * Schedules LibreOffice conversion, ID-card A4 PDF layout, large-PDF page
 * counting, and Sharp thumbnail creation asynchronously so customer order
 * submission returns immediately (<200ms).
 */
export function enqueueOrderProcessing(orderId: string): void {
  if (activeOrderJobs.has(orderId)) return;
  activeOrderJobs.add(orderId);

  void processOrderAssets(orderId)
    .catch((err) => {
      console.error(`Background processing error for order ${orderId}:`, err);
    })
    .finally(() => {
      activeOrderJobs.delete(orderId);
    });
}

async function processOrderAssets(orderId: string): Promise<void> {
  ensureStorageDirs();

  const order = await prisma.printOrder.findUnique({
    where: { id: orderId },
    include: { files: true },
  });

  if (!order || order.filesDeleted || ['done', 'cancelled'].includes(order.status)) {
    return;
  }

  let anyChange = false;

  // 1. Merge 2-in-1 ID card A4 sheet if not yet generated
  if (order.orderType === 'id_card' && !order.idCardMergedPdf) {
    const frontFile = order.files.find((f) => f.fileRole === 'id_front' && !f.isDeleted);
    const backFile = order.files.find((f) => f.fileRole === 'id_back' && !f.isDeleted);
    if (frontFile && backFile) {
      const frontPath = path.join(FILES_DIR, path.basename(frontFile.storedName));
      const backPath = path.join(FILES_DIR, path.basename(backFile.storedName));
      if (fs.existsSync(frontPath) && fs.existsSync(backPath)) {
        const mergedPdf = await generateIdCardA4Pdf({
          frontPath,
          backPath,
          layout: (order.idCardLayout as 'stacked' | 'side_by_side') || 'stacked',
          cardType: order.idCardType || 'aadhaar',
          printMode: (order.idCardPrintMode as 'bw' | 'color') || 'color',
        });

        // Re-check if order was printed/deleted while sharp + pdf-lib ran
        const freshOrder = await prisma.printOrder.findUnique({
          where: { id: order.id },
          select: { filesDeleted: true, status: true },
        });
        if (!freshOrder || freshOrder.filesDeleted || ['done', 'cancelled'].includes(freshOrder.status)) {
          safeDeleteFile(FILES_DIR, mergedPdf);
          return;
        }

        await prisma.$transaction([
          prisma.printOrder.update({
            where: { id: order.id },
            data: { idCardMergedPdf: mergedPdf },
          }),
          prisma.orderFile.updateMany({
            where: { orderId: order.id, fileRole: { in: ['id_front', 'id_back'] } },
            data: { printableName: mergedPdf },
          }),
        ]);
        anyChange = true;
      }
    }
  }

  // 2. Convert Office docs, count large PDFs, and generate thumbnails
  for (const f of order.files) {
    if (f.isDeleted) continue;

    const ext = path.extname(f.storedName).replace('.', '').toLowerCase();
    const storedPath = path.join(FILES_DIR, path.basename(f.storedName));
    if (!fs.existsSync(storedPath)) continue;

    const updates: {
      printableName?: string;
      pageCount?: number;
      thumbnailName?: string;
    } = {};

    if (OFFICE_EXTENSIONS.has(ext) && !f.printableName) {
      const convertedPdf = await convertOfficeToPdf(storedPath);
      if (convertedPdf) {
        const fresh = await prisma.orderFile.findUnique({
          where: { id: f.id },
          select: { isDeleted: true, order: { select: { filesDeleted: true } } },
        });
        if (!fresh || fresh.isDeleted || fresh.order.filesDeleted) {
          safeDeleteFile(FILES_DIR, convertedPdf);
          continue;
        }
        updates.printableName = convertedPdf;
        updates.pageCount = await countPdfPages(path.join(FILES_DIR, convertedPdf));
      }
    } else if (ext === 'pdf' && f.sizeBytes > BigInt(20 * 1024 * 1024) && f.pageCount <= 1) {
      updates.pageCount = await countPdfPages(storedPath);
    }

    if (!f.thumbnailName) {
      const thumb = await createThumbnail(storedPath, ext, f.originalName);
      if (thumb) {
        updates.thumbnailName = thumb;
      }
    }

    if (Object.keys(updates).length > 0) {
      await prisma.orderFile.update({
        where: { id: f.id },
        data: updates,
      });
      anyChange = true;
    }
  }

  // 3. Recompute page totals & bump updatedAt so polling clients refresh cleanly
  if (anyChange) {
    const latestFiles = await prisma.orderFile.findMany({
      where: { orderId: order.id, fileRole: 'document' },
    });

    if (order.orderType === 'standard' && latestFiles.length > 0) {
      let totalPages = 0;
      let bwPages = 0;
      let colorPages = 0;
      for (const lf of latestFiles) {
        const eff = lf.pageCount * lf.copies;
        totalPages += eff;
        if (lf.printMode === 'color') colorPages += eff;
        else bwPages += eff;
      }
      await prisma.printOrder.update({
        where: { id: order.id },
        data: { totalPages, bwPages, colorPages, updatedAt: new Date() },
      });
    } else {
      await prisma.printOrder.update({
        where: { id: order.id },
        data: { updatedAt: new Date() },
      });
    }
  }
}
