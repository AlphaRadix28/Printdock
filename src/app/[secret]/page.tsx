import { notFound } from 'next/navigation';
import { getAuthenticatedAdmin, safeStringEqual } from '@/lib/auth';
import { assertProductionAdminConfig } from '@/lib/admin-accounts';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

export const dynamic = 'force-dynamic';

export default function SecretAdminPage({ params }: { params: { secret: string } }) {
  assertProductionAdminConfig();
  const envSecret = (process.env.ADMIN_SECRET_PATH || '').trim();
  const expectedSecret =
    envSecret || (process.env.NODE_ENV === 'production' ? '' : 'control-vault-77');
  if (!expectedSecret || !safeStringEqual(params.secret, expectedSecret)) {
    notFound();
  }

  const admin = getAuthenticatedAdmin();
  return (
    <AdminDashboard
      secretPath={params.secret}
      initiallyAuthenticated={admin !== null}
      initialAdminUser={admin?.username || ''}
    />
  );
}
