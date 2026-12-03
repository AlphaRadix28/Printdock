import Link from 'next/link';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function TermsPage() {
  return (
    <div className="min-h-screen surface-light bg-slate-50 text-slate-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Link href="/">
            <PrintdockLogo />
          </Link>
          <Link href="/" className="text-sm font-medium text-blue-600 hover:text-blue-700">
            Back to Home
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8 space-y-5">
          <h1 className="text-2xl font-bold text-slate-900">Terms of Service</h1>
          <p className="text-sm text-slate-500">Last updated: November 2026</p>
          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">1. Temporary Print Relay</h2>
            <p>
              Printdock connects customers directly to an individual print shop&apos;s print queue.
              Printdock acts purely as a temporary document transfer tool and does not review, sell,
              or permanently archive customer documents.
            </p>
            <h2 className="text-base font-semibold text-slate-900 pt-2">2. Instant File Deletion &amp; Full Privacy</h2>
            <p>
              Uploaded documents and ID card photos are automatically and instantly deleted from server
              storage once the order is printed or rejected. No customer documents are retained.
            </p>
            <h2 className="text-base font-semibold text-slate-900 pt-2">3. Acceptable Use</h2>
            <p>
              Customers must only upload files they are legally authorized to print. Shopkeepers
              may reject any order that appears corrupted, unreadable, or violates local laws.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
