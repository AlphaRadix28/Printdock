import { NextResponse } from 'next/server';
import { getShopCookieName } from '@/lib/auth';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(getShopCookieName());
  return res;
}
