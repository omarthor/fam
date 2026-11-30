import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'Familieplanen', description: 'Middag, snacks og handleliste' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nb">
      <body>{children}</body>
    </html>
  );
}
