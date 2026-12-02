import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, ensurePrismaWal } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

function normalizeIndianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return `+91 ${digits}`;
}

const requestSchema = z.object({
  ownerName: z.string().trim().min(2, 'Owner Full Name must be at least 2 characters.').max(100),
  shopName: z.string().trim().min(2, 'Shop Name must be at least 2 characters.').max(100),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address (e.g. you@gmail.com).')
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Enter a valid email address with a domain.'),
  phone: z.string().trim().min(1, 'Phone number is required.').max(20),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password must be under 128 characters.'),
  address: z.string().trim().min(3, 'Enter your shop street / building address.').max(240),
  area: z.string().trim().min(2, 'Enter your area or locality.').max(100),
  city: z.string().trim().min(2, 'Enter your city.').max(100),
  state: z.string().trim().min(2, 'Select your state.').max(80),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit Indian pincode.'),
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
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: issue?.message || 'Please check your form inputs.',
          field: issue?.path?.[0] || null,
        },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error: 'Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
          field: 'phone',
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.shop.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists.', field: 'email' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.shop.create({
      data: {
        name: parsed.data.shopName,
        ownerName: parsed.data.ownerName,
        phone: normalizedPhone,
        email,
        passwordHash,
        address: parsed.data.address,
        area: parsed.data.area,
        city: parsed.data.city,
        state: parsed.data.state,
        pincode: parsed.data.pincode,
        cityArea: `${parsed.data.area}, ${parsed.data.city}`,
        estDailyOrders: (parsed.data.estDailyOrders || '').trim(),
        status: 'PENDING',
      },
    });

    const settings = await prisma.globalSetting.findUnique({ where: { id: 1 } });

    return NextResponse.json({
      ok: true,
      message: 'Account created in pending state! Admin will review and activate your shop soon.',
      adminPhone: settings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210',
      adminEmail: settings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech',
    });
  } catch (err) {
    console.error('Request access error:', err);
    return NextResponse.json({ error: 'Failed to submit request' }, { status: 500 });
  }
}
