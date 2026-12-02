export interface AdaptiveChunkInfo {
  chunkSize: number;
  label: string;
}

interface NetworkInformationLike {
  effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
  downlink?: number;
  type?: string;
  saveData?: boolean;
}

/**
 * Picks TUS chunk size based on browser Network Information API while keeping
 * every chunk well below Cloudflare Free's 100MB single-request limit.
 */
export function getAdaptiveChunkSize(): AdaptiveChunkInfo {
  const MB = 1024 * 1024;
  if (typeof navigator === 'undefined') {
    return { chunkSize: 5 * MB, label: '5MB' };
  }

  const conn = (navigator as unknown as { connection?: NetworkInformationLike }).connection;
  if (!conn) {
    return { chunkSize: 5 * MB, label: '5MB' };
  }

  if (conn.saveData) {
    return { chunkSize: 2 * MB, label: '2MB (Data Saver)' };
  }

  if (conn.type === 'wifi' || (conn.effectiveType === '4g' && (conn.downlink === undefined || conn.downlink >= 8))) {
    return { chunkSize: 12 * MB, label: '12MB (Fast Wi-Fi/5G)' };
  }

  if (conn.effectiveType === '4g') {
    return { chunkSize: 8 * MB, label: '8MB (4G)' };
  }

  if (conn.effectiveType === '3g') {
    return { chunkSize: 3 * MB, label: '3MB (3G)' };
  }

  if (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g') {
    return { chunkSize: 2 * MB, label: '2MB (Slow 2G)' };
  }

  return { chunkSize: 5 * MB, label: '5MB' };
}

export function getFileExt(filename: string): string {
  const clean = (filename || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < clean.length - 1) {
    return clean.slice(lastDot + 1).toLowerCase();
  }
  return '';
}

/**
 * Simple JPG/PNG/WEBP images don't need an extra /api/public/upload-inspect round-trip
 * after TUS finishes; magic bytes are verified when submitting /api/public/orders.
 */
export function shouldSkipServerInspect(filename: string): boolean {
  const ext = getFileExt(filename);
  return ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp';
}

export function isCompressiblePhoto(file: File): boolean {
  const ext = getFileExt(file.name);
  return (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp') && file.size > 350 * 1024;
}

export interface CompressResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
}

/**
 * Lightweight client-side resize/compression for phone camera photos (max 2500px,
 * 85% JPEG quality) shrinking 6-12MB uploads by ~70-85% without visible print loss.
 */
export async function compressImageForPrint(
  inputFile: File,
  maxDim = 2500,
  quality = 0.85
): Promise<CompressResult> {
  const originalBytes = inputFile.size;
  if (!isCompressiblePhoto(inputFile)) {
    return { file: inputFile, compressed: false, originalBytes };
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawable: CanvasImageSource;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(inputFile);
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      drawable = bitmap;
    } else {
      objectUrl = URL.createObjectURL(inputFile);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl!;
      });
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
      drawable = img;
    }

    if (!srcWidth || !srcHeight) {
      return { file: inputFile, compressed: false, originalBytes };
    }

    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const targetW = Math.max(1, Math.round(srcWidth * scale));
    const targetH = Math.max(1, Math.round(srcHeight * scale));

    let blob: Blob | null = null;

    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(targetW, targetH);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(drawable, 0, 0, targetW, targetH);
        blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      }
    }

    if (!blob && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(drawable, 0, 0, targetW, targetH);
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
        );
      }
    }

    if (!blob || blob.size >= originalBytes * 0.92) {
      return { file: inputFile, compressed: false, originalBytes };
    }

    const rawStem = inputFile.name.replace(/\.[^.]*$/, '').trim();
    const baseName = rawStem || 'photo';
    const outFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: inputFile.lastModified || Date.now(),
    });

    return { file: outFile, compressed: true, originalBytes };
  } catch {
    return { file: inputFile, compressed: false, originalBytes };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
