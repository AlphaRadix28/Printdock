'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, Mail, Phone, AlertTriangle } from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function LoginPage() {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<'email' | 'password' | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{
    code: string;
    adminPhone: string;
    adminEmail: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setErrorField(null);
    setBlockedInfo(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Login failed');
        if (data.field === 'email' || data.field === 'password') {
          setErrorField(data.field);
          if (data.field === 'email') emailRef.current?.focus();
          else passwordRef.current?.focus();
        }
        if (data.code === 'ACCOUNT_PENDING' || data.code === 'ACCOUNT_DISABLED') {
          setBlockedInfo({
            code: data.code,
            adminPhone: data.adminPhone,
            adminEmail: data.adminEmail,
          });
        }
        return;
      }
      try {
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith('printdock_ann_'))
          .forEach((k) => sessionStorage.removeItem(k));
      } catch {
        // ignore
      }
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen surface-light bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-block">
            <PrintdockLogo size={40} />
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Shopkeeper Login</h1>
          <p className="mt-1 text-sm text-slate-600">
            Access your live print queue from any shop computer
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-slate-200 sm:p-8">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{error}</p>
                  {blockedInfo && (
                    <div className="mt-2 space-y-1 text-xs text-red-700 border-t border-red-200 pt-2">
                      <p className="font-medium">Contact Admin for activation / billing:</p>
                      <p className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" /> {blockedInfo.adminPhone}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" /> {blockedInfo.adminEmail}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1.5">
                Shop Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  ref={emailRef}
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={errorField === 'email'}
                  aria-describedby={errorField === 'email' ? 'login-email-error' : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorField === 'email') {
                      setErrorField(null);
                      setError('');
                    }
                  }}
                  placeholder="you@yourshop.in"
                  className={`w-full min-h-[48px] rounded-xl border bg-white pl-10 pr-4 text-base text-slate-900 focus:outline-none focus:ring-2 ${
                    errorField === 'email'
                      ? 'border-red-500 focus:border-red-600 focus:ring-red-500/20'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                  }`}
                />
              </div>
              {errorField === 'email' && error && (
                <p id="login-email-error" className="mt-1.5 text-xs font-medium text-red-600">
                  {error}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  ref={passwordRef}
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  enterKeyHint="done"
                  aria-invalid={errorField === 'password'}
                  aria-describedby={errorField === 'password' ? 'login-password-error' : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorField === 'password') {
                      setErrorField(null);
                      setError('');
                    }
                  }}
                  placeholder="••••••••"
                  className={`w-full min-h-[48px] rounded-xl border bg-white pl-10 pr-11 text-base text-slate-900 focus:outline-none focus:ring-2 ${
                    errorField === 'password'
                      ? 'border-red-500 focus:border-red-600 focus:ring-red-500/20'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600/20'
                  }`}
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errorField === 'password' && error && (
                <p id="login-password-error" className="mt-1.5 text-xs font-medium text-red-600">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-blue-600 py-3 text-base font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition"
            >
              {loading ? 'Signing in...' : 'Sign In to Dashboard'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
            New print shop?{' '}
            <Link href="/request-access" className="font-semibold text-blue-600 hover:text-blue-700">
              Request Shop Access
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
