import Link from 'next/link';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function PrivacyPage() {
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
          <h1 className="text-2xl font-bold text-slate-900">Privacy & Document Security</h1>
          <p className="text-sm text-slate-500">Designed for sensitive documents like Aadhaar, PAN & resumes</p>
          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">1. No Customer Accounts Required</h2>
            <p>
              Customers do not create accounts, and phone numbers or emails are never required to
              submit a print order. Your name field is completely optional.
            </p>
            <h2 className="text-base font-semibold text-slate-900 pt-2">2. Instant Deletion &amp; Privacy-First Retention</h2>
            <p>
              Full-resolution PDFs, Word/Excel/PPT files, and ID card photos (plus 2-in-1 ID card
              thumbnails) are permanently erased from server storage the moment you cancel or the
              shopkeeper marks a file printed or completed. Rejected orders are automatically purged
              within 30 minutes (giving you time to check at the counter), abandoned unprinted orders
              within 12 hours, and any remaining non-ID reference thumbnails within 24 hours.
            </p>
            <h2 className="text-base font-semibold text-slate-900 pt-2">3. Ephemeral Status Tracking</h2>
            <p>
              Order status tracking stays on your own device browser and expires automatically when
              your order is completed, rejected, or during our 4-hour tracking purge cycle.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
