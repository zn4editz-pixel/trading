'use client';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { type OHLC } from '@/lib/technicalAnalysis';
import { NIFTY_50_TICKERS, INDIAN_EQUITY_TICKERS, INTERNATIONAL_TICKERS, yahooToTicker, INDEX_NAMES, tickerToYahoo } from '@/lib/marketConfig';
import type { MarketSummary } from '@/lib/exchangeHours';
import { getMarketSummary, STATIC_MARKET_PLACEHOLDER } from '@/lib/exchangeHours';
import { isSymbolFrozen } from '@/lib/exchangeHours';

const PRICE_EPS_RATIO = 0.00005;

function priceMoved(a: number, b: number, streaming = false): boolean {
  if (a <= 0 || b <= 0) return a !== b;
  const eps = streaming ? 0.00012 : PRICE_EPS_RATIO;
  return Math.abs(a - b) / a > eps;
}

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
  frozen?: boolean;
}

interface ApiQuotesPayload {
  stocks?: Record<string, QuoteResponse>;
  indices?: Record<string, QuoteResponse>;
  timestamp?: number;
  market?: MarketSummary;
  error?: string;
}

const YAHOO_TO_TICKER: Record<string, string> = {};
for (const t of INDIAN_EQUITY_TICKERS) YAHOO_TO_TICKER[`${t}.NS`] = t;
for (const t of INTERNATIONAL_TICKERS) YAHOO_TO_TICKER[t] = t;

const TICKER_TO_YAHOO: Record<string, string> = {};
for (const t of INDIAN_EQUITY_TICKERS) TICKER_TO_YAHOO[t] = `${t}.NS`;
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
  /** True when exchanges can print new trades (not weekend/off-hours freeze). */
  pricesStreaming: boolean;
  connectionStatus: ConnectionStatus;
  historyLoading: boolean;
  market: MarketSummary;
  lastFetchAt: number;
  dataVersion: number;
  priceChangeCount: number;
  /** Increments every successful poll (even if prices unchanged) — drives LIVE UI pulse */
  feedPulse: number;
}

const MarketContext = createContext<MarketContextValue>({
  stocks: {}, indices: {}, getStock: () => undefined, getIndex: () => undefined,
  getHistory: () => undefined, getSessionHL: () => undefined, isLive: false, pricesStreaming: false,
  connectionStatus: 'disconnected', historyLoading: true, market: STATIC_MARKET_PLACEHOLDER,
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
  const [pricesStreaming, setPricesStreaming] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [historyCache, setHistoryCache] = useState<Record<string, OHLC[]>>({});
  const [historyLoading, setHistoryLoading] = useState(true);
  const [market, setMarket] = useState<MarketSummary>(STATIC_MARKET_PLACEHOLDER);

  useEffect(() => {
    setMarket(getMarketSummary());
  }, []);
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
    const priority = [...NIFTY_50_TICKERS, ...INTERNATIONAL_TICKERS.slice(0, 12)];
    const restIndian = INDIAN_EQUITY_TICKERS.filter(t => !priority.includes(t));
    const cache: Record<string, OHLC[]> = {};
    let restCursor = 0;
    let restTimer: ReturnType<typeof setInterval> | null = null;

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
      const REST_BATCH = 24;
      restTimer = setInterval(() => {
        if (restCursor >= restIndian.length) {
          if (restTimer) clearInterval(restTimer);
          return;
        }
        const batch = restIndian.slice(restCursor, restCursor + REST_BATCH);
        restCursor += REST_BATCH;
        void fetchConcurrent(batch, 2);
      }, 8000);
    })();

    return () => {
      if (restTimer) clearInterval(restTimer);
    };
  }, []);

  const applyPayload = useCallback((data: ApiQuotesPayload) => {
    const serverTs = data.timestamp || Date.now();
    const newStocks: Record<string, QuoteData> = {};
    const newIndices: Record<string, QuoteData> = {};
    const today = new Date().toISOString().split('T')[0];
    const mktEarly = data.market || getMarketSummary();
    const streaming = mktEarly.priceTicksExpected;
    let changes = 0;

    for (const [yahooSym, info] of Object.entries(data.stocks || {})) {
      const ticker = tickerFromYahoo(yahooSym);
      if (!info || typeof info.price !== 'number') continue;

      const priorGood = lastReal.current[ticker]?.price || 0;
      const prevClose = info.prevClose || priorGood || 0;
      const effectivePrice = info.price > 0 ? info.price : (prevClose > 0 ? prevClose : 0);
      if (effectivePrice <= 0) continue;

      const frozen = info.frozen ?? isSymbolFrozen(yahooSym, mktEarly);
      const prev = prevPrices.current[ticker];
      if (prev !== undefined && priceMoved(prev, effectivePrice, streaming)) changes++;
      if (frozen && prev !== undefined && !priceMoved(prev, effectivePrice)) {
        continue;
      }

      const apiHigh = info.high ?? effectivePrice;
      const apiLow = info.low ?? effectivePrice;
      const changeVal = info.change ?? 0;
      const changePctVal = info.changePercent ?? 0;
      newStocks[ticker] = {
        price: effectivePrice,
        change: changeVal,
        changePercent: changePctVal,
        high: frozen ? apiHigh : Math.max(sessionHL.current[ticker]?.high || 0, apiHigh, effectivePrice),
        low: frozen ? apiLow : (sessionHL.current[ticker]?.low
          ? Math.min(sessionHL.current[ticker].low, apiLow, effectivePrice)
          : Math.min(apiLow, effectivePrice)),
        open: info.open ?? effectivePrice,
        prevClose,
        volume: info.volume ?? 0,
        bid: info.bid && info.bid > 0 ? info.bid : 0,
        ask: info.ask && info.ask > 0 ? info.ask : 0,
        marketCap: info.marketCap,
        pe: info.pe,
        dividendYield: info.dividendYield,
        name: info.name || ticker,
        timestamp: serverTs,
        priceSource: info.priceSource,
      };
      prevPrices.current[ticker] = effectivePrice;
      if (effectivePrice > 0) lastReal.current[ticker] = { price: effectivePrice, prevClose };

      if (!frozen) {
        if (!sessionHL.current[ticker] || sessionHL.current[ticker].day !== today) {
          sessionHL.current[ticker] = { high: newStocks[ticker].high, low: newStocks[ticker].low, open: newStocks[ticker].open, day: today };
        } else {
          sessionHL.current[ticker].high = Math.max(sessionHL.current[ticker].high, newStocks[ticker].high, effectivePrice);
          sessionHL.current[ticker].low = Math.min(sessionHL.current[ticker].low, newStocks[ticker].low, effectivePrice);
        }
      }
    }

    for (const [yahooSym, info] of Object.entries(data.indices || {})) {
      if (!info || typeof info.price !== 'number' || info.price <= 0) continue;
      const key = yahooSym;
      const frozenIdx = info.frozen ?? isSymbolFrozen(yahooSym, mktEarly);
      const prev = prevPrices.current[key];
      if (prev !== undefined && priceMoved(prev, info.price, streaming)) changes++;
      if (frozenIdx && prev !== undefined && !priceMoved(prev, info.price)) continue;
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

    const mkt = data.market || getMarketSummary();
    if (Object.keys(newStocks).length > 0) {
      setStocks(prev => {
        const merged = { ...prev };
        for (const [ticker, row] of Object.entries(newStocks)) {
          const prevRow = merged[ticker];
          if (prevRow && row.priceSource === 'sticky-cache') {
            merged[ticker] = { ...prevRow, timestamp: row.timestamp };
            continue;
          }
          const ySym = tickerToYahoo(ticker);
          const rowFrozen = isSymbolFrozen(ySym, mkt);
          if (prevRow && rowFrozen && !priceMoved(prevRow.price, row.price)) {
            continue;
          }
          if (prevRow && prevRow.price === row.price && prevRow.change === row.change) {
            merged[ticker] = { ...prevRow, timestamp: row.timestamp, priceSource: row.priceSource };
            continue;
          }
          merged[ticker] = row;
        }
        return merged;
      });
    }
    if (Object.keys(newIndices).length > 0) {
      setIndices(prev => ({ ...prev, ...newIndices }));
    }
    setMarket(mkt);

    setLastFetchAt(serverTs);
    setFeedPulse(p => p + 1);
    if (changes > 0) {
      setDataVersion(v => v + 1);
      setPriceChangeCount(c => c + changes);
    }
    setPricesStreaming(mkt.priceTicksExpected);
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
    let pollTimer: ReturnType<typeof setInterval>;
    const pollMs = () => {
      if (document.hidden) return 2500;
      return getMarketSummary().priceTicksExpected ? 800 : 1200;
    };
    const reschedulePoll = () => {
      clearInterval(pollTimer);
      pollTimer = setInterval(() => fetchQuotes(), pollMs());
    };
    fetchQuotes();
    reschedulePoll();
    const marketTimer = setInterval(() => {
      setMarket(getMarketSummary());
      reschedulePoll();
    }, 5000);
    const onVisChange = () => reschedulePoll();
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(pollTimer);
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

  const contextValue = useMemo(() => ({
    stocks, indices, getStock, getIndex, getHistory, getSessionHL,
    isLive, pricesStreaming, connectionStatus, historyLoading, market, lastFetchAt, dataVersion, priceChangeCount, feedPulse,
  }), [
    stocks, indices, getStock, getIndex, getHistory, getSessionHL,
    isLive, pricesStreaming, connectionStatus, historyLoading, market, lastFetchAt, dataVersion, priceChangeCount, feedPulse,
  ]);

  return (
    <MarketContext.Provider value={contextValue}>
      {children}
    </MarketContext.Provider>
  );
}
