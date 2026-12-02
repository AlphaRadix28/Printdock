import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { createShopSessionCookie, getAuthenticatedShop, hashPassword, verifyPassword } from '@/lib/auth';
import { PAPER_SIZE_PRESETS } from '@/lib/shared-constants';

export async function GET() {
  await ensurePrismaWal();
  const shop = await getAuthenticatedShop();
  if (!shop) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
  const adminPhone = globalSettings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210';
  const adminEmail = globalSettings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech';

  if (shop.status !== 'ACTIVE') {
    return NextResponse.json(
      {
        error: shop.status === 'PENDING' ? 'Account pending admin approval.' : 'Account disabled by Admin.',
        code: shop.status === 'PENDING' ? 'ACCOUNT_PENDING' : 'ACCOUNT_DISABLED',
        adminPhone,
        adminEmail,
      },
      { status: 403 }
    );
  }

  let paperSizes: string[] = [];
  try {
    paperSizes = JSON.parse(shop.allowedPaperSizes);
  } catch {
    paperSizes = ['A4', 'Passport Size'];
  }

  return NextResponse.json({
    id: shop.id,
    name: shop.name,
    cityArea: shop.cityArea,
    slug: shop.slug,
    ownerName: shop.ownerName,
    phone: shop.phone,
    email: shop.email,
    isPaused: shop.isPaused,
    logoPath: shop.logoPath,
    posterText: shop.posterText,
    maxFileSizeMb: shop.maxFileSizeMb ?? globalSettings?.defaultMaxFileMb ?? 50,
    maxOrderSizeMb: shop.maxOrderSizeMb ?? globalSettings?.defaultMaxOrderMb ?? 1024,
    paperSizes,
  });
}

const patchSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  cityArea: z.string().max(100).optional(),
  posterText: z.string().max(240).optional(),
  isPaused: z.boolean().optional(),
  paperSizes: z
    .array(z.enum(PAPER_SIZE_PRESETS))
    .min(1)
    .max(25)
    .optional(),
  maxFileSizeMb: z.number().int().min(5).max(500).optional(),
  currentPassword: z.string().max(128).optional(),
  newPassword: z.string().min(6).max(128).optional(),
});

export async function PATCH(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateData.name = parsed.data.name.trim();
    if (parsed.data.cityArea !== undefined) updateData.cityArea = parsed.data.cityArea.trim();
    if (parsed.data.posterText !== undefined) updateData.posterText = parsed.data.posterText.trim();
    if (parsed.data.isPaused !== undefined) updateData.isPaused = parsed.data.isPaused;
    if (parsed.data.paperSizes !== undefined) {
      updateData.allowedPaperSizes = JSON.stringify(parsed.data.paperSizes);
    }
    if (parsed.data.maxFileSizeMb !== undefined) {
      updateData.maxFileSizeMb = parsed.data.maxFileSizeMb;
    }

    let passwordRotated = false;
    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json({ error: 'Current password is required' }, { status: 400 });
      }
      const ok = await verifyPassword(parsed.data.currentPassword, shop.passwordHash);
      if (!ok) {
        return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
      }
      updateData.passwordHash = await hashPassword(parsed.data.newPassword);
      updateData.sessionVersion = { increment: 1 };
      passwordRotated = true;
    }

    const updated = await prisma.shop.update({
      where: { id: shop.id },
      data: updateData,
    });

    const res = NextResponse.json({ ok: true, name: updated.name, isPaused: updated.isPaused });
    if (passwordRotated) {
      res.cookies.set(createShopSessionCookie(updated.id, updated.sessionVersion));
    }
    return res;
  } catch (err) {
    console.error('Shop PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
