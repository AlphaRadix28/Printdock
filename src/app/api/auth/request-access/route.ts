import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const requestSchema = z.object({
  shopName: z.string().min(2).max(100),
  cityArea: z.string().min(2).max(100),
  ownerName: z.string().min(2).max(100),
  phone: z.string().min(8).max(20),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  estDailyOrders: z.string().max(60).optional().default(''),
  website: z.string().optional(), // honeypot
});

export async function POST(req: Request) {
  await ensurePrismaWal();
  const ip = getClientIp(req);
  if (!checkRateLimit(`req-access:${ip}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    if (body.website) {
      // Honeypot tripped
      return NextResponse.json({ ok: true });
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Please fill all required fields correctly.' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.shop.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.shop.create({
      data: {
        name: parsed.data.shopName.trim(),
        cityArea: parsed.data.cityArea.trim(),
        ownerName: parsed.data.ownerName.trim(),
        phone: parsed.data.phone.trim(),
        email,
        passwordHash,
        estDailyOrders: parsed.data.estDailyOrders.trim(),
        status: 'PENDING',
      },
    });

    const settings = await prisma.globalSetting.findUnique({ where: { id: 1 } });

    return NextResponse.json({
      ok: true,
      message: 'Account created in pending state! Admin will review and activate your shop soon.',
      adminPhone: settings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210',
      adminEmail: settings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.in',
    });
  } catch (err) {
    console.error('Request access error:', err);
    return NextResponse.json({ error: 'Failed to submit request' }, { status: 500 });
  }
}
