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
  const forwardedHost =
    req.headers.get('x-forwarded-host')?.split(',')[0].trim() || req.headers.get('host');
  let proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  if (!proto) {
    const cfVisitor = req.headers.get('cf-visitor');
    if (cfVisitor?.includes('"https"')) proto = 'https';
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
