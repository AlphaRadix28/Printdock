import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { prisma, ensurePrismaWal } from '@/lib/db';
import {
  DEFAULT_MAX_ORDER_MB,
  FILES_DIR,
  OFFICE_EXTENSIONS,
  RETENTION_MS,
} from '@/lib/constants';
import {
  convertOfficeToPdf,
  countPdfPages,
  createThumbnail,
  ensureStorageDirs,
  generateIdCardA4Pdf,
  verifyMagicBytes,
} from '@/lib/file-processor';
import { deleteTusUpload, getTusPaths, readTusMeta } from '@/lib/tus-store';
import { upsertTrackingStatus } from '@/lib/tracking-db';
import { recordOrderCreatedInSummary, recordTraffic } from '@/lib/daily-summary';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const standardFileSchema = z.object({
  tusId: z.string().min(1),
  copies: z.number().int().min(1).max(500).default(1),
  printMode: z.enum(['bw', 'color']).default('bw'),
  duplex: z.boolean().default(false),
  pageRange: z.string().max(60).optional().default(''),
  paperSize: z.string().max(40).default('A4'),
});

const orderSchema = z.object({
  shopSlug: z.string().min(1),
  customerName: z.string().max(80).optional().default(''),
  note: z.string().max(500).optional().default(''),
  orderType: z.enum(['standard', 'id_card']),
  website: z.string().optional(), // honeypot
  files: z.array(standardFileSchema).optional(),
  idCard: z
    .object({
      cardType: z.string().default('aadhaar'),
      layout: z.enum(['stacked', 'side_by_side']).default('stacked'),
      copies: z.number().int().min(1).max(100).default(1),
      printMode: z.enum(['bw', 'color']).default('color'),
      frontTusId: z.string().min(1),
      backTusId: z.string().min(1),
    })
    .optional(),
});

export async function POST(req: Request) {
  await ensurePrismaWal();
  ensureStorageDirs();

  const ip = getClientIp(req);
  if (!checkRateLimit(`order-create:${ip}`, 30, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many submissions. Please wait a minute.' }, { status: 429 });
  }

  try {
    const raw = await req.json();
    if (raw.website) {
      // Bot honeypot
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const parsed = orderSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid order data' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const shop = await prisma.shop.findUnique({ where: { slug: data.shopSlug } });
    if (!shop || shop.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'This shop is currently unavailable.' }, { status: 403 });
    }
    if (shop.isPaused) {
      return NextResponse.json(
        { error: 'Shop is currently busy, try again later.' },
        { status: 403 }
      );
    }

    const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    const maxOrderMb = shop.maxOrderSizeMb ?? globalSettings?.defaultMaxOrderMb ?? DEFAULT_MAX_ORDER_MB;
    const maxOrderBytes = maxOrderMb * 1024 * 1024;

    const lastOrder = await prisma.printOrder.findFirst({
      where: { shopId: shop.id },
      orderBy: { orderNumber: 'desc' },
      select: { orderNumber: true, queuePosition: true },
    });
    const lastQueue = await prisma.printOrder.findFirst({
      where: { shopId: shop.id },
      orderBy: { queuePosition: 'desc' },
      select: { queuePosition: true },
    });

    const nextOrderNumber = (lastOrder?.orderNumber ?? 0) + 1;
    const nextQueuePos = (lastQueue?.queuePosition ?? 0) + 1;
    const trackingToken = crypto.randomBytes(24).toString('hex');

    let totalBytes = 0;
    let totalPages = 0;
    let bwPages = 0;
    let colorPages = 0;

    const preparedFiles: Array<{
      originalName: string;
      storedName: string;
      printableName: string;
      thumbnailName: string | null;
      mimeType: string;
      sizeBytes: bigint;
      pageCount: number;
      copies: number;
      printMode: string;
      duplex: boolean;
      pageRange: string | null;
      paperSize: string;
      fileRole: string;
    }> = [];

    let idCardMergedPdf: string | null = null;

    if (data.orderType === 'standard') {
      if (!data.files || data.files.length === 0) {
        return NextResponse.json({ error: 'Please upload at least one file.' }, { status: 400 });
      }

      for (const f of data.files) {
        const meta = readTusMeta(f.tusId);
        if (!meta || meta.offset !== meta.uploadLength) {
          return NextResponse.json({ error: 'One or more uploads are incomplete.' }, { status: 400 });
        }
        totalBytes += meta.uploadLength;
      }

      if (totalBytes > maxOrderBytes) {
        return NextResponse.json(
          { error: `Combined order size exceeds ${maxOrderMb}MB limit.` },
          { status: 413 }
        );
      }

      for (const f of data.files) {
        const meta = readTusMeta(f.tusId)!;
        const { dataPath } = getTusPaths(f.tusId);
        const sig = await verifyMagicBytes(dataPath, meta.filename);
        if (!sig.valid) {
          return NextResponse.json(
            { error: `${meta.filename}: ${sig.error || 'Unsupported file'}` },
            { status: 400 }
          );
        }

        const storedName = `${uuidv4()}.${sig.ext}`;
        const finalPath = path.join(FILES_DIR, storedName);
        fs.renameSync(dataPath, finalPath);
        deleteTusUpload(f.tusId);

        let printableName = storedName;
        let pageCount = 1;

        if (sig.ext === 'pdf') {
          pageCount = await countPdfPages(finalPath);
        } else if (OFFICE_EXTENSIONS.has(sig.ext)) {
          const convertedPdf = await convertOfficeToPdf(finalPath);
          if (convertedPdf) {
            printableName = convertedPdf;
            pageCount = await countPdfPages(path.join(FILES_DIR, convertedPdf));
          }
        }

        const thumbnailName = await createThumbnail(finalPath, sig.ext, meta.filename);
        const effPages = pageCount * f.copies;
        totalPages += effPages;
        if (f.printMode === 'color') colorPages += effPages;
        else bwPages += effPages;

        preparedFiles.push({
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
    } else {
      // ID Card 2-in-1
      if (!data.idCard) {
        return NextResponse.json({ error: 'ID Card details missing.' }, { status: 400 });
      }
      const frontMeta = readTusMeta(data.idCard.frontTusId);
      const backMeta = readTusMeta(data.idCard.backTusId);
      if (
        !frontMeta ||
        !backMeta ||
        frontMeta.offset !== frontMeta.uploadLength ||
        backMeta.offset !== backMeta.uploadLength
      ) {
        return NextResponse.json({ error: 'Both front and back ID uploads must finish.' }, { status: 400 });
      }

      totalBytes = frontMeta.uploadLength + backMeta.uploadLength;
      const frontTus = getTusPaths(data.idCard.frontTusId);
      const backTus = getTusPaths(data.idCard.backTusId);

      const frontSig = await verifyMagicBytes(frontTus.dataPath, frontMeta.filename);
      const backSig = await verifyMagicBytes(backTus.dataPath, backMeta.filename);

      if (!frontSig.valid || !backSig.valid) {
        return NextResponse.json({ error: 'ID card files must be valid JPG/PNG/TIFF images.' }, { status: 400 });
      }

      const frontStored = `${uuidv4()}.${frontSig.ext}`;
      const backStored = `${uuidv4()}.${backSig.ext}`;
      const frontPath = path.join(FILES_DIR, frontStored);
      const backPath = path.join(FILES_DIR, backStored);

      fs.renameSync(frontTus.dataPath, frontPath);
      fs.renameSync(backTus.dataPath, backPath);
      deleteTusUpload(data.idCard.frontTusId);
      deleteTusUpload(data.idCard.backTusId);

      idCardMergedPdf = await generateIdCardA4Pdf({
        frontPath,
        backPath,
        layout: data.idCard.layout,
        cardType: data.idCard.cardType,
        printMode: data.idCard.printMode,
      });

      const frontThumb = await createThumbnail(frontPath, frontSig.ext, frontMeta.filename);
      const backThumb = await createThumbnail(backPath, backSig.ext, backMeta.filename);

      totalPages = data.idCard.copies;
      if (data.idCard.printMode === 'color') colorPages = totalPages;
      else bwPages = totalPages;

      preparedFiles.push(
        {
          originalName: `Front - ${frontMeta.filename}`,
          storedName: frontStored,
          printableName: idCardMergedPdf,
          thumbnailName: frontThumb,
          mimeType: frontSig.mime,
          sizeBytes: BigInt(frontMeta.uploadLength),
          pageCount: 1,
          copies: data.idCard.copies,
          printMode: data.idCard.printMode,
          duplex: false,
          pageRange: null,
          paperSize: 'A4',
          fileRole: 'id_front',
        },
        {
          originalName: `Back - ${backMeta.filename}`,
          storedName: backStored,
          printableName: idCardMergedPdf,
          thumbnailName: backThumb,
          mimeType: backSig.mime,
          sizeBytes: BigInt(backMeta.uploadLength),
          pageCount: 1,
          copies: data.idCard.copies,
          printMode: data.idCard.printMode,
          duplex: false,
          pageRange: null,
          paperSize: 'A4',
          fileRole: 'id_back',
        }
      );
    }

    const order = await prisma.printOrder.create({
      data: {
        shopId: shop.id,
        orderNumber: nextOrderNumber,
        queuePosition: nextQueuePos,
        trackingToken,
        customerName: data.customerName?.trim() || null,
        note: data.note?.trim() || null,
        orderType: data.orderType,
        status: 'new',
        isRead: false,
        totalBytes: BigInt(totalBytes),
        totalPages,
        bwPages,
        colorPages,
        idCardType: data.orderType === 'id_card' ? data.idCard!.cardType : null,
        idCardLayout: data.orderType === 'id_card' ? data.idCard!.layout : null,
        idCardCopies: data.orderType === 'id_card' ? data.idCard!.copies : 1,
        idCardPrintMode: data.orderType === 'id_card' ? data.idCard!.printMode : 'color',
        idCardMergedPdf,
        expiresAt: new Date(Date.now() + RETENTION_MS.ABANDONED_ORDER_DELETE),
        files: {
          create: preparedFiles,
        },
      },
      include: { files: true },
    });

    // Update separate Fast Tracking DB
    upsertTrackingStatus({
      trackingToken: order.trackingToken,
      orderId: order.id,
      shopSlug: shop.slug!,
      orderNumber: order.orderNumber,
      status: 'new',
      rejectReason: null,
      fileCount: order.files.length,
    });

    // Record summary & upload traffic
    await recordOrderCreatedInSummary({
      shopId: shop.id,
      fileCount: order.files.length,
      bytes: totalBytes,
      bwPages,
      colorPages,
    });
    void recordTraffic(shop.id, 'upload');

    return NextResponse.json({
      ok: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      status: order.status,
      fileCount: order.files.length,
    });
  } catch (err) {
    console.error('Order submit error:', err);
    return NextResponse.json({ error: 'Failed to submit order' }, { status: 500 });
  }
}
