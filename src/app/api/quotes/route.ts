import YahooFinance from 'yahoo-finance2';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';

const yahooFinance = new YahooFinance();

const STOCK_SYMBOLS = [...NIFTY_TICKERS.map(t => tickerToYahoo(t)), ...INTERNATIONAL_TICKERS.map(t => tickerToYahoo(t))];

export const dynamic = 'force-dynamic';

export async function GET() {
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

    return Response.json({ stocks, indices, timestamp: Date.now() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Unknown error', timestamp: Date.now() }, { status: 500 });
  }
}
