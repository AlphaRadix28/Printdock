import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getTusPaths, isValidTusId, readTusMeta } from '@/lib/tus-store';
import { countPdfPages, verifyMagicBytes } from '@/lib/file-processor';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

const inspectSchema = z.object({
  tusId: z.string().refine(isValidTusId, 'Invalid upload ID'),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`upload-inspect:${ip}`, 120, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  try {
    const raw = await req.json();
    const parsed = inspectSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid upload ID' }, { status: 400 });
    }

    const { tusId } = parsed.data;
    const meta = readTusMeta(tusId);
    if (!meta || meta.offset !== meta.uploadLength) {
      return NextResponse.json({ error: 'Upload not finished' }, { status: 400 });
    }

    const { dataPath } = getTusPaths(tusId);
    const check = await verifyMagicBytes(dataPath, meta.filename);
    if (!check.valid) {
      return NextResponse.json({ valid: false, error: check.error || 'Unsupported file' }, { status: 400 });
    }

    let pageCount = 1;
    if (check.ext === 'pdf') {
      pageCount = await countPdfPages(dataPath);
    }

    return NextResponse.json({
      valid: true,
      ext: check.ext,
      mime: check.mime,
      pageCount,
      sizeBytes: meta.uploadLength,
    });
  } catch (err) {
    console.error('Inspect upload error:', err);
    return NextResponse.json({ error: 'Inspection failed' }, { status: 500 });
  }
}
