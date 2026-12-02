import { PrismaClient } from '@prisma/client';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  await prisma.globalSetting.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      defaultMaxFileMb: 50,
      defaultMaxOrderMb: 1024,
      adminPhone: process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210',
      adminEmail: process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech',
    },
  });

  const demoEmail = (process.env.DEMO_SHOP_EMAIL || 'demo@printdock.tech').trim().toLowerCase();
  const envDemoPass = (process.env.DEMO_SHOP_PASSWORD || '').trim();
  const isProd = process.env.NODE_ENV === 'production';

  // Never seed a predictable/hardcoded demo password in production
  if (!isProd || envDemoPass) {
    const existingDemo = await prisma.shop.findFirst({
      where: {
        OR: [{ email: demoEmail }, { email: 'demo@printdock.in' }, { slug: 'royal-prints' }],
      },
    });

    const effectivePassword =
      envDemoPass || existingDemo ? envDemoPass : crypto.randomBytes(16).toString('base64url');
    const demoPassHash = effectivePassword ? await bcrypt.hash(effectivePassword, 10) : undefined;

    if (!existingDemo && demoPassHash) {
      await prisma.shop.create({
        data: {
          name: 'Royal Prints & Xerox',
          cityArea: 'Sector 14, Gurugram',
          slug: 'royal-prints',
          ownerName: 'Rajesh Sharma',
          phone: '+91 98111 22334',
          email: demoEmail,
          passwordHash: demoPassHash,
          estDailyOrders: '50-100',
          status: 'ACTIVE',
          posterText: 'Scan QR to Upload & Print Instantly — Auto-Deleted in 30 Mins!',
        },
      });
      console.log(`Seeded demo shop (${demoEmail} / /shop/royal-prints)`);
    } else if (existingDemo && demoPassHash) {
      await prisma.shop.update({
        where: { id: existingDemo.id },
        data: { passwordHash: demoPassHash, status: 'ACTIVE' },
      });
      console.log(`Updated demo shop password from DEMO_SHOP_PASSWORD (${existingDemo.email})`);
    }
  } else {
    console.log('Skipping demo shop password seeding in production (DEMO_SHOP_PASSWORD not set).');
  }

  const existingAnnouncement = await prisma.announcement.findFirst();
  if (!existingAnnouncement) {
    await prisma.announcement.create({
      data: {
        title: 'Welcome to Printdock!',
        message: 'Print your unique A4 QR poster from Settings and stick it on your shop counter.',
        isActive: true,
      },
    });
  }

  console.log('Seed completed.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
