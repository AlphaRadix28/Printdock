import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_ROOT } from '@/lib/constants';

const SAFE_LOGO_NAME = /^[0-9a-f-]{8,64}\.png$/i;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params;
  const rawName = name || '';
  if (!SAFE_LOGO_NAME.test(rawName)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const logosDir = path.resolve(STORAGE_ROOT, 'logos');
  const logoPath = path.resolve(logosDir, rawName);
  if (!logoPath.startsWith(logosDir + path.sep) || !fs.existsSync(logoPath)) {
    return new NextResponse('Not found', { status: 404 });
  }

  const stat = fs.statSync(logoPath);
  if (!stat.isFile()) {
    return new NextResponse('Not found', { status: 404 });
  }

  const buf = fs.readFileSync(logoPath);
  return new NextResponse(buf, {
    headers: {
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
