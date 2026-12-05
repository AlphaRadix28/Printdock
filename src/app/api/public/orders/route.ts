import { NextResponse } from 'next/server';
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
  countPdfPages,
  ensureStorageDirs,
  safeDeleteFile,
  verifyMagicBytes,
} from '@/lib/file-processor';
import { enqueueOrderProcessing } from '@/lib/background-jobs';
import {
  ClaimedTusUpload,
  claimTusUpload,
  discardClaimedTusUpload,
  finalizeClaimedTusUpload,
  isValidTusId,
  restoreClaimedTusUpload,
} from '@/lib/tus-store';
import { upsertTrackingStatus } from '@/lib/tracking-db';
import { recordOrderCreatedInSummary, recordTraffic } from '@/lib/daily-summary';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const standardFileSchema = z.object({
  tusId: z.string().refine(isValidTusId, 'Invalid upload ID'),
  copies: z.number().int().min(1).max(500).default(1),
  printMode: z.enum(['bw', 'color']).default('bw'),
  duplex: z.boolean().default(false),
  pageRange: z.string().max(60).optional().default(''),
  paperSize: z.string().trim().min(1).max(40).default('A4'),
});

const orderSchema = z.object({
  shopSlug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/),
  customerName: z.string().max(80).optional().default(''),
  note: z.string().max(500).optional().default(''),
  orderType: z.enum(['standard', 'id_card']),
  website: z.string().optional(), // honeypot
  files: z.array(standardFileSchema).max(100).optional(),
  idCard: z
    .object({
      cardType: z
        .enum(['aadhaar', 'pan', 'driving_license', 'voter_id', 'passport', 'college_id', 'other'])
        .default('aadhaar'),
      layout: z.enum(['stacked', 'side_by_side']).default('stacked'),
      copies: z.number().int().min(1).max(100).default(1),
      printMode: z.enum(['bw', 'color']).default('color'),
      frontTusId: z.string().refine(isValidTusId, 'Invalid front upload ID'),
      backTusId: z.string().refine(isValidTusId, 'Invalid back upload ID'),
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
    const trackingToken = crypto.randomBytes(24).toString('hex');

    let totalBytes = 0;
    let totalPages = 0;
    let bwPages = 0;
    let colorPages = 0;

    const preparedFiles: Array<{
      originalName: string;
      storedName: string;
      printableName: string | null;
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

    const idCardMergedPdf: string | null = null;
    const movedStoredNames: string[] = [];
    const claimedUploads: ClaimedTusUpload[] = [];
    const rollbackMoved = () => {
      for (const name of movedStoredNames) {
        safeDeleteFile(FILES_DIR, name);
      }
      for (const claim of claimedUploads) {
        discardClaimedTusUpload(claim);
      }
    };
    const restoreAllClaims = () => {
      for (const claim of claimedUploads) {
        restoreClaimedTusUpload(claim);
      }
      claimedUploads.length = 0;
    };

    try {
      if (data.orderType === 'standard') {
        if (!data.files || data.files.length === 0) {
          return NextResponse.json({ error: 'Please upload at least one file.' }, { status: 400 });
        }

        const tusIds = data.files.map((f) => f.tusId);
        if (new Set(tusIds).size !== tusIds.length) {
          return NextResponse.json(
            { error: 'Duplicate upload IDs are not allowed in the same order.' },
            { status: 400 }
          );
        }

        for (const f of data.files) {
          const claimRes = claimTusUpload(f.tusId);
          if (!claimRes.ok) {
            restoreAllClaims();
            return NextResponse.json(
              { error: claimRes.error },
              { status: claimRes.reason === 'already_claimed' ? 409 : 400 }
            );
          }
          claimedUploads.push(claimRes.claim);
          totalBytes += claimRes.claim.meta.uploadLength;
        }

        for (const claim of claimedUploads) {
          if (claim.meta.shopSlug !== shop.slug) {
            restoreAllClaims();
            return NextResponse.json({ error: 'Upload does not belong to this shop.' }, { status: 403 });
          }
        }

        if (totalBytes > maxOrderBytes) {
          restoreAllClaims();
          return NextResponse.json(
            { error: `Combined order size exceeds ${maxOrderMb}MB limit.` },
            { status: 413 }
          );
        }

        // Validate every magic-byte signature before moving any upload
        const validatedSigs: Array<Awaited<ReturnType<typeof verifyMagicBytes>>> = [];
        for (let i = 0; i < data.files.length; i++) {
          const claim = claimedUploads[i];
          const sig = await verifyMagicBytes(claim.claimedDataPath, claim.meta.filename);
          if (!sig.valid) {
            for (let j = 0; j < claimedUploads.length; j++) {
              if (j === i) discardClaimedTusUpload(claimedUploads[j]);
              else restoreClaimedTusUpload(claimedUploads[j]);
            }
            claimedUploads.length = 0;
            return NextResponse.json(
              { error: `${claim.meta.filename}: ${sig.error || 'Unsupported file'}` },
              { status: 400 }
            );
          }
          validatedSigs.push(sig);
        }

        for (let i = 0; i < data.files.length; i++) {
          const f = data.files[i];
          const claim = claimedUploads[i];
          const sig = validatedSigs[i];

          const storedName = `${uuidv4()}.${sig.ext}`;
          const finalPath = path.join(FILES_DIR, storedName);
          finalizeClaimedTusUpload(claim, finalPath);
          movedStoredNames.push(storedName);

          const isOffice = OFFICE_EXTENSIONS.has(sig.ext);
          const printableName: string | null = isOffice ? null : storedName;
          let pageCount = 1;

          // Count small PDFs immediately; defer heavy >20MB PDFs, Office LibreOffice & Sharp thumbnails
          if (sig.ext === 'pdf' && claim.meta.uploadLength <= 20 * 1024 * 1024) {
            pageCount = await countPdfPages(finalPath);
          }

          const thumbnailName: string | null = null;
          const effPages = pageCount * f.copies;
          totalPages += effPages;
          if (f.printMode === 'color') colorPages += effPages;
          else bwPages += effPages;

          preparedFiles.push({
            originalName: claim.meta.filename,
            storedName,
            printableName,
            thumbnailName,
            mimeType: sig.mime,
            sizeBytes: BigInt(claim.meta.uploadLength),
            pageCount,
            copies: f.copies,
            printMode: f.printMode,
            duplex: f.duplex,
            pageRange: f.pageRange?.trim() || null,
            paperSize: f.paperSize,
            fileRole: 'document',
          });
        }
        claimedUploads.length = 0;
      } else {
        // ID Card 2-in-1
        if (!data.idCard) {
          return NextResponse.json({ error: 'ID Card details missing.' }, { status: 400 });
        }
        if (data.idCard.frontTusId === data.idCard.backTusId) {
          return NextResponse.json(
            { error: 'Front and Back ID uploads must be distinct files.' },
            { status: 400 }
          );
        }

        const frontClaimRes = claimTusUpload(data.idCard.frontTusId);
        if (!frontClaimRes.ok) {
          return NextResponse.json(
            { error: frontClaimRes.error },
            { status: frontClaimRes.reason === 'already_claimed' ? 409 : 400 }
          );
        }
        claimedUploads.push(frontClaimRes.claim);

        const backClaimRes = claimTusUpload(data.idCard.backTusId);
        if (!backClaimRes.ok) {
          restoreAllClaims();
          return NextResponse.json(
            { error: backClaimRes.error },
            { status: backClaimRes.reason === 'already_claimed' ? 409 : 400 }
          );
        }
        claimedUploads.push(backClaimRes.claim);

        const frontClaim = frontClaimRes.claim;
        const backClaim = backClaimRes.claim;

        if (frontClaim.meta.shopSlug !== shop.slug || backClaim.meta.shopSlug !== shop.slug) {
          restoreAllClaims();
          return NextResponse.json({ error: 'Upload does not belong to this shop.' }, { status: 403 });
        }

        totalBytes = frontClaim.meta.uploadLength + backClaim.meta.uploadLength;
        if (totalBytes > maxOrderBytes) {
          restoreAllClaims();
          return NextResponse.json(
            { error: `Combined order size exceeds ${maxOrderMb}MB limit.` },
            { status: 413 }
          );
        }

        const frontSig = await verifyMagicBytes(frontClaim.claimedDataPath, frontClaim.meta.filename);
        const backSig = await verifyMagicBytes(backClaim.claimedDataPath, backClaim.meta.filename);

        if (!frontSig.valid || !backSig.valid) {
          if (!frontSig.valid) discardClaimedTusUpload(frontClaim);
          else restoreClaimedTusUpload(frontClaim);
          if (!backSig.valid) discardClaimedTusUpload(backClaim);
          else restoreClaimedTusUpload(backClaim);
          claimedUploads.length = 0;
          return NextResponse.json(
            { error: 'ID card files must be valid JPG/PNG/WEBP/TIFF images.' },
            { status: 400 }
          );
        }

        const frontStored = `${uuidv4()}.${frontSig.ext}`;
        const backStored = `${uuidv4()}.${backSig.ext}`;
        const frontPath = path.join(FILES_DIR, frontStored);
        const backPath = path.join(FILES_DIR, backStored);

        finalizeClaimedTusUpload(frontClaim, frontPath);
        movedStoredNames.push(frontStored);
        finalizeClaimedTusUpload(backClaim, backPath);
        movedStoredNames.push(backStored);
        claimedUploads.length = 0;

        const frontThumb: string | null = null;
        const backThumb: string | null = null;

        totalPages = data.idCard.copies;
        if (data.idCard.printMode === 'color') colorPages = totalPages;
        else bwPages = totalPages;

        preparedFiles.push(
          {
            originalName: `Front - ${frontClaim.meta.filename}`,
            storedName: frontStored,
            printableName: idCardMergedPdf,
            thumbnailName: frontThumb,
            mimeType: frontSig.mime,
            sizeBytes: BigInt(frontClaim.meta.uploadLength),
            pageCount: 1,
            copies: data.idCard.copies,
            printMode: data.idCard.printMode,
            duplex: false,
            pageRange: null,
            paperSize: 'A4',
            fileRole: 'id_front',
          },
          {
            originalName: `Back - ${backClaim.meta.filename}`,
            storedName: backStored,
            printableName: idCardMergedPdf,
            thumbnailName: backThumb,
            mimeType: backSig.mime,
            sizeBytes: BigInt(backClaim.meta.uploadLength),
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

      const order = await prisma.$transaction(async (tx) => {
        // Acquire SQLite write lock first via atomic counter increment so concurrent orders never collide
        const updatedCounter = await tx.shop.update({
          where: { id: shop.id },
          data: {
            lastOrderNumber: { increment: 1 },
            lastQueuePosition: { increment: 1 },
          },
          select: { lastOrderNumber: true, lastQueuePosition: true },
        });

        let assignedOrderNumber = updatedCounter.lastOrderNumber;
        let assignedQueuePos = updatedCounter.lastQueuePosition;

        // Backfill counter if this shop had legacy orders before counter columns existed
        if (assignedOrderNumber <= 1) {
          const agg = await tx.printOrder.aggregate({
            where: { shopId: shop.id },
            _max: { orderNumber: true, queuePosition: true },
          });
          const maxNum = agg._max.orderNumber ?? 0;
          const maxQueue = agg._max.queuePosition ?? 0;
          if (maxNum >= assignedOrderNumber || maxQueue >= assignedQueuePos) {
            assignedOrderNumber = Math.max(assignedOrderNumber, maxNum + 1);
            assignedQueuePos = Math.max(assignedQueuePos, maxQueue + 1);
            await tx.shop.update({
              where: { id: shop.id },
              data: {
                lastOrderNumber: assignedOrderNumber,
                lastQueuePosition: assignedQueuePos,
              },
            });
          }
        }

        return tx.printOrder.create({
          data: {
            shopId: shop.id,
            orderNumber: assignedOrderNumber,
            queuePosition: assignedQueuePos,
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

      // Kick off Office-to-PDF, ID-card A4 merge, and thumbnails asynchronously
      enqueueOrderProcessing(order.id);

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
    } catch (innerErr) {
      rollbackMoved();
      throw innerErr;
    }
  } catch (err) {
    console.error('Order submit error:', err);
    return NextResponse.json({ error: 'Failed to submit order' }, { status: 500 });
  }
}
