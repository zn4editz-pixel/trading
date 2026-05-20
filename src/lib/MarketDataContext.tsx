'use client';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { type OHLC } from '@/lib/technicalAnalysis';

export interface QuoteData {
  price: number; change: number; changePercent: number; high: number; low: number;
  open: number; prevClose: number; volume: number; bid: number; ask: number;
  marketCap?: number; pe?: number; dividendYield?: number;
  name: string; timestamp: number;
}

const YAHOO_TO_TICKER: Record<string, string> = {
  'RELIANCE.NS': 'RELIANCE', 'TCS.NS': 'TCS', 'HDFCBANK.NS': 'HDFCBANK',
  'INFY.NS': 'INFY', 'ICICIBANK.NS': 'ICICIBANK', 'SBIN.NS': 'SBIN',
  'BHARTIARTL.NS': 'BHARTIARTL', 'ITC.NS': 'ITC', 'KOTAKBANK.NS': 'KOTAKBANK',
  'LT.NS': 'LT', 'WIPRO.NS': 'WIPRO', 'AXISBANK.NS': 'AXISBANK',
  'BAJFINANCE.NS': 'BAJFINANCE', 'MARUTI.NS': 'MARUTI', 'TITAN.NS': 'TITAN',
  'ASIANPAINT.NS': 'ASIANPAINT', 'NTPC.NS': 'NTPC', 'POWERGRID.NS': 'POWERGRID',
  'ONGC.NS': 'ONGC', 'ADANIENT.NS': 'ADANIENT',
  'TATASTEEL.NS': 'TATASTEEL', 'ZOMATO.NS': 'ZOMATO', 'IRFC.NS': 'IRFC', 'CDSL.NS': 'CDSL',
};

const TICKER_TO_YAHOO: Record<string, string> = {};
for (const [yahoo, ticker] of Object.entries(YAHOO_TO_TICKER)) {
  TICKER_TO_YAHOO[ticker] = yahoo;
}
// International stocks use ticker as-is
const INTERNATIONAL_TICKERS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'JPM', 'V', 'JNJ', 'WMT', 'PG', 'MA', 'UNH', 'HD', 'AMD', 'PLTR'];
for (const t of INTERNATIONAL_TICKERS) {
  if (!TICKER_TO_YAHOO[t]) TICKER_TO_YAHOO[t] = t;
}

const INDEX_NAMES: Record<string, string> = {
  '^NSEI': 'NIFTY 50', '^BSESN': 'SENSEX', '^GSPC': 'S&P 500', '^IXIC': 'NASDAQ',
};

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

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const fetchQuotes = useCallback(async () => {
    try {
      const res = await fetch('/api/quotes');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      const now = Date.now();
      const newStocks: Record<string, QuoteData> = {};
      const newIndices: Record<string, QuoteData> = {};

      for (const [yahooSym, info] of Object.entries(data.stocks || {})) {
        const ticker = YAHOO_TO_TICKER[yahooSym] || yahooSym.replace('.NS', '');
        const q = info as any;
        if (q && typeof q.price === 'number') {
          const entry: QuoteData = {
            price: q.price, change: q.change || 0, changePercent: q.changePercent || 0,
            high: q.high || q.price, low: q.low || q.price,
            open: q.open || q.price, prevClose: q.prevClose || q.price,
            volume: q.volume || 0, bid: q.bid || q.price, ask: q.ask || q.price,
            marketCap: q.marketCap, pe: q.pe, dividendYield: q.dividendYield,
            name: q.name || ticker, timestamp: now,
          };
          newStocks[ticker] = entry;
          lastReal.current[ticker] = { price: q.price, prevClose: q.prevClose || q.price, volume: q.volume || 0, time: now };
        }
      }

      for (const [yahooSym, info] of Object.entries(data.indices || {})) {
        const q = info as any;
        if (q && typeof q.price === 'number') {
          newIndices[yahooSym] = {
            price: q.price, change: q.change || 0, changePercent: q.changePercent || 0,
            high: q.high || q.price, low: q.low || q.price,
            open: q.open || q.price, prevClose: q.prevClose || q.price,
            volume: q.volume || 0, bid: 0, ask: 0,
            name: INDEX_NAMES[yahooSym] || yahooSym, timestamp: now,
          };
          lastReal.current[yahooSym] = { price: q.price, prevClose: q.prevClose || q.price, volume: 0, time: now };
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
  }, [isDrifting]);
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
  isLiveRef.current = isLive;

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
