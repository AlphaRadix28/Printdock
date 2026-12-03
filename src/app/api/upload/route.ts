import { NextResponse } from 'next/server';
import fs from 'node:fs';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '@/lib/db';
import { DEFAULT_MAX_FILE_MB, STORAGE_ROOT } from '@/lib/constants';
import { ensureStorageDirs } from '@/lib/file-processor';
import {
  createTusUpload,
  getRequestOrigin,
  getTusCorsHeaders,
  parseUploadMetadata,
  sanitizeTusFilename,
} from '@/lib/tus-store';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function OPTIONS(req: Request) {
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }
  return new NextResponse(null, { status: 204, headers });
}

export async function POST(req: Request) {
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(`tus-create:${ip}`, 120, 10 * 60 * 1000)) {
    return new NextResponse('Rate limit exceeded', { status: 429, headers });
  }

  const tusVersion = req.headers.get('tus-resumable');
  if (tusVersion !== '1.0.0') {
    return new NextResponse('Tus-Resumable: 1.0.0 required', { status: 412, headers });
  }

  const lengthHeader = req.headers.get('upload-length');
  const uploadLength = Number(lengthHeader);
  if (!Number.isInteger(uploadLength) || uploadLength <= 0) {
    return new NextResponse('Invalid Upload-Length', { status: 400, headers });
  }

  const meta = parseUploadMetadata(req.headers.get('upload-metadata'));
  const shopSlug = (meta.shopSlug || '').trim().toLowerCase();
  const filename = sanitizeTusFilename(meta.filename || 'document');
  const filetype = (meta.filetype || 'application/octet-stream').trim().slice(0, 120);

  if (!shopSlug || !/^[a-z0-9-]{2,60}$/.test(shopSlug)) {
    return new NextResponse('Missing or invalid shopSlug metadata', { status: 400, headers });
  }

  const shop = await prisma.shop.findUnique({ where: { slug: shopSlug } });
  if (!shop || shop.status !== 'ACTIVE' || shop.isPaused) {
    return new NextResponse('Shop is unavailable or paused', { status: 403, headers });
  }

  const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const maxFileMb = shop.maxFileSizeMb ?? globalSettings?.defaultMaxFileMb ?? DEFAULT_MAX_FILE_MB;
  const maxFileBytes = maxFileMb * 1024 * 1024;

  if (uploadLength > maxFileBytes) {
    return new NextResponse(`File exceeds max allowed size (${maxFileMb}MB)`, {
      status: 413,
      headers,
    });
  }

  ensureStorageDirs();
  try {
    const stat = fs.statfsSync(STORAGE_ROOT);
    const availableBytes = Number(stat.bavail) * Number(stat.bsize);
    const safetyMarginBytes = 250 * 1024 * 1024;
    if (availableBytes < uploadLength + safetyMarginBytes) {
      return new NextResponse('Server storage is temporarily full. Please try again shortly.', {
        status: 507,
        headers,
      });
    }
  } catch {
    // Ignore on filesystems without statfs support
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

  const origin = getRequestOrigin(req);
  const location = `${origin}/api/upload/${id}`;

  return new NextResponse(null, {
    status: 201,
    headers: {
      ...headers,
      Location: location,
    },
  });
}
