import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MAX_FILE_MB, TUS_DIR } from './constants';
import { ensureStorageDirs } from './file-processor';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidTusId(id: string): boolean {
  return UUID_REGEX.test(id);
}

export function sanitizeTusFilename(rawName: string): string {
  const base = path.basename((rawName || 'document').trim());
  const cleaned = base.replace(/[\x00-\x1f\x7f\\/:*?"<>|]/g, '_').slice(0, 180);
  return cleaned || 'document';
}

export function getRequestOrigin(req: Request): string {
  const url = new URL(req.url);
  const trustProxy = process.env.TRUST_PROXY === 'true';
  const hostHeader = req.headers.get('host')?.trim();
  const forwardedHost = trustProxy
    ? req.headers.get('x-forwarded-host')?.split(',')[0].trim() || hostHeader
    : hostHeader;

  let proto: string | undefined;
  if (trustProxy) {
    proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim();
    if (!proto) {
      const cfVisitor = req.headers.get('cf-visitor');
      if (cfVisitor?.includes('"https"')) proto = 'https';
    }
  }
  return forwardedHost ? `${proto || url.protocol.replace(':', '')}://${forwardedHost}` : url.origin;
}

export function getTusCorsHeaders(req: Request): Record<string, string> | null {
  const originHeader = req.headers.get('origin');
  const base: Record<string, string> = {
    'Tus-Resumable': '1.0.0',
    'Tus-Version': '1.0.0',
    'Tus-Extension': 'creation,termination',
    'Tus-Max-Size': String(DEFAULT_MAX_FILE_MB * 1024 * 1024),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'POST, GET, HEAD, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Tus-Resumable, Upload-Length, Upload-Metadata, Upload-Offset, Content-Type',
    'Access-Control-Expose-Headers': 'Location, Upload-Offset, Upload-Length, Tus-Resumable',
  };

  if (!originHeader) {
    return base;
  }

  const allowedOrigins = new Set<string>([getRequestOrigin(req)]);
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (configuredUrl) {
    try {
      allowedOrigins.add(new URL(configuredUrl).origin);
    } catch {
      // ignore invalid URL
    }
  }

  if (!allowedOrigins.has(originHeader)) {
    return null;
  }

  return {
    ...base,
    'Access-Control-Allow-Origin': originHeader,
    Vary: 'Origin',
  };
}

export interface TusMeta {
  id: string;
  uploadLength: number;
  offset: number;
  filename: string;
  filetype: string;
  shopSlug: string;
  createdAt: number;
}

export function getTusPaths(id: string) {
  const safeId = path.basename(id).replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    safeId,
    dataPath: path.join(TUS_DIR, safeId),
    metaPath: path.join(TUS_DIR, `${safeId}.json`),
  };
}

export function parseUploadMetadata(header: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const pair of header.split(',')) {
    const [key, b64] = pair.trim().split(' ');
    if (key && b64) {
      try {
        result[key] = Buffer.from(b64, 'base64').toString('utf8');
      } catch {
        // ignore invalid base64
      }
    } else if (key) {
      result[key] = '';
    }
  }
  return result;
}

export function createTusUpload(meta: TusMeta) {
  ensureStorageDirs();
  const { dataPath, metaPath } = getTusPaths(meta.id);
  fs.writeFileSync(dataPath, Buffer.alloc(0));
  fs.writeFileSync(metaPath, JSON.stringify(meta));
}

export function readTusMeta(id: string): TusMeta | null {
  const { metaPath } = getTusPaths(id);
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TusMeta;
  } catch {
    return null;
  }
}

export function writeTusMeta(meta: TusMeta) {
  const { metaPath } = getTusPaths(meta.id);
  fs.writeFileSync(metaPath, JSON.stringify(meta));
}

export interface ClaimedTusUpload {
  id: string;
  meta: TusMeta;
  claimedDataPath: string;
  claimedMetaPath: string;
  originalDataPath: string;
  originalMetaPath: string;
}

export type ClaimTusResult =
  | { ok: true; claim: ClaimedTusUpload }
  | { ok: false; reason: 'not_found' | 'already_claimed' | 'incomplete'; error: string };

const globalForTus = globalThis as unknown as {
  recentlyClaimedTusIds?: Map<string, number>;
};

function getRecentlyClaimedMap(): Map<string, number> {
  if (!globalForTus.recentlyClaimedTusIds) {
    globalForTus.recentlyClaimedTusIds = new Map<string, number>();
  }
  const map = globalForTus.recentlyClaimedTusIds;
  if (map.size > 2000) {
    const cutoff = Date.now() - 10 * 60 * 1000;
    map.forEach((ts, k) => {
      if (ts < cutoff) map.delete(k);
    });
  }
  return map;
}

function hasClaimedArtifacts(safeId: string): boolean {
  try {
    if (!fs.existsSync(TUS_DIR)) return false;
    const prefix = `${safeId}.`;
    return fs.readdirSync(TUS_DIR).some(
      (name) => name.startsWith(prefix) && name.includes('.claimed.')
    );
  } catch {
    return false;
  }
}

export function claimTusUpload(id: string): ClaimTusResult {
  if (!isValidTusId(id)) {
    return { ok: false, reason: 'not_found', error: 'Invalid upload ID' };
  }
  ensureStorageDirs();
  const { safeId, dataPath, metaPath } = getTusPaths(id);
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const claimedMetaPath = path.join(TUS_DIR, `${safeId}.json.claimed.${nonce}`);
  const claimedDataPath = path.join(TUS_DIR, `${safeId}.claimed.${nonce}`);
  const claimedMap = getRecentlyClaimedMap();

  try {
    fs.renameSync(metaPath, claimedMetaPath);
  } catch {
    const recentTs = claimedMap.get(safeId);
    const recentlyClaimed = Boolean(recentTs && Date.now() - recentTs < 10 * 60 * 1000);
    if (recentlyClaimed || hasClaimedArtifacts(safeId)) {
      return {
        ok: false,
        reason: 'already_claimed',
        error: 'Upload has already been claimed by another submission.',
      };
    }
    return { ok: false, reason: 'incomplete', error: 'One or more uploads are incomplete or missing.' };
  }

  let meta: TusMeta;
  try {
    meta = JSON.parse(fs.readFileSync(claimedMetaPath, 'utf8')) as TusMeta;
  } catch {
    try {
      fs.unlinkSync(claimedMetaPath);
    } catch {
      // ignore
    }
    return { ok: false, reason: 'incomplete', error: 'Upload metadata is corrupted.' };
  }

  if (meta.offset !== meta.uploadLength) {
    try {
      fs.renameSync(claimedMetaPath, metaPath);
    } catch {
      // ignore
    }
    return { ok: false, reason: 'incomplete', error: 'One or more uploads are incomplete.' };
  }

  try {
    fs.renameSync(dataPath, claimedDataPath);
  } catch {
    try {
      fs.unlinkSync(claimedMetaPath);
    } catch {
      // ignore
    }
    return { ok: false, reason: 'not_found', error: 'Upload data file is missing.' };
  }

  claimedMap.set(safeId, Date.now());
  return {
    ok: true,
    claim: {
      id: safeId,
      meta,
      claimedDataPath,
      claimedMetaPath,
      originalDataPath: dataPath,
      originalMetaPath: metaPath,
    },
  };
}

export function restoreClaimedTusUpload(claim: ClaimedTusUpload) {
  getRecentlyClaimedMap().delete(claim.id);
  try {
    if (fs.existsSync(claim.claimedDataPath)) {
      fs.renameSync(claim.claimedDataPath, claim.originalDataPath);
    }
  } catch {
    // ignore
  }
  try {
    if (fs.existsSync(claim.claimedMetaPath)) {
      fs.renameSync(claim.claimedMetaPath, claim.originalMetaPath);
    }
  } catch {
    // ignore
  }
}

export function discardClaimedTusUpload(claim: ClaimedTusUpload) {
  for (const p of [claim.claimedDataPath, claim.claimedMetaPath]) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      // ignore
    }
  }
}

export function finalizeClaimedTusUpload(claim: ClaimedTusUpload, destPath: string) {
  fs.renameSync(claim.claimedDataPath, destPath);
  try {
    if (fs.existsSync(claim.claimedMetaPath)) {
      fs.unlinkSync(claim.claimedMetaPath);
    }
  } catch {
    // ignore
  }
}

export function deleteTusUpload(id: string) {
  const { dataPath, metaPath } = getTusPaths(id);
  if (fs.existsSync(dataPath)) {
    try {
      fs.unlinkSync(dataPath);
    } catch {
      // ignore
    }
  }
  if (fs.existsSync(metaPath)) {
    try {
      fs.unlinkSync(metaPath);
    } catch {
      // ignore
    }
  }
}
