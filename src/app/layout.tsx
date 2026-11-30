import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Printdock — Fast & Private Print Queue for Print Shops',
  description:
    'Send documents & ID cards directly to your print shop queue via QR code. Auto-deleted 30 minutes after printing.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var m=document.querySelector('meta[name="color-scheme"]');if(m){m.content=localStorage.getItem("color-scheme")||"light dark";}}catch(e){}`,
          }}
        />
      </head>
      <body className="font-sans bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
