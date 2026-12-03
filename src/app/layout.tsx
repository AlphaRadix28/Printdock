import type { Metadata } from 'next';
import './globals.css';

const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://printdock.tech';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: 'Printdock — Fast & Private Print Queue for Print Shops',
  description:
    'Send documents & ID cards directly to your print shop queue via QR code. Files deleted instantly — zero data saved, full privacy.',
  openGraph: {
    title: 'Printdock — Fast & Private Print Queue for Print Shops',
    description:
      'Send PDFs, Office docs & 2-in-1 ID cards via QR code. Files are deleted instantly after printing.',
    url: appUrl,
    siteName: 'Printdock',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var p=window.location.pathname;var isDarkRoute=p==="/dashboard"||p==="/settings";if(isDarkRoute){var s=localStorage.getItem("color-scheme");var m=document.querySelector('meta[name="color-scheme"]');if(m){m.content=s||"light dark";}var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}else{document.documentElement.classList.remove("dark");}}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
