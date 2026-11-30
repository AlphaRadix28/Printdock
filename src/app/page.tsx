import Link from 'next/link';
import {
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" aria-label="Printdock Home">
            <PrintdockLogo />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/shop/royal-prints"
              className="hidden rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 sm:inline-flex"
            >
              Live Demo
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              Shopkeeper Login
            </Link>
            <Link
              href="/request-access"
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition"
            >
              Request Access
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-600 via-blue-700 to-blue-800 px-4 py-16 text-white sm:py-24">
        <div className="mx-auto max-w-5xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide text-blue-100 ring-1 ring-white/25">
            <Sparkles className="h-3.5 w-3.5" /> Built for Indian Print &amp; Xerox Shops
          </span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
            Stop Receiving Customer Files on WhatsApp.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-blue-100 sm:text-lg">
            Give your customers a simple QR code to upload PDFs, Office docs, and 2-in-1 ID cards
            directly into your live numbered print queue — with 1-click browser printing and
            automatic 30-minute privacy cleanup.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/request-access"
              className="w-full rounded-xl bg-white px-6 py-3.5 text-base font-bold text-blue-700 shadow-lg hover:bg-blue-50 transition sm:w-auto"
            >
              Request Shop Access
            </Link>
            <Link
              href="/login"
              className="w-full rounded-xl bg-blue-500/30 px-6 py-3.5 text-base font-semibold text-white ring-1 ring-white/40 hover:bg-blue-500/45 transition sm:w-auto"
            >
              Shopkeeper Login
            </Link>
            <Link
              href="/shop/royal-prints"
              className="w-full rounded-xl px-5 py-3.5 text-sm font-medium text-blue-100 underline underline-offset-4 hover:text-white sm:w-auto"
            >
              Try Customer Demo →
            </Link>
          </div>
          <p className="mt-6 text-xs text-blue-200">
            No customer app download • Handles up to 1GB per order • Files auto-deleted 30 min after printing
          </p>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            How Printdock Works in 3 Steps
          </h2>
          <p className="mt-2 text-slate-600">
            Faster for customers, zero phone-clutter for shopkeepers.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <QrCode className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold">1. Customer Scans Counter QR</h3>
            <p className="mt-2 text-sm text-slate-600">
              No login, no saving phone numbers. Customer scans your printed A4 poster and picks
              PDFs, photos, Word/Excel files, or front + back ID cards.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Zap className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold">2. Live Numbered Queue</h3>
            <p className="mt-2 text-sm text-slate-600">
              Orders arrive instantly with a gentle ding sound as #1, #2, #3. Drag to prioritize any
              customer and inspect every file in a clean split-screen view.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Printer className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-lg font-bold">3. One-Click Print &amp; Auto-Wipe</h3>
            <p className="mt-2 text-sm text-slate-600">
              Click Print to open your computer&apos;s print window directly. All uploaded files are
              automatically wiped 30 minutes after printing or rejection.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="border-y border-slate-200 bg-slate-50 px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-center text-2xl font-bold text-slate-900 sm:text-3xl">
            Built Specifically for Indian Print Shops
          </h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: CreditCard,
                title: '2-in-1 ID Card Mode',
                desc: 'Aadhaar, PAN, Voter ID, Driving License — front & back automatically arranged onto a single A4 PDF with dashed cut guides.',
              },
              {
                icon: FileCheck2,
                title: 'Office & Big Files (Up to 1GB)',
                desc: 'Supports PDF, JPG, PNG, TIFF, DOCX, XLSX, and PPTX with resumable 5MB chunked uploads that survive 4G drops.',
              },
              {
                icon: ShieldCheck,
                title: '30-Minute Auto-Delete Privacy',
                desc: 'Customers trust scanning your QR because their Aadhaar and personal PDFs vanish automatically 30 minutes after printing.',
              },
              {
                icon: Printer,
                title: 'Split-Screen Print Cockpit',
                desc: 'Queue shrinks neatly to the left 1/4 while files preview in 3/4 view. Per-file Print, Download, or Reject with preset reasons.',
              },
              {
                icon: QrCode,
                title: 'Printable A4 QR Poster',
                desc: 'Download or print a crisp black-and-white A4 counter poster with your shop name and custom instructions in one click.',
              },
              {
                icon: CheckCircle2,
                title: 'Multi-PC Sync & Daily Summary',
                desc: 'Run the same shop queue on both your counter PC and printing PC, and track B&W vs Color pages printed every day.',
              },
            ].map((item) => (
              <div key={item.title} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200/80">
                <item.icon className="h-6 w-6 text-blue-600" />
                <h3 className="mt-3 font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Plans */}
      <section id="pricing" className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Simple Shopkeeper Pricing</h2>
          <p className="mt-2 text-slate-600">
            Start with our pilot program — zero setup fees.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border-2 border-blue-600 bg-white p-7 shadow-md">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Pilot / Model 1</h3>
              <span className="rounded-full bg-blue-100 px-3 py-0.5 text-xs font-bold text-blue-700">
                Available Now
              </span>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              ₹0 <span className="text-sm font-normal text-slate-500">/ testing phase</span>
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                Unique `/shop/your-name` link &amp; A4 QR poster
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                Up to 1GB combined uploads per order
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                2-in-1 Aadhaar / PAN A4 PDF generator
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                30-minute auto file deletion &amp; Daily Summary
              </li>
            </ul>
            <Link
              href="/request-access"
              className="mt-6 block w-full rounded-xl bg-blue-600 py-3 text-center text-sm font-semibold text-white hover:bg-blue-700 transition"
            >
              Request Pilot Access
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-7">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Pro + UPI Payments (Model 2)</h3>
              <span className="rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-700">
                Coming Soon
              </span>
            </div>
            <p className="mt-3 text-3xl font-extrabold text-slate-900">
              ₹299 <span className="text-sm font-normal text-slate-500">/ month (est.)</span>
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-600">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-slate-400 shrink-0" />
                Everything in Pilot Model 1
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-slate-400 shrink-0" />
                Automatic per-page B&amp;W / Color price calculator
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-slate-400 shrink-0" />
                Instant Razorpay / UPI checkout before printing
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-slate-400 shrink-0" />
                Passport Size Photo multi-copy A4 sheet builder
              </li>
            </ul>
            <Link
              href="/request-access"
              className="mt-6 block w-full rounded-xl border border-slate-300 bg-white py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-100 transition"
            >
              Join Early Access
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-slate-200 bg-slate-50 px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-center text-2xl font-bold text-slate-900">Frequently Asked Questions</h2>
          <div className="mt-8 space-y-3">
            {[
              {
                q: 'Do my customers need to install an app or sign in?',
                a: 'No. Customers simply scan the QR code at your counter, select their files on their phone browser, and tap Send.',
              },
              {
                q: 'What happens to sensitive customer Aadhaar or PAN photos?',
                a: 'All files are automatically deleted from storage 30 minutes after you mark an order Done or Rejected. Unprinted orders are wiped within 12 hours.',
              },
              {
                q: 'Can I use Printdock on two computers in my shop?',
                a: 'Yes! Log in on both your counter PC and your printer PC with the same account — the queue stays synced across both.',
              },
              {
                q: 'Does it work with Word, Excel, and PowerPoint files?',
                a: 'Yes. Office files are converted to PDF on the server so you can preview pages and print directly from Chrome/Edge without opening MS Word, or download if edits are needed.',
              },
            ].map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"
              >
                <summary className="cursor-pointer list-none font-semibold text-slate-900 flex items-center justify-between gap-4">
                  <span>{item.q}</span>
                  <span className="text-blue-600 transition group-open:rotate-45 text-xl leading-none">+</span>
                </summary>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white px-4 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <PrintdockLogo size={28} />
          <div className="flex items-center gap-6 text-sm text-slate-600">
            <Link href="/terms" className="hover:text-blue-600">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-blue-600">
              Privacy
            </Link>
            <Link href="/login" className="hover:text-blue-600">
              Shopkeeper Login
            </Link>
          </div>
          <p className="text-xs text-slate-400">© {new Date().getFullYear()} Printdock</p>
        </div>
      </footer>
    </div>
  );
}
