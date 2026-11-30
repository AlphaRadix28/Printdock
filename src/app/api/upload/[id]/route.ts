import { NextResponse } from 'next/server';
import fs from 'node:fs';
import {
  deleteTusUpload,
  getTusPaths,
  readTusMeta,
  writeTusMeta,
} from '@/lib/tus-store';

const TUS_HEADERS = {
  'Tus-Resumable': '1.0.0',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, HEAD, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Tus-Resumable, Upload-Length, Upload-Metadata, Upload-Offset, Content-Type',
  'Access-Control-Expose-Headers': 'Location, Upload-Offset, Upload-Length, Tus-Resumable',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: TUS_HEADERS });
}

export async function HEAD(_req: Request, { params }: { params: { id: string } }) {
  const meta = readTusMeta(params.id);
  if (!meta) {
    return new NextResponse(null, { status: 404, headers: TUS_HEADERS });
  }
  return new NextResponse(null, {
    status: 200,
    headers: {
      ...TUS_HEADERS,
      'Upload-Offset': String(meta.offset),
      'Upload-Length': String(meta.uploadLength),
    },
  });
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  if (req.headers.get('tus-resumable') !== '1.0.0') {
    return new NextResponse('Tus-Resumable: 1.0.0 required', { status: 412, headers: TUS_HEADERS });
  }

  const meta = readTusMeta(params.id);
  if (!meta) {
    return new NextResponse('Upload not found', { status: 404, headers: TUS_HEADERS });
  }

  const offsetHeader = req.headers.get('upload-offset');
  const reqOffset = Number(offsetHeader);
  if (!Number.isFinite(reqOffset) || reqOffset !== meta.offset) {
    return new NextResponse('Offset mismatch', { status: 409, headers: TUS_HEADERS });
  }

  const { dataPath } = getTusPaths(params.id);
  if (!fs.existsSync(dataPath)) {
    return new NextResponse('Upload file missing', { status: 404, headers: TUS_HEADERS });
  }

  const body = req.body;
  if (!body) {
    return new NextResponse(null, {
      status: 204,
      headers: { ...TUS_HEADERS, 'Upload-Offset': String(meta.offset) },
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
          fs.closeSync(fd);
          return new NextResponse('Upload exceeds declared length', {
            status: 413,
            headers: TUS_HEADERS,
          });
        }
        fs.writeSync(fd, value, 0, value.byteLength, currentOffset);
        currentOffset += value.byteLength;
      }
    }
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
      ...TUS_HEADERS,
      'Upload-Offset': String(currentOffset),
    },
  });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  deleteTusUpload(params.id);
  return new NextResponse(null, { status: 204, headers: TUS_HEADERS });
}
