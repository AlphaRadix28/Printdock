'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Printer, QrCode, Save, Upload } from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { escapeHtml, PAPER_SIZE_PRESETS } from '@/lib/shared-constants';
import { DarkModeToggle } from '@/components/shopkeeper/DarkModeToggle';

export default function ShopSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [cityArea, setCityArea] = useState('');
  const [slug, setSlug] = useState('');
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [posterText, setPosterText] = useState('');
  const [paperSizes, setPaperSizes] = useState<string[]>(['A4', 'Passport Size']);
  const [maxFileSizeMb, setMaxFileSizeMb] = useState(50);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [qrData, setQrData] = useState<{ shopUrl: string; qrDataUrl: string } | null>(null);

  useEffect(() => {
    async function load() {
      const [meRes, qrRes] = await Promise.all([
        fetch('/api/shop/me', { cache: 'no-store' }),
        fetch('/api/shop/qr', { cache: 'no-store' }),
      ]);
      if (meRes.ok) {
        const d = await meRes.json();
        setName(d.name);
        setCityArea(d.cityArea || '');
        setSlug(d.slug || '');
        setLogoPath(d.logoPath);
        setPosterText(d.posterText || '');
        setPaperSizes(d.paperSizes || ['A4', 'Passport Size']);
        setMaxFileSizeMb(d.maxFileSizeMb || 50);
      }
      if (qrRes.ok) {
        setQrData(await qrRes.json());
      }
      setLoading(false);
    }
    void load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    setErr('');
    setSaving(true);
    try {
      const res = await fetch('/api/shop/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          cityArea,
          posterText,
          paperSizes,
          maxFileSizeMb,
          ...(newPassword ? { currentPassword, newPassword } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || 'Save failed');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setMsg('Settings saved!');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('logo', file);
    const res = await fetch('/api/shop/logo', { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok) {
      setLogoPath(data.logoPath);
      setMsg('Shop logo updated!');
    } else {
      setErr(data.error || 'Logo upload failed');
    }
  }

  function togglePaperSize(sz: string) {
    setPaperSizes((prev) => {
      const exists = prev.includes(sz);
      const next = exists ? prev.filter((x) => x !== sz) : [...prev, sz];
      // Keep A4 and Passport Size prioritized early if present
      return next.sort((a, b) => {
        const order = ['A4', 'Passport Size'];
        const ia = order.indexOf(a);
        const ib = order.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return 0;
      });
    });
  }

  function handleTestPrint() {
    const w = window.open('', '_blank', 'width=600,height=500');
    if (!w) {
      setErr('Popups are blocked! Please allow popups for this site in your browser address bar.');
      return;
    }
    try {
      w.opener = null;
    } catch {
      // ignore
    }
    const safeName = escapeHtml(name);
    w.document.write(`
      <html><head><title>Printdock Test Print</title></head>
      <body style="font-family:sans-serif;padding:40px;text-align:center;">
        <h1>Printdock Test Print</h1>
        <p>Shop: <strong>${safeName}</strong></p>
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

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading settings...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-14">
      <header className="no-print border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" /> Dashboard
            </Link>
            <PrintdockLogo size={28} adaptiveDark />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestPrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-950 px-3 py-2 text-xs font-bold text-blue-700 dark:text-blue-300"
            >
              <Printer className="h-4 w-4" /> Test Print
            </button>
            <DarkModeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 space-y-8">
        <form
          onSubmit={handleSave}
          className="no-print rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 space-y-5"
        >
          <h1 className="text-xl font-bold">Shop Settings</h1>

          {msg && <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</div>}
          {err && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</div>}

          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center">
              {logoPath ? (
                <img src={logoPath} alt={name} className="h-full w-full object-cover" />
              ) : (
                <QrCode className="h-7 w-7 text-slate-400" />
              )}
            </div>
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="h-4 w-4" /> Upload Shop Logo (Optional)
              <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1">Shop Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">City / Area</label>
              <input
                value={cityArea}
                onChange={(e) => setCityArea(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Custom QR Poster Tagline</label>
            <input
              value={posterText}
              onChange={(e) => setPosterText(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Max File Size Override (MB per file)
            </label>
            <input
              type="number"
              min={5}
              max={500}
              value={maxFileSizeMb}
              onChange={(e) => setMaxFileSizeMb(Number(e.target.value) || 50)}
              className="w-40 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
            />
          </div>

          <div>
            <span className="block text-sm font-medium mb-2">
              Supported Paper Sizes (A4 &amp; Passport Size shown first)
            </span>
            <div className="flex flex-wrap gap-2">
              {PAPER_SIZE_PRESETS.map((sz) => {
                const active = paperSizes.includes(sz);
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => togglePaperSize(sz)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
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

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <h2 className="text-sm font-bold mb-3">Change Password (Optional)</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <input
                type="password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
              <input
                type="password"
                placeholder="New password (min 6 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        {/* Printable A4 Black & White QR Poster */}
        <section id="poster" className="space-y-4">
          <div className="no-print flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold">Printable A4 Shop QR Poster</h2>
              <p className="text-xs text-slate-500">
                Plain black &amp; white QR code for maximum phone camera scan reliability
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" /> Print A4 Poster
            </button>
          </div>

          <div className="print-only-poster mx-auto max-w-xl rounded-3xl border-4 border-slate-900 bg-white p-8 text-center text-slate-900 shadow-lg">
            <p className="text-xs font-extrabold uppercase tracking-widest text-blue-700">
              PRINTDOCK INSTANT PRINT QUEUE
            </p>
            <h3 className="mt-2 text-3xl font-black">{name}</h3>
            {cityArea && <p className="text-sm text-slate-600">{cityArea}</p>}

            <div className="my-6 flex justify-center">
              {qrData ? (
                <img
                  src={qrData.qrDataUrl}
                  alt="Shop QR Code"
                  className="h-72 w-72 border-2 border-slate-900 p-2 bg-white"
                />
              ) : (
                <div className="h-72 w-72 bg-slate-100 flex items-center justify-center text-sm">
                  QR Ready after Approval
                </div>
              )}
            </div>

            <p className="text-lg font-bold">{posterText}</p>
            <div className="mt-5 rounded-2xl bg-slate-100 p-4 text-left text-sm space-y-1.5">
              <p className="font-bold">How to Print:</p>
              <p>1. Open your phone camera &amp; scan the QR code above.</p>
              <p>2. Select your PDF, Photo, Word/Excel file, or 2-in-1 ID Card.</p>
              <p>3. Tap Send — files are deleted instantly, zero data saved!</p>
            </div>
            <p className="mt-4 text-xs font-mono text-slate-500">
              {qrData?.shopUrl || `/shop/${slug}`}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
