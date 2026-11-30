import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getAuthenticatedShop } from '@/lib/auth';

export async function GET(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE' || !shop.slug) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const shopUrl = `${origin}/shop/${shop.slug}`;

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
