import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';
import { STORAGE_ROOT } from '@/lib/constants';

export async function POST(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('logo') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No logo file uploaded' }, { status: 400 });
    }
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: 'Logo must be under 5MB' }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const logosDir = path.join(STORAGE_ROOT, 'logos');
    if (!fs.existsSync(logosDir)) {
      fs.mkdirSync(logosDir, { recursive: true });
    }

    const filename = `${uuidv4()}.png`;
    await sharp(buf)
      .resize(256, 256, { fit: 'cover' })
      .png()
      .toFile(path.join(logosDir, filename));

    const logoPath = `/api/files/logo/${filename}`;
    await prisma.shop.update({
      where: { id: shop.id },
      data: { logoPath },
    });

    return NextResponse.json({ ok: true, logoPath });
  } catch (err) {
    console.error('Logo upload error:', err);
    return NextResponse.json({ error: 'Invalid image file' }, { status: 400 });
  }
}
