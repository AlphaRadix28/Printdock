import { NextResponse } from 'next/server';
import { getTrackingStatus } from '@/lib/tracking-db';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export async function GET(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`track:${ip}`, 180, 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  if (!token || !/^[0-9a-f]{32,64}$/i.test(token)) {
    return NextResponse.json({ status: 'expired' });
  }

  const record = getTrackingStatus(token);
  if (!record) {
    return NextResponse.json({ status: 'expired' });
  }

  return NextResponse.json({
    orderNumber: record.order_number,
    status: record.status,
    rejectReason: record.reject_reason,
    fileCount: record.file_count,
    updatedAt: record.updated_at,
    canModify: record.status === 'new',
    canResubmit: record.status === 'rejected',
  });
}
