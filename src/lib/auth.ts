import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { prisma } from './db';

const SESSION_COOKIE = 'printdock_session';
const ADMIN_COOKIE = 'printdock_admin';
const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'printdock-dev-secret-change-in-production-32chars',
  'change-this-to-a-random-64-char-secret',
]);

export function safeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function assertProductionSessionConfig(): string {
  const secret = (process.env.SESSION_SECRET || '').trim();
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV === 'production' && !isBuild) {
    if (secret.length < 32 || KNOWN_PLACEHOLDER_SECRETS.has(secret)) {
      throw new Error(
        'SECURITY ERROR: SESSION_SECRET must be set to a unique random 32+ character string in production.'
      );
    }
  }
  return secret || 'printdock-dev-secret-change-in-production-32chars';
}

function getSecret(): string {
  return assertProductionSessionConfig();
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
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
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
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function shouldUseSecureCookie(): boolean {
  if (process.env.NODE_ENV !== 'production') return false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
  if (appUrl.startsWith('http://localhost') || appUrl.startsWith('http://127.0.0.1')) {
    return false;
  }
  return true;
}

export function createShopSessionCookie(shopId: number, sessionVersion = 1) {
  const token = signPayload({
    shopId,
    v: sessionVersion,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days (multi-PC friendly)
  });
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: shouldUseSecureCookie(),
    path: '/',
    maxAge: 30 * 24 * 60 * 60,
  };
}

export function createAdminSessionCookie(username = 'admin') {
  const maxAgeSec = 12 * 60 * 60; // 12 hours
  const token = signPayload({
    role: 'admin',
    username,
    exp: Date.now() + maxAgeSec * 1000,
  });
  return {
    name: ADMIN_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: shouldUseSecureCookie(),
    path: '/',
    maxAge: maxAgeSec,
  };
}

export async function getAuthenticatedShop() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const payload = verifyToken<{ shopId: number; v?: number }>(token);
  if (!payload?.shopId) return null;

  const shop = await prisma.shop.findUnique({
    where: { id: payload.shopId },
  });
  if (!shop) return null;
  if (payload.v !== shop.sessionVersion) return null;
  return shop;
}

export async function getAuthenticatedAdmin(): Promise<{ username: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE)?.value;
  const payload = verifyToken<{ role: string; username?: string }>(token);
  if (payload?.role !== 'admin') return null;
  return { username: payload.username || 'admin' };
}

export async function isAdminAuthenticated(): Promise<boolean> {
  return (await getAuthenticatedAdmin()) !== null;
}

export function getShopCookieName() {
  return SESSION_COOKIE;
}

export function getAdminCookieName() {
  return ADMIN_COOKIE;
}
