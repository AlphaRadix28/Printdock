import { NextResponse } from 'next/server';
import { createAdminSessionCookie } from '@/lib/auth';
import { verifyAdminCredentials } from '@/lib/admin-accounts';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`admin-login:${ip}`, 15, 15 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many attempts' }, { status: 429 });
  }

  try {
    const { username, password, secretPath } = (await req.json()) as {
      username?: string;
      password?: string;
      secretPath?: string;
    };

    const expectedSecret = process.env.ADMIN_SECRET_PATH || 'control-vault-77';
    if (secretPath !== expectedSecret) {
      return NextResponse.json({ error: 'Invalid admin access path' }, { status: 403 });
    }

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password required' }, { status: 400 });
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
