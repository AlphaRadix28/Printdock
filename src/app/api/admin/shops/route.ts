import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword, isAdminAuthenticated } from '@/lib/auth';

const createShopSchema = z.object({
  name: z.string().min(2).max(100),
  cityArea: z.string().max(100).optional().default(''),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens'),
  ownerName: z.string().min(2).max(100),
  phone: z.string().min(6).max(20),
  email: z.string().email(),
  password: z.string().min(6).max(128),
});

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = createShopSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const slug = parsed.data.slug.trim().toLowerCase();

    const [dupEmail, dupSlug] = await Promise.all([
      prisma.shop.findUnique({ where: { email } }),
      prisma.shop.findUnique({ where: { slug } }),
    ]);

    if (dupEmail) return NextResponse.json({ error: 'Email already exists' }, { status: 409 });
    if (dupSlug) return NextResponse.json({ error: 'URL slug is already taken' }, { status: 409 });

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await prisma.shop.create({
      data: {
        name: parsed.data.name.trim(),
        cityArea: parsed.data.cityArea.trim(),
        slug,
        ownerName: parsed.data.ownerName.trim(),
        phone: parsed.data.phone.trim(),
        email,
        passwordHash,
        status: 'ACTIVE',
      },
    });

    await prisma.adminLog.create({
      data: {
        action: 'CREATE_SHOP',
        targetShopId: created.id,
        details: `Created active shop "${created.name}" (/shop/${created.slug})`,
      },
    });

    return NextResponse.json({ ok: true, shop: { id: created.id, slug: created.slug } });
  } catch (err) {
    console.error('Admin create shop error:', err);
    return NextResponse.json({ error: 'Failed to create shop' }, { status: 500 });
  }
}
