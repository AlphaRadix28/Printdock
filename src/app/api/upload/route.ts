import { NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '@/lib/db';
import { DEFAULT_MAX_FILE_MB } from '@/lib/constants';
import { createTusUpload, parseUploadMetadata } from '@/lib/tus-store';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const TUS_HEADERS = {
  'Tus-Resumable': '1.0.0',
  'Tus-Version': '1.0.0',
  'Tus-Extension': 'creation,termination',
  'Tus-Max-Size': String(DEFAULT_MAX_FILE_MB * 1024 * 1024),
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, HEAD, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Tus-Resumable, Upload-Length, Upload-Metadata, Upload-Offset, Content-Type',
  'Access-Control-Expose-Headers': 'Location, Upload-Offset, Upload-Length, Tus-Resumable',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: TUS_HEADERS });
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`tus-create:${ip}`, 120, 10 * 60 * 1000)) {
    return new NextResponse('Rate limit exceeded', { status: 429, headers: TUS_HEADERS });
  }

  const tusVersion = req.headers.get('tus-resumable');
  if (tusVersion !== '1.0.0') {
    return new NextResponse('Tus-Resumable: 1.0.0 required', { status: 412, headers: TUS_HEADERS });
  }

  const lengthHeader = req.headers.get('upload-length');
  const uploadLength = Number(lengthHeader);
  if (!Number.isFinite(uploadLength) || uploadLength <= 0) {
    return new NextResponse('Invalid Upload-Length', { status: 400, headers: TUS_HEADERS });
  }

  const meta = parseUploadMetadata(req.headers.get('upload-metadata'));
  const shopSlug = (meta.shopSlug || '').trim();
  const filename = (meta.filename || 'document').trim();
  const filetype = (meta.filetype || 'application/octet-stream').trim();

  if (!shopSlug) {
    return new NextResponse('Missing shopSlug metadata', { status: 400, headers: TUS_HEADERS });
  }

  const shop = await prisma.shop.findUnique({ where: { slug: shopSlug } });
  if (!shop || shop.status !== 'ACTIVE' || shop.isPaused) {
    return new NextResponse('Shop is unavailable or paused', { status: 403, headers: TUS_HEADERS });
  }

  const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const maxFileMb = shop.maxFileSizeMb ?? globalSettings?.defaultMaxFileMb ?? DEFAULT_MAX_FILE_MB;
  const maxFileBytes = maxFileMb * 1024 * 1024;

  if (uploadLength > maxFileBytes) {
    return new NextResponse(`File exceeds max allowed size (${maxFileMb}MB)`, {
      status: 413,
      headers: TUS_HEADERS,
    });
  }

  const id = uuidv4();
  createTusUpload({
    id,
    uploadLength,
    offset: 0,
    filename,
    filetype,
    shopSlug,
    createdAt: Date.now(),
  });

  const url = new URL(req.url);
  const location = `${url.origin}/api/upload/${id}`;

  return new NextResponse(null, {
    status: 201,
    headers: {
      ...TUS_HEADERS,
      Location: location,
    },
  });
}
