'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Image as ImageIcon,
  LogOut,
  Maximize2,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Settings,
  Store,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { DarkModeToggle } from '@/components/shopkeeper/DarkModeToggle';
import { escapeHtml, PAPER_SIZE_PRESETS, PRESET_REJECT_REASONS } from '@/lib/shared-constants';
import { formatAgo, formatBytes } from '@/lib/time';

interface OrderFileDto {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
  copies: number;
  printMode: string;
  duplex: boolean;
  pageRange: string | null;
  paperSize: string;
  fileRole: string;
  status: string;
  rejectReason: string | null;
  printedAt: string | null;
  isDeleted: boolean;
  hasThumbnail: boolean;
  isConverting?: boolean;
}

interface OrderDto {
  id: string;
  orderNumber: number;
  queuePosition: number;
  customerName: string | null;
  note: string | null;
  orderType: string;
  status: string;
  rejectReason: string | null;
  isRead: boolean;
  totalBytes: number;
  totalPages: number;
  bwPages: number;
  colorPages: number;
  idCardType: string | null;
  idCardLayout: string | null;
  idCardCopies: number;
  idCardPrintMode: string;
  hasMergedIdPdf: boolean;
  isIdCardPreparing?: boolean;
  filesDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  files: OrderFileDto[];
}

interface AnnouncementDto {
  id: number;
  title: string;
  message: string;
  durationMinutes: number;
}

interface SummaryRow {
  dateIst: string;
  totalOrders: number;
  completedOrders: number;
  rejectedOrders: number;
  pendingOrders: number;
  bwPages: number;
  colorPages: number;
  totalFiles: number;
  totalBytes: number;
  busiestHour: string;
}

interface ShopProfile {
  id: number;
  name: string;
  slug: string;
  cityArea: string;
  logoPath?: string | null;
  isPaused: boolean;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function playDingSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore cleanup
      }
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // ignore autoplay restriction
  }
}

export function ShopkeeperDashboard({ initialShop }: { initialShop: ShopProfile }) {
  const router = useRouter();
  const [shop, setShop] = useState(initialShop);
  const [activeOrders, setActiveOrders] = useState<OrderDto[]>([]);
  const [completedOrders, setCompletedOrders] = useState<OrderDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [completedLoading, setCompletedLoading] = useState(false);

  const [connected, setConnected] = useState(true);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [toastOrder, setToastOrder] = useState<OrderDto | null>(null);

  // Modals (native <dialog>)
  const summaryDialogRef = useRef<HTMLDialogElement>(null);
  const previewDialogRef = useRef<HTMLDialogElement>(null);
  const rejectDialogRef = useRef<HTMLDialogElement>(null);
  const shopHubDialogRef = useRef<HTMLDialogElement>(null);

  const [nowTick, setNowTick] = useState(0);
  const [clientOrigin, setClientOrigin] = useState('');
  const [hubTab, setHubTab] = useState<'account' | 'settings' | 'poster'>('account');
  const [hubMsg, setHubMsg] = useState('');
  const [hubErr, setHubErr] = useState('');
  const [hubSaving, setHubSaving] = useState(false);
  const [hubCopied, setHubCopied] = useState(false);
  const [shopDetails, setShopDetails] = useState<{
    ownerName?: string;
    phone?: string;
    email?: string;
    maxOrderSizeMb?: number;
  } | null>(null);
  const [settingsForm, setSettingsForm] = useState({
    name: initialShop.name,
    cityArea: initialShop.cityArea,
    posterText: 'Scan QR to Upload & Print Instantly — Files Deleted Instantly, Zero Data Saved!',
    maxFileSizeMb: 50,
    paperSizes: ['A4', 'Passport Size'] as string[],
    currentPassword: '',
    newPassword: '',
  });
  const [qrData, setQrData] = useState<{ shopUrl: string; qrDataUrl: string } | null>(null);

  const [summaryData, setSummaryData] = useState<{ today: SummaryRow; history: SummaryRow[] } | null>(
    null
  );
  const [previewFile, setPreviewFile] = useState<OrderFileDto | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    orderId: string;
    fileId?: string;
    label: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<string>(PRESET_REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionWarning, setActionWarning] = useState('');
  const [pendingConfirmFileIds, setPendingConfirmFileIds] = useState<Set<string>>(() => new Set());
  const [pendingConfirmIdCardOrderIds, setPendingConfirmIdCardOrderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const firstFetchDoneRef = useRef(false);
  const ordersVersionRef = useRef<string>('');

  // Safari <dialog closedby="any"> fallback helper
  const attachLightDismiss = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
  }, []);

  useEffect(() => {
    attachLightDismiss(summaryDialogRef.current);
    attachLightDismiss(previewDialogRef.current);
    attachLightDismiss(rejectDialogRef.current);
    attachLightDismiss(shopHubDialogRef.current);
  }, [attachLightDismiss]);

  // Tick every 5s to auto-expire announcements and avoid SSR/client hydration mismatches
  useEffect(() => {
    const init = setTimeout(() => {
      setNowTick(Date.now());
      setClientOrigin(window.location.origin);
    }, 0);
    const t = setInterval(() => setNowTick(Date.now()), 5000);
    return () => {
      clearTimeout(init);
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (typeof Notification === 'undefined') {
        setNotifPerm('unsupported');
      } else {
        setNotifPerm(Notification.permission);
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const fetchOrders = useCallback(
    async (opts?: { force?: boolean; includeCompleted?: boolean }) => {
      try {
        const wantCompleted = opts?.includeCompleted ?? completedExpanded;
        const ver = opts?.force ? '' : ordersVersionRef.current;
        const params = new URLSearchParams();
        if (wantCompleted) params.set('includeCompleted', '1');
        if (ver) params.set('version', ver);

        const res = await fetch(`/api/shop/orders?${params.toString()}`, {
          cache: 'no-store',
          headers: ver ? { 'If-None-Match': `"${ver}"` } : undefined,
        });
        if (res.status === 401 || res.status === 403) {
          router.push('/login');
          return;
        }
        if (res.status === 304) {
          setConnected(true);
          return;
        }
        if (!res.ok) throw new Error('Fetch failed');
        const data = await res.json();
        setConnected(true);

        if (typeof data.version === 'string') {
          ordersVersionRef.current = data.version;
        }
        if (typeof data.completedCount === 'number') {
          setCompletedCount(data.completedCount);
        }

        if (data.changed === false) {
          return;
        }

        const incomingActive: OrderDto[] = data.activeOrders || [];
        setActiveOrders(incomingActive);
        if (Array.isArray(data.completedOrders)) {
          setCompletedOrders(data.completedOrders);
          setCompletedLoading(false);
        }
        setUnreadCount(data.unreadCount || 0);
        setAnnouncements(data.announcements || []);
        setShop((prev) => ({ ...prev, isPaused: Boolean(data.isPaused) }));

        // Detect brand new orders for ding + browser push + toast
        if (firstFetchDoneRef.current) {
          for (const o of incomingActive) {
            if (!knownOrderIdsRef.current.has(o.id)) {
              playDingSound();
              setToastOrder(o);
              setTimeout(() => setToastOrder((cur) => (cur?.id === o.id ? null : cur)), 6000);

              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                new Notification(`New Print Order #${o.orderNumber}`, {
                  body: `${o.customerName || 'Customer'} • ${o.files.length} file(s)`,
                });
              }
            }
          }
        }

        knownOrderIdsRef.current = new Set(incomingActive.map((o) => o.id));
        firstFetchDoneRef.current = true;
      } catch {
        setConnected(false);
        setCompletedLoading(false);
      }
    },
    [router, completedExpanded]
  );

  useEffect(() => {
    const initTimer = setTimeout(() => {
      void fetchOrders();
    }, 0);
    let hiddenTick = 0;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        hiddenTick += 1;
        // Slow background polling to every ~12s when tab is hidden, preserving ding alerts
        if (hiddenTick % 4 !== 0) return;
      } else {
        hiddenTick = 0;
      }
      void fetchOrders();
    }, 3000);

    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        hiddenTick = 0;
        void fetchOrders();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchOrders]);

  // Update browser tab title with unread count
  useEffect(() => {
    document.title = unreadCount > 0 ? `(${unreadCount}) Printdock — ${shop.name}` : `Printdock — ${shop.name}`;
  }, [unreadCount, shop.name]);

  async function requestNotificationPermission() {
    playDingSound();
    if (typeof Notification !== 'undefined') {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
    }
  }

  async function togglePause() {
    const next = !shop.isPaused;
    setShop((prev) => ({ ...prev, isPaused: next }));
    await fetch('/api/shop/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPaused: next }),
    });
  }

  async function openOrder(order: OrderDto) {
    setSelectedOrderId(order.id);
    if (!order.isRead || order.status === 'new') {
      await fetch(`/api/shop/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open' }),
      });
      void fetchOrders();
    }
  }

  async function markOrderDone(orderId: string) {
    await fetch(`/api/shop/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_done' }),
    });
    if (selectedOrderId === orderId) setSelectedOrderId(null);
    void fetchOrders();
  }

  function openRejectModal(orderId: string, label: string, fileId?: string) {
    setRejectTarget({ orderId, fileId, label });
    setRejectReason(PRESET_REJECT_REASONS[0]);
    setCustomReason('');
    rejectDialogRef.current?.showModal();
  }

  async function confirmReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    const finalReason = customReason.trim() || rejectReason;

    await fetch(`/api/shop/orders/${rejectTarget.orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: rejectTarget.fileId ? 'reject_file' : 'reject_order',
        fileId: rejectTarget.fileId,
        reason: finalReason,
      }),
    });

    rejectDialogRef.current?.close();
    if (!rejectTarget.fileId && selectedOrderId === rejectTarget.orderId) {
      setSelectedOrderId(null);
    }
    void fetchOrders();
  }

  function printUrlInNewTab(url: string, onOpened?: () => void) {
    setActionWarning('');
    const win = window.open(url, '_blank');
    if (win) {
      try {
        win.opener = null;
      } catch {
        // ignore cross-origin restrictions
      }
      win.addEventListener(
        'load',
        () => {
          setTimeout(() => {
            try {
              win.focus();
              win.print();
            } catch {
              // user can still press Ctrl+P in new tab
            }
          }, 200);
        },
        { once: true }
      );
    } else {
      setActionWarning(
        'Note: browser opened without returning a tab handle. If no print tab appeared, allow popups and click Print again — your file was NOT deleted.'
      );
    }
    onOpened?.();
  }

  function handlePrintFile(orderId: string, file: OrderFileDto) {
    printUrlInNewTab(`/api/files/${file.id}?mode=print`, () => {
      setPendingConfirmFileIds((prev) => {
        const next = new Set(prev);
        next.add(file.id);
        return next;
      });
    });
  }

  async function confirmFilePrinted(orderId: string, fileId: string) {
    const key = `file:${fileId}`;
    setConfirmingKey(key);
    setActionWarning('');
    try {
      const res = await fetch(`/api/shop/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_file_printed', fileId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionWarning(data.error || 'Could not confirm print status.');
        return;
      }
      setPendingConfirmFileIds((prev) => {
        const next = new Set(prev);
        next.delete(fileId);
        return next;
      });
      if (previewFile?.id === fileId) {
        previewDialogRef.current?.close();
        setPreviewFile(null);
      }
      await fetchOrders({ force: true, includeCompleted: completedExpanded });
    } finally {
      setConfirmingKey((cur) => (cur === key ? null : cur));
    }
  }

  function dismissPrintConfirmation(fileId: string) {
    setPendingConfirmFileIds((prev) => {
      const next = new Set(prev);
      next.delete(fileId);
      return next;
    });
  }

  function handlePrintMergedIdCard(order: OrderDto) {
    printUrlInNewTab(`/api/files/${order.id}?mode=idcard`, () => {
      setPendingConfirmIdCardOrderIds((prev) => {
        const next = new Set(prev);
        next.add(order.id);
        return next;
      });
    });
  }

  async function confirmIdCardPrinted(orderId: string) {
    const key = `idcard:${orderId}`;
    setConfirmingKey(key);
    setActionWarning('');
    try {
      const res = await fetch(`/api/shop/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_idcard_printed' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionWarning(data.error || 'Could not confirm ID card print status.');
        return;
      }
      setPendingConfirmIdCardOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
      await fetchOrders({ force: true, includeCompleted: completedExpanded });
    } finally {
      setConfirmingKey((cur) => (cur === key ? null : cur));
    }
  }

  function dismissIdCardConfirmation(orderId: string) {
    setPendingConfirmIdCardOrderIds((prev) => {
      const next = new Set(prev);
      next.delete(orderId);
      return next;
    });
  }

  async function handleDropReorder(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    const list = [...activeOrders];
    const fromIdx = list.findIndex((o) => o.id === draggedId);
    const toIdx = list.findIndex((o) => o.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setActiveOrders(list);
    setDraggedId(null);

    await fetch('/api/shop/orders/reorder', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: list.map((o) => o.id) }),
    });
  }

  async function openSummaryModal() {
    summaryDialogRef.current?.showModal();
    const res = await fetch('/api/shop/summary', { cache: 'no-store' });
    if (res.ok) {
      setSummaryData(await res.json());
    }
  }

  async function openShopHub(initialTab: 'account' | 'settings' | 'poster' = 'account') {
    setHubTab(initialTab);
    setHubMsg('');
    setHubErr('');
    shopHubDialogRef.current?.showModal();
    try {
      const [meRes, qrRes] = await Promise.all([
        fetch('/api/shop/me', { cache: 'no-store' }),
        fetch('/api/shop/qr', { cache: 'no-store' }),
      ]);
      if (meRes.ok) {
        const d = await meRes.json();
        setShop((prev) => ({
          ...prev,
          name: d.name,
          cityArea: d.cityArea || '',
          logoPath: d.logoPath,
          isPaused: Boolean(d.isPaused),
        }));
        setShopDetails({
          ownerName: d.ownerName,
          phone: d.phone,
          email: d.email,
          maxOrderSizeMb: d.maxOrderSizeMb,
        });
        setSettingsForm((prev) => ({
          ...prev,
          name: d.name,
          cityArea: d.cityArea || '',
          posterText: d.posterText || prev.posterText,
          maxFileSizeMb: d.maxFileSizeMb || 50,
          paperSizes: d.paperSizes || ['A4', 'Passport Size'],
        }));
      }
      if (qrRes.ok) {
        setQrData(await qrRes.json());
      }
    } catch {
      // ignore
    }
  }

  async function saveHubSettings(e: React.FormEvent) {
    e.preventDefault();
    setHubMsg('');
    setHubErr('');
    setHubSaving(true);
    try {
      const res = await fetch('/api/shop/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: settingsForm.name,
          cityArea: settingsForm.cityArea,
          posterText: settingsForm.posterText,
          maxFileSizeMb: settingsForm.maxFileSizeMb,
          paperSizes: settingsForm.paperSizes,
          ...(settingsForm.newPassword
            ? {
                currentPassword: settingsForm.currentPassword,
                newPassword: settingsForm.newPassword,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHubErr(data.error || 'Failed to save settings');
        return;
      }
      setShop((prev) => ({ ...prev, name: settingsForm.name, cityArea: settingsForm.cityArea }));
      setSettingsForm((prev) => ({ ...prev, currentPassword: '', newPassword: '' }));
      setHubMsg('Settings saved!');
    } finally {
      setHubSaving(false);
    }
  }

  async function handleHubLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setHubMsg('');
    setHubErr('');
    const fd = new FormData();
    fd.append('logo', file);
    const res = await fetch('/api/shop/logo', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
      setShop((prev) => ({ ...prev, logoPath: data.logoPath }));
      setHubMsg('Shop logo updated!');
    } else {
      setHubErr(data.error || 'Logo upload failed');
    }
  }

  function toggleHubPaperSize(sz: string) {
    setSettingsForm((prev) => {
      const exists = prev.paperSizes.includes(sz);
      const next = exists ? prev.paperSizes.filter((x) => x !== sz) : [...prev.paperSizes, sz];
      next.sort((a, b) => {
        const order = ['A4', 'Passport Size'];
        const ia = order.indexOf(a);
        const ib = order.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return 0;
      });
      return { ...prev, paperSizes: next };
    });
  }

  function handleTestPrint() {
    const w = window.open('', '_blank', 'width=600,height=500');
    if (!w) {
      setHubErr('Popups are blocked! Please allow popups for this site in your browser address bar.');
      return;
    }
    try {
      w.opener = null;
    } catch {
      // ignore
    }
    const safeShopName = escapeHtml(shop.name);
    w.document.write(`
      <html><head><title>Printdock Test Print</title></head>
      <body style="font-family:sans-serif;padding:40px;text-align:center;">
        <h1>Printdock Test Print</h1>
        <p>Shop: <strong>${safeShopName}</strong></p>
        <p>Your printer &amp; browser print dialog are working properly!</p>
      </body></html>
    `);
    w.document.close();
    w.focus();
    setTimeout(() => {
      try {
        w.print();
      } catch {
        // ignore
      }
    }, 150);
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  const allOrders = [...activeOrders, ...completedOrders];
  const selectedOrder = allOrders.find((o) => o.id === selectedOrderId) || null;

  // Filter announcements to those still within their post-login durationMinutes window
  const visibleAnnouncements = announcements
    .map((ann) => {
      const key = `printdock_ann_${shop.id}_${ann.id}`;
      let firstSeenAt = nowTick;
      let dismissed = false;
      if (typeof window !== 'undefined') {
        try {
          const raw = sessionStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as { firstSeenAt: number; dismissed?: boolean };
            firstSeenAt = parsed.firstSeenAt;
            dismissed = Boolean(parsed.dismissed);
          } else {
            sessionStorage.setItem(key, JSON.stringify({ firstSeenAt: nowTick, dismissed: false }));
          }
        } catch {
          // ignore
        }
      }
      const expiresAtMs = firstSeenAt + (ann.durationMinutes || 5) * 60 * 1000;
      const remainingMin = Math.max(1, Math.ceil((expiresAtMs - nowTick) / 60000));
      return { ...ann, visible: !dismissed && nowTick < expiresAtMs, remainingMin };
    })
    .filter((a) => a.visible);

  function dismissAnnouncement(id: number) {
    try {
      const key = `printdock_ann_${shop.id}_${id}`;
      sessionStorage.setItem(key, JSON.stringify({ firstSeenAt: nowTick, dismissed: true }));
      setNowTick(Date.now());
    } catch {
      // ignore
    }
  }

  const shopInitials = shop.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const customerUrl = clientOrigin ? `${clientOrigin}/shop/${shop.slug}` : `/shop/${shop.slug}`;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Corner Toast Notification */}
      {toastOrder && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-2xl bg-blue-600 px-4 py-3 text-white shadow-2xl ring-1 ring-blue-400"
        >
          <Bell className="h-5 w-5 animate-bounce" />
          <div className="text-sm">
            <p className="font-bold">New Order #{toastOrder.orderNumber}</p>
            <p className="text-xs text-blue-100">
              {toastOrder.customerName || 'Walk-in Customer'} • {toastOrder.files.length} file(s)
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void openOrder(toastOrder);
              setToastOrder(null);
            }}
            className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-blue-700"
          >
            Open
          </button>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/dashboard">
              <PrintdockLogo size={32} adaptiveDark />
            </Link>
            <div className="hidden sm:block border-l border-slate-200 dark:border-slate-700 pl-3">
              <p className="text-sm font-bold leading-tight">{shop.name}</p>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    connected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'
                  }`}
                >
                  {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {connected ? 'Online • Connected' : 'Reconnecting...'}
                </span>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(customerUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 hover:text-blue-600"
                >
                  <Copy className="h-3 w-3" />
                  {copiedLink ? 'Copied URL!' : `/shop/${shop.slug}`}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={requestNotificationPermission}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 dark:bg-amber-900/40 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-200"
              >
                <Bell className="h-3.5 w-3.5" /> Enable Sound &amp; Alerts
              </button>
            )}

            <button
              type="button"
              onClick={togglePause}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                shop.isPaused
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
              }`}
            >
              {shop.isPaused ? (
                <>
                  <PlayCircle className="h-4 w-4" /> Resume Orders
                </>
              ) : (
                <>
                  <PauseCircle className="h-4 w-4" /> Pause Orders
                </>
              )}
            </button>

            <button
              type="button"
              onClick={openSummaryModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span className="hidden md:inline">Daily Summary</span>
            </button>

            <button
              type="button"
              onClick={() => openShopHub('poster')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <QrCode className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span className="hidden md:inline">QR Poster</span>
            </button>

            {/* Top-Right Shop Logo Button (Opens In-Dashboard Hub: Settings, Dark Mode, Logout) */}
            <button
              type="button"
              onClick={() => openShopHub('account')}
              title="Shop Account, Settings, Dark Mode & Logout"
              aria-label="Open shop account, settings and dark mode"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-1.5 pr-2.5 py-1 hover:border-blue-500 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
            >
              {shop.logoPath ? (
                <img
                  src={shop.logoPath}
                  alt={shop.name}
                  className="h-8 w-8 rounded-full object-cover bg-slate-100"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                  {shopInitials || <Store className="h-4 w-4" />}
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300" />
            </button>
          </div>
        </div>
      </header>

      {/* Timed Admin Announcements */}
      {visibleAnnouncements.length > 0 && (
        <div className="bg-blue-50 dark:bg-blue-950/70 border-b border-blue-200 dark:border-blue-900 px-4 py-2 no-print">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 text-xs text-blue-900 dark:text-blue-100">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="font-bold shrink-0">{visibleAnnouncements[0].title}:</span>
              <span className="truncate">{visibleAnnouncements[0].message}</span>
              <span className="rounded-full bg-blue-100 dark:bg-blue-900 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300 shrink-0">
                Hides in {visibleAnnouncements[0].remainingMin}m
              </span>
            </div>
            <button
              type="button"
              onClick={() => dismissAnnouncement(visibleAnnouncements[0].id)}
              aria-label="Dismiss announcement"
              className="rounded-md p-1 hover:bg-blue-100 dark:hover:bg-blue-900 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {actionWarning && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 no-print"
        >
          <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <span>{actionWarning}</span>
            <button
              type="button"
              onClick={() => setActionWarning('')}
              aria-label="Dismiss warning"
              className="rounded-md p-1 hover:bg-amber-100 dark:hover:bg-amber-900 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Split-Screen Workspace */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 gap-4 p-4">
        {/* LEFT PANE: Queue (Full width when no order selected, shrinks to 1/4 on left when popup open!) */}
        <section
          className={`flex flex-col gap-4 transition-all ${
            selectedOrder
              ? 'hidden lg:flex lg:w-1/4 shrink-0'
              : 'w-full'
          }`}
        >
          {/* Unread / Active Queue Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold">Live Print Queue</h1>
              <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-bold text-white">
                Unread: {unreadCount}
              </span>
              <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Active: {activeOrders.length}
              </span>
            </div>
            {!selectedOrder && (
              <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                Drag cards to reorder priority • Click any order to view &amp; print
              </p>
            )}
          </div>

          {/* Active Orders List */}
          {activeOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
              <Printer className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-3 text-base font-semibold">Queue is Empty</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Waiting for customers to scan your QR at <code>/shop/{shop.slug}</code>
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeOrders.map((order, idx) => {
                const isSelected = selectedOrderId === order.id;
                const hasPdf = order.files.some((f) => f.mimeType.includes('pdf'));
                const hasImg = order.files.some((f) => f.mimeType.startsWith('image/'));
                const hasOffice = order.files.some((f) => f.mimeType.includes('officedocument'));

                return (
                  <div
                    key={order.id}
                    draggable
                    onDragStart={() => setDraggedId(order.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDropReorder(order.id)}
                    onClick={() => openOrder(order)}
                    className={`group cursor-pointer rounded-2xl border p-3.5 shadow-sm transition ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50 ring-2 ring-blue-600/30'
                        : !order.isRead
                        ? 'border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 hover:border-blue-500'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400'
                    }`}
                  >
                    {selectedOrder ? (
                      /* Compact 1/4 Left Sidebar Card */
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {!order.isRead && (
                              <span className="h-2 w-2 rounded-full bg-blue-600 shrink-0" />
                            )}
                            <span className="font-bold text-sm text-blue-700 dark:text-blue-400">
                              #{order.orderNumber}
                            </span>
                            <span className="truncate text-sm font-semibold">
                              {order.customerName || 'Customer'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {order.files.length} file(s) • {formatAgo(order.createdAt)}
                          </p>
                        </div>
                        <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[10px] font-semibold">
                          #{idx + 1}
                        </span>
                      </div>
                    ) : (
                      /* Full Queue Card */
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            title="Drag to reorder"
                            className="mt-1 cursor-grab text-slate-400 hover:text-slate-600"
                          >
                            <GripVertical className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-blue-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
                                #{order.orderNumber}
                              </span>
                              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                ({formatAgo(order.createdAt)})
                              </span>
                              {!order.isRead && (
                                <span className="rounded-full bg-blue-100 dark:bg-blue-900 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                                  NEW
                                </span>
                              )}
                              {order.orderType === 'id_card' && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-900/50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  <CreditCard className="h-3 w-3" /> ID Card 2-in-1
                                </span>
                              )}
                            </div>

                            <p className="mt-1.5 text-base font-bold">
                              {order.customerName || 'Walk-in Customer'}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                              <span className="font-semibold">
                                {order.files.length} file{order.files.length > 1 ? 's' : ''}
                              </span>
                              <span>•</span>
                              <span>{formatBytes(order.totalBytes)}</span>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                {hasPdf && <FileText className="h-3.5 w-3.5 text-red-500" />}
                                {hasImg && <ImageIcon className="h-3.5 w-3.5 text-blue-500" />}
                                {hasOffice && (
                                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                                )}
                              </span>
                              {order.files.slice(0, 2).map((f) => (
                                <span
                                  key={f.id}
                                  className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px]"
                                >
                                  {f.printMode.toUpperCase()} ×{f.copies}
                                </span>
                              ))}
                              {order.files.length > 2 && (
                                <span className="text-[11px]">+{order.files.length - 2} more</span>
                              )}
                            </div>

                            {order.note && (
                              <p className="mt-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs text-amber-800 dark:text-amber-200">
                                Note: {order.note}
                              </p>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openOrder(order)}
                            className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
                          >
                            View &amp; Print
                          </button>
                          <button
                            type="button"
                            title="Mark whole order Done"
                            aria-label={`Mark Order #${order.orderNumber} Done`}
                            onClick={() => markOrderDone(order.id)}
                            className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-2 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Collapsible / Compressible Completed Tab Below */}
          <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                const next = !completedExpanded;
                setCompletedExpanded(next);
                if (next) {
                  if (completedOrders.length === 0 && completedCount > 0) {
                    setCompletedLoading(true);
                  }
                  void fetchOrders({ force: true, includeCompleted: true });
                }
              }}
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-sm font-bold">
                  Completed &amp; Rejected ({completedExpanded ? completedOrders.length : completedCount})
                </span>
              </div>
              {completedExpanded ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>

            {completedExpanded && (
              <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {completedLoading && completedOrders.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">Loading completed orders...</p>
                ) : completedOrders.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">No completed orders yet.</p>
                ) : (
                  completedOrders.map((order) => (
                    <div
                      key={order.id}
                      onClick={() => openOrder(order)}
                      className="cursor-pointer flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Keep thumbnails visible even after source files deleted */}
                        <div className="flex -space-x-2 shrink-0">
                          {order.files.slice(0, 3).map((f) =>
                            f.hasThumbnail ? (
                              <img
                                key={f.id}
                                src={`/api/files/${f.id}?mode=thumb`}
                                alt={f.originalName}
                                className="h-9 w-9 rounded-lg object-cover ring-2 ring-white dark:ring-slate-900"
                              />
                            ) : (
                              <div
                                key={f.id}
                                className="h-9 w-9 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
                              >
                                <FileText className="h-4 w-4 text-slate-500" />
                              </div>
                            )
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">
                            #{order.orderNumber} • {order.customerName || 'Customer'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {order.status.toUpperCase()} •{' '}
                            {order.filesDeleted ? 'Files cleared from storage' : 'Auto-clears on print'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          order.status === 'done'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE (3/4): Order Popup */}
        {selectedOrder && (
          <section className="w-full lg:w-3/4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg flex flex-col overflow-hidden">
            {/* Popup Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4 bg-slate-50/70 dark:bg-slate-900">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-blue-600 px-2.5 py-0.5 text-sm font-extrabold text-white">
                    Order #{selectedOrder.orderNumber}
                  </span>
                  <h2 className="text-lg font-bold">
                    {selectedOrder.customerName || 'Walk-in Customer'}
                  </h2>
                  <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold">
                    {selectedOrder.status.toUpperCase()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selectedOrder.files.length} file(s) • {formatBytes(selectedOrder.totalBytes)} •{' '}
                  {formatAgo(selectedOrder.createdAt)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!['done', 'rejected', 'cancelled'].includes(selectedOrder.status) && (
                  <>
                    <button
                      type="button"
                      onClick={() => markOrderDone(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Mark Order Done
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openRejectModal(selectedOrder.id, `Order #${selectedOrder.orderNumber}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100"
                    >
                      <XCircle className="h-4 w-4" /> Reject Order
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedOrderId(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <Maximize2 className="h-3.5 w-3.5" /> Full Dashboard
                </button>
              </div>
            </div>

            {/* Popup Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {selectedOrder.note && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3.5 text-sm text-amber-900 dark:text-amber-200 ring-1 ring-amber-200 dark:ring-amber-900">
                  <strong>Customer Note:</strong> {selectedOrder.note}
                </div>
              )}

              {selectedOrder.filesDeleted && (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                  Files were instantly deleted from server storage after printing to protect
                  privacy and keep disk space free. Thumbnails remain for reference.
                </div>
              )}

              {/* ID Card Merged Print Banner */}
              {selectedOrder.orderType === 'id_card' && (selectedOrder.hasMergedIdPdf || selectedOrder.isIdCardPreparing) && (
                <div className="rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 p-4 text-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-sm">
                          {selectedOrder.hasMergedIdPdf
                            ? `2-in-1 A4 ID Card Sheet Ready (${selectedOrder.idCardType?.toUpperCase()} • ${
                                selectedOrder.idCardLayout === 'side_by_side' ? 'Side-by-Side' : 'Stacked'
                              })`
                            : `Preparing 2-in-1 A4 ID Card Sheet (${selectedOrder.idCardType?.toUpperCase()})...`}
                        </p>
                        {!selectedOrder.filesDeleted && selectedOrder.status !== 'done' && (
                          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                            Not printed yet
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-blue-100">
                        {selectedOrder.idCardCopies} copy/copies •{' '}
                        {selectedOrder.idCardPrintMode.toUpperCase()} • Dashed cut guides included
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePrintMergedIdCard(selectedOrder)}
                      className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-blue-700 shadow hover:bg-blue-50"
                    >
                      <Printer className="h-4 w-4" /> Print 2-in-1 A4 Sheet
                    </button>
                  </div>

                  {pendingConfirmIdCardOrderIds.has(selectedOrder.id) &&
                    !selectedOrder.filesDeleted &&
                    selectedOrder.status !== 'done' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs">
                        <span className="font-medium text-blue-50">
                          Print view opened. Confirm once pages finish printing:
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={confirmingKey === `idcard:${selectedOrder.id}`}
                            onClick={() => confirmIdCardPrinted(selectedOrder.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-400 disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {confirmingKey === `idcard:${selectedOrder.id}`
                              ? 'Confirming...'
                              : 'Printed successfully'}
                          </button>
                          <button
                            type="button"
                            onClick={() => dismissIdCardConfirmation(selectedOrder.id)}
                            className="rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                          >
                            Not printed yet
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* Files Grid */}
              <div className="grid gap-4 sm:grid-cols-2">
                {selectedOrder.files.map((file) => {
                  const filesGone = file.isDeleted || selectedOrder.filesDeleted;
                  return (
                    <div
                      key={file.id}
                      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                        file.status === 'rejected'
                          ? 'border-red-200 dark:border-red-900 bg-red-50/40 dark:bg-red-950/20 opacity-75'
                          : file.status === 'printed'
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Clickable Thumbnail */}
                        <button
                          type="button"
                          disabled={filesGone}
                          onClick={() => {
                            setPreviewFile(file);
                            previewDialogRef.current?.showModal();
                          }}
                          title={filesGone ? 'File deleted' : 'Click to preview full size'}
                          className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center hover:ring-2 hover:ring-blue-500 disabled:cursor-default"
                        >
                          {file.hasThumbnail ? (
                            <img
                              src={`/api/files/${file.id}?mode=thumb`}
                              alt={file.originalName}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <FileText className="h-8 w-8 text-blue-600" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{file.originalName}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatBytes(file.sizeBytes)} •{' '}
                            <strong>
                              {file.pageCount} page{file.pageCount > 1 ? 's' : ''}
                            </strong>
                          </p>

                          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                            <span className="rounded-md bg-blue-100 dark:bg-blue-900/60 px-2 py-0.5 text-blue-800 dark:text-blue-200">
                              {file.printMode.toUpperCase()}
                            </span>
                            <span className="rounded-md bg-slate-200 dark:bg-slate-700 px-2 py-0.5">
                              {file.copies} {file.copies > 1 ? 'Copies' : 'Copy'}
                            </span>
                            <span className="rounded-md bg-slate-200 dark:bg-slate-700 px-2 py-0.5">
                              {file.paperSize}
                            </span>
                            {file.duplex && (
                              <span className="rounded-md bg-purple-100 dark:bg-purple-900/50 px-2 py-0.5 text-purple-800 dark:text-purple-200">
                                Both Sides
                              </span>
                            )}
                            {file.pageRange && (
                              <span className="rounded-md bg-amber-100 dark:bg-amber-900/50 px-2 py-0.5 text-amber-800 dark:text-amber-200">
                                Pages: {file.pageRange}
                              </span>
                            )}
                          </div>

                          {file.isConverting && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/60 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                              Preparing PDF preview...
                            </span>
                          )}
                          {file.status === 'pending' && !filesGone && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-slate-200/80 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              Not printed yet
                            </span>
                          )}
                          {file.status === 'printed' && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              <Check className="h-3 w-3" /> Printed
                            </span>
                          )}
                          {file.status === 'rejected' && (
                            <p className="mt-1.5 text-xs font-semibold text-red-600">
                              Rejected: {file.rejectReason}
                            </p>
                          )}
                        </div>
                      </div>

                      {pendingConfirmFileIds.has(file.id) &&
                        !filesGone &&
                        file.status === 'pending' && (
                          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                              Print tab opened
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={confirmingKey === `file:${file.id}`}
                                onClick={() => confirmFilePrinted(selectedOrder.id, file.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {confirmingKey === `file:${file.id}`
                                  ? 'Confirming...'
                                  : 'Printed successfully'}
                              </button>
                              <button
                                type="button"
                                onClick={() => dismissPrintConfirmation(file.id)}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                              >
                                Not printed yet
                              </button>
                            </div>
                          </div>
                        )}

                      {/* File Action Buttons */}
                      {!filesGone && file.status !== 'rejected' && (
                        <div className="flex items-center gap-2 border-t border-slate-200 dark:border-slate-700/70 pt-3">
                          <button
                            type="button"
                            onClick={() => handlePrintFile(selectedOrder.id, file)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2 px-3 text-xs font-bold text-white hover:bg-blue-700"
                          >
                            <Printer className="h-4 w-4" /> Print
                          </button>
                          <a
                            href={`/api/files/${file.id}?mode=download`}
                            title="Download original file for editing"
                            className="inline-flex min-w-[50px] items-center justify-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            title="Reject / Skip this file"
                            aria-label={`Reject ${file.originalName}`}
                            onClick={() =>
                              openRejectModal(selectedOrder.id, file.originalName, file.id)
                            }
                            className="inline-flex items-center justify-center rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-800 p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Native <dialog> 1: Full-Size File Preview Modal */}
      <dialog
        ref={previewDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="preview-title"
        className="w-[95vw] max-w-4xl rounded-3xl bg-white dark:bg-slate-900 p-0 text-slate-900 dark:text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <h1 id="preview-title" className="truncate text-base font-bold">
            {previewFile?.originalName || 'File Preview'}
          </h1>
          <div className="flex items-center gap-2">
            {previewFile && selectedOrder && (
              <>
                <button
                  type="button"
                  onClick={() => handlePrintFile(selectedOrder.id, previewFile)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                {pendingConfirmFileIds.has(previewFile.id) && previewFile.status === 'pending' && (
                  <button
                    type="button"
                    disabled={confirmingKey === `file:${previewFile.id}`}
                    onClick={() => confirmFilePrinted(selectedOrder.id, previewFile.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {confirmingKey === `file:${previewFile.id}`
                      ? 'Confirming...'
                      : 'Printed successfully'}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => previewDialogRef.current?.close()}
              className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-[60vh] max-h-[78vh] overflow-auto">
          {previewFile && (
            previewFile.mimeType.startsWith('image/') ? (
              <img
                src={`/api/files/${previewFile.id}?mode=preview`}
                alt={previewFile.originalName}
                className="max-h-[72vh] rounded-lg object-contain"
              />
            ) : (
              <iframe
                src={`/api/files/${previewFile.id}?mode=print`}
                title={previewFile.originalName}
                className="h-[72vh] w-full rounded-xl bg-white"
              />
            )
          )}
        </div>
      </dialog>

      {/* Native <dialog> 2: Reject Order / File Modal */}
      <dialog
        ref={rejectDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="reject-title"
        className="w-[92vw] max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 text-slate-900 dark:text-slate-100 shadow-2xl"
      >
        <form onSubmit={confirmReject} className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 id="reject-title" className="text-lg font-bold">
              Reject {rejectTarget?.label}
            </h1>
            <button
              type="button"
              onClick={() => rejectDialogRef.current?.close()}
              className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              Preset Reason
            </label>
            <select
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
            >
              {PRESET_REJECT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5">
              Or Custom Reason (Optional)
            </label>
            <input
              type="text"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Write custom note for customer..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => rejectDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              Confirm Reject
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog> 3: Daily Summary Modal */}
      <dialog
        ref={summaryDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="summary-title"
        className="w-[94vw] max-w-2xl rounded-3xl bg-white dark:bg-slate-900 p-6 text-slate-900 dark:text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h1 id="summary-title" className="text-lg font-bold flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-blue-600" /> Daily Summary (Resets 12:00 AM IST)
          </h1>
          <button
            type="button"
            onClick={() => summaryDialogRef.current?.close()}
            className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!summaryData ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading summary...</p>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/40 p-3.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">Today Orders</p>
                <p className="text-2xl font-extrabold text-blue-700 dark:text-blue-400">
                  {summaryData.today.totalOrders}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  ✓ {summaryData.today.completedOrders} • ✕ {summaryData.today.rejectedOrders} • ⏳{' '}
                  {summaryData.today.pendingOrders}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 p-3.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">B&amp;W Pages</p>
                <p className="text-2xl font-extrabold">{summaryData.today.bwPages}</p>
              </div>
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 p-3.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">Color Pages</p>
                <p className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-400">
                  {summaryData.today.colorPages}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-3.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">Busiest Hour</p>
                <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                  {summaryData.today.busiestHour}
                </p>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                7-Day History
              </h2>
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800">
                    <tr>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Orders</th>
                      <th className="p-2.5">Done / Rej</th>
                      <th className="p-2.5">B&amp;W / Color</th>
                      <th className="p-2.5">Busiest Hour</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {summaryData.history.map((row) => (
                      <tr key={row.dateIst}>
                        <td className="p-2.5 font-semibold">{row.dateIst}</td>
                        <td className="p-2.5">{row.totalOrders}</td>
                        <td className="p-2.5">
                          {row.completedOrders} / {row.rejectedOrders}
                        </td>
                        <td className="p-2.5">
                          {row.bwPages} / {row.colorPages}
                        </td>
                        <td className="p-2.5">{row.busiestHour}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* Native <dialog> 4: In-Dashboard Shop Account, Dark Mode, Settings & QR Poster Window */}
      <dialog
        ref={shopHubDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        aria-labelledby="hub-title"
        className="w-[95vw] max-w-4xl rounded-3xl bg-white dark:bg-slate-900 p-0 text-slate-900 dark:text-slate-100 shadow-2xl"
      >
        {/* Top Profile Header */}
        <div className="no-print flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {shop.logoPath ? (
              <img
                src={shop.logoPath}
                alt={shop.name}
                className="h-12 w-12 rounded-2xl object-cover ring-1 ring-slate-200 dark:ring-slate-700"
              />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-sm font-bold text-white shrink-0">
                {shopInitials || <Store className="h-5 w-5" />}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 id="hub-title" className="truncate text-lg font-bold">
                  {shop.name}
                </h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    shop.isPaused
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  }`}
                >
                  {shop.isPaused ? 'Queue Paused' : 'Live & Accepting'}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                /shop/{shop.slug} {shop.cityArea ? `• ${shop.cityArea}` : ''}
                {shopDetails?.ownerName ? ` • Owner: ${shopDetails.ownerName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => shopHubDialogRef.current?.close()}
            className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close shop menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Simple Tabs inside Window */}
        <div className="no-print grid grid-cols-3 gap-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 px-6 py-2">
          {[
            { id: 'account', label: 'Account & Controls', icon: Store },
            { id: 'settings', label: 'Shop Settings', icon: Settings },
            { id: 'poster', label: 'QR Poster', icon: QrCode },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setHubTab(t.id as typeof hubTab)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold transition ${
                hubTab === t.id
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="p-6 sm:p-7 max-h-[82vh] overflow-y-auto space-y-5">
          {hubMsg && (
            <div className="no-print rounded-xl bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {hubMsg}
            </div>
          )}
          {hubErr && (
            <div className="no-print rounded-xl bg-red-50 dark:bg-red-950/50 p-3 text-xs font-semibold text-red-700 dark:text-red-300">
              {hubErr}
            </div>
          )}

          {hubTab === 'account' && (
            <div className="space-y-5">
              {/* Account Snapshot + Queue Pause Toggle */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Shop Account &amp; Queue Status
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    {shopDetails?.email ? `${shopDetails.email}` : 'Loading account...'}
                    {shopDetails?.phone
                      ? ` • ${
                          shopDetails.phone.trim().startsWith('+')
                            ? shopDetails.phone.trim()
                            : `+91 ${shopDetails.phone.trim()}`
                        }`
                      : ''}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Limits: <strong>{settingsForm.maxFileSizeMb} MB/file</strong> •{' '}
                    <strong>{shopDetails?.maxOrderSizeMb || 1024} MB/order</strong> • Active queue:{' '}
                    <strong>{activeOrders.length}</strong> • Completed: <strong>{completedCount}</strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={togglePause}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                    shop.isPaused
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-amber-500 text-white hover:bg-amber-600'
                  }`}
                >
                  {shop.isPaused ? (
                    <>
                      <PlayCircle className="h-4 w-4" /> Resume Accepting Orders
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-4 w-4" /> Pause Orders Temporarily
                    </>
                  )}
                </button>
              </div>

              {/* Theme + Alerts / Sound Controls */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <p className="text-sm font-bold">Theme / Dark Mode</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Follow your computer or switch manually between Light &amp; Dark.
                  </p>
                  <DarkModeToggle variant="segmented" />
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-bold">Sound &amp; Desktop Alerts</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Test your counter speaker ding &amp; browser alerts for new incoming files.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playDingSound();
                        setHubMsg('Played order alert sound!');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-blue-600" /> Test Ding Sound
                    </button>
                    <button
                      type="button"
                      onClick={requestNotificationPermission}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <Bell className="h-3.5 w-3.5 text-amber-500" />{' '}
                      {notifPerm === 'granted' ? 'Alerts Enabled' : 'Enable Desktop Alerts'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Quick Shop Actions */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setHubTab('settings')}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-blue-500 transition"
                >
                  <Settings className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">Edit Shop Settings</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Logo, paper sizes, password
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    shopHubDialogRef.current?.close();
                    void openSummaryModal();
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-blue-500 transition"
                >
                  <BarChart3 className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">Daily Summary</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Orders, B&amp;W vs Color pages
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHubTab('poster')}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-blue-500 transition"
                >
                  <QrCode className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">Counter QR Poster</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Print A4 or download PNG
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleTestPrint}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-blue-500 transition"
                >
                  <Printer className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">Test Printer</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Check print popup &amp; printer
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void fetchOrders({ force: true, includeCompleted: completedExpanded });
                    setHubMsg('Queue synced with server!');
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-blue-500 transition"
                >
                  <RefreshCw className="h-5 w-5 text-slate-600 dark:text-slate-300 shrink-0" />
                  <div>
                    <p className="text-sm font-bold">Sync Queue Now</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Force refresh incoming jobs
                    </p>
                  </div>
                </button>
              </div>

              {/* Customer Link */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Customer Upload Link
                  </p>
                  <p className="truncate font-mono text-xs font-bold">{customerUrl}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(customerUrl);
                      setHubCopied(true);
                      setTimeout(() => setHubCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <Copy className="h-3.5 w-3.5" /> {hubCopied ? 'Copied!' : 'Copy Link'}
                  </button>
                  <a
                    href={`/shop/${shop.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              {/* Logout Button */}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700 transition"
              >
                <LogOut className="h-4 w-4" /> Log Out of Shopkeeper Account
              </button>
            </div>
          )}

          {hubTab === 'settings' && (
            <form onSubmit={saveHubSettings} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                  {shop.logoPath ? (
                    <img src={shop.logoPath} alt={shop.name} className="h-full w-full object-cover" />
                  ) : (
                    <Store className="h-6 w-6 text-slate-400" />
                  )}
                </div>
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4" /> Upload Shop Logo
                  <input type="file" accept="image/*" className="hidden" onChange={handleHubLogoUpload} />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Shop Name</label>
                  <input
                    required
                    value={settingsForm.name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">City / Area</label>
                  <input
                    value={settingsForm.cityArea}
                    onChange={(e) => setSettingsForm({ ...settingsForm, cityArea: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">QR Poster Tagline</label>
                  <input
                    value={settingsForm.posterText}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, posterText: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max File (MB)</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={settingsForm.maxFileSizeMb}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        maxFileSizeMb: Number(e.target.value) || 50,
                      })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold">
                    Paper Sizes (A4 &amp; Passport Size shown first)
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          paperSizes: ['A4', 'Passport Size'],
                        }))
                      }
                      className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                    >
                      A4 + Passport
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          paperSizes: [...PAPER_SIZE_PRESETS],
                        }))
                      }
                      className="text-slate-500 dark:text-slate-400 font-semibold hover:underline"
                    >
                      Select All
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PAPER_SIZE_PRESETS.map((sz) => {
                    const active = settingsForm.paperSizes.includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => toggleHubPaperSize(sz)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <p className="text-xs font-bold mb-2">Change Password (Optional)</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="password"
                    placeholder="Current password"
                    value={settingsForm.currentPassword}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, currentPassword: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                  <input
                    type="password"
                    placeholder="New password (min 6 chars)"
                    value={settingsForm.newPassword}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, newPassword: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={hubSaving}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" /> {hubSaving ? 'Saving...' : 'Save Settings'}
              </button>
            </form>
          )}

          {hubTab === 'poster' && (
            <div className="space-y-4">
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plain Black &amp; White QR code for reliable camera scanning
                </p>
                <div className="flex items-center gap-2">
                  {qrData && (
                    <a
                      href={qrData.qrDataUrl}
                      download={`${shop.slug}-qr.png`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" /> Download QR PNG
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                    if (!qrData) return;
                    const w = window.open('', '_blank', 'width=800,height=900');
                    if (!w) {
                      setHubErr('Popups are blocked! Allow popups to print the A4 poster.');
                      return;
                    }
                    try {
                      w.opener = null;
                    } catch {
                      // ignore
                    }
                    const safeName = escapeHtml(shop.name);
                    const safeArea = escapeHtml(shop.cityArea);
                    const safePosterText = escapeHtml(settingsForm.posterText);
                    const safeShopUrl = escapeHtml(qrData.shopUrl);
                    const safeQrSrc = qrData.qrDataUrl.startsWith('data:image/')
                      ? escapeHtml(qrData.qrDataUrl)
                      : '';
                    w.document.write(`
                      <html><head><title>Printdock QR Poster — ${safeName}</title></head>
                      <body style="font-family:system-ui,sans-serif;padding:36px;text-align:center;color:#0f172a;">
                        <div style="max-width:560px;margin:0 auto;border:4px solid #0f172a;border-radius:24px;padding:36px;">
                          <p style="font-size:12px;font-weight:800;letter-spacing:2px;color:#1d4ed8;margin:0;">PRINTDOCK INSTANT PRINT QUEUE</p>
                          <h1 style="font-size:32px;font-weight:900;margin:8px 0 4px;">${safeName}</h1>
                          ${safeArea ? `<p style="font-size:14px;color:#475569;margin:0 0 20px;">${safeArea}</p>` : ''}
                          <img src="${safeQrSrc}" alt="Shop QR" style="width:280px;height:280px;border:2px solid #0f172a;padding:8px;background:#fff;margin:16px auto;display:block;" />
                          <p style="font-size:18px;font-weight:700;margin:16px 0;">${safePosterText}</p>
                          <div style="background:#f1f5f9;border-radius:16px;padding:16px;text-align:left;font-size:14px;line-height:1.6;">
                            <strong>How to Print:</strong><br/>
                            1. Open your phone camera &amp; scan the QR code above.<br/>
                            2. Select your PDF, Photo, Word/Excel file, or 2-in-1 ID Card.<br/>
                            3. Tap Send — files are deleted instantly, zero data saved!
                          </div>
                          <p style="margin-top:16px;font-size:12px;font-family:monospace;color:#64748b;">${safeShopUrl}</p>
                        </div>
                      </body></html>
                    `);
                    w.document.close();
                    w.focus();
                    setTimeout(() => {
                      try {
                        w.print();
                      } catch {
                        // ignore
                      }
                    }, 150);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Printer className="h-4 w-4" /> Print A4 Poster
                </button>
                </div>
              </div>

              <div className="print-only-poster mx-auto max-w-md rounded-2xl border-2 border-slate-900 bg-white p-6 text-center text-slate-900">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-blue-700">
                  PRINTDOCK INSTANT PRINT QUEUE
                </p>
                <h3 className="mt-1 text-2xl font-black">{shop.name}</h3>
                {shop.cityArea && <p className="text-xs text-slate-600">{shop.cityArea}</p>}
                <div className="my-4 flex justify-center">
                  {qrData ? (
                    <img
                      src={qrData.qrDataUrl}
                      alt="Shop QR Code"
                      className="h-56 w-56 border border-slate-900 p-1.5 bg-white"
                    />
                  ) : (
                    <div className="h-56 w-56 bg-slate-100 flex items-center justify-center text-xs">
                      Loading QR...
                    </div>
                  )}
                </div>
                <p className="text-sm font-bold">{settingsForm.posterText}</p>
                <p className="mt-2 text-[11px] font-mono text-slate-500">
                  {qrData?.shopUrl || customerUrl}
                </p>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
