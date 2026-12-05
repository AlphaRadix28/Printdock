export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { assertProductionSessionConfig } = await import('@/lib/auth');
    const { assertProductionAdminConfig } = await import('@/lib/admin-accounts');
    assertProductionSessionConfig();
    assertProductionAdminConfig();
  }
}
