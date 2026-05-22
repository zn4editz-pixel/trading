import { fetchQuotesFromYahoo } from './quoteFetcher';
import { getServiceClient } from './supabase';
import { ALL_TICKERS, tickerToYahoo, getTickerName } from './marketConfig';
import { type OHLC } from './technicalAnalysis';
import { computeModelParams, predictWithModel, type MLModel, type MLPredictionResult } from './mlEngine';
import YahooFinance from 'yahoo-finance2';

const yahooFinance = new YahooFinance();
const models = new Map<string, MLModel>();
const historyCache = new Map<string, { candles: OHLC[]; fetchedAt: number }>();
const HISTORY_TTL = 60 * 60 * 1000;

let started = false;

function log(msg: string) { console.log(`[BackgroundEngine] ${msg}`); }

async function fetchHistory(ticker: string): Promise<OHLC[] | null> {
  const cached = historyCache.get(ticker);
  if (cached && Date.now() - cached.fetchedAt < HISTORY_TTL) return cached.candles;
  try {
    const symbol = tickerToYahoo(ticker);
    const now = new Date();
    const period1 = new Date(now);
    period1.setFullYear(period1.getFullYear() - 2);
    const result = await yahooFinance.chart(symbol, { period1, period2: now, interval: '1d', return: 'array' });
    const candles: OHLC[] = [];
    for (const q of result.quotes) {
      if (q.open != null && q.high != null && q.low != null && q.close != null && q.volume != null) {
        candles.push({ date: Math.floor(q.date.getTime() / 1000), open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume });
      }
    }
    if (candles.length > 0) historyCache.set(ticker, { candles, fetchedAt: Date.now() });
    return candles.length > 0 ? candles : null;
  } catch { return null; }
}

async function runMLCycle(): Promise<void> {
  log('ML cycle starting...');
  const supabase = getServiceClient();
  let trained = 0, preds = 0;
  for (const ticker of ALL_TICKERS) {
    try {
      const history = await fetchHistory(ticker);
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
        const lastPrice = history[history.length - 1].close;
        const id = `${ticker}_${model.trainedAt}`;
        try {
          await (supabase as any).from('predictions').upsert({
            id, ticker, name: getTickerName(ticker), source: 'AI_QUANT',
            created_at: model.trainedAt,
            prediction_type: 'DAILY', direction: prediction.direction,
            bullish_prob: prediction.direction === 'BULLISH' ? prediction.probability : 100 - prediction.probability,
            bearish_prob: prediction.direction === 'BEARISH' ? prediction.probability : 100 - prediction.probability,
            confidence: prediction.confidence,
            entry_price: lastPrice, target_price: 0,
            model_accuracy: prediction.modelAccuracy,
            model_samples: prediction.modelSamples,
          });
        } catch { /* supabase unavailable */ }
      }
    } catch { /* ticker skipped */ }
    await new Promise(r => setTimeout(r, 500));
  }
  log(`Cycle done: ${trained} models trained, ${preds} predictions stored`);
}

export function startBackgroundEngine(): void {
  if (started) return;
  started = true;

  // Quote data every 1s (keeps Yahoo session active, caches latest)
  setInterval(async () => {
    try { await fetchQuotesFromYahoo(); } catch { /* ignore */ }
  }, 1000);

  // ML every 5 min (first run after 10s delay)
  setTimeout(async function schedule() {
    try { await runMLCycle(); } catch (e) { log(`ML cycle error: ${e}`); }
    setTimeout(schedule, 5 * 60 * 1000);
  }, 10000);

  log('Engine started — 24/7 data, ML, and sync active');
}
