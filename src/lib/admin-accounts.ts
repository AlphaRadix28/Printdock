import bcrypt from 'bcryptjs';
import { safeStringEqual } from './auth';

export interface HardcodedAdmin {
  username: string;
  passwordHash: string;
}

export const HARDCODED_ADMINS: HardcodedAdmin[] = [
  {
    username: 'kunal.admin',
    passwordHash: '$2a$10$xyIWK0Hiv5YUI8nB07udGehFlS9gJgDkbsqXLv24ZggRrB5Edqvey',
  },
  {
    username: 'ops.admin',
    passwordHash: '$2a$10$mafbzLwYCDJds0W.rDsYX.fRgGbJ0N1gXUXunZ29CUx6dhbKeRGIC',
  },
  {
    username: 'support.admin',
    passwordHash: '$2a$10$NXEX0NeyXuapzQCLQNm2POfbJmy6uLt5lGSNHPSp77PVYJRrKPLd2',
  },
];

export async function verifyAdminCredentials(
  username: string,
  password: string
): Promise<string | null> {
  const cleanUser = username.trim();

  // Optional env-configured admin checked with timing-safe equality
  const envUser = process.env.ADMIN_USERNAME;
  const envPass = process.env.ADMIN_PASSWORD;
  if (envUser && envPass && safeStringEqual(cleanUser, envUser) && safeStringEqual(password, envPass)) {
    return envUser;
  }

  if (process.env.DISABLE_HARDCODED_ADMINS === 'true') {
    return null;
  }

  const matched = HARDCODED_ADMINS.find((a) => safeStringEqual(a.username, cleanUser));
  if (matched) {
    const ok = await bcrypt.compare(password, matched.passwordHash);
    if (ok) return matched.username;
  }

  return null;
}
