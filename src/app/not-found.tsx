import Link from 'next/link';
import { ArrowLeft, FileQuestion, Printer, Store } from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen surface-light ambient-mesh dither-grain flex flex-col justify-between px-4 py-8">
      <header className="relative z-10 mx-auto w-full max-w-5xl flex items-center justify-between">
        <Link href="/">
          <PrintdockLogo />
        </Link>
        <Link
          href="/login"
          className="glass-panel rounded-xl px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600"
        >
          Shopkeeper Login
        </Link>
      </header>

      <main className="relative z-10 mx-auto max-w-lg text-center py-12">
        <div className="glass-panel rounded-3xl p-8 sm:p-10 space-y-5 stagger-item">
          {/* Tactile Paper Sheet Illustration */}
          <div className="relative mx-auto w-28 h-32 flex items-center justify-center">
            <div className="absolute inset-0 rotate-[-6deg] rounded-2xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/50" />
            <div className="relative h-full w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-md flex flex-col items-center justify-center gap-2 p-3">
              <FileQuestion className="h-9 w-9 text-blue-600 dark:text-blue-400" />
              <span className="font-mono text-xs font-extrabold tracking-widest text-slate-400">
                ERR 404
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Tray Empty — Page Not Found
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The print link or shop page you opened doesn&apos;t exist, or the shop URL slug may
              have changed.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2 justify-center">
            <Link
              href="/"
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Home
            </Link>
            <Link
              href="/shop/royal-prints"
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-5 py-3 text-sm font-semibold hover:border-blue-500 transition"
            >
              <Printer className="h-4 w-4 text-blue-600" /> Try Demo Shop
            </Link>
            <Link
              href="/request-access"
              className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 px-5 py-3 text-sm font-semibold hover:border-blue-500 transition"
            >
              <Store className="h-4 w-4 text-blue-600" /> Register Shop
            </Link>
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center text-xs text-slate-400">
        Printdock • Zero-Retention Print Relay
      </footer>
    </div>
  );
}
