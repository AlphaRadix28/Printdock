import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { TRACKING_DB_PATH, RETENTION_MS } from './constants';

export interface TrackingRecord {
  tracking_token: string;
  order_id: string;
  shop_slug: string;
  order_number: number;
  status: string; // new | accepted | printing | done | rejected | cancelled | expired
  reject_reason: string | null;
  file_count: number;
  created_at: number;
  updated_at: number;
  purge_at: number;
}

const globalForTracking = globalThis as unknown as {
  trackingDb?: Database.Database;
  lastPurgeAt?: number;
};

function getTrackingDb(): Database.Database {
  if (globalForTracking.trackingDb) return globalForTracking.trackingDb;

  const dir = path.dirname(TRACKING_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(TRACKING_DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 3000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS order_tracking (
      tracking_token TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      shop_slug TEXT NOT NULL,
      order_number INTEGER NOT NULL,
      status TEXT NOT NULL,
      reject_reason TEXT,
      file_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      purge_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tracking_purge ON order_tracking(purge_at);
    CREATE TABLE IF NOT EXISTS tracking_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const existing = db
    .prepare('SELECT value FROM tracking_meta WHERE key = ?')
    .get('last_full_purge') as { value: string } | undefined;
  if (!existing) {
    db.prepare('INSERT OR REPLACE INTO tracking_meta (key, value) VALUES (?, ?)').run(
      'last_full_purge',
      String(Date.now())
    );
  }

  globalForTracking.trackingDb = db;
  return db;
}

export function upsertTrackingStatus(params: {
  trackingToken: string;
  orderId: string;
  shopSlug: string;
  orderNumber: number;
  status: string;
  rejectReason?: string | null;
  fileCount: number;
}) {
  const db = getTrackingDb();
  const now = Date.now();
  const purgeAt = now + RETENTION_MS.TRACKING_DB_PURGE;

  db.prepare(
    `INSERT INTO order_tracking (
      tracking_token, order_id, shop_slug, order_number, status, reject_reason, file_count, created_at, updated_at, purge_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tracking_token) DO UPDATE SET
      status = excluded.status,
      reject_reason = excluded.reject_reason,
      file_count = excluded.file_count,
      updated_at = excluded.updated_at`
  ).run(
    params.trackingToken,
    params.orderId,
    params.shopSlug,
    params.orderNumber,
    params.status,
    params.rejectReason ?? null,
    params.fileCount,
    now,
    now,
    purgeAt
  );
}

export function getTrackingStatus(trackingToken: string): TrackingRecord | null {
  const db = getTrackingDb();
  const row = db
    .prepare('SELECT * FROM order_tracking WHERE tracking_token = ?')
    .get(trackingToken) as TrackingRecord | undefined;

  if (!row) return null;

  if (Date.now() > row.purge_at) {
    db.prepare('DELETE FROM order_tracking WHERE tracking_token = ?').run(trackingToken);
    return null;
  }

  return row;
}

export function purgeExpiredTracking(forceAll = false): number {
  const db = getTrackingDb();
  const now = Date.now();

  if (forceAll) {
    const info = db.prepare('DELETE FROM order_tracking').run();
    db.prepare('INSERT OR REPLACE INTO tracking_meta (key, value) VALUES (?, ?)').run(
      'last_full_purge',
      String(now)
    );
    return info.changes;
  }

  const lastMeta = db
    .prepare('SELECT value FROM tracking_meta WHERE key = ?')
    .get('last_full_purge') as { value: string } | undefined;
  const lastPurge = lastMeta ? Number(lastMeta.value) : 0;

  // Every 4 hours, clear all tracking records older than 4 hours (or full ephemeral sweep)
  if (now - lastPurge >= RETENTION_MS.TRACKING_DB_PURGE) {
    const info = db.prepare('DELETE FROM order_tracking WHERE purge_at <= ?').run(now);
    db.prepare('INSERT OR REPLACE INTO tracking_meta (key, value) VALUES (?, ?)').run(
      'last_full_purge',
      String(now)
    );
    return info.changes;
  }

  const info = db.prepare('DELETE FROM order_tracking WHERE purge_at <= ?').run(now);
  return info.changes;
}
