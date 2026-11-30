import fs from 'node:fs';
import path from 'node:path';
import { TUS_DIR } from './constants';
import { ensureStorageDirs } from './file-processor';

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
