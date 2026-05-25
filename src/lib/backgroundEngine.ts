import { fetchQuotesFromYahoo } from './quoteFetcher';
import { getServiceClient } from './supabase';
import { ALL_TICKERS, tickerToYahoo, getTickerName } from './marketConfig';
import { type OHLC } from './technicalAnalysis';
import { computeModelParams, predictWithModel, type MLModel } from './mlEngine';
import { runAdaptiveLearning } from './ai/knowledgeBase';
import YahooFinance from 'yahoo-finance2';
import { markEngineRunning, markQuote, markMLCycle, markHistoryCount, markNewsCycle, markAILearning, markMacroShock, markMemoryMB, markError, markSSEClients, markActiveFetches, markSelfAwareness, markLLMConfigured, markLLMAnalysis, markStrategyExplore } from './engineState';
import { fetchClassifiedNews } from './newsFetcher';
import { processNewsPipeline } from './llmNewsPipeline';
import { runAutonomousLearningCycle, hydrateServerKnowledgeFromCloud } from './serverAutonomousLearning';

const ENGINE_VERSION = '2.0.0-render';

let _yh: InstanceType<typeof YahooFinance> | null = null;
function yf() {
  if (!_yh) _yh = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
  return _yh;
}
const models = new Map<string, MLModel>();
const MAX_MODELS = 100; // bounded to prevent memory leak

const historyCache = new Map<string, { candles: OHLC[]; fetchedAt: number }>();
const MAX_CACHE_ENTRIES = process.env.RENDER === 'true' ? 90 : 60;
const HISTORY_TTL = 60 * 60 * 1000;

let lastHistoryCall = 0;
const HISTORY_MIN_INTERVAL = 2000; // increased from 1500 for rate limiting

let shuttingDown = false;
let quoteTimer: ReturnType<typeof setInterval> | null = null;
let mlTimer: ReturnType<typeof setTimeout> | null = null;
let newsTimer: ReturnType<typeof setInterval> | null = null;
let aiTimer: ReturnType<typeof setInterval> | null = null;
let autonomousTimer: ReturnType<typeof setInterval> | null = null;
const activeFetches = new Set<Promise<unknown>>();

let started = false;
let mlCursor = 0;

const QUOTE_INTERVAL_MS = process.env.RENDER === 'true' ? 3000 : 1000;
const ML_BATCH_SIZE = process.env.RENDER === 'true' ? 22 : process.env.NODE_ENV === 'development' ? 10 : 18;
const MEMORY_PRESSURE_MB = process.env.RENDER === 'true' ? 420 : 512;

function log(msg: string) { console.log(`[Engine] ${msg}`); }
function warn(msg: string) { console.warn(`[Engine] ${msg}`); }

// Memory pressure: clear caches if heap grows (Render 512MB limit)
let lastMemoryCheck = 0;
function checkMemory(): void {
  const now = Date.now();
  if (now - lastMemoryCheck < 60000) return;
  lastMemoryCheck = now;
  try {
    const usage = process.memoryUsage();
    const heapMB = Math.round(usage.heapUsed / 1024 / 1024);
    markMemoryMB(heapMB);
    if (heapMB > MEMORY_PRESSURE_MB) {
      warn(`High memory (${heapMB}MB), trimming history cache only`);
      if (historyCache.size > 20) {
        const toDelete = historyCache.size - 20;
        let n = 0;
        for (const key of historyCache.keys()) {
          historyCache.delete(key);
          if (++n >= toDelete) break;
        }
      }
      markError(`memory-pressure: ${heapMB}MB exceeded ${MEMORY_PRESSURE_MB}MB threshold`);
    }
  } catch { /* process.memoryUsage unavailable */ }
}

function startupDiagnostics(): void {
  log(`Engine v${ENGINE_VERSION} starting`);
  log(`Node ${process.version} on ${process.platform}`);
  log(`Memory: ${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB heap`);
  log(`PID: ${process.pid}`);
  log(`CWD: ${process.cwd()}`);
  log(`Render: ${process.env.RENDER || 'false'}, Vercel: ${process.env.VERCEL || 'false'}`);
  log(`Supabase URL: ${process.env.NEXT_PUBLIC_SUPABASE_URL ? 'configured' : 'not set'}`);
  log(`Service key: ${process.env.SUPABASE_SERVICE_KEY ? 'configured' : 'not set — predictions will not persist'}`);
  log(`Tickers: ${ALL_TICKERS.length} configured`);
}

function processHealthBeat(): void {
  setInterval(async () => {
    if (shuttingDown) return;
    try {
      const usage = process.memoryUsage();
      const heapMB = Math.round(usage.heapUsed / 1024 / 1024);
      markMemoryMB(heapMB);
      if (heapMB > MEMORY_PRESSURE_MB) {
        warn(`Health beat: ${heapMB}MB — high memory`);
      }
    } catch { /* ignore */ }
    try {
      const { getSelfAwarenessProfile } = require('./selfAwarenessEngine');
      const p = getSelfAwarenessProfile();
      markSelfAwareness(p.overallAccuracy, p.selfAwarenessScore, p.metaConfidence, p.strengths.length, p.weaknesses.length, p.trend);
    } catch { /* ignore */ }
    try {
      const { isLLMConfigured, getLLMCacheStats } = require('./llmIntegration');
      markLLMConfigured(isLLMConfigured());
      const stats = getLLMCacheStats();
      markLLMAnalysis(stats.analysisCached, stats.explanationsCached);
    } catch { /* ignore */ }
    try {
      const { getStrategyStats, runExploration } = require('./strategyExplorer');
      const stats = getStrategyStats();
      markStrategyExplore(stats.active, stats.total, stats.bestScore, stats.bestName);
      const exploreLog = runExploration();
      if (exploreLog.length > 0) {
        log(`Strategy exploration: ${exploreLog.join('; ')}`);
      }
    } catch { /* ignore */ }
  }, 60000);
}

async function runNewsCycle(): Promise<void> {
  if (shuttingDown) return;
  try {
    const raw = await fetchClassifiedNews();
    if (raw.length === 0) return;

    const { items, macro, llmEnhanced } = await processNewsPipeline(raw);
    markNewsCycle(items);

    if (macro) {
      markMacroShock(true, `${macro.source}: ${macro.headline.slice(0, 120)}`, macro);
      log(`MACRO SHOCK: ${macro.forcedRegime} — ${macro.headline.slice(0, 80)}`);
    } else {
      markMacroShock(false, '', null);
    }

    log(`News cycle: ${items.length} items, LLM enhanced ${llmEnhanced}`);
  } catch (e) { warn(`News cycle error: ${e}`); }
}

async function runAILearningCycle(): Promise<void> {
  if (shuttingDown) return;
  try {
    const autonomous = await runAutonomousLearningCycle();
    const result = await runAdaptiveLearning();
    const msg = `resolved ${autonomous.resolved}, +${autonomous.experienceAdded} exp, acc ${autonomous.overallAccuracy.toFixed(1)}%, weights +${result.adjusted}/${autonomous.weightsAdjusted}`;
    markAILearning(msg);
    log(`Autonomous AI cycle: ${msg}`);
  } catch (e) {
    warn(`AI learning cycle error: ${e}`);
    markAILearning(`error: ${e}`);
  }
}

// === ML cycle ===
async function rateLimitedHistory(ticker: string): Promise<OHLC[] | null> {
  const cached = historyCache.get(ticker);
  if (cached && Date.now() - cached.fetchedAt < HISTORY_TTL) return cached.candles;
  const now = Date.now();
  const elapsed = now - lastHistoryCall;
  if (elapsed < HISTORY_MIN_INTERVAL) await new Promise(r => setTimeout(r, HISTORY_MIN_INTERVAL - elapsed));
  lastHistoryCall = Date.now();
  try {
    const symbol = tickerToYahoo(ticker);
    const p1 = new Date(); p1.setFullYear(p1.getFullYear() - 2);
    const result = await yf().chart(symbol, { period1: p1, period2: new Date(), interval: '1d', return: 'array' });
    const candles: OHLC[] = [];
    for (const q of result.quotes) {
      if (q.open != null && q.high != null && q.low != null && q.close != null && q.volume != null && q.date != null) {
        candles.push({ date: Math.floor(q.date.getTime() / 1000), open: q.open, high: q.high, low: q.low, close: q.close, volume: q.volume });
      }
    }
    if (candles.length > 0) {
      if (historyCache.size >= MAX_CACHE_ENTRIES) { const oldest = historyCache.keys().next().value; if (oldest) historyCache.delete(oldest); }
      historyCache.set(ticker, { candles, fetchedAt: Date.now() });
      markHistoryCount(historyCache.size);
    }
    return candles.length > 0 ? candles : null;
  } catch { return null; }
}

async function runQuoteCycle(): Promise<void> {
  if (shuttingDown) return;
  try {
    const data = await fetchQuotesFromYahoo();
    const body = JSON.stringify({ ...data, timestamp: Date.now() });
    markQuote(body);
  } catch (e) {
    warn(`Quote fetch failed: ${e}`);
    markError(`quote-fetch: ${e}`);
  }
  checkMemory();
}

async function runMLCycle(): Promise<void> {
  if (shuttingDown) return;
  const batch: string[] = [];
  for (let i = 0; i < ML_BATCH_SIZE; i++) {
    batch.push(ALL_TICKERS[(mlCursor + i) % ALL_TICKERS.length]);
  }
  mlCursor = (mlCursor + ML_BATCH_SIZE) % ALL_TICKERS.length;
  log(`ML batch (${batch.length} tickers, cursor ${mlCursor})...`);
  const supabase = getServiceClient();
  if (!supabase) log('ML cycle: no Supabase service client — predictions not persisted');
  let trained = 0, preds = 0;
  for (const ticker of batch) {
    if (shuttingDown) { log('ML cycle aborted — shutting down'); break; }
    try {
      const fetchPromise = rateLimitedHistory(ticker);
      activeFetches.add(fetchPromise);
      markActiveFetches(activeFetches.size);
      const history = await fetchPromise;
      activeFetches.delete(fetchPromise);
      markActiveFetches(activeFetches.size);
      if (!history || history.length < 80) continue;
      const result = computeModelParams(ticker, history, 5);
      if (!result) continue;
      const model: MLModel = { ...result.model, trainedAt: Date.now() };
      models.set(ticker, model);
      if (models.size > MAX_MODELS) { const first = models.keys().next().value; if (first) models.delete(first); }
      trained++;
      const prediction = predictWithModel(model, history);
      if (!prediction) continue;
      preds++;
      if (supabase) {
        try {
          const lastPrice = history[history.length - 1].close;
          const id = `${ticker}_${model.trainedAt}`;
          const targetPct = prediction.direction === 'BULLISH' ? 1.02 : prediction.direction === 'BEARISH' ? 0.98 : 1;
          const stopPct = prediction.direction === 'BULLISH' ? 0.99 : prediction.direction === 'BEARISH' ? 1.01 : 1;
          const row = {
            id, ticker, name: getTickerName(ticker), source: 'AI_QUANT',
            created_at: model.trainedAt, prediction_type: 'DAILY',
            direction: prediction.direction,
            bullish_prob: prediction.direction === 'BULLISH' ? prediction.probability : 100 - prediction.probability,
            bearish_prob: prediction.direction === 'BEARISH' ? prediction.probability : 100 - prediction.probability,
            confidence: prediction.confidence,
            entry_price: lastPrice,
            target_price: lastPrice * targetPct,
            stop_loss: lastPrice * stopPct,
            resolved: false,
            regime: 'UNKNOWN',
          };
          const dbPromise = (supabase as any).from('predictions').upsert(row);
          activeFetches.add(dbPromise);
          markActiveFetches(activeFetches.size);
          await dbPromise;
          activeFetches.delete(dbPromise);
          markActiveFetches(activeFetches.size);
          const histPromise = (supabase as any).from('prediction_history').upsert({
            ...row,
            trust_score: 50,
            uncertainty_score: Math.max(0, 100 - prediction.confidence),
            expected_volatility: 1,
            reasoning: [],
          }, { onConflict: 'id' });
          activeFetches.add(histPromise);
          try { await histPromise; } catch { /* prediction_history optional path */ }
          activeFetches.delete(histPromise);
        } catch (e) { markError(`ml-supabase: ${ticker} ${e}`); }
      }
    } catch (e) { markError(`ml-ticker: ${ticker} ${e}`); }
    await new Promise<void>(r => setImmediate(r));
  }
  markMLCycle(trained, preds);
  log(`ML batch done: ${trained} models, ${preds} predictions`);
}

export function isBackgroundEngineStarted(): boolean {
  return started;
}

export function startBackgroundEngine(): void {
  if (started) return;
  started = true;

  startupDiagnostics();
  markEngineRunning();
  processHealthBeat();

  try {
    if (typeof process !== 'undefined' && typeof (process as any).on === 'function') {
      (process as any).on('SIGTERM', () => gracefulShutdown('SIGTERM'));
      (process as any).on('SIGINT', () => gracefulShutdown('SIGINT'));
    }
  } catch { /* process not fully available */ }

  void runQuoteCycle();
  quoteTimer = setInterval(() => { void runQuoteCycle(); }, QUOTE_INTERVAL_MS);

  const scheduleML = () => {
    if (shuttingDown) return;
    mlTimer = setTimeout(async () => {
      try { await runMLCycle(); } catch (e) { warn(`ML cycle error: ${e}`); markError(`ml-cycle: ${e}`); }
      scheduleML();
    }, process.env.NODE_ENV === 'development' ? 2 * 60 * 1000 : 5 * 60 * 1000);
  };
  mlTimer = setTimeout(async () => {
    try { await runMLCycle(); } catch (e) { warn(`Initial ML cycle error: ${e}`); markError(`initial-ml: ${e}`); }
    scheduleML();
  }, 15000);

  // News + LLM + elite feeds every 60s (24/7, no browser)
  newsTimer = setInterval(async () => {
    if (shuttingDown) return;
    await runNewsCycle();
  }, 60000);
  setTimeout(() => runNewsCycle(), 8000);

  // Autonomous validate + experience + weights every 5 min
  autonomousTimer = setInterval(async () => {
    if (shuttingDown) return;
    try {
      await runAutonomousLearningCycle();
    } catch (e) { warn(`Autonomous cycle error: ${e}`); }
  }, 300000);
  setTimeout(() => { void hydrateServerKnowledgeFromCloud(); void runAutonomousLearningCycle(); }, 45000);

  // Full AI learning (weights + adaptive) every 10 min
  aiTimer = setInterval(async () => {
    if (shuttingDown) return;
    await runAILearningCycle();
  }, 600000);
  setTimeout(() => runAILearningCycle(), 120000);

  log(`Engine v${ENGINE_VERSION} started — ${QUOTE_INTERVAL_MS}ms quotes, ML (${ML_BATCH_SIZE}/cycle), 60s news, 5min autonomous, 10min AI`);
  log(`Render platform: ${process.env.RENDER ? 'yes' : 'no'}`);
}

function gracefulShutdown(signal?: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Shutting down (${signal || 'unknown'})...`);
  if (quoteTimer) { clearInterval(quoteTimer); quoteTimer = null; }
  if (mlTimer) { clearTimeout(mlTimer); mlTimer = null; }
  if (newsTimer) { clearInterval(newsTimer); newsTimer = null; }
  if (aiTimer) { clearInterval(aiTimer); aiTimer = null; }
  if (autonomousTimer) { clearInterval(autonomousTimer); autonomousTimer = null; }
  markEngineRunning(); // keep state accessible but indicate stopped
  const fetches = activeFetches.size;
  if (fetches > 0) {
    log(`Waiting for ${fetches} active fetch(es)...`);
    Promise.allSettled([...activeFetches]).then(() => log('Shutdown complete'));
  } else { log('Shutdown complete'); }
}
