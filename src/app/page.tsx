import Link from 'next/link';
import {
  ArrowRight,
  BellRing,
  Calculator,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  IndianRupee,
  Layers,
  LayoutGrid,
  QrCode,
  Rocket,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PrintdockLogo } from '@/components/PrintdockLogo';
import { InteractivePrintDemo } from '@/components/home/InteractivePrintDemo';

export default function HomePage() {
  return (
    <div className="min-h-screen surface-light ambient-mesh dither-grain text-slate-900">
      {/* Floating Translucent Pill Header */}
      <div className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
        <header className="glass-panel mx-auto flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 sm:px-5">
          <Link href="/" aria-label="Printdock Home">
            <PrintdockLogo size={34} />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/shop/royal-prints"
              className="hidden rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-900/5 sm:inline-flex"
            >
              Live Customer Demo
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-white transition"
            >
              Shopkeeper Login
            </Link>
            <Link
              href="/request-access"
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-blue-700 transition"
            >
              Request Access
            </Link>
          </nav>
        </header>
      </div>

      {/* Asymmetric Split Hero */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pt-10 pb-16 sm:px-6 sm:pt-16 sm:pb-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6 stagger-item">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/80 px-3.5 py-1.5 text-xs font-bold text-blue-700 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" /> Built for Indian Print &amp; Xerox Counters • Model 1 Live
            </div>

            <h1 className="text-4xl font-black tracking-tight text-slate-950 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
              Ditch WhatsApp at the{' '}
              <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                Print Counter.
              </span>
            </h1>

            <p className="max-w-xl text-base text-slate-600 sm:text-lg leading-relaxed">
              Customers scan your counter QR to drop PDFs, Office documents, and 2-in-1 ID cards
              directly into a live numbered queue — and every file is{' '}
              <strong className="text-slate-900">instantly wiped</strong> from server storage once
              printed.
            </p>

            {/* Fitts-friendly CTAs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <Link
                href="/request-access"
                className="min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 transition"
              >
                <span>Request Shop Access</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="min-h-[52px] inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white/85 px-6 py-3.5 text-sm font-bold text-slate-800 backdrop-blur hover:bg-white transition"
              >
                Shopkeeper Login
              </Link>
              <Link
                href="/shop/royal-prints"
                className="min-h-[48px] inline-flex items-center justify-center px-3 text-sm font-semibold text-blue-700 hover:underline underline-offset-4"
              >
                Try Customer View →
              </Link>
            </div>

            {/* Tactile Telemetry Strip */}
            <div className="grid grid-cols-3 gap-3 pt-3 max-w-lg">
              <div className="glass-card rounded-2xl p-3">
                <p className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">1 GB</p>
                <p className="text-[11px] text-slate-500">Max per order</p>
              </div>
              <div className="glass-card rounded-2xl p-3">
                <p className="font-mono text-lg font-extrabold text-emerald-600 tabular-nums">0s</p>
                <p className="text-[11px] text-slate-500">Files kept after print</p>
              </div>
              <div className="glass-card rounded-2xl p-3">
                <p className="font-mono text-lg font-extrabold text-blue-600 tabular-nums">₹0</p>
                <p className="text-[11px] text-slate-500">Pilot testing</p>
              </div>
            </div>
          </div>

          {/* Right Interactive Live Printdock Widget */}
          <div className="lg:col-span-5 stagger-item" style={{ '--stagger-i': 2 } as React.CSSProperties}>
            <InteractivePrintDemo />
          </div>
        </div>
      </section>

      {/* Bento Grid: Anti-Template Feature Showcase */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-blue-600">
              Crafted for Speed &amp; Trust
            </p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
              Everything a busy counter actually uses
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-xs">
            No customer app install, no saving unknown phone numbers, and no leftover Aadhaar scans.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-6">
          {/* Wide Bento Card 1 */}
          <div className="glass-card rounded-3xl p-6 md:col-span-4 flex flex-col justify-between gap-5 stagger-item">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600">
                  <CreditCard className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-lg font-bold text-slate-900">
                  2-in-1 Aadhaar &amp; PAN A4 Builder
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-lg">
                  Customers upload front and back photos. Printdock arranges both onto a single A4
                  PDF with dashed cut guides — Stacked or Side-by-Side — ready for 1-click print.
                </p>
              </div>
            </div>
            {/* Mini Tactile Cut-Guide Visual */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-100/80 p-3 border border-slate-200/70 max-w-md">
              <div className="rounded-xl border border-dashed border-slate-400 bg-white p-2.5 text-center">
                <p className="font-mono text-[10px] font-bold text-slate-400">FRONT • CUT GUIDE</p>
                <div className="mt-1.5 h-6 rounded bg-blue-100/80" />
              </div>
              <div className="rounded-xl border border-dashed border-slate-400 bg-white p-2.5 text-center">
                <p className="font-mono text-[10px] font-bold text-slate-400">BACK • CUT GUIDE</p>
                <div className="mt-1.5 h-6 rounded bg-indigo-100/80" />
              </div>
            </div>
          </div>

          {/* Bento Card 2 */}
          <div className="glass-card rounded-3xl p-6 md:col-span-2 flex flex-col justify-between gap-4 stagger-item" style={{ '--stagger-i': 1 } as React.CSSProperties}>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Instant Post-Print Wipe</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                As soon as a file finishes printing in your browser, it is erased immediately from
                server storage so sensitive customer docs never linger.
              </p>
            </div>
          </div>

          {/* Bento Card 3 */}
          <div className="glass-card rounded-3xl p-6 md:col-span-2 space-y-3 stagger-item" style={{ '--stagger-i': 2 } as React.CSSProperties}>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600">
              <FileCheck2 className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-slate-900">1GB Chunked Uploads + Office</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              PDF, JPG, PNG, TIFF, DOCX, XLSX, and PPTX streamed in 5MB resumable chunks that
              survive Indian 4G drops.
            </p>
          </div>

          {/* Bento Card 4 */}
          <div className="glass-card rounded-3xl p-6 md:col-span-2 space-y-3 stagger-item" style={{ '--stagger-i': 3 } as React.CSSProperties}>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
              <Layers className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-slate-900">1/4 + 3/4 Split Print Cockpit</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Queue shrinks neatly to the left 1/4 while files preview in 3/4 view. Drag to
              prioritize, bulk-complete orders, and print in one click.
            </p>
          </div>

          {/* Bento Card 5 */}
          <div className="glass-card rounded-3xl p-6 md:col-span-2 space-y-3 stagger-item" style={{ '--stagger-i': 4 } as React.CSSProperties}>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
              <QrCode className="h-5 w-5" />
            </span>
            <h3 className="text-base font-bold text-slate-900">A4 QR Poster &amp; Multi-PC</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Generate a crisp black-and-white counter QR poster and run the synced queue across
              both counter and printing PCs.
            </p>
          </div>
        </div>
      </section>

      {/* Version 2 / Model 2 Upcoming Roadmap (Frontend Home Screen Showcase) */}
      <section id="version-2" className="relative z-10 mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="glass-panel rounded-3xl p-6 sm:p-9 border border-indigo-200/70">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200/70 pb-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
                <Rocket className="h-3.5 w-3.5" /> Coming Soon • Version 2 (Model 2)
              </span>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                What&apos;s Next in Printdock v2
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
                All Model 1 shops get zero-disruption free pilot usage today — and early access as
                Model 2 automated billing, UPI payments, and photo-grid tools roll out next.
              </p>
            </div>
            <Link
              href="/request-access?plan=model2"
              className="shrink-0 inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 transition"
            >
              <span>Reserve v2 Early Access</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700">
                  <IndianRupee className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                  Upcoming v2
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">UPI / Razorpay Checkout</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Collect instant UPI payment upfront or per-order before prints leave the counter — no
                more chasing ₹10–₹50 change.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-700">
                  <Calculator className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                  Upcoming v2
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">Auto Page Pricing &amp; Revenue</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Configure per-page B&amp;W, Color, Duplex, A3, and ID-card rates once and view
                automated daily earnings in your Summary.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-700">
                  <LayoutGrid className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                  Upcoming v2
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">Passport Photo A4 Grid</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Customers pick a single portrait photo and Printdock builds an 8, 12, or 30-copy
                cut-guided A4 passport sheet automatically.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700">
                  <BellRing className="h-4 w-4" />
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                  Upcoming v2
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">Pickup Alerts &amp; Repeat Orders</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Optional WhatsApp pickup pings when bulk orders finish printing plus streamlined
                multi-counter shop team logins.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Plans (Backtick Bug Fixed) */}
      <section id="pricing" className="relative z-10 mx-auto max-w-5xl px-4 py-14 sm:px-6">
        <div className="text-center">
          <h2 className="text-2xl font-extrabold text-slate-950 sm:text-3xl">
            Simple Shopkeeper Pricing
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Join the pilot phase with zero setup charges.
          </p>
        </div>

        <div className="mt-9 grid gap-6 md:grid-cols-2">
          <div className="glass-panel rounded-3xl border-2 border-blue-600/80 p-7 shadow-xl shadow-blue-600/5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Pilot / Model 1</h3>
              <span className="rounded-full bg-blue-600 px-3 py-0.5 text-[11px] font-bold text-white">
                Available Now
              </span>
            </div>
            <p className="mt-3 text-3xl font-black text-slate-950 tabular-nums">
              ₹0 <span className="text-sm font-medium text-slate-500">/ testing phase</span>
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-blue-600 shrink-0" />
                <span>
                  Unique <code className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs text-blue-700">/shop/your-name</code> link &amp; A4 QR poster
                </span>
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
                Instant post-print deletion &amp; Daily Summary
              </li>
            </ul>
            <Link
              href="/request-access"
              className="mt-6 flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 transition"
            >
              Request Access
            </Link>
          </div>

          <div className="glass-card rounded-3xl p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900">Pro + UPI Payments (Model 2)</h3>
                <span className="rounded-full bg-slate-200/80 px-3 py-0.5 text-[11px] font-semibold text-slate-700">
                  Coming Soon
                </span>
              </div>
              <p className="mt-3 text-2xl font-extrabold text-slate-900">
                Pricing Coming Soon{' '}
                <span className="block sm:inline text-xs font-medium text-slate-500">
                  • Early bird perks for pilot shops
                </span>
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-600">
                <li className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-slate-400 shrink-0" />
                  Everything in Pilot Model 1
                </li>
                <li className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-slate-400 shrink-0" />
                  Automatic per-page B&amp;W / Color price calculator
                </li>
                <li className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-slate-400 shrink-0" />
                  Instant Razorpay / UPI checkout before printing
                </li>
                <li className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-slate-400 shrink-0" />
                  Passport Size Photo multi-copy A4 sheet builder
                </li>
              </ul>
            </div>
            <Link
              href="/request-access?plan=model2"
              className="mt-6 flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-white/80 py-3 text-sm font-semibold text-slate-700 hover:bg-white transition"
            >
              Join Early Access
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="relative z-10 mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <h2 className="text-center text-2xl font-extrabold text-slate-950">
          Frequently Asked Questions
        </h2>
        <div className="mt-7 space-y-3">
          {[
            {
              q: 'Do my customers need to install an app or sign in?',
              a: 'No. Customers simply scan the QR code at your counter, pick files in their mobile browser, and tap Send.',
            },
            {
              q: 'What happens to sensitive customer Aadhaar or PAN photos?',
              a: 'Every file is instantly deleted from server storage the moment you print it or mark the order Done. Unprinted abandoned orders are automatically wiped within 12 hours.',
            },
            {
              q: 'Can I use Printdock on two computers in my shop?',
              a: 'Yes. Log in on both your counter PC and printing PC using the same account — the live queue stays synced across both.',
            },
            {
              q: 'Does it work with Word, Excel, and PowerPoint files?',
              a: 'Yes. Office documents are converted to PDF on the server so you can preview pages and print directly from your browser, or download if edits are needed.',
            },
          ].map((item) => (
            <details
              key={item.q}
              className="glass-card group rounded-2xl p-5"
            >
              <summary className="cursor-pointer list-none font-bold text-slate-900 flex items-center justify-between gap-4 text-sm sm:text-base">
                <span>{item.q}</span>
                <span className="text-blue-600 transition-transform duration-200 group-open:rotate-45 text-xl leading-none">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm text-slate-600 leading-relaxed">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-slate-200/80 bg-white/60 backdrop-blur px-4 py-8">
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
