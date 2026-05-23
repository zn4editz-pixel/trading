'use client';
import React, { useState, useEffect, useMemo, Suspense, useCallback, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useMarketData } from '@/lib/MarketDataContext';
import { INDEX_NAMES } from '@/lib/marketConfig';
const AIAnalyticsHub = dynamic(() => import('@/components/AIAnalyticsHub'), {
  ssr: false, loading: () => <div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm animate-pulse">Loading AI analytics…</div>,
});
const EndOfDayReport = dynamic(() => import('@/components/EndOfDayReport'), {
  ssr: false, loading: () => null,
});
const LearningProgress = dynamic(() => import('@/components/LearningProgress'), {
  ssr: false, loading: () => null,
});
const AISelfLearningLoop = dynamic(() => import('@/components/AISelfLearningLoop'), {
  ssr: false, loading: () => null,
});
import { getSessionCookie, getSessionRole, generateGuestCode, getGuestCodes, revokeGuestCode, destroySessionCookie } from '@/lib/sessionManager';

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

const SmoothTicker = React.memo(function SmoothTicker({ items }: { items: { ticker: string; price: number; change: number; changePct: number }[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const posRef = useRef(0);
  const rafRef = useRef(0);
  const itemsRef = useRef(items);
  const cellsRef = useRef<(HTMLDivElement | null)[]>([]);
  itemsRef.current = items;

  // requestAnimationFrame scroll loop (independent of React renders)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || items.length === 0) return;
    posRef.current = 0;
    const step = () => {
      posRef.current -= 0.6;
      const half = el.scrollWidth / 2;
      if (Math.abs(posRef.current) >= half) posRef.current = 0;
      el.style.transform = `translateX(${posRef.current}px)`;
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [items.length]);

  // Imperative DOM update before paint — no React re-render stutter
  // eslint-disable-next-line react-hooks/rules-of-hooks
  React.useLayoutEffect(() => {
    const current = itemsRef.current;
    for (let i = 0; i < current.length; i++) {
      const cell = cellsRef.current[i];
      if (!cell) continue;
      const spans = cell.querySelectorAll('span');
      if (spans.length >= 3) {
        const d = current[i];
        spans[1].textContent = `$${d.price.toFixed(2)}`;
        spans[2].textContent = `${d.change >= 0 ? '+' : ''}${d.changePct.toFixed(2)}%`;
        spans[2].className = d.change >= 0 ? 'text-emerald-400 price-change' : 'text-red-400 price-change';
      }
    }
  });

  const doubled = useMemo(() => [...items, ...items], [items]);

  return (
    <div ref={scrollRef} className="flex whitespace-nowrap" style={{ willChange: 'transform' }}>
      {doubled.map((item, i) => (
        <div key={i} ref={el => { cellsRef.current[i] = el; }}
          className="flex items-center gap-1 sm:gap-2 sm:gap-4 text-[7px] sm:text-[8px] font-mono shrink-0 px-2 sm:px-4">
          <span className="font-bold text-white">{item.ticker}</span>
          <span className="text-slate-300">${item.price.toFixed(2)}</span>
          <span className={`${item.change >= 0 ? 'text-emerald-400' : 'text-red-400'} price-change`}>{item.change >= 0 ? '+' : ''}{item.changePct.toFixed(2)}%</span>
        </div>
      ))}
    </div>
  );
}, (prev, next) => {
  if (prev.items.length !== next.items.length) return false;
  for (let i = 0; i < prev.items.length; i++) {
    const a = prev.items[i], b = next.items[i];
    if (a.price !== b.price || a.change !== b.change || a.changePct !== b.changePct) return false;
  }
  return true;
});

function WorkspaceView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { indices, isLive, stocks } = useMarketData();
  const [time, setTime] = useState('');
  const [mounted, setMounted] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [now, setNow] = useState(0);

  useEffect(() => {
    setMounted(true);
    const role = getSessionRole();
    setIsAdmin(role === 'admin');
    if (role === 'guest') {
      const s = getSessionCookie();
      setGuestName(s?.name || s?.email?.replace('guest:', '') || 'Guest');
    }
  }, []);

  const view = (searchParams.get('view') as NavView) || 'overview';

  const setView = useCallback((v: NavView) => {
    router.push(`/dashboard?view=${v}`);
  }, [router]);

  const session = useMemo(() => (mounted ? getSessionCookie() : null), [now, mounted]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => {
      setTime(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
      setNow(Date.now());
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

  const navItems: { id: NavView; icon: string; label: string }[] = useMemo(() => {
    const adminNav = [
      { id: 'overview' as NavView, icon: '📊', label: 'Dashboard' },
      { id: 'chart' as NavView, icon: '📈', label: 'Fullscreen Chart' },
      { id: 'stocks' as NavView, icon: '💹', label: 'Stock Lists' },
      { id: 'predictions' as NavView, icon: '🎯', label: 'Predictions' },
      { id: 'trust' as NavView, icon: '🔐', label: 'AI Trust Engine' },
      { id: 'prices' as NavView, icon: '💰', label: 'Live Prices' },
    ];
    const guestNav = [
      { id: 'overview' as NavView, icon: '📊', label: 'Dashboard' },
      { id: 'chart' as NavView, icon: '📈', label: 'Fullscreen Chart' },
      { id: 'prices' as NavView, icon: '💰', label: 'Live Prices' },
    ];
    if (!mounted) return adminNav;
    return isAdmin ? adminNav : guestNav;
  }, [mounted, isAdmin]);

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
        <div className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-2 sm:p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">NIFTY 50</div>
              {nseIndex ? (
                <div className="flex items-baseline gap-1 sm:gap-2 mt-1">
                  <span className="text-base sm:text-lg font-bold font-mono text-white">{nseIndex.price.toFixed(1)}</span>
                  <span className={`text-[9px] sm:text-[10px] font-mono font-bold ${nseIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{nseIndex.change >= 0 ? '+' : ''}{nseIndex.changePercent.toFixed(2)}%</span>
                </div>
              ) : <div className="text-[9px] text-slate-600 mt-2 font-mono">Loading…</div>}
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-2 sm:p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">S&P 500</div>
              {spIndex ? (
                <div className="flex items-baseline gap-1 sm:gap-2 mt-1">
                  <span className="text-base sm:text-lg font-bold font-mono text-white">{spIndex.price.toFixed(1)}</span>
                  <span className={`text-[9px] sm:text-[10px] font-mono font-bold ${spIndex.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{spIndex.change >= 0 ? '+' : ''}{spIndex.changePercent.toFixed(2)}%</span>
                </div>
              ) : <div className="text-[9px] text-slate-600 mt-2 font-mono">Loading…</div>}
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-2 sm:p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">Market Sentiment</div>
              <div className="flex items-center gap-1 sm:gap-2 mt-1">
                <div className={`text-base sm:text-lg font-bold font-mono ${sentimentColor}`}>{Math.round(sentimentScore)}</div>
                <div className={`text-[8px] sm:text-[9px] font-bold font-mono uppercase ${sentimentColor}`}>{sentimentLabel}</div>
              </div>
            </div>
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-2 sm:p-3">
              <div className="text-[7px] font-mono text-slate-500 uppercase tracking-wider">Status</div>
              <div className="flex items-center gap-1 sm:gap-2 mt-1">
                <span className={`h-1.5 sm:h-2 w-1.5 sm:w-2 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                <span className="text-[9px] sm:text-[10px] font-mono text-white">{isLive ? 'LIVE DATA' : 'CACHED'}</span>
              </div>
            </div>
          </div>

          <AIAnalyticsHub marketMode="INDIAN" />

          {/* Supplementary widgets below main dashboard */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            <EndOfDayReport />
            {mounted && isAdmin && <LearningProgress />}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {mounted && isAdmin && <ShareAccessPanel />}
            <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3 sm:p-4">
              <div className="text-[7px] font-bold text-slate-500 uppercase tracking-widest font-mono mb-2 sm:mb-3">Sector Performance</div>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {sectorChanges.map((sector, i) => (
                  <div key={i} className="flex items-center justify-between bg-slate-950/30 rounded-lg px-2 sm:px-3 py-1.5 sm:py-2 border border-slate-800/50">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${sector.color}`} />
                      <span className="text-[8px] sm:text-[9px] font-mono text-slate-400">{sector.name}</span>
                    </div>
                    <span className={`text-[8px] sm:text-[9px] font-bold font-mono ${sector.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{sector.change >= 0 ? '+' : ''}{sector.change}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }
  };

  return (
    <>
      {mounted && isAdmin && <AISelfLearningLoop />}
      <div className="max-w-7xl mx-auto px-1 sm:px-4 lg:px-6">
        {/* Horizontal tab bar — replaces old sidebar nav */}
        <div className="flex gap-1 overflow-x-auto pb-1 -mx-1 sm:mx-0 scrollbar-none mb-3 sm:mb-4">
          {navItems.map(item => (
            <button key={item.id} onClick={() => item.id === 'chart' ? setView('chart') : setView(item.id)}
              className={`shrink-0 px-2 sm:px-3 py-1.5 sm:py-2 text-[9px] sm:text-[10px] font-mono rounded-lg transition-all flex items-center gap-1 sm:gap-1.5 ${
                view === item.id ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'text-slate-400 hover:bg-slate-800/50 hover:text-white border border-transparent'
              }`}>
              <span>{item.icon}</span>
              <span className="hidden xs:inline sm:inline">{item.label}</span>
            </button>
          ))}
        </div>

        {/* Real-time ticker — smooth rAF scrolling, no CSS animation stutter */}
        <div className="relative overflow-hidden h-6 sm:h-7 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center mb-3 sm:mb-4">
          <div className="absolute left-0 top-0 bottom-0 z-10 bg-gradient-to-r from-slate-900 to-transparent w-6 sm:w-8 pointer-events-none" />
          <div className="absolute right-0 top-0 bottom-0 z-10 bg-gradient-to-l from-slate-900 to-transparent w-6 sm:w-8 pointer-events-none" />
          <SmoothTicker items={tickerItems} />
        </div>

        {/* Guest welcome banner */}
        {mounted && !isAdmin && session && (
          <div className="mb-3 sm:mb-4 flex items-center gap-2 bg-gradient-to-r from-blue-500/5 to-indigo-500/5 border border-blue-500/20 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 flex items-center justify-center text-white text-[8px] sm:text-[10px] font-bold font-mono shrink-0">
              {guestName.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[9px] sm:text-[10px] font-bold font-mono text-white truncate">Welcome, {guestName}</div>
              <div className="text-[7px] font-mono text-blue-400/70">Limited guest access · session expires in real-time</div>
            </div>
            <button onClick={() => { destroySessionCookie(); window.location.href = '/login'; }}
              className="text-[7px] sm:text-[8px] font-mono text-slate-500 hover:text-white px-2 py-1 rounded-lg border border-slate-700/50 hover:border-slate-600 transition-all shrink-0">
              Logout
            </button>
          </div>
        )}

        {/* Admin controls bar */}
        {mounted && isAdmin && (
          <div className="mb-3 sm:mb-4 flex items-center justify-end gap-2">
            <button onClick={() => { destroySessionCookie(); window.location.href = '/login'; }}
              className="text-[7px] sm:text-[8px] font-mono text-slate-500 hover:text-white px-2 py-1 rounded-lg border border-slate-700/50 hover:border-slate-600 transition-all">
              Logout
            </button>
          </div>
        )}

        {/* Title bar */}
          <div className="flex items-center flex-wrap justify-between gap-2 border-b border-slate-800 pb-2 sm:pb-3 mb-4 sm:mb-5">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-white font-mono truncate">
              {view === 'overview' ? '📊 Dashboard Overview' :
               view === 'chart' ? '' :
               view === 'stocks' ? '💹 Stock Market Lists' :
               view === 'predictions' ? '🎯 AI Predictions' :
               view === 'trust' ? '🔐 AI Trust Engine' :
               view === 'prices' ? '💰 Live Market Prices' : '📊 Dashboard'}
            </h1>
            <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5">
              <span className="text-[7px] sm:text-[9px] text-slate-500 font-mono">Yahoo live feed · 1s (incl. pre/post-market & 1m trades)</span>
              <span className="text-[8px] text-slate-600 font-mono">{time}</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {mounted && !isAdmin && session ? (() => {
              const remaining = Math.max(0, session.expiresAt - now);
              const h = Math.floor(remaining / 3600000);
              const m = Math.floor((remaining % 3600000) / 60000);
              const s = Math.floor((remaining % 60000) / 1000);
              return (
                <span className="flex items-center gap-1.5 text-[7px] sm:text-[8px] font-mono px-2 py-1 rounded-full border bg-blue-500/10 text-blue-400 border-blue-500/20">
                  <span className="hidden sm:inline text-blue-300">{guestName}:</span>
                  <span className="font-bold tracking-wider tabular-nums">{String(h).padStart(2,'0')}:{String(m).padStart(2,'0')}:{String(s).padStart(2,'0')}</span>
                </span>
              );
            })() : (
              <span className={`flex items-center gap-1 text-[7px] sm:text-[8px] font-mono px-1.5 sm:px-2 py-0.5 rounded-full border ${isLive ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20'}`}>
                <span className={`h-1 sm:h-1.5 w-1 sm:w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                {isLive ? 'LIVE' : 'CACHED'}
              </span>
            )}
          </div>
        </div>

        {renderMainContent()}
      </div>
    </>
  );
}

const TradingChartInner = dynamic(() => import('@/components/TradingChart'), {
  ssr: false,
  loading: () => <div className="flex items-center justify-center h-screen text-slate-500 font-mono text-sm animate-pulse">Loading chart…</div>,
});

function ShareAccessPanel() {
  const [codes, setCodes] = useState<{ code: string; label: string; createdAt: number; expiresAt: number; used: boolean }[]>([]);
  const [label, setLabel] = useState('');
  const [duration, setDuration] = useState(3600000);
  const [newCode, setNewCode] = useState('');
  const [now, setNow] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setCodes(getGuestCodes());
      setNow(Date.now());
    }, 0);
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
    };
  }, []);

  const refresh = () => setCodes(getGuestCodes());

  const handleGenerate = () => {
    if (!label.trim()) return;
    const guest = generateGuestCode(label.trim(), duration);
    setNewCode(guest.code);
    setLabel('');
    refresh();
  };

  const formatTime = (ms: number) => {
    const diff = ms - (now || ms);
    if (diff <= 0) return 'Expired';
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
  };

  const activeCodes = codes.filter(c => !c.used && c.expiresAt > (now || c.expiresAt));
  const expiredCodes = codes.filter(c => c.used || c.expiresAt <= (now || c.expiresAt));

  return (
    <div className="border border-slate-800 bg-slate-900/20 rounded-xl p-3 sm:p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[7px] font-bold text-slate-500 uppercase tracking-widest font-mono">🎟 Share Access</div>
        <span className="text-[7px] font-mono text-slate-600">{activeCodes.length} active</span>
      </div>
      <div className="space-y-2">
        <input value={label} onChange={e => setLabel(e.target.value)}
          placeholder="Friend's name"
          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 sm:py-1.5 text-[8px] sm:text-[9px] font-mono text-white placeholder-slate-700 focus:outline-none focus:border-emerald-500/50" />
        <div className="flex gap-1">
          {[{ label: '1h', ms: 3600000 }, { label: '6h', ms: 21600000 }, { label: '24h', ms: 86400000 }, { label: '3d', ms: 259200000 }, { label: '7d', ms: 604800000 }].map(opt => (
            <button key={opt.label} onClick={() => setDuration(opt.ms)}
              className={`flex-1 py-1 text-[7px] font-bold font-mono rounded border transition-all ${duration === opt.ms ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-slate-800/50 text-slate-500 border-slate-700 hover:border-slate-600'}`}>
              {opt.label}
            </button>
          ))}
        </div>
        <button onClick={handleGenerate} disabled={!label.trim()}
          className="w-full py-1 sm:py-1.5 text-[8px] sm:text-[9px] font-bold font-mono bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 disabled:cursor-not-allowed text-white rounded-lg transition-all">
          + Generate Code
        </button>
      </div>
      {newCode && (
        <div className="mt-2 p-2 sm:p-3 bg-emerald-950/30 border border-emerald-800/50 rounded-lg text-center">
          <div className="text-[6px] font-mono text-emerald-500">Share this code:</div>
          <div className="text-[10px] font-bold font-mono text-emerald-400 tracking-[0.3em] mt-0.5">{newCode}</div>
          <button onClick={() => { navigator.clipboard.writeText(newCode); setNewCode(''); }}
            className="text-[7px] font-mono text-slate-500 mt-0.5 hover:text-white transition-all">
            📋 Copy & dismiss
          </button>
        </div>
      )}
      {activeCodes.length > 0 && (
        <div className="mt-2 space-y-1">
          <div className="text-[6px] font-bold text-slate-600 uppercase tracking-wider font-mono">Active ({activeCodes.length})</div>
          {activeCodes.map(g => (
            <div key={g.code} className="flex items-center justify-between bg-slate-950/40 rounded px-1.5 sm:px-2 py-1.5 border border-slate-800/50 hover:border-slate-700/50 transition-all">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/70" />
                  <div className="text-[7px] sm:text-[8px] font-bold font-mono text-white truncate">{g.label}</div>
                </div>
                <div className="text-[6px] font-mono text-slate-600 mt-0.5">
                  <span className="text-blue-400/70 tracking-wider">{g.code}</span>
                  <span className="mx-1">·</span>
                  <span className="tabular-nums">{formatTime(g.expiresAt)}</span>
                </div>
              </div>
              <button onClick={() => { revokeGuestCode(g.code); refresh(); }}
                className="text-[8px] text-red-500/70 hover:text-red-400 ml-1 shrink-0 px-1 py-1 rounded hover:bg-red-500/10 transition-all">✕</button>
            </div>
          ))}
        </div>
      )}
      {expiredCodes.length > 0 && (
        <div className="mt-2 text-[6px] font-mono text-slate-600 text-center">
          {expiredCodes.length} expired/used codes
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-64 text-slate-500 font-mono text-sm">Loading terminal…</div>}>
      <WorkspaceView />
    </Suspense>
  );
}
