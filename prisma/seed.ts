import { PrismaClient } from '@prisma/client';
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
      adminEmail: process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.in',
    },
  });

  // Strong hardcoded password for the test shopkeeper account
  const demoPassHash = await bcrypt.hash('Rp@8mV!4kL#9xQ2wZ7nB', 10);

  await prisma.shop.upsert({
    where: { email: 'demo@printdock.in' },
    update: {
      passwordHash: demoPassHash,
      status: 'ACTIVE',
    },
    create: {
      name: 'Royal Prints & Xerox',
      cityArea: 'Sector 14, Gurugram',
      slug: 'royal-prints',
      ownerName: 'Rajesh Sharma',
      phone: '+91 98111 22334',
      email: 'demo@printdock.in',
      passwordHash: demoPassHash,
      estDailyOrders: '50-100',
      status: 'ACTIVE',
      posterText: 'Scan QR to Upload & Print Instantly — Auto-Deleted in 30 Mins!',
    },
  });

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

  console.log('Seed completed! Test shopkeeper: demo@printdock.in (Royal Prints /shop/royal-prints)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
