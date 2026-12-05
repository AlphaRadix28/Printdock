import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminSessionCookie, safeStringEqual } from '@/lib/auth';
import { assertProductionAdminConfig, verifyAdminCredentials } from '@/lib/admin-accounts';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
  secretPath: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`admin-login:${ip}`, 15, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts' }, { status: 429 });
  }

  try {
    assertProductionAdminConfig();
    const raw = await req.json();
    const parsed = adminLoginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Username, password, and access path are required' },
        { status: 400 }
      );
    }

    const { username, password, secretPath } = parsed.data;
    const envSecret = (process.env.ADMIN_SECRET_PATH || '').trim();
    const expectedSecret =
      envSecret || (process.env.NODE_ENV === 'production' ? '' : 'control-vault-77');
    if (!expectedSecret || !safeStringEqual(secretPath, expectedSecret)) {
      return NextResponse.json({ error: 'Invalid admin access path' }, { status: 403 });
    }

    if (!checkRateLimit(`admin-login-user:${username.toLowerCase()}`, 10, 15 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many login attempts for this account' }, { status: 429 });
    }

    const adminUser = await verifyAdminCredentials(username, password);
    if (!adminUser) {
      return NextResponse.json({ error: 'Invalid admin credentials' }, { status: 401 });
    }

    const res = NextResponse.json({ ok: true, username: adminUser });
    res.cookies.set(createAdminSessionCookie(adminUser));
    return res;
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
}
