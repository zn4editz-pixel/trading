'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';

interface Candle { time: string; open: number; high: number; low: number; close: number; volume: number; }

export default function TradingChart({ marketMode }: { marketMode: 'INDIAN' | 'INTERNATIONAL' }) {
  const { indices } = useMarketData();
  const [candles, setCandles] = useState<Candle[]>([]);
  const [currentPrice, setCurrentPrice] = useState(0);
  const [changePercent, setChangePercent] = useState(0);

  const nseIndex = indices['^NSEI'];
  const spIndex = indices['^GSPC'];
  const basePrice = marketMode === 'INDIAN' ? (nseIndex?.prevClose || 24342) : (spIndex?.prevClose || 6817);
  const livePrice = marketMode === 'INDIAN' ? nseIndex?.price : spIndex?.price;

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    let price = basePrice;
    const initial: Candle[] = [];
    for (let i = 29; i >= 0; i--) {
      const open = price;
      const delta = (Math.random() - 0.45) * 60;
      const close = Math.round((open + delta) * 100) / 100;
      const high = Math.max(open, close) + Math.random() * 20;
      const low = Math.min(open, close) - Math.random() * 20;
      const volume = Math.floor(1000000 + Math.random() * 15000000);
      initial.push({ time: `${9 + Math.floor(i / 2)}:${i % 2 === 0 ? '00' : '30'}`, open, high, low, close, volume });
      price = close;
    }
    setCandles(initial);
    setCurrentPrice(price);
    setChangePercent(((price - basePrice) / basePrice) * 100);

    const timer = setInterval(() => {
      setCandles(prev => {
        const last = prev[prev.length - 1];
        const delta = (Math.random() - 0.48) * 8;
        const close = Math.round((last.close + delta) * 100) / 100;
        const high = Math.max(last.close, close) + Math.random() * 4;
        const low = Math.min(last.close, close) - Math.random() * 4;
        const volume = Math.floor(800000 + Math.random() * 8000000);
        const newCandle: Candle = {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          open: last.close, high, low, close, volume,
        };
        const updated = [...prev.slice(1), newCandle];
        setCurrentPrice(close);
        setChangePercent(((close - basePrice) / basePrice) * 100);
        return updated;
      });
    }, 2000);

    return () => clearInterval(timer);
  }, [marketMode, basePrice]);

  // Update current price from real index data when available
  useEffect(() => {
    if (livePrice && livePrice > 0) {
      setCurrentPrice(livePrice);
      setChangePercent(parseFloat((((livePrice - basePrice) / basePrice) * 100).toFixed(2)));
    }
  }, [livePrice, basePrice]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const { minPrice, maxPrice, maxVolume } = useMemo(() => {
    if (candles.length === 0) return { minPrice: 0, maxPrice: 0, maxVolume: 0 };
    return {
      minPrice: Math.min(...candles.map(c => c.low)),
      maxPrice: Math.max(...candles.map(c => c.high)),
      maxVolume: Math.max(...candles.map(c => c.volume), 1),
    };
  }, [candles]);

  const isUp = changePercent >= 0;

  return (
    <div className="border border-slate-800 bg-slate-900/20 rounded-2xl p-5 backdrop-blur-sm hover:border-slate-700/60 transition-all duration-500 group">
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">{marketMode} — Real-Time Index</span>
            <span className="status-dot green"></span>
          </div>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-3xl font-bold font-mono text-white tracking-tight">
              {currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className={`text-sm font-mono font-semibold flex items-center gap-1 ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>
              {isUp ? '▲' : '▼'} {Math.abs(changePercent).toFixed(2)}%
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[9px] text-slate-500 font-mono uppercase">24h Volume</div>
            <div className="text-xs font-mono text-slate-300">{(candles.reduce((s, c) => s + c.volume, 0) / 1000000).toFixed(1)}M</div>
          </div>
          <span className="inline-flex items-center px-2 py-1 rounded bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-mono font-medium text-emerald-400 animate-pulse-glow">
            ▲ LIVE
          </span>
        </div>
      </div>

      <div className="flex items-end gap-[2px] h-52 border-b border-l border-slate-800/60 pl-1 pt-2 relative">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="absolute left-0 right-0 border-t border-slate-800/20" style={{ top: `${(i / 4) * 100}%` }} />
        ))}

        {candles.map((c, i) => {
          const priceRange = maxPrice - minPrice || 1;
          const bodyTop = Math.max(c.open, c.close);
          const bodyBottom = Math.min(c.open, c.close);
          const bodyHeight = Math.max((bodyTop - bodyBottom) / priceRange * 100, 0.5);
          const bodyTopPx = ((maxPrice - bodyTop) / priceRange) * 100;
          const wickTop = ((maxPrice - c.high) / priceRange) * 100;
          const wickBottom = ((maxPrice - c.low) / priceRange) * 100;
          const isGreen = c.close >= c.open;
          const volHeight = (c.volume / maxVolume) * 50;

          return (
            <div key={i} className="flex-1 flex flex-col items-center relative group/candle cursor-pointer" style={{ minWidth: '4px' }}>
              <div className="absolute bottom-full mb-2 hidden group-hover/candle:flex flex-col bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-[10px] font-mono whitespace-nowrap pointer-events-none z-20 shadow-2xl min-w-[140px]">
                <div className="text-slate-400 text-[9px] mb-1">{c.time}</div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                  <span className="text-slate-500">O: <b className="text-white">{c.open.toFixed(2)}</b></span>
                  <span className="text-slate-500">H: <b className="text-white">{c.high.toFixed(2)}</b></span>
                  <span className="text-slate-500">L: <b className="text-white">{c.low.toFixed(2)}</b></span>
                  <span className="text-slate-500">C: <b className={isGreen ? 'text-emerald-400' : 'text-red-400'}>{c.close.toFixed(2)}</b></span>
                </div>
                <div className="text-slate-500 mt-1">Vol: {(c.volume / 1000000).toFixed(1)}M</div>
              </div>

              <div className="w-full flex justify-center mb-0.5">
                <div
                  className="w-[60%] rounded-t-sm opacity-30 transition-all duration-200 group-hover/candle:opacity-60"
                  style={{ height: `${Math.max(volHeight, 1)}px`, background: isGreen ? '#22c55e' : '#ef4444' }}
                />
              </div>

              <div className="flex flex-col items-center w-full" style={{ height: `${bodyHeight}%` }}>
                <div className={`w-[1.5px] ${isGreen ? 'bg-emerald-500/70' : 'bg-red-500/70'} transition-all`}
                  style={{ height: `${Math.max(0, bodyTopPx - wickTop)}%` }}
                />
                <div
                  className={`w-full rounded-[1px] transition-all duration-200 group-hover/candle:opacity-90 ${isGreen ? 'bg-emerald-500' : 'bg-red-500'}`}
                  style={{ height: `${Math.max(bodyHeight, 0.5)}%` }}
                />
                <div className={`w-[1.5px] ${isGreen ? 'bg-emerald-500/70' : 'bg-red-500/70'} transition-all`}
                  style={{ height: `${Math.max(0, wickBottom - bodyTopPx - bodyHeight)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-between text-[8px] text-slate-600 font-mono mt-1.5 px-1">
        <span>{candles[0]?.time || ''}</span>
        <span>{candles[Math.floor(candles.length / 2)]?.time || ''}</span>
        <span>{candles[candles.length - 1]?.time || ''}</span>
      </div>
    </div>
  );
}
