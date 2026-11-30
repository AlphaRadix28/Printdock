import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { prisma } from './db';

const SESSION_COOKIE = 'printdock_session';
const ADMIN_COOKIE = 'printdock_admin';

function getSecret(): string {
  return process.env.SESSION_SECRET || 'printdock-dev-secret-change-in-production-32chars';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function signPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken<T>(token: string | undefined): T | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function createShopSessionCookie(shopId: number) {
  const token = signPayload({
    shopId,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days (multi-PC friendly)
  });
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  };
}

export function createAdminSessionCookie(username = 'admin') {
  const token = signPayload({
    role: 'admin',
    username,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  return {
    name: ADMIN_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  };
}

export async function getAuthenticatedShop() {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const payload = verifyToken<{ shopId: number }>(token);
  if (!payload?.shopId) return null;

  const shop = await prisma.shop.findUnique({
    where: { id: payload.shopId },
  });
  if (!shop) return null;
  return shop;
}

export function getAuthenticatedAdmin(): { username: string } | null {
  const cookieStore = cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  const payload = verifyToken<{ role: string; username?: string }>(token);
  if (payload?.role !== 'admin') return null;
  return { username: payload.username || 'admin' };
}

export function isAdminAuthenticated(): boolean {
  return getAuthenticatedAdmin() !== null;
}

export function getShopCookieName() {
  return SESSION_COOKIE;
}

export function getAdminCookieName() {
  return ADMIN_COOKIE;
}
