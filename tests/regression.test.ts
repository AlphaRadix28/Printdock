import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync, spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import {
  assertProductionAdminConfig,
  verifyAdminCredentials,
} from '../src/lib/admin-accounts';
import { checkRateLimit, clearRateLimitBuckets, getClientIp } from '../src/lib/rate-limit';

const WORKDIR = path.resolve(__dirname, '..');

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Could not acquire port'));
        return;
      }
      const port = addr.port;
      srv.close(() => resolve(port));
    });
  });
}

const TEST_DIST_DIR = '.next-verify';

async function waitForHealth(
  baseUrl: string,
  proc: ChildProcess,
  getLogs: () => string,
  timeoutMs = 20000
) {
  let exitInfo: string | null = null;
  const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
    exitInfo = `code=${code}, signal=${signal}`;
  };
  proc.once('exit', onExit);

  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (exitInfo !== null) {
        const logs = getLogs().trim();
        throw new Error(
          `Isolated test server exited early (${exitInfo}) before becoming healthy on ${baseUrl}${
            logs ? `\n--- server output ---\n${logs}` : ''
          }`
        );
      }
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) return;
      } catch {
        // retry until ready
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    const logs = getLogs().trim();
    throw new Error(
      `Isolated test server did not become healthy on ${baseUrl}${
        logs ? `\n--- server output ---\n${logs}` : ''
      }`
    );
  } finally {
    proc.removeListener('exit', onExit);
  }
}

async function buildSamplePdf(label: string, pages = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= pages; i++) {
    const p = doc.addPage([595, 842]);
    p.drawText(`${label} - Page ${i}`, { x: 40, y: 760, size: 16, font });
  }
  return Buffer.from(await doc.save());
}

async function buildSamplePng(r = 30, g = 100, b = 220): Promise<Buffer> {
  return sharp({
    create: { width: 320, height: 220, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

async function uploadTusFile(
  baseUrl: string,
  buf: Buffer,
  filename: string,
  filetype: string,
  shopSlug: string
): Promise<string> {
  const metaHeader = [
    `filename ${Buffer.from(filename).toString('base64')}`,
    `filetype ${Buffer.from(filetype).toString('base64')}`,
    `shopSlug ${Buffer.from(shopSlug).toString('base64')}`,
  ].join(',');

  const createRes = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST',
    headers: {
      Origin: baseUrl,
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(buf.length),
      'Upload-Metadata': metaHeader,
    },
  });
  assert.equal(createRes.status, 201, `Expected 201 from /api/upload, got ${createRes.status}`);
  const loc = createRes.headers.get('location')!;
  const patchRes = await fetch(loc, {
    method: 'PATCH',
    headers: {
      Origin: baseUrl,
      'Tus-Resumable': '1.0.0',
      'Upload-Offset': '0',
      'Content-Type': 'application/offset+octet-stream',
    },
    body: new Uint8Array(buf),
  });
  assert.equal(patchRes.status, 204);
  return loc.split('/').pop()!;
}

let tmpDir = '';
let dbPath = '';
let storageDir = '';
let baseUrl = '';
let serverProc: ChildProcess | null = null;
let testPrisma: PrismaClient;
let shopCookie = '';
let adminCookie = '';
let shopId = 0;

const TEST_SHOP_EMAIL = 'reg-shop@printdock.in';
const TEST_SHOP_PASS = 'RegShop!Pass123';
const TEST_SHOP_SLUG = 'reg-shop';
const TEST_ADMIN_USER = 'reg.admin';
const TEST_ADMIN_PASS = 'RegStrongAdmin#9988';
const TEST_ADMIN_SECRET = 'reg-vault-9988';

before(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'printdock-reg-'));
  dbPath = path.join(tmpDir, 'printdock.db');
  const trackingPath = path.join(tmpDir, 'tracking.db');
  storageDir = path.join(tmpDir, 'uploads');
  const dbUrl = `file:${dbPath}`;

  execFileSync(
    path.join(WORKDIR, 'node_modules/.bin/prisma'),
    ['db', 'push', '--skip-generate', '--accept-data-loss'],
    {
      cwd: WORKDIR,
      env: { ...process.env, DATABASE_URL: dbUrl },
      stdio: 'pipe',
    }
  );

  testPrisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const hash = await bcrypt.hash(TEST_SHOP_PASS, 10);
  const createdShop = await testPrisma.shop.create({
    data: {
      name: 'Regression Test Shop',
      cityArea: 'Test Sector',
      slug: TEST_SHOP_SLUG,
      ownerName: 'Test Owner',
      phone: '+91 9876543210',
      email: TEST_SHOP_EMAIL,
      passwordHash: hash,
      address: '10 Test Rd',
      area: 'Sector 1',
      city: 'Delhi',
      state: 'Delhi',
      pincode: '110001',
      status: 'ACTIVE',
      isPaused: false,
      allowedPaperSizes: JSON.stringify(['A4', 'Passport Size']),
    },
  });
  shopId = createdShop.id;
  await testPrisma.globalSetting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, defaultMaxFileMb: 50, defaultMaxOrderMb: 1024 },
  });

  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const sessionSecret = crypto.randomBytes(32).toString('hex');
  const nextBin = path.join(WORKDIR, 'node_modules/.bin/next');
  const buildIdPath = path.join(WORKDIR, TEST_DIST_DIR, 'BUILD_ID');
  const testEnv = {
    ...process.env,
    NODE_ENV: 'production' as const,
    NEXT_DIST_DIR: TEST_DIST_DIR,
    DATABASE_URL: dbUrl,
    TRACKING_DB_PATH: trackingPath,
    STORAGE_DIR: storageDir,
    SESSION_SECRET: sessionSecret,
    ADMIN_USERNAME: TEST_ADMIN_USER,
    ADMIN_PASSWORD: TEST_ADMIN_PASS,
    ADMIN_SECRET_PATH: TEST_ADMIN_SECRET,
    NEXT_PUBLIC_APP_URL: baseUrl,
    TRUST_PROXY: 'false',
  };

  if (process.env.SKIP_TEST_BUILD !== '1' || !fs.existsSync(buildIdPath)) {
    execFileSync(nextBin, ['build', '--webpack'], {
      cwd: WORKDIR,
      env: testEnv,
      stdio: 'pipe',
    });
  }

  let serverLogs = '';
  serverProc = spawn(nextBin, ['start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: WORKDIR,
    env: testEnv,
    stdio: 'pipe',
  });
  serverProc.stdout?.on('data', (chunk) => {
    serverLogs += chunk.toString();
    if (serverLogs.length > 8000) serverLogs = serverLogs.slice(-8000);
  });
  serverProc.stderr?.on('data', (chunk) => {
    serverLogs += chunk.toString();
    if (serverLogs.length > 8000) serverLogs = serverLogs.slice(-8000);
  });

  await waitForHealth(baseUrl, serverProc, () => serverLogs);

  const shopLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_SHOP_EMAIL, password: TEST_SHOP_PASS }),
  });
  assert.equal(shopLogin.status, 200);
  shopCookie = shopLogin.headers.get('set-cookie')!.split(';')[0];

  const adminLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: TEST_ADMIN_USER,
      password: TEST_ADMIN_PASS,
      secretPath: TEST_ADMIN_SECRET,
    }),
  });
  assert.equal(adminLogin.status, 200);
  adminCookie = adminLogin.headers.get('set-cookie')!.split(';')[0];
});

after(async () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
  }
  await testPrisma?.$disconnect().catch(() => {});
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('1. TUS uniqueness, ID-card distinctness, and atomic concurrent claim (1 winner, 1 409)', async () => {
  const pdf = await buildSamplePdf('TusTest');
  const tusId = await uploadTusFile(baseUrl, pdf, 'dup.pdf', 'application/pdf', TEST_SHOP_SLUG);

  // Duplicate tusId inside same standard order -> 400 and original upload still intact
  const dupOrderRes = await fetch(`${baseUrl}/api/public/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopSlug: TEST_SHOP_SLUG,
      orderType: 'standard',
      files: [
        { tusId, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' },
        { tusId, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' },
      ],
    }),
  });
  assert.equal(dupOrderRes.status, 400);

  // Identical front/back ID tusId -> 400
  const img = await buildSamplePng();
  const imgTus = await uploadTusFile(baseUrl, img, 'id.png', 'image/png', TEST_SHOP_SLUG);
  const dupIdRes = await fetch(`${baseUrl}/api/public/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopSlug: TEST_SHOP_SLUG,
      orderType: 'id_card',
      idCard: {
        cardType: 'aadhaar',
        layout: 'stacked',
        copies: 1,
        printMode: 'color',
        frontTusId: imgTus,
        backTusId: imgTus,
      },
    }),
  });
  assert.equal(dupIdRes.status, 400);

  // Two simultaneous submissions claiming the exact same tusId -> 1 succeeds (200), 1 gets 409 Conflict
  const payload = JSON.stringify({
    shopSlug: TEST_SHOP_SLUG,
    customerName: 'RaceUser',
    orderType: 'standard',
    files: [{ tusId, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' }],
  });
  const [r1, r2] = await Promise.all([
    fetch(`${baseUrl}/api/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }),
    fetch(`${baseUrl}/api/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }),
  ]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  // Clean up winning order
  const winnerJson = r1.status === 200 ? await r1.json() : await r2.json();
  await fetch(`${baseUrl}/api/shop/orders/${winnerJson.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_done' }),
  });
});

test('2 & 3. Explicit print confirmation, final per-file completion, ID-card single confirm & idempotent metrics', async () => {
  const beforeSummary = await testPrisma.dailySummary.findFirst({ where: { shopId } });
  const startCompleted = beforeSummary?.completedOrders ?? 0;
  const startRejected = beforeSummary?.rejectedOrders ?? 0;

  // Submit 2-file standard order
  const pdf1 = await buildSamplePdf('Doc1', 2);
  const pdf2 = await buildSamplePdf('Doc2', 1);
  const t1 = await uploadTusFile(baseUrl, pdf1, 'doc1.pdf', 'application/pdf', TEST_SHOP_SLUG);
  const t2 = await uploadTusFile(baseUrl, pdf2, 'doc2.pdf', 'application/pdf', TEST_SHOP_SLUG);

  const createRes = await fetch(`${baseUrl}/api/public/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopSlug: TEST_SHOP_SLUG,
      customerName: 'PrintFlowUser',
      orderType: 'standard',
      files: [
        { tusId: t1, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' },
        { tusId: t2, copies: 1, printMode: 'color', duplex: false, paperSize: 'A4' },
      ],
    }),
  });
  assert.equal(createRes.status, 200);
  const created = await createRes.json();

  const ordersRes = await fetch(`${baseUrl}/api/shop/orders`, { headers: { Cookie: shopCookie } });
  const ordersJson = await ordersRes.json();
  const order = ordersJson.activeOrders.find((o: { id: string }) => o.id === created.orderId);
  assert.ok(order && order.files.length === 2);
  const [f1, f2] = order.files;

  // Fetching print view multiple times does NOT delete file or mark printed
  for (let i = 0; i < 2; i++) {
    const viewRes = await fetch(`${baseUrl}/api/files/${f1.id}?mode=print`, {
      headers: { Cookie: shopCookie },
    });
    assert.equal(viewRes.status, 200);
  }

  // Confirm 1st file printed -> deleted (410), order stays 'printing'
  const c1 = await fetch(`${baseUrl}/api/shop/orders/${created.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_file_printed', fileId: f1.id }),
  });
  assert.equal(c1.status, 200);
  const c1Json = await c1.json();
  assert.equal(c1Json.status, 'printing');
  assert.equal(c1Json.allPrinted, false);
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${f1.id}?mode=print`, { headers: { Cookie: shopCookie } })).status,
    410
  );

  // Repeating mark_file_printed on f1 is idempotent and does not alter state
  const c1Repeat = await fetch(`${baseUrl}/api/shop/orders/${created.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_file_printed', fileId: f1.id }),
  });
  assert.equal(c1Repeat.status, 200);
  assert.equal((await c1Repeat.json()).idempotent, true);

  // Confirm final file printed -> order atomically transitions to 'done'
  const c2 = await fetch(`${baseUrl}/api/shop/orders/${created.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_file_printed', fileId: f2.id }),
  });
  assert.equal(c2.status, 200);
  const c2Json = await c2.json();
  assert.equal(c2Json.status, 'done');
  assert.equal(c2Json.allPrinted, true);
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${f2.id}?mode=print`, { headers: { Cookie: shopCookie } })).status,
    410
  );

  // Tracking reports 'done'
  const trackRes = await fetch(`${baseUrl}/api/public/track?token=${created.trackingToken}`);
  assert.equal((await trackRes.json()).status, 'done');

  // Repeating mark_done is idempotent; reject_order after done returns 409 Conflict
  const dupDone = await fetch(`${baseUrl}/api/shop/orders/${created.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_done' }),
  });
  assert.equal(dupDone.status, 200);
  assert.equal((await dupDone.json()).idempotent, true);

  const rejectAfterDone = await fetch(`${baseUrl}/api/shop/orders/${created.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reject_order', reason: 'Too late' }),
  });
  assert.equal(rejectAfterDone.status, 409);

  // Daily summary incremented completedOrders by exactly 1 and rejectedOrders unchanged
  const midSummary = await testPrisma.dailySummary.findFirst({ where: { shopId } });
  assert.equal(midSummary!.completedOrders, startCompleted + 1);
  assert.equal(midSummary!.rejectedOrders, startRejected);

  // Test ID Card single confirmation marks BOTH front & back printed and completes once
  const frontPng = await buildSamplePng(210, 230, 255);
  const backPng = await buildSamplePng(255, 220, 230);
  const ft = await uploadTusFile(baseUrl, frontPng, 'f.png', 'image/png', TEST_SHOP_SLUG);
  const bt = await uploadTusFile(baseUrl, backPng, 'b.png', 'image/png', TEST_SHOP_SLUG);

  const idCreate = await fetch(`${baseUrl}/api/public/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopSlug: TEST_SHOP_SLUG,
      customerName: 'IdConfirmUser',
      orderType: 'id_card',
      idCard: {
        cardType: 'aadhaar',
        layout: 'stacked',
        copies: 1,
        printMode: 'color',
        frontTusId: ft,
        backTusId: bt,
      },
    }),
  });
  const idJson = await idCreate.json();
  // View merged A4 PDF -> still NOT deleted
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${idJson.orderId}?mode=idcard`, { headers: { Cookie: shopCookie } })).status,
    200
  );
  // Single confirmation marks both sides printed & completes order
  const idConfirm = await fetch(`${baseUrl}/api/shop/orders/${idJson.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_idcard_printed' }),
  });
  assert.equal(idConfirm.status, 200);
  const idConfirmJson = await idConfirm.json();
  assert.equal(idConfirmJson.status, 'done');
  assert.equal(idConfirmJson.allPrinted, true);
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${idJson.orderId}?mode=idcard`, { headers: { Cookie: shopCookie } })).status,
    410
  );

  // Reject 1 file + print 1 file -> also completes as 'done'
  const rPdf1 = await uploadTusFile(baseUrl, pdf1, 'keep.pdf', 'application/pdf', TEST_SHOP_SLUG);
  const rPdf2 = await uploadTusFile(baseUrl, pdf2, 'skip.pdf', 'application/pdf', TEST_SHOP_SLUG);
  const mixRes = await (
    await fetch(`${baseUrl}/api/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopSlug: TEST_SHOP_SLUG,
        orderType: 'standard',
        files: [
          { tusId: rPdf1, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' },
          { tusId: rPdf2, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' },
        ],
      }),
    })
  ).json();
  const mixList = await (await fetch(`${baseUrl}/api/shop/orders`, { headers: { Cookie: shopCookie } })).json();
  const mixOrder = mixList.activeOrders.find((o: { id: string }) => o.id === mixRes.orderId);
  await fetch(`${baseUrl}/api/shop/orders/${mixRes.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reject_file', fileId: mixOrder.files[1].id, reason: 'Bad scan' }),
  });
  const finishMix = await (
    await fetch(`${baseUrl}/api/shop/orders/${mixRes.orderId}`, {
      method: 'PATCH',
      headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_file_printed', fileId: mixOrder.files[0].id }),
    })
  ).json();
  assert.equal(finishMix.status, 'done');

  const endSummary = await testPrisma.dailySummary.findFirst({ where: { shopId } });
  assert.equal(endSummary!.completedOrders, startCompleted + 3);
  assert.equal(endSummary!.pendingOrders, 0);
});

test('4. Resubmit with invalid file preserves rejected order and its original files', async () => {
  const validPdf = await buildSamplePdf('OrigRejected', 1);
  const tusOrig = await uploadTusFile(baseUrl, validPdf, 'orig.pdf', 'application/pdf', TEST_SHOP_SLUG);

  const ordRes = await (
    await fetch(`${baseUrl}/api/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shopSlug: TEST_SHOP_SLUG,
        orderType: 'standard',
        files: [{ tusId: tusOrig, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' }],
      }),
    })
  ).json();

  // Shopkeeper rejects order
  const rejRes = await fetch(`${baseUrl}/api/shop/orders/${ordRes.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'reject_order', reason: 'Low resolution' }),
  });
  assert.equal(rejRes.status, 200);

  const dbOrderBefore = await testPrisma.printOrder.findUnique({
    where: { id: ordRes.orderId },
    include: { files: true },
  });
  assert.ok(dbOrderBefore && dbOrderBefore.files.length === 1);
  const oldFileId = dbOrderBefore.files[0].id;

  // Attempt resubmit with disguised MZ executable claiming .pdf -> must return 400 and preserve original file
  const fakeExe = Buffer.from('MZ\x90\x00ThisIsInvalidPdfBytes');
  const tusFake = await uploadTusFile(baseUrl, fakeExe, 'evil.pdf', 'application/pdf', TEST_SHOP_SLUG);
  const badResub = await fetch(`${baseUrl}/api/public/orders/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackingToken: ordRes.trackingToken,
      action: 'resubmit',
      files: [{ tusId: tusFake, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' }],
    }),
  });
  assert.equal(badResub.status, 400);

  // Original file must still be accessible (200) and order still 'rejected'
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${oldFileId}?mode=preview`, { headers: { Cookie: shopCookie } })).status,
    200
  );

  // Valid resubmit replaces files cleanly & wipes old file
  const replacementPdf = await buildSamplePdf('CleanReplacement', 1);
  const tusGood = await uploadTusFile(baseUrl, replacementPdf, 'fixed.pdf', 'application/pdf', TEST_SHOP_SLUG);
  const goodResub = await fetch(`${baseUrl}/api/public/orders/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackingToken: ordRes.trackingToken,
      action: 'resubmit',
      files: [{ tusId: tusGood, copies: 1, printMode: 'bw', duplex: false, paperSize: 'A4' }],
    }),
  });
  assert.equal(goodResub.status, 200);
  // Old OrderFile row was deleted so access returns 403 Forbidden
  assert.equal(
    (await fetch(`${baseUrl}/api/files/${oldFileId}?mode=preview`, { headers: { Cookie: shopCookie } })).status,
    403
  );

  // Mark clean order done
  await fetch(`${baseUrl}/api/shop/orders/${ordRes.orderId}`, {
    method: 'PATCH',
    headers: { Cookie: shopCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_done' }),
  });
});

test('5. Logo upload, image upload, and Admin Vault live overview succeed on isolated storage/DB', async () => {
  const logoPng = await buildSamplePng(10, 60, 180);
  const fd = new FormData();
  fd.append('logo', new Blob([new Uint8Array(logoPng)], { type: 'image/png' }), 'logo.png');

  const logoRes = await fetch(`${baseUrl}/api/shop/logo`, {
    method: 'POST',
    headers: { Cookie: shopCookie },
    body: fd,
  });
  assert.equal(logoRes.status, 200);
  const logoJson = await logoRes.json();
  assert.ok(logoJson.logoPath.startsWith('/api/files/logo/'));
  assert.equal((await fetch(`${baseUrl}${logoJson.logoPath}`)).status, 200);

  const overview = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: adminCookie } });
  assert.equal(overview.status, 200);
  const ovJson = await overview.json();
  assert.ok(Array.isArray(ovJson.shops) && ovJson.shops.length >= 1);
});

test('6 & 7. Proxy IP rate-limit protection and production hardcoded admin refusal', async () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const origTrust = mutableEnv.TRUST_PROXY;
  const origHeader = mutableEnv.TRUSTED_IP_HEADER;
  const origNodeEnv = mutableEnv.NODE_ENV;
  const origUser = mutableEnv.ADMIN_USERNAME;
  const origPass = mutableEnv.ADMIN_PASSWORD;
  const origSecret = mutableEnv.ADMIN_SECRET_PATH;

  try {
    // 6. Rate limits ignore spoofed x-forwarded-for when TRUST_PROXY is off
    clearRateLimitBuckets();
    mutableEnv.TRUST_PROXY = 'false';
    const rA = new Request('http://localhost/test', {
      headers: { 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2.2.2.2' },
    });
    const rB = new Request('http://localhost/test', {
      headers: { 'x-forwarded-for': '3.3.3.3', 'cf-connecting-ip': '4.4.4.4' },
    });
    assert.equal(getClientIp(rA), 'direct-client');
    assert.equal(getClientIp(rB), 'direct-client');
    assert.equal(checkRateLimit(`k:${getClientIp(rA)}`, 1, 60000), true);
    assert.equal(checkRateLimit(`k:${getClientIp(rB)}`, 1, 60000), false);

    // When TRUST_PROXY=true, canonical header distinguishes real IPs
    mutableEnv.TRUST_PROXY = 'true';
    mutableEnv.TRUSTED_IP_HEADER = 'cf-connecting-ip';
    assert.equal(getClientIp(rA), '2.2.2.2');
    assert.equal(getClientIp(rB), '4.4.4.4');

    // 7. Production refuses hardcoded fallback accounts and rejects missing/weak admin config
    mutableEnv.NODE_ENV = 'production';
    mutableEnv.ADMIN_USERNAME = '';
    mutableEnv.ADMIN_PASSWORD = '';
    mutableEnv.ADMIN_SECRET_PATH = 'admin';
    assert.throws(() => assertProductionAdminConfig(), /SECURITY ERROR/);

    mutableEnv.ADMIN_USERNAME = 'prod.admin';
    mutableEnv.ADMIN_PASSWORD = 'VeryStrongProdPassword!99';
    mutableEnv.ADMIN_SECRET_PATH = 'vault-prod-path-88';
    // Hardcoded kunal.admin password must fail in production even if DISABLE_HARDCODED_ADMINS is unset
    const hardcodedAttempt = await verifyAdminCredentials('kunal.admin', 'admin123');
    assert.equal(hardcodedAttempt, null);
    // Env-backed admin succeeds
    const validEnvAdmin = await verifyAdminCredentials('prod.admin', 'VeryStrongProdPassword!99');
    assert.equal(validEnvAdmin, 'prod.admin');

    // Spoofed X-Forwarded-Host + Origin cannot bypass TUS CORS when TRUST_PROXY is false
    const spoofCors = await fetch(`${baseUrl}/api/upload`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'https',
      },
    });
    assert.equal(spoofCors.status, 403);

    // Unauthenticated requests to protected Shopkeeper/Admin endpoints are rejected
    assert.equal((await fetch(`${baseUrl}/api/shop/orders`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/admin/overview`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/wrong-secret-path-check`)).status, 404);
  } finally {
    mutableEnv.TRUST_PROXY = origTrust;
    mutableEnv.TRUSTED_IP_HEADER = origHeader;
    mutableEnv.NODE_ENV = origNodeEnv;
    mutableEnv.ADMIN_USERNAME = origUser;
    mutableEnv.ADMIN_PASSWORD = origPass;
    mutableEnv.ADMIN_SECRET_PATH = origSecret;
  }
});
