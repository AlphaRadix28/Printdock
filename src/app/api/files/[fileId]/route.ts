import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop, isAdminAuthenticated } from '@/lib/auth';
import { FILES_DIR, OFFICE_EXTENSIONS, THUMBS_DIR } from '@/lib/constants';
import {
  convertOfficeToPdf,
  countPdfPages,
  createThumbnail,
  generateIdCardA4Pdf,
} from '@/lib/file-processor';

function streamFileResponse(
  req: Request,
  filePath: string,
  headers: Record<string, string>
): NextResponse {
  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const rangeHeader = req.headers.get('range');

  if (rangeHeader && totalSize > 0) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match || (!match[1] && !match[2])) {
      return new NextResponse('Invalid Range', {
        status: 416,
        headers: {
          'Content-Range': `bytes */${totalSize}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }

    let start: number;
    let end: number;
    if (!match[1] && match[2]) {
      const suffixLen = Number(match[2]);
      if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
        return new NextResponse('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` },
        });
      }
      start = Math.max(0, totalSize - suffixLen);
      end = totalSize - 1;
    } else {
      start = Number(match[1]);
      end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || start > end) {
      return new NextResponse('Range Not Satisfiable', {
        status: 416,
        headers: {
          'Content-Range': `bytes */${totalSize}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }

    const webStream = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as ReadableStream;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'X-Content-Type-Options': 'nosniff',
        ...headers,
      },
    });
  }

  const webStream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
  return new NextResponse(webStream, {
    headers: {
      'Content-Length': String(totalSize),
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ fileId: string }> }
) {
  const { fileId } = await params;
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'preview'; // thumb | print | download | idcard

  if (fileId === 'logo') {
    return new NextResponse('Not found', { status: 404 });
  }

  const shop = await getAuthenticatedShop();
  const isAdmin = await isAdminAuthenticated();

  if (!shop && !isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Handle merged A4 ID Card PDF by orderId
  if (mode === 'idcard') {
    const order = await prisma.printOrder.findUnique({
      where: { id: fileId },
      include: { files: true },
    });
    if (!order || (!isAdmin && order.shopId !== shop?.id)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (order.filesDeleted) {
      return NextResponse.json({ error: 'Files cleared after printing' }, { status: 410 });
    }
    let mergedName = order.idCardMergedPdf;
    if (!mergedName) {
      const frontFile = order.files.find((f) => f.fileRole === 'id_front' && !f.isDeleted);
      const backFile = order.files.find((f) => f.fileRole === 'id_back' && !f.isDeleted);
      if (frontFile && backFile) {
        const frontPath = path.join(FILES_DIR, path.basename(frontFile.storedName));
        const backPath = path.join(FILES_DIR, path.basename(backFile.storedName));
        if (fs.existsSync(frontPath) && fs.existsSync(backPath)) {
          mergedName = await generateIdCardA4Pdf({
            frontPath,
            backPath,
            layout: (order.idCardLayout as 'stacked' | 'side_by_side') || 'stacked',
            cardType: order.idCardType || 'aadhaar',
            printMode: (order.idCardPrintMode as 'bw' | 'color') || 'color',
          });
          await prisma.printOrder.update({
            where: { id: order.id },
            data: { idCardMergedPdf: mergedName },
          });
        }
      }
    }
    if (!mergedName) {
      return NextResponse.json({ error: 'Files cleared after printing' }, { status: 410 });
    }
    const filePath = path.join(FILES_DIR, path.basename(mergedName));
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'File no longer on disk' }, { status: 410 });
    }
    return streamFileResponse(req, filePath, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="id-card-order-${order.orderNumber}.pdf"`,
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'",
    });
  }

  const file = await prisma.orderFile.findUnique({
    where: { id: fileId },
    include: { order: true },
  });

  if (!file || (!isAdmin && file.order.shopId !== shop?.id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (mode === 'thumb') {
    let thumbName = file.thumbnailName;
    if (!thumbName && !file.isDeleted && !file.order.filesDeleted) {
      const srcPath = path.join(FILES_DIR, path.basename(file.storedName));
      if (fs.existsSync(srcPath)) {
        const ext = path.extname(file.storedName).replace('.', '').toLowerCase();
        thumbName = await createThumbnail(srcPath, ext, file.originalName);
        if (thumbName) {
          await prisma.orderFile.update({
            where: { id: file.id },
            data: { thumbnailName: thumbName },
          });
        }
      }
    }
    if (!thumbName) {
      return NextResponse.json({ error: 'No thumbnail' }, { status: 404 });
    }
    const thumbPath = path.join(THUMBS_DIR, path.basename(thumbName));
    if (!fs.existsSync(thumbPath)) {
      return NextResponse.json({ error: 'Thumbnail missing' }, { status: 404 });
    }
    return streamFileResponse(req, thumbPath, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'",
    });
  }

  if (file.isDeleted || file.order.filesDeleted) {
    return NextResponse.json(
      { error: 'File was instantly deleted after printing' },
      { status: 410 }
    );
  }

  let printableName = file.printableName;
  const origExt = path.extname(file.storedName).replace('.', '').toLowerCase();
  if (mode === 'print' && !printableName && OFFICE_EXTENSIONS.has(origExt)) {
    const srcPath = path.join(FILES_DIR, path.basename(file.storedName));
    if (fs.existsSync(srcPath)) {
      const convertedPdf = await convertOfficeToPdf(srcPath);
      if (convertedPdf) {
        printableName = convertedPdf;
        const pageCount = await countPdfPages(path.join(FILES_DIR, convertedPdf));
        await prisma.orderFile.update({
          where: { id: file.id },
          data: { printableName: convertedPdf, pageCount },
        });
      }
    }
  }

  const usePrintable = mode === 'print' && printableName;
  const targetName = path.basename(usePrintable ? printableName! : file.storedName);
  const fullPath = path.join(FILES_DIR, targetName);

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'File missing from disk' }, { status: 410 });
  }

  const isPdfOut = targetName.endsWith('.pdf');
  const contentType = isPdfOut ? 'application/pdf' : file.mimeType;
  const safeOrigName = file.originalName.replace(/[\x00-\x1f\x7f"\\;/]/g, '_');

  if (mode === 'download') {
    return streamFileResponse(req, fullPath, {
      'Content-Type': file.mimeType,
      'Content-Disposition': `attachment; filename="${safeOrigName}"`,
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
  }

  return streamFileResponse(req, fullPath, {
    'Content-Type': contentType,
    'Content-Disposition': `inline; filename="${safeOrigName}"`,
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': isPdfOut
      ? "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'"
      : "default-src 'none'; frame-ancestors 'self'",
  });
}

export const dynamic = 'force-dynamic';
