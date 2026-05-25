'use client';
import React, { Suspense, useEffect, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MarketDataProvider } from '@/lib/MarketDataContext';
import MarketStatusBar from '@/components/MarketStatusBar';
import MacroShockBanner from '@/components/MacroShockBanner';
import { startSessionMonitor, isSessionValid } from '@/lib/sessionManager';
import { TerminalIcon, type IconName } from '@/components/icons/TerminalIcons';

const NAV_ITEMS: { key: string; label: string; icon: IconName }[] = [
  { key: 'workspace', label: 'Command Workspace', icon: 'shield' },
  { key: 'stocks', label: 'Stock Lists', icon: 'list' },
  { key: 'predictions', label: 'Weekly Predictions', icon: 'calendar' },
  { key: 'trust', label: 'AI Trust Engine', icon: 'search' },
  { key: 'prices', label: 'Live Prices', icon: 'stocks' },
];

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeView = searchParams.get('view') || 'overview';
  const [, startNav] = useTransition();

  return (
    <>
      <div className="p-4 sm:p-6 border-b border-slate-800">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className={`text-emerald-400 font-bold tracking-wider font-mono ${collapsed ? 'text-[10px]' : 'text-sm'}`}>
              {collapsed ? 'QA' : 'QUANTUM_ALPHA_V1'}
            </div>
            {!collapsed && (
              <div className="text-[10px] text-slate-500 uppercase mt-0.5">Admin Core Terminal</div>
            )}
          </div>
          <button onClick={onToggle}
            className="text-slate-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800/50 hidden lg:flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <span className="text-[12px]">{collapsed ? '→' : '←'}</span>
          </button>
        </div>
      </div>
      <nav className="flex-1 p-2 sm:p-4 space-y-0.5 sm:space-y-1" role="navigation" aria-label="Dashboard navigation">
        {!collapsed && (
          <div className="text-[10px] uppercase font-bold text-slate-500 px-3 mb-2 tracking-widest">Market Domains</div>
        )}
        {NAV_ITEMS.map(item => (
          <button
            key={item.key}
            onClick={() => startNav(() => router.push(`/dashboard?view=${item.key === 'workspace' ? 'overview' : item.key}`, { scroll: false }))}
            className={`w-full text-left rounded-lg transition-all duration-200 flex items-center gap-2 ${
              collapsed ? 'justify-center px-2 py-2' : 'px-3 py-2'
            } ${
              activeView === item.key || (item.key === 'workspace' && (activeView === 'overview' || !searchParams.get('view')))
                ? 'bg-slate-800/50 text-emerald-400 border border-slate-700/50 font-medium'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/20'
            }`}
            title={collapsed ? item.label : undefined}
            aria-current={activeView === item.key ? 'page' : undefined}
          >
            <TerminalIcon name={item.icon} size={14} className={activeView === item.key ? 'text-emerald-400 shrink-0' : 'text-slate-500 shrink-0'} />
            {!collapsed && (
              <span className="text-[10px] sm:text-sm">{item.label}</span>
            )}
          </button>
        ))}
      </nav>
      <div className="p-3 sm:p-4 border-t border-slate-800">
        {collapsed ? (
          <div className="flex justify-center">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[9px] text-slate-600 font-mono">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Live Market Data
          </div>
        )}
      </div>
    </>
  );
}

function SidebarFallback({ collapsed }: { collapsed: boolean }) {
  return (
    <>
      <div className="p-4 sm:p-6 border-b border-slate-800">
        <div className={`text-emerald-400 font-bold tracking-wider font-mono ${collapsed ? 'text-[10px]' : 'text-sm'}`}>
          {collapsed ? 'QA' : 'QUANTUM_ALPHA_V1'}
        </div>
      </div>
      <nav className="flex-1 p-2 sm:p-4 space-y-0.5 sm:space-y-1">
        {NAV_ITEMS.map(item => (
          <div key={item.key}
            className={`w-full text-slate-500 rounded-lg ${collapsed ? 'px-2 py-2 text-center' : 'px-3 py-2 text-sm'}`}>
            {collapsed ? <TerminalIcon name={item.icon} size={14} className="text-slate-500 mx-auto" /> : item.label}
          </div>
        ))}
      </nav>
    </>
  );
}

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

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
        <button onClick={() => setSidebarCollapsed(c => !c)}
          className="fixed bottom-4 left-4 z-50 lg:hidden bg-slate-900 border border-slate-700 rounded-xl p-2.5 shadow-2xl hover:bg-slate-800 transition-colors"
          aria-label="Toggle sidebar">
          <span className="text-[10px] font-mono font-bold">{sidebarCollapsed ? 'MENU' : 'CLOSE'}</span>
        </button>

        <aside className={`transition-all duration-300 border-r border-slate-800 bg-slate-900/30 flex flex-col shrink-0 overflow-hidden ${
          sidebarCollapsed ? 'w-0 lg:w-12' : 'w-48 sm:w-56 lg:w-64'
        }`} role="complementary" aria-label="Sidebar navigation">
          <Suspense fallback={<SidebarFallback collapsed={sidebarCollapsed} />}>
            <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(c => !c)} />
          </Suspense>
        </aside>

        <div className="flex-1 flex flex-col overflow-hidden">
          <main className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-8">
            <MacroShockBanner />
            <MarketStatusBar />
            {children}
          </main>
        </div>
      </div>
    </MarketDataProvider>
  );
}
