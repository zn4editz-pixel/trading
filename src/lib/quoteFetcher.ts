import YahooFinance from 'yahoo-finance2';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';

const STOCK_SYMBOLS = [...NIFTY_TICKERS.map(t => tickerToYahoo(t)), ...INTERNATIONAL_TICKERS.map(t => tickerToYahoo(t))];

let _yh: InstanceType<typeof YahooFinance> | null = null;
function yf() { if (!_yh) _yh = new YahooFinance(); return _yh!; }

export interface QuoteEntry {
  price: number; change: number | null; changePercent: number | null;
  high: number | null; low: number | null; open: number | null;
  prevClose: number | null; volume: number | null; bid: number | null;
  ask: number | null; marketCap: number | null; pe: number | null;
  dividendYield: number | null; name: string; timestamp: number;
}

export interface QuotesResult {
  stocks: Record<string, QuoteEntry>;
  indices: Record<string, QuoteEntry>;
  timestamp: number;
}

export async function fetchQuotesFromYahoo(): Promise<QuotesResult> {
  const allSymbols = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];
  const result = await yf().quote(allSymbols);
  const quotes = Array.isArray(result) ? result : [result];
  const stocks: Record<string, QuoteEntry> = {};
  const indices: Record<string, QuoteEntry> = {};

  for (const q of quotes) {
    const sym = String(q?.symbol || '');
    const entry: QuoteEntry = {
      price: q.regularMarketPrice ?? 0,
      change: q.regularMarketChange ?? null,
      changePercent: q.regularMarketChangePercent ?? null,
      high: q.regularMarketDayHigh ?? null,
      low: q.regularMarketDayLow ?? null,
      open: q.regularMarketOpen ?? null,
      prevClose: q.regularMarketPreviousClose ?? null,
      volume: q.regularMarketVolume ?? null,
      bid: q.bid ?? null,
      ask: q.ask ?? null,
      marketCap: q.marketCap ?? null,
      pe: q.trailingPE ?? null,
      dividendYield: q.dividendYield ?? null,
      name: q.longName || q.shortName || sym,
      timestamp: Date.now(),
    };

    if (INDEX_SYMBOLS.includes(sym)) {
      indices[sym] = entry;
    } else {
      stocks[sym] = entry;
    }
  }

  return { stocks, indices, timestamp: Date.now() };
}
