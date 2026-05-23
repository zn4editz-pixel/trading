'use client';
import React, { useState, useRef, useEffect } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS } from '@/lib/marketConfig';
import { TerminalIcon } from '@/components/icons/TerminalIcons';
import ClientOnly from '@/components/ClientOnly';

export default function LiveMarketPrices() {
  const { stocks, connectionStatus, market, lastFetchAt, feedPulse, pricesStreaming } = useMarketData();
  const connected = connectionStatus !== 'disconnected';
  const flashRef = useRef<Record<string, number>>({});
  const [filterMarket, setFilterMarket] = useState<'ALL' | 'INDIAN' | 'INTERNATIONAL'>('ALL');
  const [sortBy, setSortBy] = useState<'changePercent' | 'volume' | 'price'>('changePercent');

  const allStocks = Object.entries(stocks).map(([ticker, data]) => ({
    ticker,
    data,
    market: NIFTY_TICKERS.includes(ticker) ? 'INDIAN' as const : INTERNATIONAL_TICKERS.includes(ticker) ? 'INTERNATIONAL' as const : null,
  })).filter(s => s.market !== null && s.data.price > 0);

  const filtered = allStocks
    .filter(s => filterMarket === 'ALL' || s.market === filterMarket)
    .sort((a, b) => {
      if (sortBy === 'volume') return b.data.volume - a.data.volume;
      if (sortBy === 'price') return b.data.price - a.data.price;
      return Math.abs(b.data.changePercent) - Math.abs(a.data.changePercent);
    });

  const indianUp = allStocks.filter(s => s.market === 'INDIAN' && s.data.change > 0).length;
  const indianDown = allStocks.filter(s => s.market === 'INDIAN' && s.data.change < 0).length;
  const intlUp = allStocks.filter(s => s.market === 'INTERNATIONAL' && s.data.change > 0).length;
  const intlDown = allStocks.filter(s => s.market === 'INTERNATIONAL' && s.data.change < 0).length;

  const count = filtered.length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-white font-mono tracking-tight flex items-center gap-2">
            <TerminalIcon name="stocks" size={20} className="text-emerald-400 shrink-0" />
            Market Prices {pricesStreaming ? '— Live' : '— Last Close'}
          </h2>
          <p className="text-[9px] text-slate-500 font-mono">
            Yahoo Finance · {pricesStreaming
              ? 'updates when trades print (regular / pre / post session)'
              : 'market closed — prices locked to official last close (no fake flicker)'}
            {connectionStatus === 'disconnected' && <span className="text-red-400 ml-2">⚠️ No connection</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-slate-950 border border-slate-800 rounded-lg p-0.5">
            {(['ALL', 'INDIAN', 'INTERNATIONAL'] as const).map(m => (
              <button key={m} onClick={() => setFilterMarket(m)}
                className={`px-3 py-1 text-[9px] font-bold rounded-lg transition-all ${
                  filterMarket === m ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:text-white'
                }`}>
                {m === 'ALL' ? 'ALL' : m === 'INDIAN' ? 'INDIAN' : 'INTL'}
              </button>
            ))}
          </div>
          <select value={sortBy} onChange={e => setSortBy(e.target.value as 'changePercent' | 'volume' | 'price')}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[9px] font-mono text-slate-400 outline-none focus:border-emerald-500/50">
            <option value="changePercent">Sort: Movement</option>
            <option value="volume">Sort: Volume</option>
            <option value="price">Sort: Price</option>
          </select>
          <span className="text-[8px] text-slate-600 font-mono flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-full border border-slate-800">
            <span className={`h-1.5 w-1.5 rounded-full ${
              connectionStatus === 'disconnected' ? 'bg-red-500'
                : pricesStreaming ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`} />
            {count} stocks · {connected ? (pricesStreaming ? `LIVE #${feedPulse}` : `CLOSED · sync #${feedPulse}`) : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'IN Advancers', value: indianUp, color: 'text-emerald-400' },
          { label: 'IN Decliners', value: indianDown, color: 'text-red-400' },
          { label: 'INTL Advancers', value: intlUp, color: 'text-emerald-400' },
          { label: 'INTL Decliners', value: intlDown, color: 'text-red-400' },
        ].map((item, i) => (
          <div key={i} className="border border-slate-800 bg-slate-900/10 rounded-xl p-3 text-center">
            <div className="text-[8px] text-slate-500 uppercase font-mono font-bold">{item.label}</div>
            <div className={`text-xl font-bold font-mono ${item.color}`}>{item.value}</div>
          </div>
        ))}
      </div>

      <div className="border border-slate-800 bg-slate-900/20 rounded-2xl backdrop-blur-sm overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
        <div className="min-w-[400px] sm:min-w-0">
        {/* Header row — responsive column visibility */}
        <div className="grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-12 gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 text-[7px] sm:text-[8px] font-bold text-slate-600 uppercase tracking-wider font-mono border-b border-slate-800/50 bg-slate-950/80 backdrop-blur-sm sticky top-0 z-10">
          <span className="col-span-1">Ticker</span>
          <span className="col-span-2 hidden sm:block">Name</span>
          <span className="col-span-1 text-right">Price</span>
          <span className="col-span-1 text-right">Change</span>
          <span className="col-span-1 text-right">%</span>
          <span className="col-span-1 text-right hidden lg:block">Bid</span>
          <span className="col-span-1 text-right hidden lg:block">Ask</span>
          <span className="col-span-1 text-right hidden sm:block">Range</span>
          <span className="col-span-1 text-right hidden lg:block">Vol</span>
          <span className="col-span-1 text-right hidden lg:block">P/E</span>
        </div>

        <div className="max-h-[600px] overflow-y-auto custom-scrollbar">
          {filtered.map(({ ticker, data: s, market: mkt }) => {
            const dayRange = s.high - s.low || 1;
            const posFromLow = ((s.price - s.low) / dayRange) * 100;
            const currency = mkt === 'INDIAN' ? '₹' : '$';
            const prev = flashRef.current[ticker];
            const priceChanged = pricesStreaming && prev !== undefined && prev !== s.price;
            flashRef.current[ticker] = s.price;
            return (
              <div key={ticker} className={`grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-12 gap-1 sm:gap-2 px-2 sm:px-4 py-2 sm:py-2.5 text-[8px] sm:text-[10px] font-mono items-center hover:bg-slate-800/20 border-b border-slate-800/20 ${
                s.change >= 0 ? 'bg-emerald-950/5' : 'bg-red-950/5'
              }`}>
                <div className="col-span-1 font-bold text-white flex items-center gap-1 truncate" title={ticker}>
                  <span className={`hidden sm:inline text-[7px] font-bold ${mkt === 'INDIAN' ? 'text-orange-400' : 'text-blue-400'}`}>
                    {mkt === 'INDIAN' ? 'IN' : 'US'}
                  </span>
                  {ticker}
                </div>
                <div className="col-span-2 hidden sm:block text-slate-400 truncate text-[7px] sm:text-[9px]" title={s.name}>{s.name}</div>
                <div className={`col-span-1 text-right font-bold text-white text-[9px] sm:text-[11px] price-value ${priceChanged ? 'price-flash' : ''}`}>{currency}{s.price.toFixed(2)}</div>
                <div className={`col-span-1 text-right font-bold price-change ${s.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {s.change >= 0 ? '+' : ''}{s.change.toFixed(2)}
                </div>
                <div className={`col-span-1 text-right font-bold price-change ${s.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {s.changePercent >= 0 ? '+' : ''}{s.changePercent.toFixed(2)}%
                </div>
                <div className="col-span-1 text-right text-slate-500 hidden lg:block">{s.bid > 0 ? `${currency}${s.bid.toFixed(2)}` : '—'}</div>
                <div className="col-span-1 text-right text-slate-500 hidden lg:block">{s.ask > 0 ? `${currency}${s.ask.toFixed(2)}` : '—'}</div>
                <div className="col-span-1 text-right text-slate-500 hidden sm:block">
                  <div className="text-[7px] sm:text-[8px]">{currency}{s.low.toFixed(1)}-{currency}{s.high.toFixed(1)}</div>
                  <div className="w-full bg-slate-800 rounded-full h-1 mt-0.5 hidden sm:block">
                    <div className={`h-1 rounded-full ${s.change >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`} style={{ width: `${Math.min(100, Math.max(0, posFromLow))}%` }} />
                  </div>
                </div>
                <div className="col-span-1 text-right text-slate-500 text-[8px] hidden lg:block">{s.volume.toLocaleString()}</div>
                <div className="col-span-1 text-right text-slate-500 text-[8px] hidden lg:block">{s.pe ? s.pe.toFixed(1) : '—'}</div>
              </div>
            );
          })}
          {count === 0 && (
            <div className="text-center py-12 font-mono">
              <div className="text-[10px] text-slate-500">
                {connectionStatus === 'disconnected'
                  ? '⚠️ Market data unavailable — no connection'
                  : 'Fetching real market data…'}
              </div>
              {connectionStatus === 'disconnected' && (
                <div className="text-[8px] text-slate-700 mt-2">Data will resume automatically when connection is restored</div>
              )}
            </div>
          )}
        </div>
        </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-[8px] text-slate-600 font-mono border-t border-slate-800/50 pt-3">
        <span>
          {market.statusMessage}
          <ClientOnly>
            {lastFetchAt ? ` · poll #${feedPulse} · ${Math.max(0, Math.round((Date.now() - lastFetchAt) / 1000))}s ago` : ''}
          </ClientOnly>
        </span>
        <span className="flex items-center gap-1">
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
          {connected ? 'Live feed' : 'Offline'}
        </span>
      </div>
    </div>
  );
}
