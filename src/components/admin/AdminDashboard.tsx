'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  BarChart2,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { formatAgo, formatBytes } from '@/lib/time';

interface ShopRow {
  id: number;
  name: string;
  cityArea: string;
  address?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  slug: string | null;
  ownerName: string;
  phone: string;
  email: string;
  estDailyOrders: string;
  status: string;
  isPaused: boolean;
  createdAt: string;
  totalOrders: number;
  completedOrders: number;
  rejectedOrders: number;
  totalPages: number;
  totalFiles: number;
  totalBytes: number;
  views: number;
  uploads: number;
}

interface ChartPoint {
  dateIst: string;
  orders: number;
  pages: number;
  views: number;
  uploads: number;
}

interface OverviewPayload {
  stats: {
    totalShops: number;
    activeShops: number;
    pendingShops: number;
    todayOrders: number;
    activeFilesOnDisk: number;
    activeDiskBytes: number;
    overallBytesProcessed: number;
    overallViews: number;
  };
  shops: ShopRow[];
  chartData: ChartPoint[];
  announcements: Array<{
    id: number;
    title: string;
    message: string;
    targetShopId: number | null;
    durationMinutes: number;
    startsAt: string;
    expiresAt: string | null;
    isActive: boolean;
    createdAt: string;
  }>;
  logs: Array<{ id: number; action: string; targetShopId: number | null; details: string; createdAt: string }>;
  settings: {
    defaultMaxFileMb: number;
    defaultMaxOrderMb: number;
    adminPhone: string;
    adminEmail: string;
  } | null;
}

interface InspectPayload {
  shop: {
    id: number;
    name: string;
    slug: string | null;
    ownerName: string;
    email: string;
    phone: string;
    status: string;
    createdAt: string;
  };
  orders: Array<{
    id: string;
    orderNumber: number;
    customerName: string | null;
    note: string | null;
    orderType: string;
    status: string;
    rejectReason: string | null;
    totalBytes: number;
    totalPages: number;
    filesDeleted: boolean;
    createdAt: string;
    files: Array<{
      id: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      pageCount: number;
      copies: number;
      printMode: string;
      status: string;
      isDeleted: boolean;
    }>;
  }>;
  history: Array<{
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
  }>;
}

export function AdminDashboard({
  secretPath,
  initiallyAuthenticated,
  initialAdminUser = '',
}: {
  secretPath: string;
  initiallyAuthenticated: boolean;
  initialAdminUser?: string;
}) {
  const [authed, setAuthed] = useState(initiallyAuthenticated);
  const [adminUser, setAdminUser] = useState(initialAdminUser);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<'shops' | 'charts' | 'announcements' | 'settings' | 'logs'>('shops');
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [feedback, setFeedback] = useState('');

  // Create shop form
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const inspectDialogRef = useRef<HTMLDialogElement>(null);
  const approveDialogRef = useRef<HTMLDialogElement>(null);

  const [newShop, setNewShop] = useState({
    name: '',
    cityArea: '',
    slug: '',
    ownerName: '',
    phone: '',
    email: '',
    password: '',
  });
  const [approveShop, setApproveShop] = useState<ShopRow | null>(null);
  const [approveSlug, setApproveSlug] = useState('');
  const [inspectData, setInspectData] = useState<InspectPayload | null>(null);

  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMsg, setAnnouncementMsg] = useState('');
  const [announcementTargetShopId, setAnnouncementTargetShopId] = useState<string>('all');
  const [announcementDurationMin, setAnnouncementDurationMin] = useState(5);
  const [announcementStartsAt, setAnnouncementStartsAt] = useState('');
  const [announcementExpiresAt, setAnnouncementExpiresAt] = useState('');

  const [globalSettings, setGlobalSettings] = useState({
    defaultMaxFileMb: 50,
    defaultMaxOrderMb: 1024,
    adminPhone: '+91 98765 43210',
    adminEmail: 'support@printdock.tech',
  });

  const loadOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    if (res.status === 401) {
      setAuthed(false);
      return;
    }
    if (res.ok) {
      const payload: OverviewPayload = await res.json();
      setData(payload);
      if (payload.settings) {
        setGlobalSettings(payload.settings);
      }
    }
  }, []);

  useEffect(() => {
    if (!authed) return;
    const t = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [authed, loadOverview]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, secretPath }),
      });
      const d = await res.json();
      if (!res.ok) {
        setLoginError(d.error || 'Invalid credentials');
        return;
      }
      setAdminUser(d.username || username);
      setAuthed(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthed(false);
  }

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    setFeedback('');
    const res = await fetch('/api/admin/shops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newShop),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback(d.error || 'Could not create shop');
      return;
    }
    createDialogRef.current?.close();
    setNewShop({ name: '', cityArea: '', slug: '', ownerName: '', phone: '', email: '', password: '' });
    setFeedback(`Created shop /shop/${d.shop.slug}`);
    void loadOverview();
  }

  async function handleApproveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!approveShop) return;
    const res = await fetch(`/api/admin/shops/${approveShop.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', slug: approveSlug }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback(d.error || 'Approval failed');
      return;
    }
    approveDialogRef.current?.close();
    setFeedback(`Approved ${approveShop.name} (/shop/${approveSlug})`);
    void loadOverview();
  }

  async function handleShopAction(
    shop: ShopRow,
    action: 'disable' | 'enable' | 'reset_password' | 'delete'
  ) {
    setFeedback('');
    if (action === 'delete') {
      if (!window.confirm(`Permanently delete ${shop.name}?`)) return;
      await fetch(`/api/admin/shops/${shop.id}`, { method: 'DELETE' });
      setFeedback(`Deleted ${shop.name}`);
      void loadOverview();
      return;
    }

    let newPassword: string | undefined;
    if (action === 'reset_password') {
      const entered = window.prompt(`Enter new password for ${shop.name} (min 6 chars):`);
      if (!entered || entered.length < 6) return;
      newPassword = entered;
    }

    const res = await fetch(`/api/admin/shops/${shop.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, newPassword }),
    });
    if (res.ok) {
      setFeedback(`Action "${action}" applied to ${shop.name}`);
      void loadOverview();
    }
  }

  async function openInspectShop(shopId: number) {
    setInspectData(null);
    inspectDialogRef.current?.showModal();
    const res = await fetch(`/api/admin/shops/${shopId}`, { cache: 'no-store' });
    if (res.ok) {
      setInspectData(await res.json());
    }
  }

  async function handlePostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setFeedback('');
    const res = await fetch('/api/admin/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: announcementTitle,
        message: announcementMsg,
        targetShopId: announcementTargetShopId === 'all' ? null : Number(announcementTargetShopId),
        durationMinutes: Math.max(1, Number(announcementDurationMin) || 5),
        startsAt: announcementStartsAt ? new Date(announcementStartsAt).toISOString() : null,
        expiresAt: announcementExpiresAt ? new Date(announcementExpiresAt).toISOString() : null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback(d.error || 'Could not publish announcement');
      return;
    }
    setAnnouncementTitle('');
    setAnnouncementMsg('');
    setAnnouncementTargetShopId('all');
    setAnnouncementDurationMin(5);
    setAnnouncementStartsAt('');
    setAnnouncementExpiresAt('');
    void loadOverview();
  }

  async function toggleAnnouncement(id: number, isActive: boolean) {
    await fetch('/api/admin/announcements', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, isActive: !isActive }),
    });
    void loadOverview();
  }

  async function deleteAnnouncement(id: number) {
    if (!window.confirm('Delete this announcement permanently?')) return;
    const res = await fetch(`/api/admin/announcements?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setFeedback('Announcement deleted.');
      void loadOverview();
    }
  }

  async function saveGlobalSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(globalSettings),
    });
    if (res.ok) {
      setFeedback('Global defaults saved!');
      void loadOverview();
    }
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-3xl bg-slate-900 p-7 ring-1 ring-slate-800 shadow-2xl space-y-5">
          <div className="text-center">
            <Shield className="mx-auto h-10 w-10 text-blue-500" />
            <h1 className="mt-3 text-xl font-bold">Printdock Admin Vault</h1>
            <p className="text-xs text-slate-400">Restricted control panel</p>
          </div>
          {loginError && (
            <div className="rounded-xl bg-red-950/60 p-3 text-xs text-red-300 ring-1 ring-red-800">
              {loginError}
            </div>
          )}
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Username</label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 px-3 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 font-bold text-sm hover:bg-blue-700"
            >
              {loading ? 'Unlocking...' : 'Unlock Admin Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const maxChartOrders = Math.max(1, ...(data?.chartData.map((d) => d.orders) || [1]));
  const maxChartViews = Math.max(1, ...(data?.chartData.map((d) => d.views) || [1]));

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-14">
      <header className="border-b border-slate-200 bg-white px-4 py-3.5 sticky top-0 z-30">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PrintdockLogo size={32} />
            <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white">
              ADMIN{adminUser ? ` • ${adminUser}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadOverview()}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={() => createDialogRef.current?.showModal()}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 inline-flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" /> New Shop
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:text-red-600"
              aria-label="Admin logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 space-y-6">
        {feedback && (
          <div className="rounded-xl bg-blue-50 p-3 text-sm font-semibold text-blue-900 ring-1 ring-blue-200 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Top Stats */}
        {data && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Total Shops</p>
              <p className="mt-1 text-2xl font-extrabold">{data.stats.totalShops}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {data.stats.activeShops} active • {data.stats.pendingShops} pending approval
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Orders Today</p>
              <p className="mt-1 text-2xl font-extrabold text-blue-600">{data.stats.todayOrders}</p>
              <p className="text-[11px] text-slate-500 mt-1">Across all active shops</p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Live Files on Disk</p>
              <p className="mt-1 text-2xl font-extrabold">{data.stats.activeFilesOnDisk}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Using {formatBytes(data.stats.activeDiskBytes)} right now
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <p className="text-xs text-slate-500">Overall Traffic &amp; Data</p>
              <p className="mt-1 text-2xl font-extrabold">{data.stats.overallViews} views</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {formatBytes(data.stats.overallBytesProcessed)} total processed
              </p>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'shops', label: 'Shopkeepers', icon: Store },
            { id: 'charts', label: 'Traffic & Charts', icon: BarChart2 },
            { id: 'announcements', label: 'Announcements', icon: Megaphone },
            { id: 'settings', label: 'Global Defaults', icon: Settings },
            { id: 'logs', label: 'Activity Log', icon: Activity },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: SHOPKEEPERS */}
        {tab === 'shops' && data && (
          <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="p-3.5">Shop &amp; Owner</th>
                  <th className="p-3.5">Status / URL</th>
                  <th className="p-3.5">Orders / Pages</th>
                  <th className="p-3.5">Files / Storage</th>
                  <th className="p-3.5">Traffic (Views/Uploads)</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.shops.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5">
                      <p className="font-bold text-sm text-slate-900">{s.name}</p>
                      <p className="text-slate-500">
                        {s.ownerName} • {s.phone}
                      </p>
                      <p className="text-[11px] text-slate-400">{s.email}</p>
                      {(s.address || s.cityArea) && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {[s.address, s.area, s.city, s.state, s.pincode].filter(Boolean).join(', ') ||
                            s.cityArea}
                        </p>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          s.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : s.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {s.status}
                      </span>
                      {s.slug && (
                        <Link
                          href={`/shop/${s.slug}`}
                          target="_blank"
                          className="mt-1 flex items-center gap-1 text-blue-600 hover:underline font-mono text-[11px]"
                        >
                          /shop/{s.slug} <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </td>
                    <td className="p-3.5">
                      <p className="font-bold">{s.totalOrders} orders</p>
                      <p className="text-slate-500">{s.totalPages} pages printed</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-bold">{s.totalFiles} files</p>
                      <p className="text-slate-500">{formatBytes(s.totalBytes)}</p>
                    </td>
                    <td className="p-3.5">
                      <p>{s.views} page views</p>
                      <p className="text-slate-500">{s.uploads} uploads</p>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {s.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => {
                              setApproveShop(s);
                              setApproveSlug(
                                s.name
                                  .toLowerCase()
                                  .replace(/[^a-z0-9]+/g, '-')
                                  .replace(/(^-|-$)/g, '')
                              );
                              approveDialogRef.current?.showModal();
                            }}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            Approve &amp; Set URL
                          </button>
                        )}
                        {s.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => handleShopAction(s, 'disable')}
                            className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-200"
                          >
                            Disable
                          </button>
                        )}
                        {s.status === 'DISABLED' && (
                          <button
                            type="button"
                            onClick={() => handleShopAction(s, 'enable')}
                            className="rounded-lg bg-emerald-100 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200"
                          >
                            Enable
                          </button>
                        )}
                        <button
                          type="button"
                          title="Inspect queue, files & full history"
                          onClick={() => openInspectShop(s.id)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1"
                        >
                          <Eye className="h-3.5 w-3.5 text-blue-600" /> Inspect
                        </button>
                        <button
                          type="button"
                          title="Reset shopkeeper password"
                          onClick={() => handleShopAction(s, 'reset_password')}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-slate-100"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-slate-600" />
                        </button>
                        <button
                          type="button"
                          title="Delete shop"
                          onClick={() => handleShopAction(s, 'delete')}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: CHARTS & GRAPHS */}
        {tab === 'charts' && data && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                14-Day Orders &amp; Pages Trend
              </h2>
              <div className="flex items-end gap-2 h-48 pt-4">
                {data.chartData.map((pt) => (
                  <div key={pt.dateIst} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[10px] font-bold text-blue-700">{pt.orders}</span>
                    <div
                      className="w-full rounded-t-md bg-blue-600 min-h-[4px]"
                      style={{ height: `${Math.max(4, (pt.orders / maxChartOrders) * 100)}%` }}
                      title={`${pt.dateIst}: ${pt.orders} orders, ${pt.pages} pages`}
                    />
                    <span className="text-[9px] text-slate-400 rotate-45 origin-left mt-1">
                      {pt.dateIst.slice(5)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-sm font-bold text-slate-900 mb-4">
                14-Day Shop Page Views (Traffic)
              </h2>
              <div className="flex items-end gap-2 h-48 pt-4">
                {data.chartData.map((pt) => (
                  <div key={pt.dateIst} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[10px] font-bold text-emerald-700">{pt.views}</span>
                    <div
                      className="w-full rounded-t-md bg-emerald-500 min-h-[4px]"
                      style={{ height: `${Math.max(4, (pt.views / maxChartViews) * 100)}%` }}
                      title={`${pt.dateIst}: ${pt.views} views, ${pt.uploads} uploads`}
                    />
                    <span className="text-[9px] text-slate-400 rotate-45 origin-left mt-1">
                      {pt.dateIst.slice(5)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ANNOUNCEMENTS */}
        {tab === 'announcements' && data && (
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handlePostAnnouncement}
              className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4"
            >
              <h2 className="font-bold text-base">Create &amp; Schedule Announcement</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Target Shopkeeper
                </label>
                <select
                  value={announcementTargetShopId}
                  onChange={(e) => setAnnouncementTargetShopId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="all">All Shops (Broadcast)</option>
                  {data.shops.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name} ({s.ownerName})
                    </option>
                  ))}
                </select>
              </div>
              <input
                required
                placeholder="Title (e.g. Scheduled Maintenance Tonight)"
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
              <textarea
                required
                rows={3}
                placeholder="Message shown to shopkeeper(s)..."
                value={announcementMsg}
                onChange={(e) => setAnnouncementMsg(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Visible After Login (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={announcementDurationMin}
                    onChange={(e) => setAnnouncementDurationMin(Number(e.target.value) || 5)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Start Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={announcementStartsAt}
                    onChange={(e) => setAnnouncementStartsAt(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    End Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={announcementExpiresAt}
                    onChange={(e) => setAnnouncementExpiresAt(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 px-2.5 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
              >
                Publish Announcement
              </button>
            </form>

            <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-3">
              <h2 className="font-bold text-base">Recent Announcements ({data.announcements.length})</h2>
              {data.announcements.length === 0 ? (
                <p className="text-xs text-slate-500">No announcements created yet.</p>
              ) : (
                data.announcements.map((a) => {
                  const targetShop = a.targetShopId
                    ? data.shops.find((s) => s.id === a.targetShopId)?.name || `Shop #${a.targetShopId}`
                    : 'All Shops';
                  return (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-200 p-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-bold text-sm">{a.title}</p>
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                            {targetShop}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {a.durationMinutes}m after login
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{a.message}</p>
                        {(a.startsAt || a.expiresAt) && (
                          <p className="text-[10px] text-slate-400 mt-1">
                            Active from {new Date(a.startsAt).toLocaleString()}
                            {a.expiresAt ? ` until ${new Date(a.expiresAt).toLocaleString()}` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleAnnouncement(a.id, a.isActive)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            a.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {a.isActive ? 'Active' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          title="Delete announcement"
                          aria-label={`Delete ${a.title}`}
                          onClick={() => deleteAnnouncement(a.id)}
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 4: GLOBAL DEFAULTS */}
        {tab === 'settings' && (
          <form
            onSubmit={saveGlobalSettings}
            className="max-w-xl rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 space-y-4"
          >
            <h2 className="font-bold text-base">Global Limits &amp; Admin Support Info</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Default Max File Size (MB)
                </label>
                <input
                  type="number"
                  value={globalSettings.defaultMaxFileMb}
                  onChange={(e) =>
                    setGlobalSettings({ ...globalSettings, defaultMaxFileMb: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Default Max Order Size (MB)
                </label>
                <input
                  type="number"
                  value={globalSettings.defaultMaxOrderMb}
                  onChange={(e) =>
                    setGlobalSettings({ ...globalSettings, defaultMaxOrderMb: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Admin Phone (shown to disabled shops)
                </label>
                <input
                  value={globalSettings.adminPhone}
                  onChange={(e) => setGlobalSettings({ ...globalSettings, adminPhone: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Admin Email (shown to disabled shops)
                </label>
                <input
                  type="email"
                  value={globalSettings.adminEmail}
                  onChange={(e) => setGlobalSettings({ ...globalSettings, adminEmail: e.target.value })}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              Save Global Defaults
            </button>
          </form>
        )}

        {/* TAB 5: ACTIVITY LOG */}
        {tab === 'logs' && data && (
          <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 divide-y divide-slate-100">
            {data.logs.map((l) => (
              <div key={l.id} className="px-4 py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-700 mr-2">
                    {l.action}
                  </span>
                  <span>{l.details}</span>
                </div>
                <span className="text-slate-400">{formatAgo(l.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Dialog: Create Shop */}
      <dialog
        ref={createDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="w-[92vw] max-w-md rounded-3xl bg-white p-6 shadow-2xl"
      >
        <form onSubmit={handleCreateShop} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Create New Shopkeeper</h2>
            <button type="button" onClick={() => createDialogRef.current?.close()}>
              <X className="h-5 w-5" />
            </button>
          </div>
          <input
            required
            placeholder="Shop Name"
            value={newShop.name}
            onChange={(e) => setNewShop({ ...newShop, name: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <input
            placeholder="City / Area"
            value={newShop.cityArea}
            onChange={(e) => setNewShop({ ...newShop, cityArea: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <input
            required
            placeholder="Unique URL Slug (e.g. sharma-prints)"
            value={newShop.slug}
            onChange={(e) => setNewShop({ ...newShop, slug: e.target.value.toLowerCase() })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
          />
          <input
            required
            placeholder="Owner Full Name"
            value={newShop.ownerName}
            onChange={(e) => setNewShop({ ...newShop, ownerName: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <input
            required
            placeholder="Phone"
            value={newShop.phone}
            onChange={(e) => setNewShop({ ...newShop, phone: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={newShop.email}
            onChange={(e) => setNewShop({ ...newShop, email: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <input
            required
            type="password"
            minLength={6}
            placeholder="Initial Password (min 6 chars)"
            value={newShop.password}
            onChange={(e) => setNewShop({ ...newShop, password: e.target.value })}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-blue-600 font-bold text-sm text-white"
          >
            Create Active Shop
          </button>
        </form>
      </dialog>

      {/* Dialog: Approve Pending Shop & Assign Custom Slug */}
      <dialog
        ref={approveDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="w-[92vw] max-w-md rounded-3xl bg-white p-6 shadow-2xl"
      >
        <form onSubmit={handleApproveSubmit} className="space-y-4">
          <h2 className="text-lg font-bold">Approve {approveShop?.name}</h2>
          <p className="text-xs text-slate-600">
            Assign a unique customer URL slug for this shop (auto-checked for duplicates):
          </p>
          <div className="flex items-center rounded-xl border border-slate-300 px-3">
            <span className="text-xs text-slate-400 font-mono">/shop/</span>
            <input
              required
              pattern="[a-z0-9-]+"
              value={approveSlug}
              onChange={(e) => setApproveSlug(e.target.value.toLowerCase())}
              className="flex-1 min-h-[44px] px-1 text-sm font-mono focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => approveDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white"
            >
              Approve &amp; Activate
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog: Inspect Shop Queue, Files & Full Onboarding History */}
      <dialog
        ref={inspectDialogRef}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="w-[95vw] max-w-5xl rounded-3xl bg-white p-0 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold">{inspectData?.shop.name || 'Inspecting Shop...'}</h2>
            <p className="text-xs text-slate-500">
              Read-only live queue, file viewer/downloader &amp; full historical daily summaries
            </p>
          </div>
          <button type="button" onClick={() => inspectDialogRef.current?.close()}>
            <X className="h-5 w-5" />
          </button>
        </div>

        {inspectData && (
          <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
            {/* Live / Recent Orders with File Download & View */}
            <div>
              <h3 className="text-sm font-bold mb-3">
                Recent Orders &amp; Files (Read-Only)
              </h3>
              {inspectData.orders.length === 0 ? (
                <p className="text-xs text-slate-500">No orders yet for this shop.</p>
              ) : (
                <div className="space-y-3">
                  {inspectData.orders.map((o) => (
                    <div key={o.id} className="rounded-2xl border border-slate-200 p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold">
                          #{o.orderNumber} • {o.customerName || 'Customer'} ({o.status.toUpperCase()})
                        </span>
                        <span className="text-slate-500">
                          {formatBytes(o.totalBytes)} • {formatAgo(o.createdAt)}
                        </span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {o.files.map((f) => (
                          <div
                            key={f.id}
                            className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="truncate font-semibold">{f.originalName}</p>
                              <p className="text-[11px] text-slate-500">
                                {formatBytes(f.sizeBytes)} • {f.pageCount}p • {f.printMode.toUpperCase()} ×
                                {f.copies}
                              </p>
                            </div>
                            {f.isDeleted || o.filesDeleted ? (
                              <span className="text-[10px] text-slate-400 shrink-0">Auto-deleted</span>
                            ) : (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <a
                                  href={`/api/files/${f.id}?mode=print`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white"
                                >
                                  View
                                </a>
                                <a
                                  href={`/api/files/${f.id}?mode=download`}
                                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700"
                                  title="Download file"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Full Historical Summary From Onboarding */}
            <div>
              <h3 className="text-sm font-bold mb-3">
                Complete Daily History (Onboarding Date to Present)
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-2.5">Date (IST)</th>
                      <th className="p-2.5">Total Orders</th>
                      <th className="p-2.5">Done / Rejected</th>
                      <th className="p-2.5">B&amp;W / Color Pages</th>
                      <th className="p-2.5">Files / Data</th>
                      <th className="p-2.5">Busiest Hour</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inspectData.history.map((h) => (
                      <tr key={h.dateIst}>
                        <td className="p-2.5 font-semibold">{h.dateIst}</td>
                        <td className="p-2.5">{h.totalOrders}</td>
                        <td className="p-2.5">
                          {h.completedOrders} / {h.rejectedOrders}
                        </td>
                        <td className="p-2.5">
                          {h.bwPages} / {h.colorPages}
                        </td>
                        <td className="p-2.5">
                          {h.totalFiles} ({formatBytes(h.totalBytes)})
                        </td>
                        <td className="p-2.5">{h.busiestHour}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
