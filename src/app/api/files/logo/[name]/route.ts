import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_ROOT } from '@/lib/constants';

export async function GET(_req: Request, { params }: { params: { name: string } }) {
  const safeName = path.basename(params.name).replace(/[^a-zA-Z0-9._-]/g, '');
  const logoPath = path.join(STORAGE_ROOT, 'logos', safeName);
  if (!fs.existsSync(logoPath)) {
    return new NextResponse('Not found', { status: 404 });
  }
  const buf = fs.readFileSync(logoPath);
  return new NextResponse(buf, {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
