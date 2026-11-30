import { NextResponse } from 'next/server';
import { getTusPaths, readTusMeta } from '@/lib/tus-store';
import { countPdfPages, verifyMagicBytes } from '@/lib/file-processor';

export async function POST(req: Request) {
  try {
    const { tusId } = (await req.json()) as { tusId?: string };
    if (!tusId) {
      return NextResponse.json({ error: 'Missing tusId' }, { status: 400 });
    }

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
