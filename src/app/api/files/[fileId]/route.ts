import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop, isAdminAuthenticated } from '@/lib/auth';
import { FILES_DIR, STORAGE_ROOT, THUMBS_DIR } from '@/lib/constants';

export async function GET(req: Request, { params }: { params: { fileId: string } }) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'preview'; // thumb | print | download | idcard

  // Serve shop logo publicly if requested as /api/files/logo?name=...
  if (params.fileId === 'logo') {
    return new NextResponse('Not found', { status: 404 });
  }

  const shop = await getAuthenticatedShop();
  const isAdmin = isAdminAuthenticated();

  if (!shop && !isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Handle merged A4 ID Card PDF by orderId
  if (mode === 'idcard') {
    const order = await prisma.printOrder.findUnique({ where: { id: params.fileId } });
    if (!order || (!isAdmin && order.shopId !== shop?.id)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (order.filesDeleted || !order.idCardMergedPdf) {
      return NextResponse.json({ error: 'Files auto-deleted after 30 minutes' }, { status: 410 });
    }
    const filePath = path.join(FILES_DIR, path.basename(order.idCardMergedPdf));
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'File no longer on disk' }, { status: 410 });
    }
    const buf = fs.readFileSync(filePath);
    return new NextResponse(buf, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="id-card-order-${order.orderNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const file = await prisma.orderFile.findUnique({
    where: { id: params.fileId },
    include: { order: true },
  });

  if (!file || (!isAdmin && file.order.shopId !== shop?.id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (mode === 'thumb') {
    if (!file.thumbnailName) {
      return NextResponse.json({ error: 'No thumbnail' }, { status: 404 });
    }
    const thumbPath = path.join(THUMBS_DIR, path.basename(file.thumbnailName));
    if (!fs.existsSync(thumbPath)) {
      return NextResponse.json({ error: 'Thumbnail missing' }, { status: 404 });
    }
    const buf = fs.readFileSync(thumbPath);
    return new NextResponse(buf, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  if (file.isDeleted || file.order.filesDeleted) {
    return NextResponse.json({ error: 'File was auto-deleted after retention window' }, { status: 410 });
  }

  const usePrintable = mode === 'print' && file.printableName;
  const targetName = path.basename(usePrintable ? file.printableName! : file.storedName);
  const fullPath = path.join(FILES_DIR, targetName);

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'File missing from disk' }, { status: 410 });
  }

  const buf = fs.readFileSync(fullPath);
  const isPdfOut = targetName.endsWith('.pdf');
  const contentType = isPdfOut ? 'application/pdf' : file.mimeType;
  const safeOrigName = file.originalName.replace(/["\r\n]/g, '_');

  if (mode === 'download') {
    return new NextResponse(buf, {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${safeOrigName}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return new NextResponse(buf, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="${safeOrigName}"`,
      'Cache-Control': 'no-store',
    },
  });
}

// Helper route if someone hits /api/files/logo/<name> is separate below
export const dynamic = 'force-dynamic';
void STORAGE_ROOT;
