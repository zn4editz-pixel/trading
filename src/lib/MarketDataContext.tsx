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
  getSessionHL: (ticker: string) => { high: number; low: number } | undefined;
  isLive: boolean;
  isDrifting: boolean;
  connectionStatus: ConnectionStatus;
  historyLoading: boolean;
}

const MarketContext = createContext<MarketContextValue>({
  stocks: {}, indices: {}, getStock: () => undefined, getIndex: () => undefined,
  getHistory: () => undefined, getSessionHL: () => undefined, isLive: false, isDrifting: false, connectionStatus: 'disconnected', historyLoading: true,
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
  const [updateTick, setUpdateTick] = useState(0); // forces consumer re-render on every data fetch
  const lastReal = useRef<Record<string, { price: number; prevClose: number; volume: number; time: number }>>({});
  const sessionHL = useRef<Record<string, { high: number; low: number; open: number; day: string }>>({});
  const failCount = useRef(0);
  const historyFetched = useRef(false);
  const driftTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);

  // Parallel history fetch: 5 concurrent requests, batches of 5 = fast cold start
  useEffect(() => {
    if (historyFetched.current) return;
    historyFetched.current = true;
    const allTickers = [...new Set([...Object.keys(YAHOO_TO_TICKER).map(k => YAHOO_TO_TICKER[k]), ...INTERNATIONAL_TICKERS])];
    const cache: Record<string, OHLC[]> = {};

    async function fetchOne(ticker: string) {
      const yahooSym = TICKER_TO_YAHOO[ticker];
      if (!yahooSym) return;
      try {
        const res = await fetch(`/api/history?symbol=${encodeURIComponent(yahooSym)}`);
        const data = await res.json();
        if (data.candles && data.candles.length > 1) cache[ticker] = data.candles;
      } catch { /* non-fatal */ }
    }

    async function fetchConcurrent(tickers: string[], concurrency = 5) {
      for (let i = 0; i < tickers.length; i += concurrency) {
        const batch = tickers.slice(i, i + concurrency);
        await Promise.all(batch.map(fetchOne));
      }
    }

    (async () => {
      await fetchConcurrent(allTickers, 5);
      setHistoryCache(cache);
      setHistoryLoading(false);
    })();
  }, []);

  const fetchQuotes = useCallback(async (prefetchedData?: { stocks?: Record<string, QuoteResponse>; indices?: Record<string, QuoteResponse> }) => {
    try {
      const data = prefetchedData || await (async () => {
        const res = await fetch('/api/quotes');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d: { stocks?: Record<string, QuoteResponse>; indices?: Record<string, QuoteResponse>; error?: string } = await res.json();
        if (d.error) throw new Error(d.error);
        return d;
      })();

      const now = Date.now();
      const newStocks: Record<string, QuoteData> = {};
      const newIndices: Record<string, QuoteData> = {};

      const today = new Date().toISOString().split('T')[0];
      for (const [yahooSym, info] of Object.entries(data.stocks || {})) {
        const ticker = YAHOO_TO_TICKER[yahooSym] || yahooSym.replace('.NS', '');
        if (info && typeof info.price === 'number') {
          const apiHigh = info.high || info.price;
          const apiLow = info.low || info.price;
          const entry: QuoteData = {
            price: info.price, change: info.change || 0, changePercent: info.changePercent || 0,
            high: Math.max(sessionHL.current[ticker]?.high || 0, apiHigh, info.price),
            low: sessionHL.current[ticker]?.low ? Math.min(sessionHL.current[ticker].low, apiLow, info.price) : Math.min(apiLow, info.price),
            open: info.open || info.price, prevClose: info.prevClose || info.price,
            volume: info.volume || 0, bid: info.bid || info.price, ask: info.ask || info.price,
            marketCap: info.marketCap, pe: info.pe, dividendYield: info.dividendYield,
            name: info.name || ticker, timestamp: now,
          };
          newStocks[ticker] = entry;
          lastReal.current[ticker] = { price: info.price, prevClose: info.prevClose || info.price, volume: info.volume || 0, time: now };
          if (!sessionHL.current[ticker] || sessionHL.current[ticker].day !== today) {
            sessionHL.current[ticker] = { high: entry.high, low: entry.low, open: entry.open, day: today };
          } else {
            sessionHL.current[ticker].high = Math.max(sessionHL.current[ticker].high, entry.high, info.price);
            sessionHL.current[ticker].low = Math.min(sessionHL.current[ticker].low, entry.low, info.price);
          }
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
      setUpdateTick(t => t + 1);
      failCount.current = 0;
      reconnectAttempts.current = 0; // reset SSE backoff on successful poll
    } catch {
      failCount.current++;
      if (failCount.current >= 3) {
        setIsLive(false);
        setConnectionStatus('disconnected');
      } else if (failCount.current >= 1) {
        setConnectionStatus('drifting');
      }
    }
  }, []);

  // Real-time polling: 1s from engine cache (no external API calls)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    const startPoll = (ms: number) => {
      clearInterval(timer);
      timer = setInterval(() => fetchQuotes(), ms);
    };
    startPoll(1000);
    fetchQuotes();
    const onVisChange = () => { startPoll(document.hidden ? 2000 : 1000); };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [fetchQuotes]);

  // SSE with exponential backoff reconnection
  useEffect(() => {
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      try {
        source = new EventSource('/api/stream');
        source.addEventListener('quote', (e: MessageEvent) => {
          try { fetchQuotes(JSON.parse(e.data)); } catch { /* skip */ }
          reconnectAttempts.current = 0; // reset on success
        });
        source.onerror = () => {
          source?.close();
          const delay = Math.min(30000, 1000 * Math.pow(2, reconnectAttempts.current));
          reconnectAttempts.current++;
          retryTimer = setTimeout(connect, delay);
        };
      } catch { /* SSE unavailable */ }
    }

    connect();
    return () => {
      if (source) source.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [fetchQuotes]);

  // Drift mode: freeze prices, only update timestamp — but avoid object creation GC pressure
  const isLiveRef = useRef(isLive);
  useEffect(() => { isLiveRef.current = isLive; }, [isLive]);

  useEffect(() => {
    function clearDrift() {
      if (driftTimerRef.current) { clearInterval(driftTimerRef.current); driftTimerRef.current = null; }
      setIsDrifting(false);
    }
    function startDrift() {
      if (driftTimerRef.current) return;
      setIsDrifting(true);
      driftTimerRef.current = setInterval(() => {
        if (!isLiveRef.current) { clearDrift(); return; }
        const ts = Date.now();
        setStocks(prev => {
          const next: Record<string, QuoteData> = {};
          for (const [ticker, s] of Object.entries(prev)) next[ticker] = { ...s, timestamp: ts };
          return next;
        });
        setIndices(prev => {
          const next: Record<string, QuoteData> = {};
          for (const [sym, s] of Object.entries(prev)) next[sym] = { ...s, timestamp: ts };
          return next;
        });
      }, 3000); // throttled drift: was 1s
    }
    if (isLive) startDrift(); else clearDrift();
    return () => clearDrift();
  }, [isLive]);

  const getStock = useCallback((ticker: string) => stocks[ticker], [stocks]);
  const getIndex = useCallback((symbol: string) => indices[symbol], [indices]);
  const getHistory = useCallback((ticker: string) => historyCache[ticker], [historyCache]);
  const getSessionHL = useCallback((ticker: string) => {
    const hl = sessionHL.current[ticker];
    return hl ? { high: hl.high, low: hl.low } : undefined;
  }, []);

  return (
    <MarketContext.Provider value={{ stocks, indices, getStock, getIndex, getHistory, getSessionHL, isLive, isDrifting, connectionStatus, historyLoading }}>
      {children}
    </MarketContext.Provider>
  );
}
