import { NextResponse } from 'next/server';
import { getTrackingStatus } from '@/lib/tracking-db';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  if (!token) {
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
