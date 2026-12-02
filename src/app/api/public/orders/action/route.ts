import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  DEFAULT_MAX_ORDER_MB,
  FILES_DIR,
  OFFICE_EXTENSIONS,
  RETENTION_MS,
  THUMBS_DIR,
} from '@/lib/constants';
import {
  countPdfPages,
  safeDeleteFile,
  verifyMagicBytes,
} from '@/lib/file-processor';
import { enqueueOrderProcessing } from '@/lib/background-jobs';
import { deleteTusUpload, getTusPaths, isValidTusId, readTusMeta } from '@/lib/tus-store';
import { upsertTrackingStatus } from '@/lib/tracking-db';
import { recordOrderStatusChangeInSummary } from '@/lib/daily-summary';
import { getIstDateString } from '@/lib/time';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const actionSchema = z.object({
  trackingToken: z.string().regex(/^[0-9a-f]{32,64}$/i, 'Invalid tracking token'),
  action: z.enum(['cancel', 'add_files', 'resubmit']),
  files: z
    .array(
      z.object({
        tusId: z.string().refine(isValidTusId, 'Invalid upload ID'),
        copies: z.number().int().min(1).max(500).default(1),
        printMode: z.enum(['bw', 'color']).default('bw'),
        duplex: z.boolean().default(false),
        pageRange: z.string().max(60).optional().default(''),
        paperSize: z.string().trim().min(1).max(40).default('A4'),
      })
    )
    .max(100)
    .optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`order-action:${ip}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const { trackingToken, action, files } = parsed.data;
    const order = await prisma.printOrder.findUnique({
      where: { trackingToken },
      include: { shop: true, files: true },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found or expired' }, { status: 404 });
    }

    if (action === 'cancel') {
      if (order.status !== 'new') {
        return NextResponse.json(
          { error: 'Cannot cancel because the shopkeeper has already opened/accepted your order.' },
          { status: 400 }
        );
      }

      for (const f of order.files) {
        safeDeleteFile(FILES_DIR, f.storedName);
        if (f.printableName && f.printableName !== f.storedName) {
          safeDeleteFile(FILES_DIR, f.printableName);
        }
        safeDeleteFile(THUMBS_DIR, f.thumbnailName);
      }
      safeDeleteFile(FILES_DIR, order.idCardMergedPdf);

      await prisma.$transaction([
        prisma.orderFile.updateMany({ where: { orderId: order.id }, data: { isDeleted: true, thumbnailName: null } }),
        prisma.printOrder.update({
          where: { id: order.id },
          data: { status: 'cancelled', isRead: true, filesDeleted: true },
        }),
      ]);

      await recordOrderStatusChangeInSummary({
        shopId: order.shopId,
        dateIst: getIstDateString(order.createdAt),
        previousStatus: order.status,
        newStatus: 'cancelled',
      });

      if (order.shop.slug) {
        upsertTrackingStatus({
          trackingToken: order.trackingToken,
          orderId: order.id,
          shopSlug: order.shop.slug,
          orderNumber: order.orderNumber,
          status: 'cancelled',
          rejectReason: 'Cancelled by customer',
          fileCount: order.files.length,
        });
      }

      return NextResponse.json({ ok: true, status: 'cancelled' });
    }

    if (action === 'add_files' || action === 'resubmit') {
      if (action === 'add_files' && order.status !== 'new') {
        return NextResponse.json(
          { error: 'Order already accepted — please submit a new order.' },
          { status: 400 }
        );
      }
      if (action === 'resubmit' && order.status !== 'rejected') {
        return NextResponse.json({ error: 'Only rejected orders can be resubmitted.' }, { status: 400 });
      }
      if (!files || files.length === 0) {
        return NextResponse.json({ error: 'Please select at least one file.' }, { status: 400 });
      }

      const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
      const maxOrderMb =
        order.shop.maxOrderSizeMb ?? globalSettings?.defaultMaxOrderMb ?? DEFAULT_MAX_ORDER_MB;
      const maxOrderBytes = maxOrderMb * 1024 * 1024;

      let addedBytes = 0;
      for (const f of files) {
        const meta = readTusMeta(f.tusId);
        if (!meta || meta.offset !== meta.uploadLength) {
          return NextResponse.json({ error: 'One or more uploads are incomplete.' }, { status: 400 });
        }
        if (order.shop.slug && meta.shopSlug !== order.shop.slug) {
          return NextResponse.json({ error: 'Upload does not belong to this shop.' }, { status: 403 });
        }
        addedBytes += meta.uploadLength;
      }

      const baseBytes = action === 'resubmit' ? 0 : Number(order.totalBytes);
      if (baseBytes + addedBytes > maxOrderBytes) {
        return NextResponse.json(
          { error: `Order exceeds ${maxOrderMb}MB combined limit.` },
          { status: 413 }
        );
      }

      // If resubmitting, clear old files
      if (action === 'resubmit') {
        for (const oldF of order.files) {
          safeDeleteFile(FILES_DIR, oldF.storedName);
          if (oldF.printableName && oldF.printableName !== oldF.storedName) {
            safeDeleteFile(FILES_DIR, oldF.printableName);
          }
          safeDeleteFile(THUMBS_DIR, oldF.thumbnailName);
        }
        await prisma.orderFile.deleteMany({ where: { orderId: order.id } });
      }

      let addedPages = 0;
      let addedBw = 0;
      let addedColor = 0;

      const movedStoredNames: string[] = [];
      const newFilesData = [];
      for (const f of files) {
        const meta = readTusMeta(f.tusId)!;
        const { dataPath } = getTusPaths(f.tusId);
        const sig = await verifyMagicBytes(dataPath, meta.filename);
        if (!sig.valid) {
          for (const moved of movedStoredNames) safeDeleteFile(FILES_DIR, moved);
          return NextResponse.json(
            { error: `${meta.filename}: ${sig.error || 'Unsupported file'}` },
            { status: 400 }
          );
        }

        const storedName = `${uuidv4()}.${sig.ext}`;
        const finalPath = path.join(FILES_DIR, storedName);
        fs.renameSync(dataPath, finalPath);
        movedStoredNames.push(storedName);
        deleteTusUpload(f.tusId);

        const isOffice = OFFICE_EXTENSIONS.has(sig.ext);
        const printableName: string | null = isOffice ? null : storedName;
        let pageCount = 1;

        if (sig.ext === 'pdf' && meta.uploadLength <= 20 * 1024 * 1024) {
          pageCount = await countPdfPages(finalPath);
        }

        const thumbnailName: string | null = null;
        const effPages = pageCount * f.copies;
        addedPages += effPages;
        if (f.printMode === 'color') addedColor += effPages;
        else addedBw += effPages;

        newFilesData.push({
          orderId: order.id,
          originalName: meta.filename,
          storedName,
          printableName,
          thumbnailName,
          mimeType: sig.mime,
          sizeBytes: BigInt(meta.uploadLength),
          pageCount,
          copies: f.copies,
          printMode: f.printMode,
          duplex: f.duplex,
          pageRange: f.pageRange?.trim() || null,
          paperSize: f.paperSize,
          fileRole: 'document',
        });
      }

      await prisma.orderFile.createMany({ data: newFilesData });

      const updated = await prisma.printOrder.update({
        where: { id: order.id },
        data: {
          status: 'new',
          rejectReason: null,
          isRead: false,
          openedAt: null,
          filesDeleted: false,
          deleteFilesAt: null,
          expiresAt: new Date(Date.now() + RETENTION_MS.ABANDONED_ORDER_DELETE),
          totalBytes: BigInt(baseBytes + addedBytes),
          totalPages: action === 'resubmit' ? addedPages : order.totalPages + addedPages,
          bwPages: action === 'resubmit' ? addedBw : order.bwPages + addedBw,
          colorPages: action === 'resubmit' ? addedColor : order.colorPages + addedColor,
        },
        include: { files: true },
      });

      if (order.shop.slug) {
        upsertTrackingStatus({
          trackingToken: updated.trackingToken,
          orderId: updated.id,
          shopSlug: order.shop.slug,
          orderNumber: updated.orderNumber,
          status: 'new',
          rejectReason: null,
          fileCount: updated.files.length,
        });
      }

      enqueueOrderProcessing(updated.id);

      return NextResponse.json({
        ok: true,
        status: updated.status,
        fileCount: updated.files.length,
      });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (err) {
    console.error('Order action error:', err);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
