'use client';
import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useMarketData } from '@/lib/MarketDataContext';
import { INDEX_NAMES } from '@/lib/marketConfig';
import TradingChart from '@/components/TradingChart';
import AIAnalyticsHub from '@/components/AIAnalyticsHub';
import SavingsEngine from '@/components/SavingsEngine';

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

  useEffect(() => {
    const t = setInterval(() => {
      setTime(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const nseIndex = indices['^NSEI'];
  const spIndex = indices['^GSPC'];

  // Real-time scrolling price ticker
  const tickerItems = useMemo(() => {
    const items: { ticker: string; price: number; change: number; changePct: number }[] = [];
    const preferred = ['^NSEI', '^BSESN', '^GSPC', '^IXIC', 'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'JPM'];
    for (const sym of preferred) {
      const q = sym.startsWith('^') ? indices[sym] : stocks[sym];
      if (q?.price && q.price > 0) items.push({ ticker: INDEX_NAMES[sym] || sym, price: q.price, change: q.change || 0, changePct: q.changePercent || 0 });
    }
    return items;
  }, [stocks, indices]);

  // Build sector changes from real stock data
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
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Real-time price ticker */}
      <div className="relative overflow-hidden h-8 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center">
        <div className="absolute left-0 top-0 bottom-0 z-10 bg-gradient-to-r from-slate-900 to-transparent w-8" />
        <div className="absolute right-0 top-0 bottom-0 z-10 bg-gradient-to-l from-slate-900 to-transparent w-8" />
        <div className="flex animate-marquee gap-8 whitespace-nowrap px-4" style={{ animation: 'marquee 30s linear infinite' }}>
          {tickerItems.map((item, i) => (
            <div key={i} className="flex items-center gap-2 text-[9px] font-mono shrink-0">
              <span className="font-bold text-white">{item.ticker}</span>
              <span className="text-slate-300">${item.price.toFixed(2)}</span>
              <span className={item.change >= 0 ? 'text-emerald-400' : 'text-red-400'}>{item.change >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">Quantum Alpha Terminal</h1>
            <span className="text-[8px] font-mono bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full border border-slate-700">v3.0 · PRO</span>
            <span className={`flex items-center gap-1 text-[8px] font-mono px-2 py-0.5 rounded-full border ${isLive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
              {isLive ? 'LIVE DATA' : 'CACHED'}
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1">
            <p className="text-[10px] text-slate-500">Real Yahoo Finance data · Updates every 10s</p>
            <span className="text-[9px] text-slate-600 font-mono">{time}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-1 border border-slate-800 bg-slate-900/20 rounded-xl p-4 backdrop-blur-sm">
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
          {/* Index cards */}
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

        <div className="lg:col-span-3 border border-slate-800 bg-slate-900/20 rounded-xl p-4 backdrop-blur-sm">
          <div className="text-[8px] font-bold text-slate-500 uppercase tracking-widest font-mono mb-3">⚡ Sector Rotation Tracker — Real</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {sectorChanges.map((sector, i) => (
              <div key={i} className="bg-slate-950/60 rounded-lg p-3 text-center animate-slide-up" style={{ animationDelay: `${i * 0.05}s` }}>
                <div className="text-[9px] font-semibold text-slate-300 mb-2 truncate">{sector.name}</div>
                <div className={`text-sm font-mono font-bold ${sector.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {sector.change >= 0 ? '+' : ''}{sector.change}%
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5 mt-2">
                  <div className={`h-1.5 rounded-full transition-all duration-700 animate-progress ${sector.color}`}
                    style={{ width: `${Math.min(100, Math.abs(sector.change) * 30 + 10)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <TradingChart />
          <AIAnalyticsHub marketMode="INDIAN" />
        </div>
        <div className="space-y-6">
          <SavingsEngine />
        </div>
      </div>
    </div>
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
