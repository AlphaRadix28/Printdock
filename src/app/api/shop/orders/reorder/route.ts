import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getAuthenticatedShop } from '@/lib/auth';

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1).max(64)).min(1).max(500),
});

export async function PATCH(req: Request) {
  const shop = await getAuthenticatedShop();
  if (!shop || shop.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = reorderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid order IDs' }, { status: 400 });
    }

    const now = new Date();
    await prisma.$transaction(
      parsed.data.orderedIds.map((id, index) =>
        prisma.printOrder.updateMany({
          where: { id, shopId: shop.id },
          data: { queuePosition: index + 1, updatedAt: now },
        })
      )
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Reorder error:', err);
    return NextResponse.json({ error: 'Failed to reorder queue' }, { status: 500 });
  }
}
