import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

const prisma = new PrismaClient();

async function main() {
  const localEnv = readEnvFile(path.resolve(process.cwd(), '.env'));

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

  const demoEmail = (
    process.env.DEMO_SHOP_EMAIL ||
    localEnv.DEMO_SHOP_EMAIL ||
    'demo@printdock.in'
  )
    .trim()
    .toLowerCase();
  const demoPassword = (
    process.env.DEMO_SHOP_PASSWORD ||
    localEnv.DEMO_SHOP_PASSWORD ||
    ''
  ).trim();

  if (demoPassword) {
    const existingDemo = await prisma.shop.findFirst({
      where: {
        OR: [{ email: demoEmail }, { email: 'demo@printdock.tech' }, { slug: 'royal-prints' }],
      },
    });

    const demoPassHash = await bcrypt.hash(demoPassword, 10);

    if (!existingDemo) {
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
      console.log(`Seeded test shop (${demoEmail} / /shop/royal-prints)`);
    } else {
      await prisma.shop.update({
        where: { id: existingDemo.id },
        data: {
          email: demoEmail,
          passwordHash: demoPassHash,
          status: 'ACTIVE',
        },
      });
      console.log(`Synced test shop credentials (${demoEmail} / /shop/royal-prints)`);
    }
  } else {
    console.log('Skipping test shop password seeding (set DEMO_SHOP_PASSWORD in .env to enable).');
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
