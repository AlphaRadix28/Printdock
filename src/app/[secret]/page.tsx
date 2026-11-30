import { notFound } from 'next/navigation';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

export const dynamic = 'force-dynamic';

export default function SecretAdminPage({ params }: { params: { secret: string } }) {
  const expectedSecret = process.env.ADMIN_SECRET_PATH || 'control-vault-77';
  if (params.secret !== expectedSecret) {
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
