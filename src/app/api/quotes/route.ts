import YahooFinance from 'yahoo-finance2';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';

const yahooFinance = new YahooFinance();

const STOCK_SYMBOLS = [...NIFTY_TICKERS.map(t => tickerToYahoo(t)), ...INTERNATIONAL_TICKERS.map(t => tickerToYahoo(t))];

// 5-second SWR (Stale-While-Revalidate) cache — near real-time
const cache: { data: Response | null; timestamp: number; promise: Promise<Response> | null } = {
  data: null, timestamp: 0, promise: null,
};
const CACHE_TTL = 5_000; // 5 seconds for real-time updates

export async function GET() {
  const now = Date.now();

  // If cache is fresh (younger than TTL), return cached data
  if (cache.data && now - cache.timestamp < CACHE_TTL) {
    return cache.data.clone();
  }

  // If a revalidation is already in flight, return stale data while waiting
  if (cache.promise) {
    if (cache.data) return cache.data.clone();
    // No stale data — wait for the in-flight promise
    return (await cache.promise).clone();
  }

  // Start revalidation
  cache.promise = (async () => {
    try {
      const allSymbols = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];
      const result = await yahooFinance.quote(allSymbols);
      const quotes = Array.isArray(result) ? result : [result];
      const stocks: Record<string, object> = {};
      const indices: Record<string, object> = {};

      for (const q of quotes) {
        const sym = String(q?.symbol || '');
        const entry = {
          price: q.regularMarketPrice,
          change: q.regularMarketChange,
          changePercent: q.regularMarketChangePercent,
          high: q.regularMarketDayHigh,
          low: q.regularMarketDayLow,
          open: q.regularMarketOpen,
          prevClose: q.regularMarketPreviousClose,
          volume: q.regularMarketVolume,
          bid: q.bid,
          ask: q.ask,
          marketCap: q.marketCap,
          pe: q.trailingPE,
          dividendYield: q.dividendYield,
          name: q.longName || q.shortName || sym,
          timestamp: Date.now(),
        };

        if (INDEX_SYMBOLS.includes(sym)) {
          indices[sym] = entry;
        } else {
          stocks[sym] = entry;
        }
      }

      const body = JSON.stringify({ stocks, indices, timestamp: Date.now() });
      const response = new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
      cache.data = response;
      cache.timestamp = Date.now();
      return response;
    } catch (error) {
      const body = JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error', timestamp: Date.now() });
      return new Response(body, { status: 500, headers: { 'content-type': 'application/json' } });
    } finally {
      cache.promise = null;
    }
  })();

  // Return stale data immediately if available
  if (cache.data) return cache.data.clone();

  // No stale data, wait for fresh fetch
  return (await cache.promise).clone();
}
