import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const forgotSchema = z.object({
  identifier: z.string().min(3).max(120), // email or phone
});

const resetSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(6).max(100),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`forgot:${ip}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429 });
  }

  try {
    const body = await req.json();

    // If token & password provided -> complete reset
    if (body.token && body.password) {
      const parsed = resetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid token or password (min 6 chars).' }, { status: 400 });
      }
      const shop = await prisma.shop.findFirst({
        where: {
          resetToken: parsed.data.token,
          resetTokenExpires: { gt: new Date() },
        },
      });
      if (!shop) {
        return NextResponse.json({ error: 'Reset link is invalid or expired.' }, { status: 400 });
      }
      const passwordHash = await hashPassword(parsed.data.password);
      await prisma.shop.update({
        where: { id: shop.id },
        data: { passwordHash, resetToken: null, resetTokenExpires: null },
      });
      return NextResponse.json({ ok: true, message: 'Password updated! You can now log in.' });
    }

    // Otherwise generate reset link
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter your registered email or phone number.' }, { status: 400 });
    }

    const q = parsed.data.identifier.trim();
    const digitsOnly = q.replace(/\D/g, '');
    const tenDigits =
      digitsOnly.length === 12 && digitsOnly.startsWith('91')
        ? digitsOnly.slice(2)
        : digitsOnly.length === 10
        ? digitsOnly
        : '';

    const shop = await prisma.shop.findFirst({
      where: {
        OR: [
          { email: q.toLowerCase() },
          { phone: q },
          ...(tenDigits
            ? [{ phone: `+91 ${tenDigits}` }, { phone: `+91${tenDigits}` }, { phone: tenDigits }]
            : []),
        ],
      },
    });

    if (!shop) {
      return NextResponse.json({
        ok: true,
        message: 'If a matching shop account exists, a reset link has been generated. Contact admin if you still need help.',
      });
    }

    const token = crypto.randomBytes(24).toString('hex');
    await prisma.shop.update({
      where: { id: shop.id },
      data: {
        resetToken: token,
        resetTokenExpires: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    const resetUrl = `/reset-password?token=${token}`;
    return NextResponse.json({
      ok: true,
      message: 'Password reset link generated (valid for 30 minutes).',
      resetUrl,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
