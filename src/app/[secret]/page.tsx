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
  const expectedSecret = (process.env.ADMIN_SECRET_PATH || '').trim();
  if (
    !expectedSecret ||
    expectedSecret === 'replace-with-random-secret-path' ||
    !safeStringEqual(secret, expectedSecret)
  ) {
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
