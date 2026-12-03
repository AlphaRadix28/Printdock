'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    adminPhone?: string;
    adminEmail?: string;
  } | null>(null);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed');
        return;
      }
      setResult(data);
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen surface-light bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-block">
            <PrintdockLogo size={38} />
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Forgot Password</h1>
          <p className="mt-1 text-sm text-slate-600">
            Enter your registered email or phone number
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-slate-200 sm:p-8">
          {result ? (
            <div className="space-y-4 text-sm">
              <div className="rounded-xl bg-emerald-50 p-4 text-emerald-800 ring-1 ring-emerald-200 space-y-2">
                <p className="font-semibold">{result.message}</p>
                {(result.adminPhone || result.adminEmail) && (
                  <div className="border-t border-emerald-200 pt-2 text-xs text-emerald-900 space-y-1">
                    {result.adminPhone && <p>Admin Phone: {result.adminPhone}</p>}
                    {result.adminEmail && <p>Admin Email: {result.adminEmail}</p>}
                  </div>
                )}
              </div>
              <Link href="/login" className="block text-center text-blue-600 font-semibold">
                Back to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
              <div>
                <label htmlFor="identifier" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Email or Phone Number
                </label>
                <input
                  id="identifier"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="shop@example.com or +91 98..."
                  className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 py-3 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loading ? 'Generating Link...' : 'Get Reset Link'}
              </button>
              <Link href="/login" className="block text-center text-sm font-medium text-slate-600">
                Back to Login
              </Link>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
