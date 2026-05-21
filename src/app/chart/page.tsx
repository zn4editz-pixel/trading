'use client';
import { Suspense } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';

const TradingChart = dynamic(() => import('@/components/TradingChart'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-screen bg-slate-950 text-slate-500 font-mono text-sm animate-pulse">Loading chart…</div>,
});

export default function ChartPage() {
  return (
    <div className="fixed inset-0 bg-slate-950 flex flex-col z-50">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 shrink-0">
        <Link href="/dashboard" className="text-[9px] font-mono text-slate-500 hover:text-white transition-colors">
          ← Back to Dashboard
        </Link>
        <span className="text-[8px] font-mono text-slate-600">FULLSCREEN CHART</span>
      </div>
      <div className="flex-1 min-h-0">
        <Suspense fallback={null}>
          <TradingChart />
        </Suspense>
      </div>
    </div>
  );
}
