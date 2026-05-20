import './globals.css';
import { Inter } from 'next/font/google';
import AppInit from '@/components/AppInit';

const inter = Inter({ subsets: ['latin'] });

export const metadata = {
  title: 'Quantum Alpha Terminal',
  description: 'Private Quantitative Intelligence Engine — Real-time market data, AI analytics, and prediction engine',
  robots: 'noindex, nofollow',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#020617',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark bg-slate-950 text-slate-50">
      <body className={inter.className}>
        <AppInit>{children}</AppInit>
      </body>
    </html>
  );
}
