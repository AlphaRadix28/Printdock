import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { STORAGE_ROOT } from '@/lib/constants';
import { safeDeleteFile } from '@/lib/file-processor';
import { checkRateLimit } from '@/lib/rate-limit';

const ALLOWED_LOGO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export async function POST(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!checkRateLimit(`shop-logo:${shop.id}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many logo updates. Please wait.' }, { status: 429 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('logo') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No logo file uploaded' }, { status: 400 });
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'Logo must be under 5MB' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const detected = await fileTypeFromBuffer(buf);
    if (!detected || !ALLOWED_LOGO_MIMES.has(detected.mime)) {
      return NextResponse.json({ error: 'Logo must be a valid JPG, PNG, or WEBP image' }, { status: 400 });
    }

    const logosDir = path.join(STORAGE_ROOT, 'logos');
    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    const filename = `${uuidv4()}.png`;
    await sharp(buf, { limitInputPixels: 25_000_000 })
      .rotate()
      .resize(256, 256, { fit: 'cover' })
      .png()
      .toFile(path.join(logosDir, filename));

    const logoPath = `/api/files/logo/${filename}`;
    await prisma.shop.update({
      where: { id: shop.id },
      data: { logoPath },
    });

    if (shop.logoPath) {
      safeDeleteFile(logosDir, path.basename(shop.logoPath));
    }

    return NextResponse.json({ ok: true, logoPath });
  } catch (err) {
    console.error('Logo upload error:', err);
    return NextResponse.json({ error: 'Invalid image file' }, { status: 400 });
  }
}
