import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getAuthenticatedShop } from '@/lib/auth';

export async function GET(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE' || !shop.slug) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const reqUrl = new URL(req.url);
  const hasProxyHost = Boolean(req.headers.get('x-forwarded-host') || req.headers.get('cf-visitor'));
  const forwardedHost =
    req.headers.get('x-forwarded-host')?.split(',')[0].trim() || req.headers.get('host');
  let proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  if (!proto) {
    const cfVisitor = req.headers.get('cf-visitor');
    if (cfVisitor?.includes('"https"')) proto = 'https';
  }
  const detectedOrigin = forwardedHost
    ? `${proto || reqUrl.protocol.replace(':', '')}://${forwardedHost}`
    : reqUrl.origin;
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const isInternalHost =
    !forwardedHost || /^(0\.0\.0\.0|127\.0\.0\.1|localhost)(:3000)?$/i.test(forwardedHost);
  const origin =
    !hasProxyHost && isInternalHost && configuredAppUrl && configuredAppUrl !== 'http://localhost:3000'
      ? configuredAppUrl
      : detectedOrigin;
  const shopUrl = `${origin.replace(/\/$/, '')}/shop/${shop.slug}`;

  // Plain black & white QR for maximum scanning reliability
  const qrDataUrl = await QRCode.toDataURL(shopUrl, {
    width: 600,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'H',
  });

  return NextResponse.json({
    shopUrl,
    qrDataUrl,
    shopName: shop.name,
    cityArea: shop.cityArea,
    posterText: shop.posterText,
  });
}
