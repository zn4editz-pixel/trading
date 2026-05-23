'use client';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { type OHLC } from '@/lib/technicalAnalysis';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, yahooToTicker, INDEX_NAMES } from '@/lib/marketConfig';
import type { MarketSummary } from '@/lib/exchangeHours';
import { getMarketSummary } from '@/lib/exchangeHours';

export interface QuoteData {
  price: number; change: number; changePercent: number; high: number; low: number;
  open: number; prevClose: number; volume: number; bid: number; ask: number;
  marketCap?: number; pe?: number; dividendYield?: number;
  name: string; timestamp: number;
  priceSource?: string;
}

interface QuoteResponse {
  price: number; change?: number; changePercent?: number; high?: number; low?: number;
  open?: number; prevClose?: number; volume?: number; bid?: number; ask?: number;
  marketCap?: number; pe?: number; dividendYield?: number; name?: string;
  priceSource?: string;
}

interface ApiQuotesPayload {
  stocks?: Record<string, QuoteResponse>;
  indices?: Record<string, QuoteResponse>;
  timestamp?: number;
  market?: MarketSummary;
  error?: string;
}

const YAHOO_TO_TICKER: Record<string, string> = {};
for (const t of NIFTY_TICKERS) YAHOO_TO_TICKER[`${t}.NS`] = t;
for (const t of INTERNATIONAL_TICKERS) YAHOO_TO_TICKER[t] = t;

const TICKER_TO_YAHOO: Record<string, string> = {};
for (const t of NIFTY_TICKERS) TICKER_TO_YAHOO[t] = `${t}.NS`;
for (const t of INTERNATIONAL_TICKERS) TICKER_TO_YAHOO[t] = t;

export type ConnectionStatus = 'live' | 'stale' | 'disconnected';

interface MarketContextValue {
  stocks: Record<string, QuoteData>;
  indices: Record<string, QuoteData>;
  getStock: (ticker: string) => QuoteData | undefined;
  getIndex: (symbol: string) => QuoteData | undefined;
  getHistory: (ticker: string) => OHLC[] | undefined;
  getSessionHL: (ticker: string) => { high: number; low: number } | undefined;
  isLive: boolean;
  connectionStatus: ConnectionStatus;
  historyLoading: boolean;
  market: MarketSummary;
  lastFetchAt: number;
  dataVersion: number;
  priceChangeCount: number;
  /** Increments every successful poll (even if prices unchanged) — drives LIVE UI pulse */
  feedPulse: number;
}

const defaultMarket = getMarketSummary();

const MarketContext = createContext<MarketContextValue>({
  stocks: {}, indices: {}, getStock: () => undefined, getIndex: () => undefined,
  getHistory: () => undefined, getSessionHL: () => undefined, isLive: false,
  connectionStatus: 'disconnected', historyLoading: true, market: defaultMarket,
  lastFetchAt: 0, dataVersion: 0, priceChangeCount: 0, feedPulse: 0,
});

export function useMarketData() {
  return useContext(MarketContext);
}

function tickerFromYahoo(yahooSym: string): string {
  return YAHOO_TO_TICKER[yahooSym] || yahooSym.replace('.NS', '');
}

export function MarketDataProvider({ children }: { children: React.ReactNode }) {
  const [stocks, setStocks] = useState<Record<string, QuoteData>>({});
  const [indices, setIndices] = useState<Record<string, QuoteData>>({});
  const [isLive, setIsLive] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [historyCache, setHistoryCache] = useState<Record<string, OHLC[]>>({});
  const [historyLoading, setHistoryLoading] = useState(true);
  const [market, setMarket] = useState<MarketSummary>(defaultMarket);
  const [lastFetchAt, setLastFetchAt] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);
  const [priceChangeCount, setPriceChangeCount] = useState(0);
  const [feedPulse, setFeedPulse] = useState(0);

  const sessionHL = useRef<Record<string, { high: number; low: number; open: number; day: string }>>({});
  const failCount = useRef(0);
  const historyFetched = useRef(false);
  const reconnectAttempts = useRef(0);
  const prevPrices = useRef<Record<string, number>>({});
  const lastReal = useRef<Record<string, { price: number; prevClose: number }>>({});

  useEffect(() => {
    if (historyFetched.current) return;
    historyFetched.current = true;
    const allTickers = [...new Set([...Object.keys(YAHOO_TO_TICKER).map(k => YAHOO_TO_TICKER[k]), ...INTERNATIONAL_TICKERS])];
    const priority = [...NIFTY_TICKERS.slice(0, 15), ...INTERNATIONAL_TICKERS.slice(0, 15)];
    const rest = allTickers.filter(t => !priority.includes(t));
    const cache: Record<string, OHLC[]> = {};

    async function fetchOne(ticker: string) {
      const yahooSym = TICKER_TO_YAHOO[ticker];
      if (!yahooSym) return;
      try {
        const res = await fetch(`/api/history?symbol=${encodeURIComponent(yahooSym)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data.candles && data.candles.length > 1) {
          cache[ticker] = data.candles;
          setHistoryCache(prev => ({ ...prev, [ticker]: data.candles }));
        }
      } catch { /* non-fatal */ }
    }

    async function fetchConcurrent(tickers: string[], concurrency = 3) {
      for (let i = 0; i < tickers.length; i += concurrency) {
        await Promise.all(tickers.slice(i, i + concurrency).map(fetchOne));
      }
    }

    (async () => {
      await fetchConcurrent(priority, 4);
      setHistoryLoading(false);
      await fetchConcurrent(rest, 2);
      setHistoryCache({ ...cache });
    })();
  }, []);

  const applyPayload = useCallback((data: ApiQuotesPayload) => {
    const serverTs = data.timestamp || Date.now();
    const newStocks: Record<string, QuoteData> = {};
    const newIndices: Record<string, QuoteData> = {};
    const today = new Date().toISOString().split('T')[0];
    let changes = 0;

    for (const [yahooSym, info] of Object.entries(data.stocks || {})) {
      const ticker = tickerFromYahoo(yahooSym);
      if (!info || typeof info.price !== 'number') continue;

      const priorGood = lastReal.current[ticker]?.price || 0;
      const prevClose = info.prevClose || priorGood || 0;
      const effectivePrice = info.price > 0 ? info.price : (prevClose > 0 ? prevClose : 0);
      if (effectivePrice <= 0) continue;

      const prev = prevPrices.current[ticker];
      if (prev !== undefined && prev !== effectivePrice) changes++;

      const apiHigh = info.high || effectivePrice;
      const apiLow = info.low || effectivePrice;
      newStocks[ticker] = {
        price: effectivePrice, change: info.change || 0, changePercent: info.changePercent || 0,
        high: Math.max(sessionHL.current[ticker]?.high || 0, apiHigh, effectivePrice),
        low: sessionHL.current[ticker]?.low ? Math.min(sessionHL.current[ticker].low, apiLow, effectivePrice) : Math.min(apiLow, effectivePrice),
        open: info.open || effectivePrice, prevClose: prevClose,
        volume: info.volume || 0, bid: info.bid || effectivePrice, ask: info.ask || effectivePrice,
        marketCap: info.marketCap, pe: info.pe, dividendYield: info.dividendYield,
        name: info.name || ticker, timestamp: serverTs, priceSource: info.priceSource,
      };
      prevPrices.current[ticker] = effectivePrice;
      if (effectivePrice > 0) lastReal.current[ticker] = { price: effectivePrice, prevClose };

      if (!sessionHL.current[ticker] || sessionHL.current[ticker].day !== today) {
        sessionHL.current[ticker] = { high: newStocks[ticker].high, low: newStocks[ticker].low, open: newStocks[ticker].open, day: today };
      } else {
        sessionHL.current[ticker].high = Math.max(sessionHL.current[ticker].high, newStocks[ticker].high, effectivePrice);
        sessionHL.current[ticker].low = Math.min(sessionHL.current[ticker].low, newStocks[ticker].low, effectivePrice);
      }
    }

    for (const [yahooSym, info] of Object.entries(data.indices || {})) {
      if (!info || typeof info.price !== 'number' || info.price <= 0) continue;
      const key = yahooSym;
      const prev = prevPrices.current[key];
      if (prev !== undefined && prev !== info.price) changes++;
      newIndices[key] = {
        price: info.price, change: info.change || 0, changePercent: info.changePercent || 0,
        high: info.high || info.price, low: info.low || info.price,
        open: info.open || info.price, prevClose: info.prevClose || info.price,
        volume: info.volume || 0, bid: 0, ask: 0,
        name: INDEX_NAMES[yahooSym] || yahooSym, timestamp: serverTs,
        priceSource: info.priceSource,
      };
      prevPrices.current[key] = info.price;
      if (info.price > 0) lastReal.current[key] = { price: info.price, prevClose: info.prevClose || info.price };
    }

    // If the API returned zero for ALL stocks (geo-restricted), rebuild from lastReal
    if (Object.keys(newStocks).length === 0 && Object.keys(lastReal.current).length > 0) {
      for (const [ticker, real] of Object.entries(lastReal.current)) {
        if (ticker.startsWith('^')) continue;
        if (newStocks[ticker]) continue;
        newStocks[ticker] = {
          price: real.price, change: 0, changePercent: 0,
          high: real.price, low: real.price, open: real.price, prevClose: real.prevClose,
          volume: 0, bid: real.price, ask: real.price,
          name: ticker, timestamp: serverTs, priceSource: 'lastReal',
        };
      }
    }

    if (Object.keys(newStocks).length > 0) setStocks(newStocks);
    if (Object.keys(newIndices).length > 0) setIndices(newIndices);
    if (data.market) setMarket(data.market);
    else setMarket(getMarketSummary());

    setLastFetchAt(serverTs);
    setDataVersion(v => v + 1);
    setFeedPulse(p => p + 1);
    if (changes > 0) setPriceChangeCount(c => c + changes);
    setIsLive(true);
    setConnectionStatus('live');
    failCount.current = 0;
    reconnectAttempts.current = 0;
  }, []);

  const fetchQuotes = useCallback(async (prefetchedData?: ApiQuotesPayload) => {
    try {
      const data = prefetchedData || await (async () => {
        const res = await fetch(`/api/quotes?_=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d: ApiQuotesPayload = await res.json();
        if (d.error) throw new Error(d.error);
        return d;
      })();
      applyPayload(data);
    } catch {
      failCount.current++;
      if (failCount.current >= 3) {
        setIsLive(false);
        setConnectionStatus('disconnected');
      } else {
        setConnectionStatus('stale');
      }
    }
  }, [applyPayload]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    const pollMs = () => (document.hidden ? 2500 : 1000);
    const tick = () => fetchQuotes();
    tick();
    timer = setInterval(tick, pollMs());
    const marketTimer = setInterval(() => setMarket(getMarketSummary()), 15_000);
    const onVisChange = () => {
      clearInterval(timer);
      timer = setInterval(tick, pollMs());
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(timer);
      clearInterval(marketTimer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [fetchQuotes]);

  useEffect(() => {
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      try {
        source = new EventSource(`/api/stream?_${Date.now()}`);
        source.addEventListener('quote', (e: MessageEvent) => {
          try { applyPayload(JSON.parse(e.data)); } catch { /* skip */ }
          reconnectAttempts.current = 0;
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
      source?.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [applyPayload]);

  const getStock = useCallback((ticker: string) => stocks[ticker], [stocks]);
  const getIndex = useCallback((symbol: string) => indices[symbol], [indices]);
  const getHistory = useCallback((ticker: string) => historyCache[ticker], [historyCache]);
  const getSessionHL = useCallback((ticker: string) => {
    const hl = sessionHL.current[ticker];
    return hl ? { high: hl.high, low: hl.low } : undefined;
  }, []);

  return (
    <MarketContext.Provider value={{
      stocks, indices, getStock, getIndex, getHistory, getSessionHL,
      isLive, connectionStatus, historyLoading, market, lastFetchAt, dataVersion, priceChangeCount, feedPulse,
    }}>
      {children}
    </MarketContext.Provider>
  );
}
