import YahooFinance from 'yahoo-finance2';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';
import { getMarketSummary, type MarketSummary } from '@/lib/exchangeHours';

const STOCK_SYMBOLS = [...NIFTY_TICKERS.map(t => tickerToYahoo(t)), ...INTERNATIONAL_TICKERS.map(t => tickerToYahoo(t))];
const ALL_SYMBOLS = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];

const ROTATE_BATCH = 40;
const INTRADAY_BATCH = 12;

let _yh: InstanceType<typeof YahooFinance> | null = null;
function yf() {
  if (!_yh) _yh = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
  return _yh!;
}

export interface QuoteEntry {
  price: number; change: number | null; changePercent: number | null;
  high: number | null; low: number | null; open: number | null;
  prevClose: number | null; volume: number | null; bid: number | null;
  ask: number | null; marketCap: number | null; pe: number | null;
  dividendYield: number | null; name: string; timestamp: number;
  priceSource?: string;
  marketState?: string;
}

export interface QuotesResult {
  stocks: Record<string, QuoteEntry>;
  indices: Record<string, QuoteEntry>;
  timestamp: number;
  market: MarketSummary;
  symbolCount: number;
  serverTime: number;
}

const cache: { stocks: Record<string, QuoteEntry>; indices: Record<string, QuoteEntry> } = {
  stocks: {},
  indices: {},
};
let rotateOffset = 0;
let intradayOffset = 0;
let fullSnapshotAt = 0;
const FULL_SNAPSHOT_INTERVAL = 45_000;

function resolvePrice(q: Record<string, unknown>): {
  price: number; source: string; state: string;
  change: number | null; changePercent: number | null;
} {
  const state = String(q.marketState || q.market || 'UNKNOWN');
  const regular = Number(q.regularMarketPrice) || 0;
  const post = Number(q.postMarketPrice) || 0;
  const pre = Number(q.preMarketPrice) || 0;
  const bid = Number(q.bid) || 0;
  const ask = Number(q.ask) || 0;
  const prevClose = Number(q.regularMarketPreviousClose) || regular || 0;

  const pick = (
    price: number,
    source: string,
    change: unknown,
    changePercent: unknown,
  ) => ({
    price,
    source,
    state,
    change: change != null ? Number(change) : (prevClose > 0 ? price - prevClose : null),
    changePercent: changePercent != null ? Number(changePercent) : (prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : null),
  });

  // Extended hours first — keeps "closed session" prices live when trades still print
  if (post > 0) {
    return pick(post, 'postMarket', q.postMarketChange ?? q.regularMarketChange, q.postMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (pre > 0) {
    return pick(pre, 'preMarket', q.preMarketChange ?? q.regularMarketChange, q.preMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (regular > 0) {
    return pick(regular, 'regular', q.regularMarketChange, q.regularMarketChangePercent);
  }
  if (bid > 0 && ask > 0) {
    const mid = (bid + ask) / 2;
    return pick(mid, 'mid', null, null);
  }
  if (bid > 0) return pick(bid, 'bid', null, null);
  if (ask > 0) return pick(ask, 'ask', null, null);
  return { price: 0, source: 'none', state, change: null, changePercent: null };
}

function mapQuote(q: Record<string, unknown>): QuoteEntry | null {
  const sym = String(q.symbol || '');
  if (!sym) return null;
  const { price, source, state, change, changePercent } = resolvePrice(q);
  const prevClose = q.regularMarketPreviousClose != null ? Number(q.regularMarketPreviousClose) : null;
  const effectivePrice = price > 0 ? price : (prevClose && prevClose > 0 ? prevClose : 0);
  return {
    price: effectivePrice,
    change: price > 0 ? change : null,
    changePercent: price > 0 ? changePercent : null,
    high: q.regularMarketDayHigh != null ? Number(q.regularMarketDayHigh) : null,
    low: q.regularMarketDayLow != null ? Number(q.regularMarketDayLow) : null,
    open: q.regularMarketOpen != null ? Number(q.regularMarketOpen) : null,
    prevClose,
    volume: q.regularMarketVolume != null ? Number(q.regularMarketVolume) : null,
    bid: q.bid != null ? Number(q.bid) : null,
    ask: q.ask != null ? Number(q.ask) : null,
    marketCap: q.marketCap != null ? Number(q.marketCap) : null,
    pe: q.trailingPE != null ? Number(q.trailingPE) : null,
    dividendYield: q.dividendYield != null ? Number(q.dividendYield) : null,
    name: String(q.longName || q.shortName || sym),
    timestamp: Date.now(),
    priceSource: price > 0 ? source : 'prevClose',
    marketState: state,
  };
}

function mergeQuotes(quotes: Record<string, unknown>[]) {
  for (const raw of quotes) {
    const entry = mapQuote(raw);
    if (!entry) continue;
    const sym = String(raw.symbol || '');
    if (INDEX_SYMBOLS.includes(sym)) cache.indices[sym] = entry;
    else cache.stocks[sym] = entry;
  }
}

function mergeIntraday(sym: string, close: number, volume: number) {
  if (close <= 0) return;
  const isIndex = INDEX_SYMBOLS.includes(sym);
  const existing = isIndex ? cache.indices[sym] : cache.stocks[sym];
  const prevClose = existing?.prevClose && existing.prevClose > 0 ? existing.prevClose : close;
  const change = close - prevClose;
  const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
  const entry: QuoteEntry = {
    price: close,
    change,
    changePercent,
    high: existing?.high ? Math.max(existing.high, close) : close,
    low: existing?.low ? Math.min(existing.low, close) : close,
    open: existing?.open ?? close,
    prevClose,
    volume: volume || existing?.volume || 0,
    bid: existing?.bid ?? close,
    ask: existing?.ask ?? close,
    marketCap: existing?.marketCap ?? null,
    pe: existing?.pe ?? null,
    dividendYield: existing?.dividendYield ?? null,
    name: existing?.name || sym,
    timestamp: Date.now(),
    priceSource: 'intraday1m',
    marketState: existing?.marketState || 'INTRADAY',
  };
  if (isIndex) cache.indices[sym] = entry;
  else cache.stocks[sym] = entry;
}

async function fetchSymbolBatch(symbols: string[]): Promise<void> {
  if (symbols.length === 0) return;
  const result = await yf().quote(symbols);
  const arr = Array.isArray(result) ? result : [result];
  mergeQuotes(arr as Record<string, unknown>[]);
}

async function refreshIntradayBatch(): Promise<void> {
  const batch: string[] = [];
  for (let i = 0; i < INTRADAY_BATCH; i++) {
    batch.push(ALL_SYMBOLS[(intradayOffset + i) % ALL_SYMBOLS.length]);
  }
  intradayOffset = (intradayOffset + INTRADAY_BATCH) % ALL_SYMBOLS.length;

  const p2 = new Date();
  const p1 = new Date(p2.getTime() - 2 * 24 * 60 * 60 * 1000);

  await Promise.all(batch.map(async (sym) => {
    try {
      const chart = await yf().chart(sym, {
        period1: p1,
        period2: p2,
        interval: '1m',
        return: 'array',
      });
      const quotes = chart.quotes.filter(c => c.close != null && c.date != null);
      const last = quotes[quotes.length - 1];
      if (last?.close != null) {
        mergeIntraday(sym, last.close, last.volume ?? 0);
      }
    } catch { /* skip symbol */ }
  }));
}

async function ensureFullSnapshot(): Promise<void> {
  const stockCount = Object.keys(cache.stocks).length;
  const needFull = stockCount < STOCK_SYMBOLS.length * 0.85 || Date.now() - fullSnapshotAt > FULL_SNAPSHOT_INTERVAL;
  if (!needFull) return;

  for (let i = 0; i < ALL_SYMBOLS.length; i += 25) {
    await fetchSymbolBatch(ALL_SYMBOLS.slice(i, i + 25));
    await new Promise(r => setTimeout(r, 60));
  }
  fullSnapshotAt = Date.now();
}

export async function fetchQuotesFromYahoo(): Promise<QuotesResult> {
  const now = Date.now();
  const market = getMarketSummary();

  await ensureFullSnapshot();

  const batch: string[] = [];
  for (let i = 0; i < ROTATE_BATCH; i++) {
    batch.push(ALL_SYMBOLS[(rotateOffset + i) % ALL_SYMBOLS.length]);
  }
  rotateOffset = (rotateOffset + ROTATE_BATCH) % ALL_SYMBOLS.length;
  await fetchSymbolBatch(batch);

  // Always refresh 1m last trade — catches extended hours & latest Yahoo print when "closed"
  await refreshIntradayBatch();

  // Guarantee every expected ticker has an entry (even if Yahoo skipped it server-side)
  const allStocks: Record<string, QuoteEntry> = { ...cache.stocks };
  for (const sym of STOCK_SYMBOLS) {
    if (!allStocks[sym]) {
      allStocks[sym] = {
        price: 0, change: null, changePercent: null,
        high: null, low: null, open: null, prevClose: null,
        volume: null, bid: null, ask: null,
        marketCap: null, pe: null, dividendYield: null,
        name: sym.replace('.NS', ''), timestamp: now,
        priceSource: 'none', marketState: 'UNKNOWN',
      };
    }
  }
  const allIndices: Record<string, QuoteEntry> = { ...cache.indices };
  for (const sym of INDEX_SYMBOLS) {
    if (!allIndices[sym]) {
      allIndices[sym] = {
        price: 0, change: null, changePercent: null,
        high: null, low: null, open: null, prevClose: null,
        volume: null, bid: null, ask: null,
        marketCap: null, pe: null, dividendYield: null,
        name: sym, timestamp: now,
        priceSource: 'none', marketState: 'UNKNOWN',
      };
    }
  }

  return {
    stocks: allStocks,
    indices: allIndices,
    timestamp: now,
    serverTime: now,
    market,
    symbolCount: Object.keys(cache.stocks).length + Object.keys(cache.indices).length,
  };
}
