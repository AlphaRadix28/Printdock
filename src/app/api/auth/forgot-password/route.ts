import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const forgotSchema = z.object({
  identifier: z.string().trim().min(3).max(120), // email or phone
});

const resetSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{48}$/i, 'Invalid reset token format'),
  password: z.string().min(6).max(128),
});

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`forgot:${ip}`, 10, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429 });
  }

  try {
    const body = await req.json();

    // If token & password provided -> complete reset
    if (body && typeof body === 'object' && body.token && body.password) {
      const parsed = resetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Invalid token or password (6–128 characters required).' },
          { status: 400 }
        );
      }

      const tokenHash = hashResetToken(parsed.data.token);
      const shop = await prisma.shop.findFirst({
        where: {
          resetToken: tokenHash,
          resetTokenExpires: { gt: new Date() },
        },
      });
      if (!shop) {
        return NextResponse.json({ error: 'Reset link is invalid or expired.' }, { status: 400 });
      }

      const passwordHash = await hashPassword(parsed.data.password);
      await prisma.shop.update({
        where: { id: shop.id },
        data: {
          passwordHash,
          resetToken: null,
          resetTokenExpires: null,
          sessionVersion: { increment: 1 },
        },
      });
      return NextResponse.json({ ok: true, message: 'Password updated! You can now log in.' });
    }

    // Otherwise verify identifier & log request (NEVER return reset token in HTTP response)
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter your registered email or phone number.' }, { status: 400 });
    }

    const q = parsed.data.identifier;
    if (!checkRateLimit(`forgot-id:${q.toLowerCase()}`, 5, 15 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429 });
    }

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

    const settings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    const adminPhone = settings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210';
    const adminEmail = settings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech';

    if (shop) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashResetToken(rawToken);
      await prisma.shop.update({
        where: { id: shop.id },
        data: {
          resetToken: tokenHash,
          resetTokenExpires: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      await prisma.adminLog.create({
        data: {
          action: 'PASSWORD_RESET_REQUESTED',
          targetShopId: shop.id,
          details: `Shop "${shop.name}" (${shop.email}) requested a password reset. Verify identity before issuing a new password in Admin Vault.`,
        },
      });
    }

    // Identical response regardless of whether the account exists (prevents enumeration & ATO)
    return NextResponse.json({
      ok: true,
      message:
        'If a matching shop account exists, your password reset request has been logged. For account security, please contact Printdock Admin to verify your shop details and reset your password.',
      adminPhone,
      adminEmail,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
