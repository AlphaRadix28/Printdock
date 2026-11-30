'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function RequestAccessPage() {
  const [form, setForm] = useState({
    shopName: '',
    cityArea: '',
    ownerName: '',
    phone: '',
    email: '',
    password: '',
    estDailyOrders: '20-50 orders / 1 printer',
    website: '', // honeypot
  });
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{
    message: string;
    adminPhone: string;
    adminEmail: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/request-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit request');
        return;
      }
      setDone({
        message: data.message,
        adminPhone: data.adminPhone,
        adminEmail: data.adminEmail,
      });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-block">
            <PrintdockLogo size={40} />
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Request Shopkeeper Access</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your account will be created in pending state until Admin approves &amp; assigns your QR link
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-slate-200 sm:p-8">
          {done ? (
            <div className="text-center py-4 space-y-4">
              <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
              <h2 className="text-xl font-bold text-slate-900">Request Submitted!</h2>
              <p className="text-sm text-slate-600">{done.message}</p>
              <div className="rounded-xl bg-blue-50 p-4 text-left text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-blue-900">Need faster approval? Contact Admin:</p>
                <p>Phone / WhatsApp: {done.adminPhone}</p>
                <p>Email: {done.adminEmail}</p>
              </div>
              <Link
                href="/login"
                className="inline-block rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="rounded-xl bg-red-50 p-3.5 text-sm text-red-700 ring-1 ring-red-200">
                  {error}
                </div>
              )}

              {/* Honeypot */}
              <input
                type="text"
                name="website"
                tabIndex={-1}
                aria-hidden="true"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
                className="hidden"
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="shopName" className="block text-sm font-medium text-slate-700 mb-1">
                    Shop Name *
                  </label>
                  <input
                    id="shopName"
                    required
                    value={form.shopName}
                    onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                    placeholder="Sharma Xerox & Prints"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="cityArea" className="block text-sm font-medium text-slate-700 mb-1">
                    City / Area *
                  </label>
                  <input
                    id="cityArea"
                    required
                    value={form.cityArea}
                    onChange={(e) => setForm({ ...form, cityArea: e.target.value })}
                    placeholder="Laxmi Nagar, Delhi"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ownerName" className="block text-sm font-medium text-slate-700 mb-1">
                    Owner Full Name *
                  </label>
                  <input
                    id="ownerName"
                    required
                    autoComplete="name"
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    placeholder="Ramesh Kumar"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    id="phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    inputMode="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="shop@example.com"
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
                  Create Password * (min 6 chars)
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full min-h-[48px] rounded-xl border border-slate-300 px-3.5 pr-11 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-pressed={showPass}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="estDailyOrders" className="block text-sm font-medium text-slate-700 mb-1">
                  Estimated Daily Orders &amp; Printers
                </label>
                <select
                  id="estDailyOrders"
                  value={form.estDailyOrders}
                  onChange={(e) => setForm({ ...form, estDailyOrders: e.target.value })}
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="Under 20 orders / 1 printer">Under 20 orders / 1 printer</option>
                  <option value="20-50 orders / 1 printer">20-50 orders / 1-2 printers</option>
                  <option value="50-150 orders / 2-3 printers">50-150 orders / 2-3 printers</option>
                  <option value="150+ orders / 3+ printers">150+ orders / 3+ printers</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 py-3 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
              >
                {loading ? 'Submitting...' : 'Submit Access Request'}
              </button>

              <p className="text-center text-sm text-slate-600 pt-2">
                Already approved?{' '}
                <Link href="/login" className="font-semibold text-blue-600">
                  Log in
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
