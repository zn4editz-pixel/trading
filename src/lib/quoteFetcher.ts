import YahooFinance from 'yahoo-finance2';
import { NIFTY_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';
import { getMarketSummary, isSymbolFrozen, type MarketSummary } from '@/lib/exchangeHours';

const STOCK_SYMBOLS = [...NIFTY_TICKERS.map(t => tickerToYahoo(t)), ...INTERNATIONAL_TICKERS.map(t => tickerToYahoo(t))];
const ALL_SYMBOLS = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];

const ROTATE_BATCH = 40;
/** Ignore sub-penny noise when market is closed (stops flicker). */
const FROZEN_EPS_RATIO = 0.00005;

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
  /** When true, price is last close — not streaming */
  frozen?: boolean;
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
let fullSnapshotAt = 0;
const FULL_SNAPSHOT_INTERVAL = 45_000;

function resolvePrice(
  q: Record<string, unknown>,
  frozen: boolean,
): {
  price: number; source: string; state: string;
  change: number | null; changePercent: number | null;
} {
  const state = String(q.marketState || q.market || 'UNKNOWN').toUpperCase();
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

  // Closed session: single official close — never flip post/pre/bid (causes fake flicker)
  if (frozen) {
    if (regular > 0) {
      return pick(regular, 'regularClose', q.regularMarketChange, q.regularMarketChangePercent);
    }
    if (prevClose > 0) {
      return pick(prevClose, 'prevClose', q.regularMarketChange, q.regularMarketChangePercent);
    }
    return { price: 0, source: 'none', state, change: null, changePercent: null };
  }

  if (state.includes('PRE') && pre > 0) {
    return pick(pre, 'preMarket', q.preMarketChange ?? q.regularMarketChange, q.preMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (state.includes('POST') && post > 0) {
    return pick(post, 'postMarket', q.postMarketChange ?? q.regularMarketChange, q.postMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (regular > 0) {
    return pick(regular, 'regular', q.regularMarketChange, q.regularMarketChangePercent);
  }
  if (post > 0) {
    return pick(post, 'postMarket', q.postMarketChange ?? q.regularMarketChange, q.postMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (pre > 0) {
    return pick(pre, 'preMarket', q.preMarketChange ?? q.regularMarketChange, q.preMarketChangePercent ?? q.regularMarketChangePercent);
  }
  if (bid > 0 && ask > 0) {
    const mid = (bid + ask) / 2;
    return pick(mid, 'mid', null, null);
  }
  if (bid > 0) return pick(bid, 'bid', null, null);
  if (ask > 0) return pick(ask, 'ask', null, null);
  return { price: 0, source: 'none', state, change: null, changePercent: null };
}

function mapQuote(raw: Record<string, unknown>, market: MarketSummary): QuoteEntry | null {
  const sym = String(raw.symbol || '');
  if (!sym) return null;
  const frozen = isSymbolFrozen(sym, market);
  const { price, source, state, change, changePercent } = resolvePrice(raw, frozen);
  const prevClose = raw.regularMarketPreviousClose != null ? Number(raw.regularMarketPreviousClose) : null;
  const effectivePrice = price > 0 ? price : (prevClose && prevClose > 0 ? prevClose : 0);
  const bid = raw.bid != null && Number(raw.bid) > 0 ? Number(raw.bid) : null;
  const ask = raw.ask != null && Number(raw.ask) > 0 ? Number(raw.ask) : null;
  return {
    price: effectivePrice,
    change: change ?? (prevClose && effectivePrice > 0 ? effectivePrice - prevClose : null),
    changePercent: changePercent ?? null,
    high: raw.regularMarketDayHigh != null ? Number(raw.regularMarketDayHigh) : null,
    low: raw.regularMarketDayLow != null ? Number(raw.regularMarketDayLow) : null,
    open: raw.regularMarketOpen != null ? Number(raw.regularMarketOpen) : null,
    prevClose,
    volume: raw.regularMarketVolume != null ? Number(raw.regularMarketVolume) : null,
    bid,
    ask,
    marketCap: raw.marketCap != null ? Number(raw.marketCap) : null,
    pe: raw.trailingPE != null ? Number(raw.trailingPE) : null,
    dividendYield: raw.dividendYield != null ? Number(raw.dividendYield) : null,
    name: String(raw.longName || raw.shortName || sym),
    timestamp: Date.now(),
    priceSource: frozen ? (source === 'regular' ? 'lastClose' : source) : (price > 0 ? source : 'prevClose'),
    marketState: state,
    frozen,
  };
}

function shouldCommit(sym: string, next: QuoteEntry, market: MarketSummary): boolean {
  const isIndex = INDEX_SYMBOLS.includes(sym);
  const existing = isIndex ? cache.indices[sym] : cache.stocks[sym];
  if (!existing || existing.price <= 0) return true;
  if (!isSymbolFrozen(sym, market)) return true;

  const rel = Math.abs(next.price - existing.price) / existing.price;
  if (rel <= FROZEN_EPS_RATIO) return false;
  return true;
}

function commitEntry(sym: string, entry: QuoteEntry) {
  if (INDEX_SYMBOLS.includes(sym)) cache.indices[sym] = entry;
  else cache.stocks[sym] = entry;
}

function mergeQuotes(quotes: Record<string, unknown>[], market: MarketSummary) {
  for (const raw of quotes) {
    const entry = mapQuote(raw, market);
    if (!entry) continue;
    const sym = String(raw.symbol || '');
    if (!shouldCommit(sym, entry, market)) continue;
    commitEntry(sym, entry);
  }
}

async function fetchSymbolBatch(symbols: string[], market: MarketSummary): Promise<void> {
  if (symbols.length === 0) return;
  const result = await yf().quote(symbols);
  const arr = Array.isArray(result) ? result : [result];
  mergeQuotes(arr as Record<string, unknown>[], market);
}

async function ensureFullSnapshot(market: MarketSummary): Promise<void> {
  const stockCount = Object.keys(cache.stocks).length;
  const needFull = stockCount < STOCK_SYMBOLS.length * 0.85 || Date.now() - fullSnapshotAt > FULL_SNAPSHOT_INTERVAL;
  if (!needFull) return;

  for (let i = 0; i < ALL_SYMBOLS.length; i += 25) {
    await fetchSymbolBatch(ALL_SYMBOLS.slice(i, i + 25), market);
    await new Promise(r => setTimeout(r, 60));
  }
  fullSnapshotAt = Date.now();
}

export async function fetchQuotesFromYahoo(): Promise<QuotesResult> {
  const now = Date.now();
  const market = getMarketSummary();

  await ensureFullSnapshot(market);

  const batch: string[] = [];
  for (let i = 0; i < ROTATE_BATCH; i++) {
    batch.push(ALL_SYMBOLS[(rotateOffset + i) % ALL_SYMBOLS.length]);
  }
  rotateOffset = (rotateOffset + ROTATE_BATCH) % ALL_SYMBOLS.length;

  if (batch.length > 0) {
    const result = await yf().quote(batch);
    const arr = Array.isArray(result) ? result : [result];
    mergeQuotes(arr as Record<string, unknown>[], market);
  }

  // Prices come only from Yahoo quote() — same fields Google Finance uses (no 1m chart overlay).

  const allStocks: Record<string, QuoteEntry> = { ...cache.stocks };
  for (const sym of STOCK_SYMBOLS) {
    if (!allStocks[sym]) {
      allStocks[sym] = {
        price: 0, change: null, changePercent: null,
        high: null, low: null, open: null, prevClose: null,
        volume: null, bid: null, ask: null,
        marketCap: null, pe: null, dividendYield: null,
        name: sym.replace('.NS', ''), timestamp: now,
        priceSource: 'none', marketState: 'UNKNOWN', frozen: true,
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
        priceSource: 'none', marketState: 'UNKNOWN', frozen: true,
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
