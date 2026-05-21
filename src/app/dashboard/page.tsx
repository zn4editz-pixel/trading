'use client';
import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useMarketData } from '@/lib/MarketDataContext';
import { INDEX_NAMES } from '@/lib/marketConfig';
import TradingChart from '@/components/TradingChart';
import AIAnalyticsHub from '@/components/AIAnalyticsHub';
import SavingsEngine from '@/components/SavingsEngine';
import EndOfDayReport from '@/components/EndOfDayReport';
import LearningProgress from '@/components/LearningProgress';
import AISelfLearningLoop from '@/components/AISelfLearningLoop';

const StockMarketList = dynamic(() => import('@/components/StockMarketList'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading stock data…</div>,
});
const WeeklyPredictions = dynamic(() => import('@/components/WeeklyPredictions'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading predictions…</div>,
});
const LiveMarketPrices = dynamic(() => import('@/components/LiveMarketPrices'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading price feed…</div>,
});
const AITrustEngine = dynamic(() => import('@/components/AITrustEngine'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading trust engine…</div>,
});

function WorkspaceView() {
  const { indices, isLive, stocks } = useMarketData();
  const [time, setTime] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

  return (
    <>
      <AISelfLearningLoop />

      {/* Mobile nav toggle */}
      <div className="flex md:hidden items-center justify-between mb-4">
        <button onClick={() => setSidebarOpen(!sidebarOpen)} className="px-3 py-1.5 text-[10px] font-mono bg-slate-800 border border-slate-700 rounded-lg text-slate-300">
          {sidebarOpen ? '✕ Close' : '☰ Menu'}
        </button>
        <Link href="/chart" className="px-3 py-1.5 text-[10px] font-mono bg-emerald-900/30 border border-emerald-700/40 rounded-lg text-emerald-400">
          📈 Fullscreen Chart
        </Link>
      </div>

      <div className="flex gap-6">
        {/* Sidebar for smaller screens - conditionally shown */}
        <div className={`${sidebarOpen ? 'block' : 'hidden'} md:block w-full md:w-56 lg:w-64 shrink-0 space-y-4`}>
          {/* Market Sentiment */}
          <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-4 backdrop-blur-sm">
            <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest font-mono mb-3">Market Sentiment</div>
            <div className="text-center">
              <div className="relative w-20 h-20 mx-auto mb-2">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
                  <circle cx="36" cy="36" r="30" fill="none" stroke="#1e293b" strokeWidth="6" />
                  <circle cx="36" cy="36" r="30" fill="none" stroke="currentColor" strokeWidth="6"
                    strokeDasharray={`${(sentimentScore / 100) * 188.5} 188.5`}
                    style={{ color: sentimentLabel === 'Bullish' ? '#22c55e' : sentimentLabel === 'Neutral' ? '#eab308' : '#ef4444' }}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className={`text-lg font-bold font-mono ${sentimentColor}`}>{Math.round(sentimentScore)}</span>
                </div>
              </div>
              <div className={`text-[11px] font-bold font-mono uppercase ${sentimentColor}`}>{sentimentLabel}</div>
              <div className="text-[8px] text-slate-500 mt-0.5">Real-time Composite</div>
            </div>
            <div className="mt-3 space-y-1.5">
              {nseIndex && (
                <div className="flex items-center justify-between text-[9px] font-mono px-1">
                  <span className="text-slate-500">NIFTY</span>
                  <span className="text-white font-bold">{nseIndex.price.toFixed(1)}</span>
                  <span className={nseIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}>{nseIndex.change >= 0 ? '+' : ''}{nseIndex.changePercent.toFixed(2)}%</span>
                </div>
              )}
              {spIndex && (
                <div className="flex items-center justify-between text-[9px] font-mono px-1">
                  <span className="text-slate-500">S&P 500</span>
                  <span className="text-white font-bold">{spIndex.price.toFixed(1)}</span>
                  <span className={spIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}>{spIndex.change >= 0 ? '+' : ''}{spIndex.changePercent.toFixed(2)}%</span>
                </div>
              )}
            </div>
          </div>

          {/* Sector Rotation */}
          <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-4 backdrop-blur-sm">
            <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest font-mono mb-3">⚡ Sector Rotation</div>
            <div className="space-y-2">
              {sectorChanges.map((sector, i) => (
                <div key={i} className="bg-slate-950/60 rounded-lg p-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-semibold text-slate-300">{sector.name}</span>
                    <span className={`text-[10px] font-mono font-bold ${sector.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {sector.change >= 0 ? '+' : ''}{sector.change}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-1">
                    <div className={`h-1 rounded-full transition-all duration-700 ${sector.color}`}
                      style={{ width: `${Math.min(100, Math.abs(sector.change) * 30 + 10)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <EndOfDayReport />

          <LearningProgress />

          {/* Fullscreen chart link */}
          <Link href="/chart"
            className="flex items-center justify-center gap-2 px-3 py-2.5 bg-emerald-900/20 border border-emerald-700/30 rounded-xl text-[9px] font-mono text-emerald-400 hover:bg-emerald-900/30 transition-all">
            <span>📈</span>
            <span>Open Fullscreen Chart</span>
          </Link>
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* Title bar */}
          <div className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-4 gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white">Quantum Alpha Terminal</h1>
                <span className="text-[8px] font-mono bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full border border-slate-700">v3.0 · PRO</span>
                <span className={`flex items-center gap-1 text-[8px] font-mono px-2 py-0.5 rounded-full border ${isLive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                  {isLive ? 'LIVE' : 'CACHED'}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <p className="text-[9px] md:text-[10px] text-slate-500">Real Yahoo Finance · Updates 10s</p>
                <span className="text-[8px] md:text-[9px] text-slate-600 font-mono">{time}</span>
              </div>
            </div>
            <div className="hidden md:flex items-center gap-2">
              <Link href="/chart"
                className="px-3 py-1.5 text-[9px] font-mono bg-emerald-900/30 border border-emerald-700/40 rounded-lg text-emerald-400 hover:bg-emerald-900/40 transition-all">
                📈 Fullscreen Chart
              </Link>
            </div>
          </div>

          {/* Real-time price ticker */}
          <div className="relative overflow-hidden h-7 md:h-8 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center">
            <div className="absolute left-0 top-0 bottom-0 z-10 bg-gradient-to-r from-slate-900 to-transparent w-8" />
            <div className="absolute right-0 top-0 bottom-0 z-10 bg-gradient-to-l from-slate-900 to-transparent w-8" />
            <div className="flex animate-marquee gap-6 md:gap-8 whitespace-nowrap px-4" style={{ animation: 'marquee 30s linear infinite' }}>
              {tickerItems.map((item, i) => (
                <div key={i} className="flex items-center gap-1.5 md:gap-2 text-[8px] md:text-[9px] font-mono shrink-0">
                  <span className="font-bold text-white">{item.ticker}</span>
                  <span className="text-slate-300">${item.price.toFixed(2)}</span>
                  <span className={item.change >= 0 ? 'text-emerald-400' : 'text-red-400'}>{item.change >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* Chart + Analytics grid */}
          <div className="flex flex-col xl:flex-row gap-5">
            <div className="flex-1 min-w-0 space-y-5">
              <div className="h-[400px] md:h-[500px] lg:h-[600px]">
                <TradingChart />
              </div>
              <AIAnalyticsHub marketMode="INDIAN" />
            </div>
            <div className="w-full xl:w-72 shrink-0 space-y-5">
              <SavingsEngine />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const view = searchParams.get('view') || 'workspace';

  switch (view) {
    case 'stocks':
      return <StockMarketList />;
    case 'predictions':
      return <WeeklyPredictions />;
    case 'trust':
      return <AITrustEngine />;
    case 'prices':
      return <LiveMarketPrices />;
    default:
      return <WorkspaceView />;
  }
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm">Loading terminal…</div>}>
      <DashboardContent />
    </Suspense>
  );
}
