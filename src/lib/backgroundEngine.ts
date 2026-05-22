import { fetchQuotesFromYahoo } from './quoteFetcher';
import { getServiceClient } from './supabase';
import { ALL_TICKERS, tickerToYahoo, getTickerName } from './marketConfig';
import { type OHLC } from './technicalAnalysis';
import { computeModelParams, predictWithModel, type MLModel } from './mlEngine';
import YahooFinance from 'yahoo-finance2';
import { markEngineRunning, markQuote, markMLCycle, markHistoryCount } from './engineState';

const yahooFinance = new YahooFinance();
const models = new Map<string, MLModel>();

// History cache with LRU eviction
const historyCache = new Map<string, { candles: OHLC[]; fetchedAt: number }>();
const MAX_CACHE_ENTRIES = 120;
const HISTORY_TTL = 60 * 60 * 1000;

// Rate limiter: max 1 call per 1500ms for history fetches (Yahoo v2 ~100 req/min)
let lastHistoryCall = 0;
const HISTORY_MIN_INTERVAL = 1500;

// Graceful shutdown
let shuttingDown = false;
let quoteTimer: ReturnType<typeof setInterval> | null = null;
let mlTimer: ReturnType<typeof setTimeout> | null = null;
const activeFetches = new Set<Promise<unknown>>();

let started = false;

function log(msg: string) { console.log(`[Engine] ${msg}`); }
function warn(msg: string) { console.warn(`[Engine] ${msg}`); }

async function rateLimitedHistory(ticker: string): Promise<OHLC[] | null> {
  // Check cache first
  const cached = historyCache.get(ticker);
  if (cached && Date.now() - cached.fetchedAt < HISTORY_TTL) return cached.candles;

  // Rate limit: wait if called too soon
  const now = Date.now();
  const elapsed = now - lastHistoryCall;
  if (elapsed < HISTORY_MIN_INTERVAL) {
    await new Promise(r => setTimeout(r, HISTORY_MIN_INTERVAL - elapsed));
  }
  lastHistoryCall = Date.now();

  try {
    const symbol = tickerToYahoo(ticker);
    const p1 = new Date(); p1.setFullYear(p1.getFullYear() - 2);
    const result = await yahooFinance.chart(symbol, { period1: p1, period2: new Date(), interval: '1d', return: 'array' });
    const candles: OHLC[] = [];
    for (const q of result.quotes) {
      if (q.open != null && q.high != null && q.low != null && q.close != null && q.volume != null) {
        candles.push({ date: Math.floor(q.date.getTime() / 1000), open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume });
      }
    }
    if (candles.length > 0) {
      // LRU eviction
      if (historyCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = historyCache.keys().next().value;
        if (oldest) historyCache.delete(oldest);
      }
      historyCache.set(ticker, { candles, fetchedAt: Date.now() });
      markHistoryCount(historyCache.size);
    }
    return candles.length > 0 ? candles : null;
  } catch {
    return null;
  }
}

async function runMLCycle(): Promise<void> {
  if (shuttingDown) return;
  log('ML cycle starting...');
  const supabase = getServiceClient();
  let trained = 0, preds = 0;

  for (const ticker of ALL_TICKERS) {
    if (shuttingDown) { log('ML cycle aborted — shutting down'); break; }
    try {
      const fetchPromise = rateLimitedHistory(ticker);
      activeFetches.add(fetchPromise);
      const history = await fetchPromise;
      activeFetches.delete(fetchPromise);
      if (!history || history.length < 80) continue;

      const result = computeModelParams(ticker, history, 5);
      if (!result) continue;
      const model: MLModel = { ...result.model, trainedAt: Date.now() };
      models.set(ticker, model);
      trained++;

      const prediction = predictWithModel(model, history);
      if (!prediction) continue;
      preds++;

      if (supabase) {
        try {
          const lastPrice = history[history.length - 1].close;
          const id = `${ticker}_${model.trainedAt}`;
          const dbPromise = (supabase as any).from('predictions').upsert({
            id, ticker, name: getTickerName(ticker), source: 'AI_QUANT',
            created_at: model.trainedAt, prediction_type: 'DAILY',
            direction: prediction.direction,
            bullish_prob: prediction.direction === 'BULLISH' ? prediction.probability : 100 - prediction.probability,
            bearish_prob: prediction.direction === 'BEARISH' ? prediction.probability : 100 - prediction.probability,
            confidence: prediction.confidence,
            entry_price: lastPrice, target_price: 0,
            model_accuracy: prediction.modelAccuracy,
            model_samples: prediction.modelSamples,
          });
          activeFetches.add(dbPromise);
          await dbPromise;
          activeFetches.delete(dbPromise);
        } catch { /* supabase write failed */ }
      }
    } catch { /* ticker skipped */ }
    await new Promise(r => setTimeout(r, 500));
  }

  markMLCycle(trained, preds);
  log(`Cycle done: ${trained} models, ${preds} predictions`);
}

export function startBackgroundEngine(): void {
  if (started) return;
  started = true;
  markEngineRunning();

  // Guard against listener accumulation on hot reload
  // Bracket notation to avoid Turbopack edge-runtime static analysis
  const p = process as unknown as Record<string, unknown>;
  const listenerCount = p['listenerCount'] as ((e: string) => number) | undefined;
  const on = p['on'] as ((e: string, fn: () => void) => void) | undefined;
  if (typeof listenerCount === 'function' && listenerCount('SIGTERM') === 0 && typeof on === 'function') {
    on('SIGTERM', gracefulShutdown);
    on('SIGINT', gracefulShutdown);
  }

  quoteTimer = setInterval(async () => {
    if (shuttingDown) return;
    try {
      await fetchQuotesFromYahoo();
      markQuote();
    } catch (e) { warn(`Quote fetch failed: ${e}`); }
  }, 1000);

  const scheduleML = () => {
    if (shuttingDown) return;
    mlTimer = setTimeout(async () => {
      try { await runMLCycle(); } catch (e) { warn(`ML cycle error: ${e}`); }
      scheduleML();
    }, 5 * 60 * 1000);
  };

  mlTimer = setTimeout(async () => {
    try { await runMLCycle(); } catch (e) { warn(`Initial ML cycle error: ${e}`); }
    scheduleML();
  }, 10000);

  log('Engine started');
}

function gracefulShutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log('Shutting down gracefully...');

  if (quoteTimer) clearInterval(quoteTimer);
  if (mlTimer) clearTimeout(mlTimer);

  if (activeFetches.size > 0) {
    log(`Waiting for ${activeFetches.size} active fetch(es)...`);
    Promise.allSettled([...activeFetches]).then(() => log('Shutdown complete'));
  } else {
    log('Shutdown complete');
  }
}
