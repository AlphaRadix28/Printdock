import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { isAdminAuthenticated } from '@/lib/auth';

const settingsSchema = z.object({
  defaultMaxFileMb: z.number().int().min(5).max(500),
  defaultMaxOrderMb: z.number().int().min(50).max(2048),
  adminPhone: z.string().min(5).max(40),
  adminEmail: z.string().email(),
});

export async function PATCH(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid settings values' }, { status: 400 });
    }

    const updated = await prisma.globalSetting.upsert({
      where: { id: 1 },
      update: parsed.data,
      create: { id: 1, ...parsed.data },
    });

    await prisma.adminLog.create({
      data: {
        action: 'UPDATE_GLOBAL_SETTINGS',
        details: `Max file: ${updated.defaultMaxFileMb}MB, Max order: ${updated.defaultMaxOrderMb}MB`,
      },
    });

    return NextResponse.json({ ok: true, settings: updated });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
