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

const patchSchema = z.object({
  id: z.number().int().positive(),
  isActive: z.boolean().optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  targetShopId: z.number().int().positive().nullable().optional(),
  startsAt: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

function parseOptionalDate(raw: string | null | undefined): { valid: boolean; date: Date | null } {
  if (!raw) return { valid: true, date: null };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { valid: false, date: null };
  return { valid: true, date: d };
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Title and message are required' },
        { status: 400 }
      );
    }

    const startRes = parseOptionalDate(parsed.data.startsAt);
    const endRes = parseOptionalDate(parsed.data.expiresAt);
    if (!startRes.valid || !endRes.valid) {
      return NextResponse.json({ error: 'Invalid date format' }, { status: 400 });
    }

    const startsAt = startRes.date ?? new Date();
    const expiresAt = endRes.date;

    if (expiresAt && expiresAt <= startsAt) {
      return NextResponse.json(
        { error: 'End time must be after start time.' },
        { status: 400 }
      );
    }

    if (parsed.data.targetShopId) {
      const targetExists = await prisma.shop.findUnique({
        where: { id: parsed.data.targetShopId },
        select: { id: true },
      });
      if (!targetExists) {
        return NextResponse.json({ error: 'Target shop not found' }, { status: 404 });
      }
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
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid announcement update' },
        { status: 400 }
      );
    }

    const existing = await prisma.announcement.findUnique({ where: { id: parsed.data.id } });
    if (!existing) {
      return NextResponse.json({ error: 'Announcement not found' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.isActive !== undefined) updateData.isActive = parsed.data.isActive;
    if (parsed.data.durationMinutes !== undefined) updateData.durationMinutes = parsed.data.durationMinutes;
    if (parsed.data.targetShopId !== undefined) updateData.targetShopId = parsed.data.targetShopId;
    if (parsed.data.startsAt !== undefined) {
      const r = parseOptionalDate(parsed.data.startsAt);
      if (!r.valid) return NextResponse.json({ error: 'Invalid startsAt date' }, { status: 400 });
      updateData.startsAt = r.date ?? new Date();
    }
    if (parsed.data.expiresAt !== undefined) {
      const r = parseOptionalDate(parsed.data.expiresAt);
      if (!r.valid) return NextResponse.json({ error: 'Invalid expiresAt date' }, { status: 400 });
      updateData.expiresAt = r.date;
    }

    await prisma.announcement.update({ where: { id: parsed.data.id }, data: updateData });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  if (!(await isAdminAuthenticated())) {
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
