'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import * as tus from 'tus-js-client';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  CloudUpload,
  CreditCard,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { ID_CARD_TYPES } from '@/lib/shared-constants';
import {
  compressImageForPrint,
  getAdaptiveChunkSize,
  getFileExt,
  isCompressiblePhoto,
  shouldSkipServerInspect,
} from '@/lib/client-upload';

const MAX_CONCURRENT_UPLOADS = 3;

export interface PublicShopData {
  id: number;
  name: string;
  cityArea: string;
  slug: string;
  logoPath: string | null;
  status: string;
  isPaused: boolean;
  maxFileSizeMb: number;
  maxOrderSizeMb: number;
  paperSizes: string[];
}

interface QueuedClientFile {
  localId: string;
  file: File;
  originalBytes?: number;
  compressed?: boolean;
  previewUrl: string | null;
  tusId: string | null;
  uploadObj: tus.Upload | null;
  progress: number; // 0..100
  bytesUploaded: number;
  status: 'compressing' | 'queued' | 'uploading' | 'ready' | 'error';
  errorMsg?: string;
  pageCount: number;
  ext: string;
  copies: number;
  printMode: 'bw' | 'color';
  duplex: boolean;
  pageRange: string;
  paperSize: string;
}

interface IdSideUpload {
  file: File | null;
  previewUrl: string | null;
  tusId: string | null;
  uploadObj: tus.Upload | null;
  progress: number;
  status: 'empty' | 'compressing' | 'uploading' | 'ready' | 'error';
  errorMsg?: string;
}

interface ActiveTracking {
  trackingToken: string;
  orderNumber: number;
  status: string;
  rejectReason: string | null;
  fileCount: number;
  canModify: boolean;
  canResubmit: boolean;
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function revokeFilePreviews(list: QueuedClientFile[]) {
  for (const item of list) {
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
  }
}

export function CustomerPrintApp({ shop }: { shop: PublicShopData }) {
  const storageKey = `printdock_track_${shop.slug}`;

  const [mode, setMode] = useState<'standard' | 'id_card'>('standard');
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [honeypot, setHoneypot] = useState('');

  // Standard upload list (photo optimization always enabled automatically)
  const [files, setFiles] = useState<QueuedClientFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const startedUploadIdsRef = useRef<Set<string>>(new Set());
  const removedIdsRef = useRef<Set<string>>(new Set());
  const localSeqRef = useRef(0);
  const idSideSeqRef = useRef<{ front: number; back: number }>({ front: 0, back: 0 });

  // ID Card 2-in-1 state
  const [idCardType, setIdCardType] = useState('aadhaar');
  const [idLayout, setIdLayout] = useState<'stacked' | 'side_by_side'>('stacked');
  const [idCopies, setIdCopies] = useState(1);
  const [idPrintMode, setIdPrintMode] = useState<'bw' | 'color'>('color');
  const [frontSide, setFrontSide] = useState<IdSideUpload>({
    file: null,
    previewUrl: null,
    tusId: null,
    uploadObj: null,
    progress: 0,
    status: 'empty',
  });
  const [backSide, setBackSide] = useState<IdSideUpload>({
    file: null,
    previewUrl: null,
    tusId: null,
    uploadObj: null,
    progress: 0,
    status: 'empty',
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Same-page tracking state
  const [tracking, setTracking] = useState<ActiveTracking | null>(null);
  const [resubmitMode, setResubmitMode] = useState(false);
  const [addMoreMode, setAddMoreMode] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const unmountUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const urls: string[] = [];
    for (const f of files) {
      if (f.previewUrl) urls.push(f.previewUrl);
    }
    if (frontSide.previewUrl) urls.push(frontSide.previewUrl);
    if (backSide.previewUrl) urls.push(backSide.previewUrl);
    unmountUrlsRef.current = urls;
  }, [files, frontSide.previewUrl, backSide.previewUrl]);

  useEffect(() => {
    return () => {
      for (const u of unmountUrlsRef.current) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const maxFileBytes = shop.maxFileSizeMb * 1024 * 1024;
  const maxOrderBytes = shop.maxOrderSizeMb * 1024 * 1024;

  const totalSelectedBytes = useMemo(
    () => files.reduce((acc, f) => acc + f.file.size, 0),
    [files]
  );

  const pollTracking = useCallback(async (token: string) => {
    try {
      const res = await fetch(`/api/public/track?token=${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.status === 'expired') {
        setTracking((prev) =>
          prev
            ? {
                ...prev,
                status: 'expired',
                canModify: false,
                canResubmit: false,
              }
            : null
        );
        return;
      }
      setTracking({
        trackingToken: token,
        orderNumber: data.orderNumber,
        status: data.status,
        rejectReason: data.rejectReason,
        fileCount: data.fileCount,
        canModify: Boolean(data.canModify),
        canResubmit: Boolean(data.canResubmit),
      });
    } catch {
      // ignore transient poll error
    }
  }, []);

  // Restore saved order token from localStorage on mount
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { trackingToken: string; orderNumber: number };
          if (parsed.trackingToken) {
            setTracking({
              trackingToken: parsed.trackingToken,
              orderNumber: parsed.orderNumber,
              status: 'new',
              rejectReason: null,
              fileCount: 0,
              canModify: false,
              canResubmit: false,
            });
            void pollTracking(parsed.trackingToken);
          }
        }
      } catch {
        // ignore
      }
    }, 0);
    return () => clearTimeout(t);
  }, [storageKey, pollTracking]);

  // Auto-poll every 10 seconds while tab is visible and order is not terminal
  useEffect(() => {
    if (!tracking) return;
    if (['done', 'cancelled', 'expired'].includes(tracking.status)) return;

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void pollTracking(tracking.trackingToken);
    }, 10000);

    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void pollTracking(tracking.trackingToken);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tracking, pollTracking]);

  const startTusUpload = useCallback(
    (
      file: File,
      onProgress: (pct: number, bytesSent: number) => void,
      onSuccess: (tusId: string, inspectData: { pageCount: number; ext: string }) => void,
      onError: (msg: string) => void
    ): tus.Upload => {
      const endpoint = `${window.location.origin}/api/upload`;
      const { chunkSize } = getAdaptiveChunkSize();
      const skipInspect = shouldSkipServerInspect(file.name);
      const ext = getFileExt(file.name);

      const upload = new tus.Upload(file, {
        endpoint,
        chunkSize,
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: file.name,
          filetype: file.type || 'application/octet-stream',
          shopSlug: shop.slug,
        },
        onError: (err) => {
          onError(err.message || 'Upload failed');
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          const pct = Math.min(99, Math.round((bytesUploaded / bytesTotal) * 100));
          onProgress(pct, bytesUploaded);
        },
        onSuccess: async () => {
          const urlParts = (upload.url || '').split('/');
          const tusId = urlParts[urlParts.length - 1];
          if (!tusId) {
            onError('Upload ID missing');
            return;
          }

          // Simple JPG/PNG images go Ready immediately; magic-byte check runs on final order submit
          if (skipInspect) {
            onSuccess(tusId, { pageCount: 1, ext: ext === 'jpeg' ? 'jpg' : ext });
            return;
          }

          try {
            const res = await fetch('/api/public/upload-inspect', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tusId }),
            });
            const data = await res.json();
            if (!res.ok || !data.valid) {
              onError(data.error || 'Unsupported or invalid file signature');
              return;
            }
            onSuccess(tusId, { pageCount: data.pageCount || 1, ext: data.ext || '' });
          } catch {
            onError('Could not verify file on server');
          }
        },
      });

      upload.start();
      return upload;
    },
    [shop.slug]
  );

  // Parallel TUS queue pump: runs up to MAX_CONCURRENT_UPLOADS (3) uploads concurrently
  useEffect(() => {
    const activeCount = files.filter((f) => f.status === 'uploading').length;
    const availableSlots = Math.max(0, MAX_CONCURRENT_UPLOADS - activeCount);
    if (availableSlots === 0) return;

    const candidates = files
      .filter((f) => f.status === 'queued' && !startedUploadIdsRef.current.has(f.localId))
      .slice(0, availableSlots);

    if (candidates.length === 0) return;

    for (const target of candidates) {
      startedUploadIdsRef.current.add(target.localId);
      const localId = target.localId;
      const uploadObj = startTusUpload(
        target.file,
        (pct, bytesSent) => {
          setFiles((prev) =>
            prev.map((item) =>
              item.localId === localId ? { ...item, progress: pct, bytesUploaded: bytesSent } : item
            )
          );
        },
        (tusId, inspect) => {
          setFiles((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    tusId,
                    progress: 100,
                    bytesUploaded: item.file.size,
                    status: 'ready',
                    pageCount: inspect.pageCount,
                    ext: inspect.ext || item.ext,
                  }
                : item
            )
          );
        },
        (errMsg) => {
          setFiles((prev) =>
            prev.map((item) =>
              item.localId === localId ? { ...item, status: 'error', errorMsg: errMsg } : item
            )
          );
        }
      );

      setFiles((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, status: 'uploading', uploadObj } : item
        )
      );
    }
  }, [files, startTusUpload]);

  function handleSelectStandardFiles(selectedList: FileList | File[] | null) {
    if (!selectedList) return;
    const incoming = Array.isArray(selectedList) ? selectedList : Array.from(selectedList);
    if (incoming.length === 0) return;
    setSubmitError('');

    let runningBytes = totalSelectedBytes;

    for (const f of incoming) {
      if (f.size <= 0) {
        setSubmitError(`"${f.name}" is empty (0 bytes) and cannot be printed.`);
        continue;
      }
      const canCompress = isCompressiblePhoto(f);
      if (!canCompress && f.size > maxFileBytes) {
        setSubmitError(`"${f.name}" exceeds ${shop.maxFileSizeMb}MB per-file limit.`);
        continue;
      }
      if (!canCompress && runningBytes + f.size > maxOrderBytes) {
        setSubmitError(`Total combined size cannot exceed ${shop.maxOrderSizeMb}MB (1GB).`);
        break;
      }
      runningBytes += f.size;

      const localId = `file-${++localSeqRef.current}`;
      const isImg = f.type.startsWith('image/');
      const previewUrl = isImg ? URL.createObjectURL(f) : null;

      const entry: QueuedClientFile = {
        localId,
        file: f,
        originalBytes: f.size,
        compressed: false,
        previewUrl,
        tusId: null,
        uploadObj: null,
        progress: 0,
        bytesUploaded: 0,
        status: canCompress ? 'compressing' : 'queued',
        pageCount: 1,
        ext: getFileExt(f.name),
        copies: 1,
        printMode: 'bw',
        duplex: false,
        pageRange: '',
        paperSize: shop.paperSizes[0] || 'A4',
      };

      setFiles((prev) => [...prev, entry]);

      if (canCompress) {
        void (async () => {
          let result = { file: f, compressed: false };
          try {
            result = await compressImageForPrint(f);
          } catch {
            result = { file: f, compressed: false };
          }
          if (removedIdsRef.current.has(localId)) return;

          if (result.file.size > maxFileBytes) {
            setFiles((prev) =>
              prev.map((item) =>
                item.localId === localId
                  ? {
                      ...item,
                      status: 'error',
                      errorMsg: `Exceeds ${shop.maxFileSizeMb}MB per-file limit.`,
                    }
                  : item
              )
            );
            return;
          }

          setFiles((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    file: result.file,
                    compressed: result.compressed,
                    ext: getFileExt(result.file.name),
                    status: 'queued',
                  }
                : item
            )
          );
        })();
      }
    }
  }

  function retryStandardFile(localId: string) {
    startedUploadIdsRef.current.delete(localId);
    setSubmitError('');
    setFiles((prev) =>
      prev.map((item) =>
        item.localId === localId
          ? {
              ...item,
              status: 'queued',
              progress: 0,
              bytesUploaded: 0,
              errorMsg: undefined,
              tusId: null,
              uploadObj: null,
            }
          : item
      )
    );
  }

  function removeFile(localId: string) {
    removedIdsRef.current.add(localId);
    startedUploadIdsRef.current.delete(localId);
    setFiles((prev) => {
      const target = prev.find((f) => f.localId === localId);
      if (target) {
        if (target.uploadObj && target.status === 'uploading') {
          void target.uploadObj.abort(true);
        }
        if (target.tusId) {
          void fetch(`/api/upload/${target.tusId}`, { method: 'DELETE' });
        }
        if (target.previewUrl) {
          URL.revokeObjectURL(target.previewUrl);
        }
      }
      return prev.filter((f) => f.localId !== localId);
    });
  }

  function handleSelectIdSide(side: 'front' | 'back', fileInput: FileList | File | null) {
    const rawFile =
      fileInput instanceof File ? fileInput : fileInput ? fileInput[0] : undefined;
    if (!rawFile) return;
    setSubmitError('');

    if (rawFile.size <= 0) {
      setSubmitError(`"${rawFile.name}" is empty (0 bytes) and cannot be uploaded.`);
      return;
    }

    const canCompress = isCompressiblePhoto(rawFile);
    if (!canCompress && rawFile.size > maxFileBytes) {
      setSubmitError(`Image exceeds ${shop.maxFileSizeMb}MB limit.`);
      return;
    }

    const seq = ++idSideSeqRef.current[side];
    const setter = side === 'front' ? setFrontSide : setBackSide;
    const previewUrl = URL.createObjectURL(rawFile);

    setter((prev) => {
      if (prev.uploadObj && prev.status === 'uploading') {
        void prev.uploadObj.abort(true);
      }
      if (prev.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        file: rawFile,
        previewUrl,
        tusId: null,
        uploadObj: null,
        progress: 0,
        status: canCompress ? 'compressing' : 'uploading',
      };
    });

    void (async () => {
      let finalFile = rawFile;
      if (canCompress) {
        try {
          finalFile = (await compressImageForPrint(rawFile)).file;
        } catch {
          finalFile = rawFile;
        }
      }
      if (idSideSeqRef.current[side] !== seq) return;

      if (finalFile.size > maxFileBytes) {
        setter((prev) => ({
          ...prev,
          status: 'error',
          errorMsg: `Image exceeds ${shop.maxFileSizeMb}MB limit.`,
        }));
        return;
      }

      const uploadObj = startTusUpload(
        finalFile,
        (pct) => {
          if (idSideSeqRef.current[side] !== seq) return;
          setter((prev) => ({ ...prev, status: 'uploading', progress: pct }));
        },
        (tusId) => {
          if (idSideSeqRef.current[side] !== seq) return;
          setter((prev) => ({ ...prev, tusId, progress: 100, status: 'ready' }));
        },
        (msg) => {
          if (idSideSeqRef.current[side] !== seq) return;
          setter((prev) => ({ ...prev, status: 'error', errorMsg: msg }));
        }
      );

      setter((prev) => ({ ...prev, file: finalFile, status: 'uploading', uploadObj }));
    })();
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError('');

    if (honeypot) return;

    // Handle Add More Files or Resubmit on an existing order
    if ((addMoreMode || resubmitMode) && tracking) {
      const readyFiles = files.filter((f) => f.status === 'ready' && f.tusId);
      if (files.some((f) => ['compressing', 'queued', 'uploading'].includes(f.status))) {
        setSubmitError('Please wait for all files to finish uploading.');
        return;
      }
      if (readyFiles.length === 0) {
        setSubmitError('Please upload at least one valid file.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/public/orders/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackingToken: tracking.trackingToken,
            action: resubmitMode ? 'resubmit' : 'add_files',
            files: readyFiles.map((f) => ({
              tusId: f.tusId!,
              copies: f.copies,
              printMode: f.printMode,
              duplex: f.duplex,
              pageRange: f.pageRange,
              paperSize: f.paperSize,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSubmitError(data.error || 'Could not update order');
          return;
        }
        revokeFilePreviews(files);
        setFiles([]);
        setAddMoreMode(false);
        setResubmitMode(false);
        await pollTracking(tracking.trackingToken);
      } catch {
        setSubmitError('Network error while updating order');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Standard new order submission
    if (mode === 'standard') {
      if (files.some((f) => ['compressing', 'queued', 'uploading'].includes(f.status))) {
        setSubmitError('Please wait for all files to finish uploading.');
        return;
      }
      const readyFiles = files.filter((f) => f.status === 'ready' && f.tusId);
      if (readyFiles.length === 0) {
        setSubmitError('Please upload at least one valid file first.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/public/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopSlug: shop.slug,
            customerName,
            note,
            orderType: 'standard',
            website: honeypot,
            files: readyFiles.map((f) => ({
              tusId: f.tusId!,
              copies: f.copies,
              printMode: f.printMode,
              duplex: f.duplex,
              pageRange: f.pageRange,
              paperSize: f.paperSize,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSubmitError(data.error || 'Failed to send order');
          return;
        }
        localStorage.setItem(
          storageKey,
          JSON.stringify({ trackingToken: data.trackingToken, orderNumber: data.orderNumber })
        );
        revokeFilePreviews(files);
        setFiles([]);
        setTracking({
          trackingToken: data.trackingToken,
          orderNumber: data.orderNumber,
          status: data.status,
          rejectReason: null,
          fileCount: data.fileCount,
          canModify: true,
          canResubmit: false,
        });
      } catch {
        setSubmitError('Network error. Please retry.');
      } finally {
        setSubmitting(false);
      }
    } else {
      // ID Card 2-in-1
      if (
        frontSide.status === 'compressing' ||
        frontSide.status === 'uploading' ||
        backSide.status === 'compressing' ||
        backSide.status === 'uploading'
      ) {
        setSubmitError('Please wait for both Front and Back ID photos to finish uploading.');
        return;
      }
      if (frontSide.status !== 'ready' || backSide.status !== 'ready' || !frontSide.tusId || !backSide.tusId) {
        setSubmitError('Please upload both Front and Back photos of your ID card.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch('/api/public/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopSlug: shop.slug,
            customerName,
            note,
            orderType: 'id_card',
            website: honeypot,
            idCard: {
              cardType: idCardType,
              layout: idLayout,
              copies: idCopies,
              printMode: idPrintMode,
              frontTusId: frontSide.tusId,
              backTusId: backSide.tusId,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSubmitError(data.error || 'Failed to send ID card order');
          return;
        }
        localStorage.setItem(
          storageKey,
          JSON.stringify({ trackingToken: data.trackingToken, orderNumber: data.orderNumber })
        );
        if (frontSide.previewUrl) URL.revokeObjectURL(frontSide.previewUrl);
        if (backSide.previewUrl) URL.revokeObjectURL(backSide.previewUrl);
        setFrontSide({
          file: null,
          previewUrl: null,
          tusId: null,
          uploadObj: null,
          progress: 0,
          status: 'empty',
        });
        setBackSide({
          file: null,
          previewUrl: null,
          tusId: null,
          uploadObj: null,
          progress: 0,
          status: 'empty',
        });
        setTracking({
          trackingToken: data.trackingToken,
          orderNumber: data.orderNumber,
          status: data.status,
          rejectReason: null,
          fileCount: data.fileCount,
          canModify: true,
          canResubmit: false,
        });
      } catch {
        setSubmitError('Network error. Please retry.');
      } finally {
        setSubmitting(false);
      }
    }
  }

  async function handleCancelOrder() {
    if (!tracking) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/public/orders/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingToken: tracking.trackingToken, action: 'cancel' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'Unable to cancel order');
        return;
      }
      setTracking((prev) => (prev ? { ...prev, status: 'cancelled', canModify: false } : null));
    } finally {
      setSubmitting(false);
    }
  }

  function startNewOrder() {
    localStorage.removeItem(storageKey);
    startedUploadIdsRef.current.clear();
    removedIdsRef.current.clear();
    revokeFilePreviews(files);
    if (frontSide.previewUrl) URL.revokeObjectURL(frontSide.previewUrl);
    if (backSide.previewUrl) URL.revokeObjectURL(backSide.previewUrl);
    setTracking(null);
    setResubmitMode(false);
    setAddMoreMode(false);
    setFiles([]);
    setFrontSide({
      file: null,
      previewUrl: null,
      tusId: null,
      uploadObj: null,
      progress: 0,
      status: 'empty',
    });
    setBackSide({
      file: null,
      previewUrl: null,
      tusId: null,
      uploadObj: null,
      progress: 0,
      status: 'empty',
    });
    setSubmitError('');
  }

  const isShopBlocked = shop.status !== 'ACTIVE';
  const isShopPaused = shop.isPaused;

  return (
    <div className="min-h-screen surface-light bg-slate-100 text-slate-900 pb-10">
      {/* Blue Gradient Hero Header matching reference */}
      <div className="bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 px-4 pt-6 pb-14 text-white text-center">
        <div className="mx-auto max-w-xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white ring-1 ring-white/25">
            {shop.logoPath ? (
              <img
                src={shop.logoPath}
                alt={shop.name}
                className="h-5 w-5 rounded-full object-cover bg-white"
              />
            ) : (
              <Store className="h-3.5 w-3.5" />
            )}
            <span>{shop.name}</span>
            {shop.cityArea && <span className="text-blue-200">• {shop.cityArea}</span>}
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Print Documents Instantly
          </h1>
          <p className="mt-1 text-xs text-blue-100 sm:text-sm">
            Direct upload to Shopkeeper&apos;s Live Print Queue
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-[11px] font-medium text-emerald-100 ring-1 ring-emerald-300/30">
            <ShieldCheck className="h-3.5 w-3.5" />
            Files are instantly deleted once printed. Never shared.
          </div>
        </div>
      </div>

      {/* Main Card Container */}
      <div className="mx-auto -mt-8 max-w-xl px-3 sm:px-4">
        <div className="rounded-3xl bg-white p-5 shadow-xl ring-1 ring-slate-200/80 sm:p-6">
          {/* Shop Disabled / Paused States */}
          {isShopBlocked ? (
            <div className="py-10 text-center space-y-3">
              <XCircle className="mx-auto h-12 w-12 text-red-500" />
              <h2 className="text-lg font-bold text-slate-900">Shop Currently Unavailable</h2>
              <p className="text-sm text-slate-600">
                Uploading is currently disabled for this shop. Please ask the shopkeeper directly.
              </p>
            </div>
          ) : isShopPaused ? (
            <div className="py-10 text-center space-y-3">
              <AlertCircle className="mx-auto h-12 w-12 text-amber-500" />
              <h2 className="text-lg font-bold text-slate-900">Shop is Currently Busy</h2>
              <p className="text-sm text-slate-600">
                The shopkeeper has temporarily paused new uploads. Please try again in a few
                minutes.
              </p>
            </div>
          ) : tracking && !addMoreMode && !resubmitMode ? (
            /* Same-Page Live Tracking View */
            <div className="space-y-5 py-2">
              <div className="text-center space-y-2">
                {tracking.status === 'done' ? (
                  <>
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 animate-pulse">
                      <CheckCircle2 className="h-10 w-10" />
                    </div>
                    <h2 className="text-xl font-extrabold text-emerald-700">
                      Order #{tracking.orderNumber} — Ready to Collect!
                    </h2>
                    <p className="text-sm text-slate-600">
                      Your document is ready! Collect from the counter.
                    </p>
                  </>
                ) : tracking.status === 'rejected' ? (
                  <>
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600">
                      <XCircle className="h-10 w-10" />
                    </div>
                    <h2 className="text-xl font-extrabold text-red-700">
                      Order #{tracking.orderNumber} — Rejected
                    </h2>
                    <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
                      Reason: {tracking.rejectReason || 'Rejected by shopkeeper'}
                    </p>
                  </>
                ) : tracking.status === 'cancelled' || tracking.status === 'expired' ? (
                  <>
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                      <AlertCircle className="h-8 w-8" />
                    </div>
                    <h2 className="text-lg font-bold text-slate-800">
                      Order #{tracking.orderNumber} —{' '}
                      {tracking.status === 'cancelled' ? 'Cancelled' : 'Tracking Expired'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tracking expires after completion, rejection, or 4 hours.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                      <CheckCircle2 className="h-9 w-9" />
                    </div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
                      Sent to shopkeeper!
                    </p>
                    <h2 className="text-2xl font-extrabold text-slate-900">
                      Order #{tracking.orderNumber}
                    </h2>
                    <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-4 py-1.5 text-sm font-semibold text-blue-800 ring-1 ring-blue-200">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-600 animate-ping" />
                      Status:{' '}
                      {tracking.status === 'new'
                        ? 'Waiting in Queue'
                        : tracking.status === 'accepted'
                        ? 'Accepted by Shopkeeper'
                        : 'Printing Now'}
                    </div>
                    <p className="text-xs text-slate-500">
                      Auto-updates every 10 seconds • {tracking.fileCount} file(s)
                    </p>
                  </>
                )}
              </div>

              {/* Action buttons while Waiting / Rejected / Done */}
              <div className="flex flex-col gap-2.5 pt-2">
                {tracking.canModify && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('standard');
                        setAddMoreMode(true);
                      }}
                      className="w-full min-h-[48px] rounded-xl border border-blue-200 bg-blue-50 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 flex items-center justify-center gap-2"
                    >
                      <Plus className="h-4 w-4" /> Add More Files to Order #{tracking.orderNumber}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCancelOrder}
                      className="w-full min-h-[44px] rounded-xl border border-red-200 bg-white py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                    >
                      Cancel Order
                    </button>
                  </>
                )}

                {tracking.status === 'rejected' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('standard');
                      setResubmitMode(true);
                    }}
                    className="w-full min-h-[48px] rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="h-4 w-4" /> Resubmit Corrected Files
                  </button>
                )}

                {['done', 'rejected', 'cancelled', 'expired'].includes(tracking.status) && (
                  <button
                    type="button"
                    onClick={startNewOrder}
                    className="w-full min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Start New Print Order
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Upload Form (Standard / ID Card / Add-More / Resubmit) */
            <form onSubmit={handleSubmitOrder} className="space-y-5">
              {(addMoreMode || resubmitMode) && tracking && (
                <div className="flex items-center justify-between rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-800">
                  <span>
                    {resubmitMode
                      ? `Resubmitting Order #${tracking.orderNumber}`
                      : `Adding files to Order #${tracking.orderNumber}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMoreMode(false);
                      setResubmitMode(false);
                      setFiles([]);
                    }}
                    className="text-blue-600 underline"
                  >
                    Back to Status
                  </button>
                </div>
              )}

              {/* Mode Switcher Tabs (hidden during add-more/resubmit) */}
              {!addMoreMode && !resubmitMode && (
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5">
                  <button
                    type="button"
                    onClick={() => setMode('standard')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-semibold transition ${
                      mode === 'standard'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span>Standard Docs / Photos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('id_card')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-semibold transition ${
                      mode === 'id_card'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <CreditCard className="h-4 w-4 shrink-0" />
                    <span>ID Card 2-in-1</span>
                  </button>
                </div>
              )}

              {/* Honeypot */}
              <input
                type="text"
                tabIndex={-1}
                aria-hidden="true"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
              />

              {/* Name & Special Instructions */}
              {!addMoreMode && !resubmitMode && (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="custName"
                      className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1"
                    >
                      <User className="h-4 w-4 text-slate-500" /> Your Name (Optional)
                    </label>
                    <input
                      id="custName"
                      type="text"
                      maxLength={80}
                      autoComplete="name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Kunal (helps shopkeeper call your name)"
                      className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="custNote"
                      className="block text-sm font-semibold text-slate-700 mb-1"
                    >
                      Special Instructions (Optional)
                    </label>
                    <textarea
                      id="custNote"
                      rows={2}
                      maxLength={500}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="e.g. Print on thick paper, spiral binding, urgent..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>
                </div>
              )}

              {mode === 'standard' ? (
                /* STANDARD DOCUMENTS / PHOTOS */
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-sm font-semibold text-slate-700">
                        Select PDF, Office, or Image Files
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {fmtSize(totalSelectedBytes)} / {shop.maxOrderSizeMb} MB
                      </span>
                    </div>

                    <label
                      htmlFor="standard-file-upload"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        const dropped = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
                        handleSelectStandardFiles(dropped);
                      }}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`block cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                        isDragging
                          ? 'border-blue-600 bg-blue-50'
                          : 'border-slate-300 bg-slate-50/70 hover:border-blue-500 hover:bg-blue-50/40'
                      }`}
                    >
                      <CloudUpload className="mx-auto h-10 w-10 text-blue-600" />
                      <p className="mt-2 text-base font-bold text-slate-800">
                        Tap to Choose Files
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Supports PDF, JPG, JPEG, PNG, WEBP, TIFF, DOCX, XLSX, PPTX (Max {shop.maxFileSizeMb}MB/file, 1GB total)
                      </p>
                    </label>
                    <input
                      id="standard-file-upload"
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.tif,.tiff,image/jpeg,image/png,image/webp,image/tiff,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                      className="sr-only"
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        handleSelectStandardFiles(picked);
                      }}
                    />
                  </div>

                  {/* Per-File List with Thumbnail, Page Count, Progress & Print Options */}
                  {files.length > 0 && (
                    <div className="space-y-3">
                      {files.map((item, idx) => (
                        <div
                          key={item.localId}
                          className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            {/* Thumbnail / Icon */}
                            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white flex items-center justify-center">
                              {item.previewUrl ? (
                                <img
                                  src={item.previewUrl}
                                  alt={item.file.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : item.ext === 'pdf' ? (
                                <FileText className="h-7 w-7 text-red-500" />
                              ) : (
                                <ImageIcon className="h-7 w-7 text-blue-600" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="truncate text-sm font-bold text-slate-900">
                                  {idx + 1}. {item.file.name}
                                </p>
                                <button
                                  type="button"
                                  aria-label={`Remove ${item.file.name}`}
                                  onClick={() => removeFile(item.localId)}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                              <p className="text-xs text-slate-500">
                                {fmtSize(item.file.size)}
                                {item.compressed && item.originalBytes && item.originalBytes > item.file.size && (
                                  <span className="ml-1 text-emerald-700 font-medium">
                                    (optimized from {fmtSize(item.originalBytes)})
                                  </span>
                                )}{' '}
                                •{' '}
                                {item.status === 'ready' ? (
                                  <>
                                    <span>{item.pageCount} page{item.pageCount > 1 ? 's' : ''}</span>
                                    <span className="ml-1.5 inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                                      Ready
                                    </span>
                                  </>
                                ) : item.status === 'compressing'
                                  ? 'Optimizing photo...'
                                  : item.status === 'queued'
                                  ? 'Queued...'
                                  : item.status === 'uploading'
                                  ? 'Uploading...'
                                  : 'Error'}
                              </p>

                              {/* Chunked Progress Bar */}
                              {item.status === 'uploading' && (
                                <div className="mt-2 space-y-1">
                                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                                    <div
                                      className="h-full bg-blue-600 transition-all"
                                      style={{ width: `${item.progress}%` }}
                                    />
                                  </div>
                                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                                    <span>
                                      {item.progress}% ({fmtSize(item.bytesUploaded)})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => removeFile(item.localId)}
                                      className="font-semibold text-red-600"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}

                              {item.status === 'error' && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                  <p className="text-xs font-medium text-red-600">
                                    {item.errorMsg}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => retryStandardFile(item.localId)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
                                  >
                                    <RefreshCw className="h-3 w-3" /> Retry
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Per-File Print Settings */}
                          {item.status === 'ready' && (
                            <div className="grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-3 sm:grid-cols-4">
                              {/* B&W / Color */}
                              <div>
                                <span className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Print Mode
                                </span>
                                <div className="grid grid-cols-2 rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFiles((prev) =>
                                        prev.map((x) =>
                                          x.localId === item.localId ? { ...x, printMode: 'bw' } : x
                                        )
                                      )
                                    }
                                    className={`rounded-md py-1 text-xs font-semibold ${
                                      item.printMode === 'bw'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    B&amp;W
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFiles((prev) =>
                                        prev.map((x) =>
                                          x.localId === item.localId
                                            ? { ...x, printMode: 'color' }
                                            : x
                                        )
                                      )
                                    }
                                    className={`rounded-md py-1 text-xs font-semibold ${
                                      item.printMode === 'color'
                                        ? 'bg-blue-600 text-white'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    Color
                                  </button>
                                </div>
                              </div>

                              {/* Copies */}
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Copies
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={500}
                                  value={item.copies}
                                  onChange={(e) =>
                                    setFiles((prev) =>
                                      prev.map((x) =>
                                        x.localId === item.localId
                                          ? { ...x, copies: Math.max(1, Number(e.target.value) || 1) }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm text-slate-900"
                                />
                              </div>

                              {/* Paper Size */}
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Paper Size
                                </label>
                                <select
                                  value={item.paperSize}
                                  onChange={(e) =>
                                    setFiles((prev) =>
                                      prev.map((x) =>
                                        x.localId === item.localId
                                          ? { ...x, paperSize: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                                >
                                  {shop.paperSizes.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Page Range */}
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Pages (Optional)
                                </label>
                                <input
                                  type="text"
                                  placeholder="All or 1-5"
                                  value={item.pageRange}
                                  onChange={(e) =>
                                    setFiles((prev) =>
                                      prev.map((x) =>
                                        x.localId === item.localId
                                          ? { ...x, pageRange: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900"
                                />
                              </div>

                              {/* Both Sides Duplex */}
                              <label className="col-span-2 sm:col-span-4 flex items-center gap-2 text-xs font-medium text-slate-700 pt-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={item.duplex}
                                  onChange={(e) =>
                                    setFiles((prev) =>
                                      prev.map((x) =>
                                        x.localId === item.localId
                                          ? { ...x, duplex: e.target.checked }
                                          : x
                                      )
                                    )
                                  }
                                  className="h-4 w-4 rounded"
                                />
                                <span>Print on both sides (Duplex)</span>
                              </label>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* ID CARD 2-IN-1 MODE */
                <div className="space-y-4">
                  <div className="rounded-2xl bg-blue-50 p-3.5 text-xs text-blue-900 ring-1 ring-blue-100 flex items-start gap-2.5">
                    <Layers className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                    <p>
                      <strong>Single A4 ID Card Print Mode:</strong> Upload Front and Back sides of
                      your ID Card. They are automatically arranged onto 1 single A4 sheet with cut
                      guides.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Copies
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={idCopies}
                        onChange={(e) => setIdCopies(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900"
                      />
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-slate-600 mb-1">
                        Print Mode
                      </span>
                      <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 min-h-[44px]">
                        <button
                          type="button"
                          onClick={() => setIdPrintMode('bw')}
                          className={`rounded-lg text-xs font-semibold ${
                            idPrintMode === 'bw' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          B&amp;W
                        </button>
                        <button
                          type="button"
                          onClick={() => setIdPrintMode('color')}
                          className={`rounded-lg text-xs font-semibold ${
                            idPrintMode === 'color'
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          Color
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="cardType" className="block text-xs font-semibold text-slate-600 mb-1">
                        ID Card Type
                      </label>
                      <select
                        id="cardType"
                        value={idCardType}
                        onChange={(e) => setIdCardType(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                      >
                        {ID_CARD_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-600 mb-1">
                        A4 Page Layout
                      </span>
                      <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 min-h-[44px]">
                        <button
                          type="button"
                          onClick={() => setIdLayout('stacked')}
                          className={`rounded-lg text-xs font-semibold ${
                            idLayout === 'stacked'
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          ↕ Stacked
                        </button>
                        <button
                          type="button"
                          onClick={() => setIdLayout('side_by_side')}
                          className={`rounded-lg text-xs font-semibold ${
                            idLayout === 'side_by_side'
                              ? 'bg-white text-blue-700 shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          ↔ Side-by-Side
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Front & Back Upload Boxes */}
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: '1. Front Side Photo *', side: 'front' as const, state: frontSide },
                      { label: '2. Back Side Photo *', side: 'back' as const, state: backSide },
                    ].map(({ label, side, state }) => (
                      <div key={side}>
                        <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {label}
                        </span>
                        <label className="relative flex h-32 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/40 p-2 text-center hover:bg-blue-50">
                          {state.previewUrl ? (
                            <img
                              src={state.previewUrl}
                              alt={label}
                              className={`h-full w-full rounded-xl object-contain ${
                                idPrintMode === 'bw' ? 'grayscale' : ''
                              }`}
                            />
                          ) : (
                            <>
                              <Camera className="h-7 w-7 text-blue-600" />
                              <span className="mt-1 text-xs font-bold text-slate-800">
                                Choose {side === 'front' ? 'Front' : 'Back'}
                              </span>
                              <span className="text-[11px] text-slate-500">JPG / PNG</span>
                            </>
                          )}
                          {(state.status === 'uploading' || state.status === 'compressing') && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/85 text-xs font-bold text-blue-700">
                              <Loader2 className="h-5 w-5 animate-spin mb-1" />
                              {state.status === 'compressing' ? 'Optimizing...' : `${state.progress}%`}
                            </div>
                          )}
                          {state.status === 'ready' && (
                            <span className="absolute top-1.5 right-1.5 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                              Ready
                            </span>
                          )}
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp,.tif,.tiff,image/jpeg,image/png,image/webp,image/tiff"
                            className="sr-only"
                            onChange={(e) => {
                              const picked = e.target.files?.[0] ?? null;
                              e.target.value = '';
                              handleSelectIdSide(side, picked);
                            }}
                          />
                        </label>
                        {state.status === 'error' && (
                          <p className="mt-1 text-[11px] text-red-600">{state.errorMsg}</p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Live A4 Arrangement Preview */}
                  {(frontSide.previewUrl || backSide.previewUrl) && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 text-center">
                        A4 Sheet Preview (With Cut Guides)
                      </p>
                      <div className="mx-auto aspect-[210/297] w-44 rounded-lg border border-slate-300 bg-white p-3 shadow-inner flex flex-col items-center justify-start gap-2">
                        <div
                          className={`w-full gap-2 ${
                            idLayout === 'side_by_side' ? 'grid grid-cols-2' : 'flex flex-col items-center'
                          }`}
                        >
                          <div className="w-full aspect-[1.58/1] border border-dashed border-slate-400 p-0.5 flex items-center justify-center bg-slate-50">
                            {frontSide.previewUrl ? (
                              <img
                                src={frontSide.previewUrl}
                                alt="Front preview"
                                className={`h-full w-full object-contain ${
                                  idPrintMode === 'bw' ? 'grayscale' : ''
                                }`}
                              />
                            ) : (
                              <span className="text-[9px] text-slate-400">FRONT</span>
                            )}
                          </div>
                          <div className="w-full aspect-[1.58/1] border border-dashed border-slate-400 p-0.5 flex items-center justify-center bg-slate-50">
                            {backSide.previewUrl ? (
                              <img
                                src={backSide.previewUrl}
                                alt="Back preview"
                                className={`h-full w-full object-contain ${
                                  idPrintMode === 'bw' ? 'grayscale' : ''
                                }`}
                              />
                            ) : (
                              <span className="text-[9px] text-slate-400">BACK</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700 ring-1 ring-red-200 flex items-center gap-2"
                >
                  <X className="h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 py-3.5 text-base font-bold text-white shadow-md hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 transition flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" /> Sending to Shopkeeper...
                  </>
                ) : mode === 'id_card' ? (
                  <>
                    <CreditCard className="h-5 w-5" /> Send ID Card to Shopkeeper
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" /> Send Files to Shopkeeper
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center gap-2 text-xs text-slate-500">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 font-medium text-slate-600 shadow-sm ring-1 ring-slate-200 hover:text-blue-600"
          >
            <span>Powered by</span>
            <PrintdockLogo size={16} />
          </Link>
          <div className="flex gap-4 text-[11px]">
            <Link href="/privacy" className="hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:underline">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
