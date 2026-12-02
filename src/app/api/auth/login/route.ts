import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { verifyPassword, createShopSessionCookie } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  await ensurePrismaWal();
  const ip = getClientIp(req);
  if (!checkRateLimit(`login:${ip}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many login attempts. Please wait a few minutes.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      const issueField = parsed.error.issues[0]?.path?.[0];
      if (issueField === 'email') {
        return NextResponse.json(
          { error: 'Please enter a valid shop email address.', field: 'email' },
          { status: 400 }
        );
      }
      if (issueField === 'password') {
        return NextResponse.json(
          { error: 'Please enter your password.', field: 'password' },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: 'Please enter a valid email and password.' }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    if (!checkRateLimit(`login-email:${email}`, 12, 10 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many login attempts for this account. Please wait a few minutes.' },
        { status: 429 }
      );
    }

    const shop = await prisma.shop.findUnique({
      where: { email },
    });

    if (!shop) {
      return NextResponse.json(
        {
          error: 'No shop account found with this email. Please check your email address.',
          field: 'email',
          code: 'EMAIL_NOT_FOUND',
        },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, shop.passwordHash);
    if (!valid) {
      return NextResponse.json(
        {
          error: 'Incorrect password. Please check your password and try again.',
          field: 'password',
          code: 'INVALID_PASSWORD',
        },
        { status: 401 }
      );
    }

    const globalSettings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    const adminPhone = globalSettings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210';
    const adminEmail = globalSettings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech';

    if (shop.status === 'PENDING') {
      return NextResponse.json(
        {
          error: 'Your shop account is awaiting admin approval.',
          code: 'ACCOUNT_PENDING',
          adminPhone,
          adminEmail,
        },
        { status: 403 }
      );
    }

    if (shop.status === 'DISABLED') {
      return NextResponse.json(
        {
          error: 'Your shop access has been temporarily disabled by Admin.',
          code: 'ACCOUNT_DISABLED',
          adminPhone,
          adminEmail,
        },
        { status: 403 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      shop: { id: shop.id, name: shop.name, slug: shop.slug, email: shop.email },
    });
    res.cookies.set(createShopSessionCookie(shop.id, shop.sessionVersion));
    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
