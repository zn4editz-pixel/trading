'use client';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { type OHLC } from '@/lib/technicalAnalysis';

export interface QuoteData {
  price: number; change: number; changePercent: number; high: number; low: number;
  open: number; prevClose: number; volume: number; bid: number; ask: number;
  marketCap?: number; pe?: number; dividendYield?: number;
  name: string; timestamp: number;
}

interface QuoteResponse {
  price: number; change?: number; changePercent?: number; high?: number; low?: number;
  open?: number; prevClose?: number; volume?: number; bid?: number; ask?: number;
  marketCap?: number; pe?: number; dividendYield?: number; name?: string;
}

import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, yahooToTicker, INDEX_NAMES } from '@/lib/marketConfig';

const YAHOO_TO_TICKER: Record<string, string> = {};
for (const t of NIFTY_TICKERS) YAHOO_TO_TICKER[`${t}.NS`] = t;

const TICKER_TO_YAHOO: Record<string, string> = {};
for (const t of NIFTY_TICKERS) TICKER_TO_YAHOO[t] = `${t}.NS`;
for (const t of INTERNATIONAL_TICKERS) TICKER_TO_YAHOO[t] = t;

export type ConnectionStatus = 'live' | 'drifting' | 'stale' | 'disconnected';

interface MarketContextValue {
  stocks: Record<string, QuoteData>;
  indices: Record<string, QuoteData>;
  getStock: (ticker: string) => QuoteData | undefined;
  getIndex: (symbol: string) => QuoteData | undefined;
  getHistory: (ticker: string) => OHLC[] | undefined;
  isLive: boolean;
  isDrifting: boolean;
  connectionStatus: ConnectionStatus;
  historyLoading: boolean;
}

const MarketContext = createContext<MarketContextValue>({
  stocks: {}, indices: {}, getStock: () => undefined, getIndex: () => undefined,
  getHistory: () => undefined, isLive: false, isDrifting: false, connectionStatus: 'disconnected', historyLoading: true,
});

export function useMarketData() {
  return useContext(MarketContext);
}

export function MarketDataProvider({ children }: { children: React.ReactNode }) {
  const [stocks, setStocks] = useState<Record<string, QuoteData>>({});
  const [indices, setIndices] = useState<Record<string, QuoteData>>({});
  const [isLive, setIsLive] = useState(false);
  const [isDrifting, setIsDrifting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [historyCache, setHistoryCache] = useState<Record<string, OHLC[]>>({});
  const [historyLoading, setHistoryLoading] = useState(true);
  const lastReal = useRef<Record<string, { price: number; prevClose: number; volume: number; time: number }>>({});
  const failCount = useRef(0);
  const historyFetched = useRef(false);
  const driftTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch historical OHLC data for all tickers on mount
  useEffect(() => {
    if (historyFetched.current) return;
    historyFetched.current = true;
    const allTickers = [...Object.keys(YAHOO_TO_TICKER).map(k => YAHOO_TO_TICKER[k]), ...INTERNATIONAL_TICKERS];
    const deduped = [...new Set(allTickers)];
    const cache: Record<string, OHLC[]> = {};
    let completed = 0;

    for (const ticker of deduped) {
      const yahooSym = TICKER_TO_YAHOO[ticker];
      if (!yahooSym) { completed++; continue; }
      fetch(`/api/history?symbol=${encodeURIComponent(yahooSym)}`)
        .then(r => r.json())
        .then(data => {
          if (data.candles && data.candles.length > 1) {
            cache[ticker] = data.candles;
          }
        })
        .catch(() => { /* individual history fetch failure is non-fatal */ })
        .finally(() => {
          completed++;
          if (completed >= deduped.length) {
            setHistoryCache(cache);
            setHistoryLoading(false);
          }
        });
    }
  }, []);

  const fetchQuotes = useCallback(async () => {
    try {
      const res = await fetch('/api/quotes');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: { stocks?: Record<string, QuoteResponse>; indices?: Record<string, QuoteResponse>; error?: string } = await res.json();
      if (data.error) throw new Error(data.error);

      const now = Date.now();
      const newStocks: Record<string, QuoteData> = {};
      const newIndices: Record<string, QuoteData> = {};

      for (const [yahooSym, info] of Object.entries(data.stocks || {})) {
        const ticker = YAHOO_TO_TICKER[yahooSym] || yahooSym.replace('.NS', '');
        if (info && typeof info.price === 'number') {
          const entry: QuoteData = {
            price: info.price, change: info.change || 0, changePercent: info.changePercent || 0,
            high: info.high || info.price, low: info.low || info.price,
            open: info.open || info.price, prevClose: info.prevClose || info.price,
            volume: info.volume || 0, bid: info.bid || info.price, ask: info.ask || info.price,
            marketCap: info.marketCap, pe: info.pe, dividendYield: info.dividendYield,
            name: info.name || ticker, timestamp: now,
          };
          newStocks[ticker] = entry;
          lastReal.current[ticker] = { price: info.price, prevClose: info.prevClose || info.price, volume: info.volume || 0, time: now };
        }
      }

      for (const [yahooSym, info] of Object.entries(data.indices || {})) {
        if (info && typeof info.price === 'number') {
          newIndices[yahooSym] = {
            price: info.price, change: info.change || 0, changePercent: info.changePercent || 0,
            high: info.high || info.price, low: info.low || info.price,
            open: info.open || info.price, prevClose: info.prevClose || info.price,
            volume: info.volume || 0, bid: 0, ask: 0,
            name: INDEX_NAMES[yahooSym] || yahooSym, timestamp: now,
          };
          lastReal.current[yahooSym] = { price: info.prevClose || info.price, prevClose: info.prevClose || info.price, volume: 0, time: now };
        }
      }

      setStocks(newStocks);
      setIndices(newIndices);
      setIsLive(true);
      setConnectionStatus('live');
      failCount.current = 0;
    } catch (_) { // eslint-disable-line @typescript-eslint/no-unused-vars
      failCount.current++;
      if (failCount.current >= 3) {
        setIsLive(false);
        setConnectionStatus('disconnected');
      } else if (failCount.current >= 1) {
        setConnectionStatus('drifting');
      }
    }
  }, []);
  /* eslint-enable @typescript-eslint/no-explicit-any */

  // Fetch real data every 10 seconds
  useEffect(() => {
    const timer = setInterval(fetchQuotes, 10000);
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    fetchQuotes();
    return () => clearInterval(timer);
  }, [fetchQuotes]);

  // Manage drift timer: only runs when isLive is true, freezes when disconnected
  const isLiveRef = useRef(isLive);
  useEffect(() => { isLiveRef.current = isLive; }, [isLive]);

  useEffect(() => {
    function clearDrift() {
      if (driftTimerRef.current) {
        clearInterval(driftTimerRef.current);
        driftTimerRef.current = null;
      }
      setIsDrifting(false);
    }

    function startDrift() {
      if (driftTimerRef.current) return;
      setIsDrifting(true);
      driftTimerRef.current = setInterval(() => {
        if (!isLiveRef.current) {
          clearDrift();
          return;
        }
        setStocks(prev => {
          const next: Record<string, QuoteData> = {};
          for (const [ticker, s] of Object.entries(prev)) {
            const real = lastReal.current[ticker];
            if (!real) { next[ticker] = s; continue; }
            const secondsSinceReal = (Date.now() - real.time) / 1000;
            const maxDrift = real.price * 0.0005 * Math.min(secondsSinceReal, 10);
            const drift = (Math.random() - 0.5) * maxDrift * 2;
            const newPrice = parseFloat((s.price + drift).toFixed(2));
            if (newPrice <= 0) { next[ticker] = s; continue; }
            const change = parseFloat((newPrice - real.prevClose).toFixed(2));
            const changePercent = parseFloat(((change / real.prevClose) * 100).toFixed(2));
            const high = parseFloat((Math.max(s.high || newPrice, newPrice)).toFixed(2));
            const low = parseFloat((Math.min(s.low || newPrice, newPrice)).toFixed(2));
            const volume = (s.volume || 0) + Math.floor(Math.random() * 1000);
            next[ticker] = { ...s, price: newPrice, change, changePercent, high, low, volume };
          }
          return next;
        });

        setIndices(prev => {
          const next: Record<string, QuoteData> = {};
          for (const [sym, s] of Object.entries(prev)) {
            const real = lastReal.current[sym];
            if (!real) { next[sym] = s; continue; }
            const drift = (Math.random() - 0.5) * real.price * 0.0003;
            const newPrice = parseFloat((s.price + drift).toFixed(2));
            if (newPrice <= 0) { next[sym] = s; continue; }
            const change = parseFloat((newPrice - real.prevClose).toFixed(2));
            const changePercent = parseFloat(((change / real.prevClose) * 100).toFixed(2));
            next[sym] = { ...s, price: newPrice, change, changePercent };
          }
          return next;
        });
      }, 1000);
    }

    if (isLive) {
      startDrift();
    } else {
      clearDrift();
    }

    return () => clearDrift();
  }, [isLive]);

  const getStock = useCallback((ticker: string) => stocks[ticker], [stocks]);
  const getIndex = useCallback((symbol: string) => indices[symbol], [indices]);
  const getHistory = useCallback((ticker: string) => historyCache[ticker], [historyCache]);

  return (
    <MarketContext.Provider value={{ stocks, indices, getStock, getIndex, getHistory, isLive, isDrifting, connectionStatus, historyLoading }}>
      {children}
    </MarketContext.Provider>
  );
}
