'use client';
import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MarketDataProvider } from '@/lib/MarketDataContext';
import { startSessionMonitor, isSessionValid } from '@/lib/sessionManager';

const NAV_ITEMS = [
  { key: 'workspace', label: '🛡️ Command Workspace' },
  { key: 'stocks', label: '📋 Stock Lists' },
  { key: 'predictions', label: '📅 Weekly Predictions' },
  { key: 'trust', label: '🔍 AI Trust Engine' },
  { key: 'prices', label: '💹 Live Prices' },
] as const;

function Sidebar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeView = searchParams.get('view') || 'workspace';

  return (
    <>
      <div className="p-6 border-b border-slate-800">
        <div className="text-emerald-400 font-bold tracking-wider text-sm font-mono">QUANTUM_ALPHA_V1</div>
        <div className="text-[10px] text-slate-500 uppercase mt-0.5">Admin Core Terminal</div>
      </div>
      <nav className="flex-1 p-4 space-y-1">
        <div className="text-[10px] uppercase font-bold text-slate-500 px-3 mb-2 tracking-widest">Market Domains</div>
        {NAV_ITEMS.map(item => (
          <button
            key={item.key}
            onClick={() => router.push(`/dashboard?view=${item.key}`)}
            className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-all duration-200 ${
              activeView === item.key
                ? 'bg-slate-800/50 text-emerald-400 border border-slate-700/50 font-medium'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/20'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="p-4 border-t border-slate-800">
        <div className="flex items-center gap-2 text-[9px] text-slate-600 font-mono">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Live Market Data
        </div>
      </div>
    </>
  );
}

function SidebarFallback() {
  return (
    <>
      <div className="p-6 border-b border-slate-800">
        <div className="text-emerald-400 font-bold tracking-wider text-sm font-mono">QUANTUM_ALPHA_V1</div>
        <div className="text-[10px] text-slate-500 uppercase mt-0.5">Admin Core Terminal</div>
      </div>
      <nav className="flex-1 p-4 space-y-1">
        <div className="text-[10px] uppercase font-bold text-slate-500 px-3 mb-2 tracking-widest">Market Domains</div>
        {NAV_ITEMS.map(item => (
          <div key={item.key} className="w-full px-3 py-2 text-sm text-slate-500 rounded-lg">{item.label}</div>
        ))}
      </nav>
    </>
  );
}

function TickerBar() {
  const searchParams = useSearchParams();
  const activeView = searchParams.get('view') || 'workspace';

  return (
    <div className="h-10 bg-slate-900 border-b border-slate-800 flex items-center px-4 overflow-hidden gap-8 text-xs font-mono text-slate-400 select-none">
      <div className={`flex items-center gap-2 shrink-0 text-[9px] uppercase tracking-wider ${activeView !== 'workspace' ? 'text-slate-600' : ''}`}>
        <span className="text-slate-500">View:</span>
        <span className="text-emerald-400 font-semibold">{NAV_ITEMS.find(n => n.key === activeView)?.label || 'Workspace'}</span>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!isSessionValid()) {
      window.location.href = '/login';
      return;
    }
    return startSessionMonitor(60000);
  }, []);

  return (
    <MarketDataProvider>
      <div className="flex min-h-screen bg-slate-950 text-slate-100 overflow-hidden">
        <aside className="w-64 border-r border-slate-800 bg-slate-900/30 flex flex-col shrink-0">
          <Suspense fallback={<SidebarFallback />}>
            <Sidebar />
          </Suspense>
        </aside>

        <div className="flex-1 flex flex-col overflow-hidden">
          <Suspense fallback={<div className="h-10 bg-slate-900 border-b border-slate-800" />}>
            <TickerBar />
          </Suspense>
          <main className="flex-1 overflow-y-auto p-8">{children}</main>
        </div>
      </div>
    </MarketDataProvider>
  );
}
