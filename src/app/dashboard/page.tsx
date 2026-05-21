'use client';
import React, { useState, useEffect, useMemo, Suspense, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useMarketData } from '@/lib/MarketDataContext';
import { INDEX_NAMES } from '@/lib/marketConfig';
import AIAnalyticsHub from '@/components/AIAnalyticsHub';
import EndOfDayReport from '@/components/EndOfDayReport';
import LearningProgress from '@/components/LearningProgress';
import AISelfLearningLoop from '@/components/AISelfLearningLoop';

const StockMarketList = dynamic(() => import('@/components/StockMarketList'), {
  ssr: false, loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading stock data…</div>,
});
const WeeklyPredictions = dynamic(() => import('@/components/WeeklyPredictions'), {
  ssr: false, loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading predictions…</div>,
});
const LiveMarketPrices = dynamic(() => import('@/components/LiveMarketPrices'), {
  ssr: false, loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading price feed…</div>,
});
const AITrustEngine = dynamic(() => import('@/components/AITrustEngine'), {
  ssr: false, loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading trust engine…</div>,
});

type NavView = 'overview' | 'chart' | 'stocks' | 'predictions' | 'trust' | 'prices';

function WorkspaceView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { indices, isLive, stocks } = useMarketData();
  const [time, setTime] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const view = (searchParams.get('view') as NavView) || 'overview';

  const setView = useCallback((v: NavView) => {
    router.push(`/dashboard?view=${v}`);
    setSidebarOpen(false);
  }, [router]);

  useEffect(() => {
    const t = setInterval(() => {
      setTime(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const nseIndex = indices['^NSEI'];
  const spIndex = indices['^GSPC'];

  const tickerItems = useMemo(() => {
    const items: { ticker: string; price: number; change: number; changePct: number }[] = [];
    const preferred = ['^NSEI', '^BSESN', '^GSPC', '^IXIC', 'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'JPM'];
    for (const sym of preferred) {
      const q = sym.startsWith('^') ? indices[sym] : stocks[sym];
      if (q?.price && q.price > 0) items.push({ ticker: INDEX_NAMES[sym] || sym, price: q.price, change: q.change || 0, changePct: q.changePercent || 0 });
    }
    return items;
  }, [stocks, indices]);

  const sectorChanges = useMemo(() => {
    const techStocks = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'META'];
    const bankStocks = ['HDFCBANK', 'ICICIBANK', 'SBIN', 'KOTAKBANK', 'AXISBANK', 'JPM'];
    const pharmaStocks = ['JNJ', 'UNH'];
    const energyStocks = ['RELIANCE', 'ONGC'];
    const autoStocks = ['MARUTI', 'TSLA'];
    const fmcgStocks = ['ITC', 'TITAN', 'WMT'];
    const avgChange = (tickers: string[]) => {
      const vals = tickers.map(t => stocks[t]?.changePercent).filter(Boolean) as number[];
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    };
    return [
      { name: 'Technology', change: parseFloat(avgChange(techStocks).toFixed(1)), color: 'bg-blue-500' },
      { name: 'Banking', change: parseFloat(avgChange(bankStocks).toFixed(1)), color: 'bg-green-500' },
      { name: 'Pharma', change: parseFloat(avgChange(pharmaStocks).toFixed(1)), color: 'bg-red-400' },
      { name: 'FMCG', change: parseFloat(avgChange(fmcgStocks).toFixed(1)), color: 'bg-yellow-500' },
      { name: 'Auto', change: parseFloat(avgChange(autoStocks).toFixed(1)), color: 'bg-purple-500' },
      { name: 'Energy', change: parseFloat(avgChange(energyStocks).toFixed(1)), color: 'bg-orange-500' },
    ];
  }, [stocks]);

  const sentimentScore = useMemo(() => {
    const total = sectorChanges.reduce((s, sec) => s + sec.change, 0);
    return Math.min(100, Math.max(0, (total / sectorChanges.length) * 10 + 50));
  }, [sectorChanges]);

  const sentimentLabel = sentimentScore > 60 ? 'Bullish' : sentimentScore > 45 ? 'Neutral' : 'Bearish';
  const sentimentColor = sentimentLabel === 'Bullish' ? 'text-emerald-400' : sentimentLabel === 'Neutral' ? 'text-yellow-400' : 'text-red-400';

  const navItems: { id: NavView; icon: string; label: string }[] = [
    { id: 'overview', icon: '📊', label: 'Dashboard' },
    { id: 'chart', icon: '📈', label: 'Fullscreen Chart' },
    { id: 'stocks', icon: '💹', label: 'Stock Lists' },
    { id: 'predictions', icon: '🎯', label: 'Predictions' },
    { id: 'trust', icon: '🔐', label: 'AI Trust Engine' },
    { id: 'prices', icon: '💰', label: 'Live Prices' },
  ];

  const renderMainContent = () => {
    switch (view) {
      case 'chart':
        return (
          <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 shrink-0">
              <button onClick={() => setView('overview')} className="text-[9px] font-mono text-slate-500 hover:text-white transition-colors">← Back to Dashboard</button>
              <span className="text-[8px] font-mono text-slate-600">FULLSCREEN CHART</span>
            </div>
            <div className="flex-1 min-h-0">
              <TradingChartInner />
            </div>
          </div>
        );
      case 'stocks': return <StockMarketList />;
      case 'predictions': return <WeeklyPredictions />;
      case 'trust': return <AITrustEngine />;
      case 'prices': return <LiveMarketPrices />;
      default: return (
        <div className="space-y-5">
          {/* Quick stats row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">NIFTY 50</div>
              {nseIndex ? (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-lg font-bold font-mono text-white">{nseIndex.price.toFixed(1)}</span>
                  <span className={`text-[10px] font-mono font-bold ${nseIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{nseIndex.change >= 0 ? '+' : ''}{nseIndex.changePercent.toFixed(2)}%</span>
                </div>
              ) : <div className="text-[9px] text-slate-600 mt-2 font-mono">Loading…</div>}
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">S&P 500</div>
              {spIndex ? (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-lg font-bold font-mono text-white">{spIndex.price.toFixed(1)}</span>
                  <span className={`text-[10px] font-mono font-bold ${spIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{spIndex.change >= 0 ? '+' : ''}{spIndex.changePercent.toFixed(2)}%</span>
                </div>
              ) : <div className="text-[9px] text-slate-600 mt-2 font-mono">Loading…</div>}
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">Market Sentiment</div>
              <div className="flex items-center gap-2 mt-1">
                <div className={`text-lg font-bold font-mono ${sentimentColor}`}>{Math.round(sentimentScore)}</div>
                <div className={`text-[9px] font-bold font-mono uppercase ${sentimentColor}`}>{sentimentLabel}</div>
              </div>
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">Status</div>
              <div className="flex items-center gap-2 mt-1">
                <span className={`h-2 w-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                <span className="text-[10px] font-mono text-white">{isLive ? 'LIVE DATA' : 'CACHED'}</span>
              </div>
            </div>
          </div>

          {/* AI Analytics Hub - the main intelligence panel */}
          <AIAnalyticsHub marketMode="INDIAN" />
        </div>
      );
    }
  };

  return (
    <>
      <AISelfLearningLoop />

      {/* Mobile top bar */}
      <div className="flex md:hidden items-center justify-between mb-4 gap-2">
        <button onClick={() => setSidebarOpen(!sidebarOpen)}
          className="px-3 py-1.5 text-[10px] font-mono bg-slate-800 border border-slate-700 rounded-lg text-slate-300 whitespace-nowrap">
          {sidebarOpen ? '✕ Close' : '☰ Menu'}
        </button>
        <div className="flex items-center gap-1.5 text-[8px] font-mono text-slate-500 truncate">
          <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
          {view === 'overview' ? 'Dashboard' : view.charAt(0).toUpperCase() + view.slice(1)}
        </div>
      </div>

      {/* Real-time ticker */}
      <div className="relative overflow-hidden h-6 md:h-7 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center mb-4">
        <div className="absolute left-0 top-0 bottom-0 z-10 bg-gradient-to-r from-slate-900 to-transparent w-8" />
        <div className="absolute right-0 top-0 bottom-0 z-10 bg-gradient-to-l from-slate-900 to-transparent w-8" />
        <div className="flex animate-marquee gap-6 md:gap-8 whitespace-nowrap px-4" style={{ animation: 'marquee 40s linear infinite' }}>
          {tickerItems.map((item, i) => (
            <div key={i} className="flex items-center gap-1.5 md:gap-2 text-[7px] md:text-[8px] font-mono shrink-0">
              <span className="font-bold text-white">{item.ticker}</span>
              <span className="text-slate-300">${item.price.toFixed(2)}</span>
              <span className={item.change >= 0 ? 'text-emerald-400' : 'text-red-400'}>{item.change >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-5">
        {/* Sidebar navigation */}
        <div className={`${sidebarOpen ? 'fixed inset-0 z-40 flex' : 'hidden'} md:relative md:flex md:w-56 lg:w-64 shrink-0`}>
          <div className={`${sidebarOpen ? 'block w-64 bg-slate-950 border-r border-slate-800 p-4 overflow-y-auto' : 'w-full'} md:block md:w-full space-y-3`}>
            {/* Nav links */}
            <div className="space-y-1">
              {navItems.map(item => (
                <button key={item.id} onClick={() => item.id === 'chart' ? setView('chart') : setView(item.id)}
                  className={`w-full text-left px-3 py-2 text-[10px] font-mono rounded-lg transition-all flex items-center gap-2 ${
                    view === item.id ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'text-slate-400 hover:bg-slate-800/50 hover:text-white border border-transparent'
                  }`}>
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-3">
              <EndOfDayReport />
              <LearningProgress />
            </div>

            {/* Sector mini cards */}
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3">
              <div className="text-[7px] font-bold text-slate-500 uppercase tracking-widest font-mono mb-2">Sectors</div>
              <div className="space-y-1.5">
                {sectorChanges.map((sector, i) => (
                  <div key={i} className="flex items-center justify-between text-[8px] font-mono">
                    <span className="text-slate-400">{sector.name}</span>
                    <span className={`font-bold ${sector.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{sector.change >= 0 ? '+' : ''}{sector.change}%</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Close sidebar overlay */}
            {sidebarOpen && (
              <div className="fixed inset-0 bg-black/50 -z-10 md:hidden" onClick={() => setSidebarOpen(false)} />
            )}
          </div>
        </div>

        {/* Main content area */}
        <div className="flex-1 min-w-0">
          {/* Title bar */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-5">
            <div>
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-white font-mono">
                {view === 'overview' ? '📊 Dashboard Overview' :
                 view === 'chart' ? '' :
                 view === 'stocks' ? '💹 Stock Market Lists' :
                 view === 'predictions' ? '🎯 AI Predictions' :
                 view === 'trust' ? '🔐 AI Trust Engine' :
                 view === 'prices' ? '💰 Live Market Prices' : '📊 Dashboard'}
              </h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-[8px] md:text-[9px] text-slate-500 font-mono">Real Yahoo Finance · Updates 10s</span>
                <span className="text-[8px] text-slate-600 font-mono">{time}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`flex items-center gap-1 text-[8px] font-mono px-2 py-0.5 rounded-full border ${isLive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                {isLive ? 'LIVE' : 'CACHED'}
              </span>
            </div>
          </div>

          {renderMainContent()}
        </div>
      </div>
    </>
  );
}

// Separate component so TradingChart can be dynamically loaded
const TradingChartInner = dynamic(() => import('@/components/TradingChart'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-screen text-slate-500 font-mono text-sm animate-pulse">Loading chart…</div>,
});

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm">Loading terminal…</div>}>
      <WorkspaceView />
    </Suspense>
  );
}
