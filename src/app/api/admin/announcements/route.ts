import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { isAdminAuthenticated } from '@/lib/auth';

const createSchema = z.object({
  title: z.string().min(2).max(120),
  message: z.string().min(2).max(600),
});

export async function POST(req: Request) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Title and message are required' }, { status: 400 });
  }

  const item = await prisma.announcement.create({
    data: { title: parsed.data.title.trim(), message: parsed.data.message.trim(), isActive: true },
  });

  await prisma.adminLog.create({
    data: { action: 'CREATE_ANNOUNCEMENT', details: `Posted "${item.title}"` },
  });

  return NextResponse.json({ ok: true, announcement: item });
}

export async function PATCH(req: Request) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id, isActive } = (await req.json()) as { id: number; isActive: boolean };
  await prisma.announcement.update({ where: { id }, data: { isActive } });
  return NextResponse.json({ ok: true });
}
