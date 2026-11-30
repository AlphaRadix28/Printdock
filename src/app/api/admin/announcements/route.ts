import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { isAdminAuthenticated } from '@/lib/auth';

const createSchema = z.object({
  title: z.string().trim().min(2).max(120),
  message: z.string().trim().min(2).max(600),
  targetShopId: z.number().int().positive().nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional().default(5),
  startsAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Title and message are required' },
      { status: 400 }
    );
  }

  const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : new Date();
  const expiresAt = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;

  if (expiresAt && expiresAt <= startsAt) {
    return NextResponse.json(
      { error: 'End time must be after start time.' },
      { status: 400 }
    );
  }

  const item = await prisma.announcement.create({
    data: {
      title: parsed.data.title,
      message: parsed.data.message,
      targetShopId: parsed.data.targetShopId ?? null,
      durationMinutes: parsed.data.durationMinutes,
      startsAt,
      expiresAt,
      isActive: true,
    },
  });

  await prisma.adminLog.create({
    data: {
      action: 'CREATE_ANNOUNCEMENT',
      targetShopId: item.targetShopId,
      details: `Posted "${item.title}" (${item.targetShopId ? `Shop #${item.targetShopId}` : 'All Shops'}, ${item.durationMinutes}m after login)`,
    },
  });

  return NextResponse.json({ ok: true, announcement: item });
}

export async function PATCH(req: Request) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json()) as {
    id: number;
    isActive?: boolean;
    durationMinutes?: number;
    targetShopId?: number | null;
    startsAt?: string | null;
    expiresAt?: string | null;
  };

  const updateData: Record<string, unknown> = {};
  if (body.isActive !== undefined) updateData.isActive = body.isActive;
  if (body.durationMinutes !== undefined) updateData.durationMinutes = body.durationMinutes;
  if (body.targetShopId !== undefined) updateData.targetShopId = body.targetShopId;
  if (body.startsAt !== undefined) updateData.startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
  if (body.expiresAt !== undefined) updateData.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;

  await prisma.announcement.update({ where: { id: body.id }, data: updateData });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const idParam = searchParams.get('id');
  let id = idParam ? Number(idParam) : 0;
  if (!id) {
    try {
      const body = (await req.json()) as { id?: number };
      id = Number(body.id || 0);
    } catch {
      // ignore
    }
  }
  if (!id) {
    return NextResponse.json({ error: 'Missing announcement id' }, { status: 400 });
  }

  const existing = await prisma.announcement.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: 'Announcement not found' }, { status: 404 });
  }

  await prisma.announcement.delete({ where: { id } });
  await prisma.adminLog.create({
    data: {
      action: 'DELETE_ANNOUNCEMENT',
      targetShopId: existing.targetShopId,
      details: `Deleted announcement "${existing.title}"`,
    },
  });

  return NextResponse.json({ ok: true });
}
