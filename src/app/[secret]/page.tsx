import { notFound } from 'next/navigation';
import { getAuthenticatedAdmin, safeStringEqual } from '@/lib/auth';
import { assertProductionAdminConfig } from '@/lib/admin-accounts';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function SecretAdminPage({
  params,
}: {
  params: Promise<{ secret: string }>;
}) {
  assertProductionAdminConfig();
  const { secret } = await params;
  const envSecret = (process.env.ADMIN_SECRET_PATH || '').trim();
  const expectedSecret =
    envSecret || (process.env.NODE_ENV === 'production' ? '' : 'control-vault-77');
  if (!expectedSecret || !safeStringEqual(secret, expectedSecret)) {
    notFound();
  }

  const admin = await getAuthenticatedAdmin();
  return (
    <AdminDashboard
      secretPath={secret}
      initiallyAuthenticated={admin !== null}
      initialAdminUser={admin?.username || ''}
    />
  );
}
