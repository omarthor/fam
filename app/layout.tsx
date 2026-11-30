import type { ReactNode } from 'react';
import './globals.css';

export const metadata = {
  title: 'Familieplanen',
  description: 'Middag, snacks og handleliste',
  applicationName: 'Fam',
  appleWebApp: { capable: true, title: 'Fam', statusBarStyle: 'default' as const },
};
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content' as const,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf8f5' },
    { media: '(prefers-color-scheme: dark)', color: '#161614' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb">
      <body>{children}</body>
    </html>
  );
}
