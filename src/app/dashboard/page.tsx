import { redirect } from 'next/navigation';
import { getAuthenticatedShop } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { ShopkeeperDashboard } from '@/components/shopkeeper/ShopkeeperDashboard';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const shop = await getAuthenticatedShop();
  if (!shop) {
    redirect('/login');
  }

  if (shop.status !== 'ACTIVE') {
    const settings = await prisma.globalSetting.findUnique({ where: { id: 1 } });
    const phone = settings?.adminPhone || process.env.ADMIN_CONTACT_PHONE || '+91 98765 43210';
    const email = settings?.adminEmail || process.env.ADMIN_CONTACT_EMAIL || 'support@printdock.tech';

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl bg-white p-8 shadow-md ring-1 ring-slate-200 text-center space-y-4">
          <PrintdockLogo size={38} />
          <h1 className="text-xl font-bold text-slate-900">
            {shop.status === 'PENDING' ? 'Account Pending Approval' : 'Shop Access Disabled'}
          </h1>
          <p className="text-sm text-slate-600">
            {shop.status === 'PENDING'
              ? 'Your account is waiting for Admin verification.'
              : 'Your shopkeeper access has been paused by Admin (e.g., pending billing).'}
          </p>
          <div className="rounded-xl bg-blue-50 p-4 text-sm text-slate-700 space-y-1">
            <p className="font-semibold text-blue-900">Contact Admin:</p>
            <p>Phone: {phone}</p>
            <p>Email: {email}</p>
          </div>
          <Link href="/login" className="inline-block text-sm font-semibold text-blue-600">
            Back to Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ShopkeeperDashboard
      initialShop={{
        id: shop.id,
        name: shop.name,
        slug: shop.slug || '',
        cityArea: shop.cityArea,
        logoPath: shop.logoPath,
        isPaused: shop.isPaused,
      }}
    />
  );
}
