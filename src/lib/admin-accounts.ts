import bcrypt from 'bcryptjs';
import { safeStringEqual } from './auth';

export interface DevAdminAccount {
  username: string;
  passwordHash: string;
}

// Development-only local convenience accounts (NEVER enabled when NODE_ENV === 'production')
const DEV_ONLY_ADMINS: DevAdminAccount[] = [
  {
    username: 'kunal.admin',
    passwordHash: '$2a$10$xyIWK0Hiv5YUI8nB07udGehFlS9gJgDkbsqXLv24ZggRrB5Edqvey',
  },
];

const WEAK_PASSWORDS = new Set([
  'admin',
  'admin123',
  'password',
  'password123',
  '123456',
  '12345678',
  'replace-with-strong-password',
]);

const WEAK_SECRET_PATHS = new Set([
  'admin',
  'login',
  'dashboard',
  'secret',
  'replace-with-random-secret-path',
]);

export function assertProductionAdminConfig(): {
  username: string;
  password: string;
  secretPath: string;
} | null {
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV !== 'production' || isBuild) {
    return null;
  }

  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  const secretPath = (process.env.ADMIN_SECRET_PATH || '').trim();

  if (username.length < 3 || username === 'replace-with-admin-username') {
    throw new Error(
      'SECURITY ERROR: ADMIN_USERNAME must be configured (min 3 chars) in production.'
    );
  }
  if (password.length < 10 || WEAK_PASSWORDS.has(password.toLowerCase())) {
    throw new Error(
      'SECURITY ERROR: ADMIN_PASSWORD must be configured with a strong password (min 10 chars) in production.'
    );
  }
  if (secretPath.length < 8 || WEAK_SECRET_PATHS.has(secretPath.toLowerCase())) {
    throw new Error(
      'SECURITY ERROR: ADMIN_SECRET_PATH must be configured with a non-trivial path (min 8 chars) in production.'
    );
  }

  return { username, password, secretPath };
}

export async function verifyAdminCredentials(
  username: string,
  password: string
): Promise<string | null> {
  const cleanUser = username.trim();

  if (process.env.NODE_ENV === 'production') {
    const cfg = assertProductionAdminConfig();
    if (!cfg) return null;
    if (safeStringEqual(cleanUser, cfg.username) && safeStringEqual(password, cfg.password)) {
      return cfg.username;
    }
    return null;
  }

  // Non-production mode: allow env-configured admin or local dev fallback when enabled
  const envUser = (process.env.ADMIN_USERNAME || '').trim();
  const envPass = process.env.ADMIN_PASSWORD || '';
  if (envUser && envPass && safeStringEqual(cleanUser, envUser) && safeStringEqual(password, envPass)) {
    return envUser;
  }

  if (process.env.DISABLE_HARDCODED_ADMINS === 'true') {
    return null;
  }

  const matched = DEV_ONLY_ADMINS.find((a) => safeStringEqual(a.username, cleanUser));
  if (matched) {
    const ok = await bcrypt.compare(password, matched.passwordHash);
    if (ok) return matched.username;
  }

  return null;
}
