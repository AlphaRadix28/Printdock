import { NextResponse } from 'next/server';
import fs from 'node:fs';
import {
  deleteTusUpload,
  getTusCorsHeaders,
  getTusPaths,
  isValidTusId,
  readTusMeta,
  writeTusMeta,
} from '@/lib/tus-store';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function OPTIONS(req: Request) {
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }
  return new NextResponse(null, { status: 204, headers });
}

export async function HEAD(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }
  if (!isValidTusId(id)) {
    return new NextResponse(null, { status: 400, headers });
  }
  const meta = readTusMeta(id);
  if (!meta) {
    return new NextResponse(null, { status: 404, headers });
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      ...headers,
      'Upload-Offset': String(meta.offset),
      'Upload-Length': String(meta.uploadLength),
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(`tus-patch:${ip}`, 1200, 10 * 60 * 1000)) {
    return new NextResponse('Rate limit exceeded', { status: 429, headers });
  }

  if (req.headers.get('tus-resumable') !== '1.0.0') {
    return new NextResponse('Tus-Resumable: 1.0.0 required', { status: 412, headers });
  }

  if (!isValidTusId(id)) {
    return new NextResponse('Invalid upload ID', { status: 400, headers });
  }

  const meta = readTusMeta(id);
  if (!meta) {
    return new NextResponse('Upload not found', { status: 404, headers });
  }

  const offsetHeader = req.headers.get('upload-offset');
  const reqOffset = Number(offsetHeader);
  if (!Number.isInteger(reqOffset) || reqOffset !== meta.offset) {
    return new NextResponse('Offset mismatch', { status: 409, headers });
  }

  const { dataPath } = getTusPaths(id);
  if (!fs.existsSync(dataPath)) {
    return new NextResponse('Upload file missing', { status: 404, headers });
  }

  const body = req.body;
  if (!body) {
    return new NextResponse(null, {
      status: 204,
      headers: { ...headers, 'Upload-Offset': String(meta.offset) },
    });
  }

  const reader = body.getReader();
  const fd = fs.openSync(dataPath, 'r+');
  let currentOffset = meta.offset;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        if (currentOffset + value.byteLength > meta.uploadLength) {
          return new NextResponse('Upload exceeds declared length', {
            status: 413,
            headers,
          });
        }
        fs.writeSync(fd, value, 0, value.byteLength, currentOffset);
        currentOffset += value.byteLength;
      }
    }
  } catch (err) {
    // Persist partial offset so TUS client can resume seamlessly on reconnect
    meta.offset = currentOffset;
    writeTusMeta(meta);
    console.warn('TUS PATCH interrupted:', err instanceof Error ? err.message : err);
    return new NextResponse('Upload stream interrupted', { status: 499, headers });
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // already closed
    }
  }

  meta.offset = currentOffset;
  writeTusMeta(meta);

  return new NextResponse(null, {
    status: 204,
    headers: {
      ...headers,
      'Upload-Offset': String(currentOffset),
    },
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const headers = getTusCorsHeaders(req);
  if (!headers) {
    return new NextResponse('Origin not allowed', { status: 403 });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(`tus-delete:${ip}`, 180, 10 * 60 * 1000)) {
    return new NextResponse('Rate limit exceeded', { status: 429, headers });
  }

  if (!isValidTusId(id)) {
    return new NextResponse('Invalid upload ID', { status: 400, headers });
  }

  deleteTusUpload(id);
  return new NextResponse(null, { status: 204, headers });
}
