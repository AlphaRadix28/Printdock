import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileTypeFromBuffer } from 'file-type';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import {
  ALLOWED_EXTENSIONS,
  FILES_DIR,
  IMAGE_EXTENSIONS,
  OFFICE_EXTENSIONS,
  STORAGE_ROOT,
  THUMBS_DIR,
  TUS_DIR,
} from './constants';
import { escapeHtml } from './shared-constants';

const execFileAsync = promisify(execFile);

export function ensureStorageDirs() {
  for (const dir of [STORAGE_ROOT, TUS_DIR, FILES_DIR, THUMBS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function extractFileExtension(filename: string): string {
  const clean = (filename || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < clean.length - 1) {
    return clean.slice(lastDot + 1).toLowerCase();
  }
  return '';
}

export async function verifyMagicBytes(
  filePath: string,
  originalName: string
): Promise<{ valid: boolean; ext: string; mime: string; error?: string }> {
  let ext = extractFileExtension(originalName);

  const fdHead = fs.openSync(filePath, 'r');
  let detected: Awaited<ReturnType<typeof fileTypeFromBuffer>>;
  try {
    const sampleSize = Math.min(fs.statSync(filePath).size, 16384);
    const headBuf = Buffer.alloc(sampleSize);
    fs.readSync(fdHead, headBuf, 0, sampleSize, 0);
    detected = await fileTypeFromBuffer(headBuf);
  } finally {
    fs.closeSync(fdHead);
  }

  // Fallback for files without extension or dotfiles (.jpeg, .png, etc.) based on magic bytes
  if ((!ext || !ALLOWED_EXTENSIONS.has(ext)) && detected) {
    if (detected.mime === 'image/jpeg') ext = 'jpeg';
    else if (detected.mime === 'image/png') ext = 'png';
    else if (detected.mime === 'image/webp') ext = 'webp';
    else if (detected.mime === 'application/pdf') ext = 'pdf';
    else if (detected.mime === 'image/tiff') ext = 'tiff';
  }

  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, ext, mime: '', error: `File extension .${ext || '?'} is not allowed` };
  }

  if (!detected) {
    return { valid: false, ext, mime: '', error: 'Could not verify file signature' };
  }

  if (ext === 'pdf' && detected.mime === 'application/pdf') {
    return { valid: true, ext: 'pdf', mime: 'application/pdf' };
  }

  // Allow valid image signatures cleanly across image extensions (handles phone-renamed .jpeg/.webp/.png)
  if (IMAGE_EXTENSIONS.has(ext)) {
    if (detected.mime === 'image/jpeg') return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
    if (detected.mime === 'image/png') return { valid: true, ext: 'png', mime: 'image/png' };
    if (detected.mime === 'image/webp') return { valid: true, ext: 'webp', mime: 'image/webp' };
    if (detected.mime === 'image/tiff') return { valid: true, ext: 'tiff', mime: 'image/tiff' };
  }

  if (OFFICE_EXTENSIONS.has(ext)) {
    const isZipOrOffice =
      detected.mime === 'application/zip' ||
      detected.ext === ext ||
      detected.mime.includes('openxmlformats');
    if (isZipOrOffice) {
      // Quick signature check for [Content_Types].xml inside OOXML zip
      const fd = fs.openSync(filePath, 'r');
      try {
        const len = Math.min(fs.statSync(filePath).size, 1024 * 256);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, 0);
        if (
          buf.includes('[Content_Types].xml') ||
          buf.includes('word/') ||
          buf.includes('xl/') ||
          buf.includes('ppt/')
        ) {
          const officeMimes: Record<string, string> = {
            docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          };
          return { valid: true, ext, mime: officeMimes[ext] || detected.mime };
        }
      } finally {
        fs.closeSync(fd);
      }
    }
  }

  return {
    valid: false,
    ext,
    mime: detected.mime,
    error: `File content (${detected.mime}) does not match .${ext}`,
  };
}

let cachedSofficePath: string | null | undefined;
const globalForSoffice = globalThis as unknown as {
  sofficeQueue?: Promise<void>;
  pendingConversions?: Map<string, Promise<string | null>>;
};

function runWithSofficeQueue<T>(task: () => Promise<T>): Promise<T> {
  const prev = globalForSoffice.sofficeQueue ?? Promise.resolve();
  let release!: () => void;
  globalForSoffice.sofficeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(task).finally(() => release());
}

async function findSoffice(): Promise<string | null> {
  if (cachedSofficePath !== undefined) return cachedSofficePath;
  for (const bin of ['soffice', 'libreoffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice']) {
    try {
      await execFileAsync(bin, ['--version'], { timeout: 5000 });
      cachedSofficePath = bin;
      return bin;
    } catch {
      // try next
    }
  }
  cachedSofficePath = null;
  return null;
}

export async function convertOfficeToPdf(inputPath: string): Promise<string | null> {
  const soffice = await findSoffice();
  if (!soffice) return null;

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const expectedPdf = `${baseName}.pdf`;
  const outPdfPath = path.join(FILES_DIR, expectedPdf);
  if (fs.existsSync(outPdfPath)) {
    return expectedPdf;
  }

  const pendingMap =
    globalForSoffice.pendingConversions ?? (globalForSoffice.pendingConversions = new Map());
  const existing = pendingMap.get(inputPath);
  if (existing) return existing;

  const jobPromise = runWithSofficeQueue(async () => {
    if (fs.existsSync(outPdfPath)) {
      return expectedPdf;
    }
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'printdock-lo-'));
    try {
      const userInstallationArg = `-env:UserInstallation=${pathToFileURL(profileDir).href}`;
      await execFileAsync(
        soffice,
        [
          '--headless',
          '--norestore',
          '--nolockcheck',
          userInstallationArg,
          '--convert-to',
          'pdf',
          '--outdir',
          FILES_DIR,
          inputPath,
        ],
        { timeout: 45000 }
      );
      if (fs.existsSync(outPdfPath)) {
        return expectedPdf;
      }
    } catch (err) {
      console.error('LibreOffice conversion failed:', err);
    } finally {
      try {
        fs.rmSync(profileDir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup failure
      }
    }
    return null;
  }).finally(() => {
    pendingMap.delete(inputPath);
  });

  pendingMap.set(inputPath, jobPromise);
  return jobPromise;
}

const LARGE_PDF_STREAM_THRESHOLD_BYTES = 25 * 1024 * 1024;

async function countPdfPagesStreaming(pdfPath: string): Promise<number> {
  const overlapLen = 32;
  let tail = '';
  let count = 0;
  const regex = /\/Type\s*\/Page\b(?!s)/g;

  const stream = fs.createReadStream(pdfPath, {
    encoding: 'latin1',
    highWaterMark: 1024 * 1024,
  });

  for await (const chunk of stream) {
    const combined = tail + String(chunk);
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(combined)) !== null) {
      // Count markers ending inside the new chunk so boundary markers are counted once
      if (m.index + m[0].length > tail.length) {
        count += 1;
      }
    }
    tail = combined.slice(-overlapLen);
  }

  return Math.max(1, count);
}

export async function countPdfPages(pdfPath: string): Promise<number> {
  try {
    const stat = fs.statSync(pdfPath);
    if (stat.size > LARGE_PDF_STREAM_THRESHOLD_BYTES) {
      return await countPdfPagesStreaming(pdfPath);
    }
    const bytes = fs.readFileSync(pdfPath);
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return Math.max(1, doc.getPageCount());
  } catch {
    return 1;
  }
}

export async function createThumbnail(
  filePath: string,
  ext: string,
  originalName: string
): Promise<string | null> {
  ensureStorageDirs();
  const thumbName = `${uuidv4()}.jpg`;
  const thumbPath = path.join(THUMBS_DIR, thumbName);

  try {
    if (IMAGE_EXTENSIONS.has(ext)) {
      await sharp(filePath, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 75 })
        .toFile(thumbPath);
      return thumbName;
    }

    // Generate clean badge thumbnail for PDF & Office documents
    const label = escapeHtml(ext.toUpperCase());
    const bgColor = ext === 'pdf' ? '#DC2626' : ext === 'xlsx' ? '#16A34A' : ext === 'pptx' ? '#EA580C' : '#2563EB';
    const shortName = escapeHtml(originalName.slice(0, 18));
    const svg = `
      <svg width="240" height="180" xmlns="http://www.w3.org/2000/svg">
        <rect width="240" height="180" rx="16" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
        <rect x="65" y="34" width="110" height="52" rx="10" fill="${bgColor}"/>
        <text x="120" y="68" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="white" text-anchor="middle">${label}</text>
        <text x="120" y="128" font-family="Arial, sans-serif" font-size="13" fill="#334155" text-anchor="middle">${shortName}</text>
      </svg>
    `;
    await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toFile(thumbPath);
    return thumbName;
  } catch (err) {
    console.error('Thumbnail error:', err);
    return null;
  }
}

export async function generateIdCardA4Pdf(params: {
  frontPath: string;
  backPath: string;
  layout: 'stacked' | 'side_by_side';
  cardType: string;
  printMode: 'bw' | 'color';
}): Promise<string> {
  ensureStorageDirs();
  const pdfDoc = await PDFDocument.create();
  // A4 in points: 595.28 x 841.89
  const page = pdfDoc.addPage([595.28, 841.89]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const processSide = async (imgPath: string) => {
    let pipeline = sharp(imgPath, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(1000, 650, { fit: 'inside', withoutEnlargement: true });
    if (params.printMode === 'bw') {
      pipeline = pipeline.grayscale();
    }
    const buf = await pipeline.jpeg({ quality: 92 }).toBuffer();
    return pdfDoc.embedJpg(buf);
  };

  const frontImg = await processSide(params.frontPath);
  const backImg = await processSide(params.backPath);

  const pageW = 595.28;
  const pageH = 841.89;

  // Standard ID card proportion ~ 85.6 x 54 mm (ratio 1.585)
  // Scale to comfortable clear size on A4
  const drawCardSlot = (
    img: Awaited<ReturnType<typeof pdfDoc.embedJpg>>,
    x: number,
    y: number,
    boxW: number,
    boxH: number,
    caption: string
  ) => {
    // Dashed cut guide box
    page.drawRectangle({
      x,
      y,
      width: boxW,
      height: boxH,
      borderColor: rgb(0.45, 0.5, 0.58),
      borderWidth: 1,
      borderDashArray: [5, 4],
    });

    const padding = 6;
    const availW = boxW - padding * 2;
    const availH = boxH - padding * 2;
    const scale = Math.min(availW / img.width, availH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const drawX = x + (boxW - drawW) / 2;
    const drawY = y + (boxH - drawH) / 2;

    page.drawImage(img, { x: drawX, y: drawY, width: drawW, height: drawH });
    page.drawText(caption, {
      x: x + 4,
      y: y + boxH + 6,
      size: 8.5,
      font,
      color: rgb(0.4, 0.45, 0.52),
    });
  };

  page.drawText(`Printdock 2-in-1 ID Print (${params.cardType.toUpperCase()})`, {
    x: 42,
    y: pageH - 36,
    size: 10,
    font,
    color: rgb(0.2, 0.25, 0.35),
  });

  if (params.layout === 'side_by_side') {
    const boxW = 246;
    const boxH = 156;
    const gap = 24;
    const startX = (pageW - (boxW * 2 + gap)) / 2;
    const y = pageH - 270;
    drawCardSlot(frontImg, startX, y, boxW, boxH, 'FRONT SIDE (Cut along dashed line)');
    drawCardSlot(backImg, startX + boxW + gap, y, boxW, boxH, 'BACK SIDE (Cut along dashed line)');
  } else {
    const boxW = 285;
    const boxH = 180;
    const startX = (pageW - boxW) / 2;
    const topY = pageH - 275;
    const bottomY = topY - boxH - 42;
    drawCardSlot(frontImg, startX, topY, boxW, boxH, 'FRONT SIDE (Cut along dashed line)');
    drawCardSlot(backImg, startX, bottomY, boxW, boxH, 'BACK SIDE (Cut along dashed line)');
  }

  const outBytes = await pdfDoc.save();
  const outName = `${uuidv4()}.pdf`;
  fs.writeFileSync(path.join(FILES_DIR, outName), outBytes);
  return outName;
}

export function safeDeleteFile(dir: string, filename: string | null | undefined) {
  if (!filename) return;
  const base = path.basename(filename);
  const full = path.join(dir, base);
  if (fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore
    }
  }
}
