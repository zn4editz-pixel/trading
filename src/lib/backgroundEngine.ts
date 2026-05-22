import { fetchQuotesFromYahoo } from './quoteFetcher';
import { getServiceClient } from './supabase';
import { ALL_TICKERS, tickerToYahoo, getTickerName } from './marketConfig';
import { type OHLC } from './technicalAnalysis';
import { computeModelParams, predictWithModel, type MLModel } from './mlEngine';
import { runAdaptiveLearning } from './ai/knowledgeBase';
import YahooFinance from 'yahoo-finance2';
import { markEngineRunning, markQuote, markMLCycle, markHistoryCount, markNewsCycle, markAILearning, markMacroShock, markMemoryMB, markError, markSSEClients, markActiveFetches, markSelfAwareness, markLLMConfigured, markLLMAnalysis, markStrategyExplore, type ClassifiedNewsItem } from './engineState';
import { classifySentiment } from './newsStore';

const ENGINE_VERSION = '2.0.0-render';

let _yh: InstanceType<typeof YahooFinance> | null = null;
function yf() { if (!_yh) _yh = new YahooFinance(); return _yh; }
const models = new Map<string, MLModel>();
const MAX_MODELS = 100; // bounded to prevent memory leak

const historyCache = new Map<string, { candles: OHLC[]; fetchedAt: number }>();
const MAX_CACHE_ENTRIES = 60;   // reduced from 120 for memory
const HISTORY_TTL = 60 * 60 * 1000;

let lastHistoryCall = 0;
const HISTORY_MIN_INTERVAL = 2000; // increased from 1500 for rate limiting

let shuttingDown = false;
let quoteTimer: ReturnType<typeof setInterval> | null = null;
let mlTimer: ReturnType<typeof setTimeout> | null = null;
let newsTimer: ReturnType<typeof setInterval> | null = null;
let aiTimer: ReturnType<typeof setInterval> | null = null;
const activeFetches = new Set<Promise<unknown>>();

let started = false;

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
    if (heapMB > 300) {
      warn(`High memory (${heapMB}MB), clearing caches`);
      historyCache.clear();
      seenHeadlines.clear();
      models.clear();
      markError(`memory-pressure: ${heapMB}MB exceeded 300MB threshold`);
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
      if (heapMB > 300) {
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

// === News helpers ===
const seenHeadlines = new Set<string>();

function isDuplicate(headline: string): boolean {
  const key = headline.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (seenHeadlines.has(key)) return true;
  seenHeadlines.add(key);
  if (seenHeadlines.size > 500) seenHeadlines.clear();
  return false;
}

function sanitizeHeadline(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/[<>"'&]/g, c => ({ '<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;' }[c]||c));
}

async function fetchYahooFinanceNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const sampleTickers = ALL_TICKERS.map(t => tickerToYahoo(t)).join(',');
    const url = `https://query1.finance.yahoo.com/v1/finance/news?symbols=${sampleTickers}&region=US&lang=en-US`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawItems: Record<string, unknown>[] | undefined =
      (Array.isArray(data?.main) ? data.main : undefined) ??
      (Array.isArray(data?.items) ? data.items : undefined) ??
      (Array.isArray(data?.data) ? data.data : undefined) ??
      (Array.isArray(data) ? data : undefined) ?? null;
    if (!rawItems) return null;
    return rawItems.slice(0, 30).map((item: Record<string, unknown>) => ({
      headline: typeof item.title === 'string' ? item.title : typeof item.headline === 'string' ? item.headline : '',
      source: typeof item.publisher === 'string' ? item.publisher : 'Yahoo Finance',
      tickers: (Array.isArray(item.relatedTickers) ? item.relatedTickers : []).map((t: unknown) => String(t).replace('.NS', '')).filter((t: string) => ALL_TICKERS.includes(t)),
      url: typeof item.link === 'string' ? item.link : typeof item.url === 'string' ? item.url : undefined,
    })).filter((item: { headline: string }) => item.headline.length > 10 && !isDuplicate(item.headline));
  } catch { return null; }
}

async function fetchMarketWatchNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const url = 'https://feeds.content.dowjones.io/public/rss/mw_top_stories';
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const text = await res.text();
    const items: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
    const titleRegex = /<title[^>]*>([^<]+)<\/title>/gi;
    const linkRegex = /<link[^>]*>([^<]+)<\/link>/gi;
    const titles: string[] = [];
    const links: string[] = [];
    let m;
    while ((m = titleRegex.exec(text)) !== null) { const t = m[1].trim(); if (!t.startsWith('MarketWatch') && !t.startsWith('Top Stories')) titles.push(t); }
    while ((m = linkRegex.exec(text)) !== null) { const l = m[1].trim(); if (l.startsWith('http')) links.push(l); }
    for (let i = 0; i < Math.min(titles.length, links.length, 20); i++) {
      if (isDuplicate(titles[i])) continue;
      const tickersFound = ALL_TICKERS.filter(t => titles[i].toUpperCase().includes(t));
      items.push({ headline: titles[i], source: 'MarketWatch', tickers: tickersFound, url: links[i] });
    }
    return items.length > 0 ? items : null;
  } catch { return null; }
}

async function fetchMoneycontrolNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const url = 'https://www.moneycontrol.com/rss/MCtopnews.xml';
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const text = await res.text();
    const items: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
    const titleRegex = /<title[^>]*>([^<]+)<\/title>/gi;
    const linkRegex = /<link[^>]*>([^<]+)<\/link>/gi;
    const titles: string[] = [];
    const links: string[] = [];
    let m;
    while ((m = titleRegex.exec(text)) !== null) { const t = m[1].trim(); if (!t.startsWith('Moneycontrol') && !t.includes('News')) titles.push(t); }
    while ((m = linkRegex.exec(text)) !== null) { const l = m[1].trim(); if (l.startsWith('http')) links.push(l); }
    for (let i = 0; i < Math.min(titles.length, links.length, 20); i++) {
      if (isDuplicate(titles[i])) continue;
      const tickersFound = ALL_TICKERS.filter(t => titles[i].toUpperCase().includes(t));
      items.push({ headline: titles[i], source: 'Moneycontrol', tickers: tickersFound, url: links[i] });
    }
    return items.length > 0 ? items : null;
  } catch { return null; }
}

function classifyAndFormat(rawItems: { headline: string; source: string; tickers: string[]; url?:string }[]): ClassifiedNewsItem[] {
  const classifiedNews = rawItems.map((item, idx) => {
    const sentiment = classifySentiment(item.headline);
    const indianOnly = ['RELIANCE','TCS','HDFCBANK','INFY','ICICIBANK','SBIN','ITC','KOTAKBANK','AXISBANK','LT','BHARTIARTL','HCLTECH','SUNPHARMA','TITAN','ASIANPAINT','MARUTI','NTPC','ONGC','POWERGRID','ULTRACEMCO','BAJFINANCE','ADANIPORTS','HINDUNILVR','WIPRO','TRENT','HDFCLIFE','TATAMOTORS','M&M','KALYANKJ','COLPAL','NESTLEIND','BANDHANBNK','MARICO','INDUSINDBK','EICHERMOT','BRITANNIA','DMART','JSWSTEAM','BAJAJFINSV','GRASIM','HEROMOTOCO','CIPLA','DIVISLAB','TECHM','APOLLOHOSP','HAL','PIDILITIND','ADANIENT','SHRIRAMFIN','HAVELLS','TATACONSUM','DLF','AVENUE','SBILIFE','LTIM','ICICIPRULI','ATGL','ICICIGI','MOTHERSON','IEX','VODAFONE','IDEA','HINDALCO','VEDL','ZOMATO','PAGEIND','COALINDIA','POLICYBZR'];
    const hasIndianTickers = item.tickers.some(t => indianOnly.includes(t));
    const wordCount = item.headline.split(' ').length;
    const impactBase = sentiment === 'BULLISH' ? 55 : sentiment === 'BEARISH' ? 55 : 30;
    const tickerBonus = Math.min(25, item.tickers.length * 8);
    const lengthBonus = Math.min(10, wordCount * 1.5);
    const impactScore = Math.min(95, impactBase + tickerBonus + lengthBonus);
    return {
      id: `news-${Date.now()}-${idx}`,
      timestamp: Date.now(),
      source: item.source,
      region: hasIndianTickers ? 'INDIAN' : 'INTERNATIONAL' as const,
      headline: item.headline,
      summary: item.headline,
      sentiment,
      impactScore,
      tickers: item.tickers,
      url: item.url,
    };
  });
  return classifiedNews.filter(item => item.headline.length > 10);
}

async function runNewsCycle(): Promise<void> {
  if (shuttingDown) return;
  try {
    const [yahooNews, marketWatchNews, moneycontrolNews] = await Promise.all([
      fetchYahooFinanceNews(), fetchMarketWatchNews(), fetchMoneycontrolNews(),
    ]);
    const rawItems: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
    if (yahooNews) { for (const item of yahooNews) rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) }); }
    if (marketWatchNews) { for (const item of marketWatchNews) rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) }); }
    if (moneycontrolNews) { for (const item of moneycontrolNews) rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) }); }
    const classified = classifyAndFormat(rawItems);
    if (classified.length > 0) {
      try {
        const { isLLMConfigured, analyzeNewsWithLLM } = require('./llmIntegration');
        if (isLLMConfigured()) {
          const llmPromises = classified.slice(0, 5).map(item =>
            analyzeNewsWithLLM(item.headline, item.source, item.tickers).catch(() => null)
          );
          const llmResults = await Promise.allSettled(llmPromises);
          for (let i = 0; i < llmResults.length; i++) {
            const r = llmResults[i];
            if (r.status === 'fulfilled' && r.value && i < classified.length) {
              classified[i].sentiment = r.value.sentiment;
              classified[i].impactScore = Math.round(
                classified[i].impactScore * 0.4 + r.value.sentimentScore * 0.6
              );
            }
          }
          log(`LLM enhanced ${llmResults.filter(r => r.status === 'fulfilled' && r.value).length}/${classified.length} news items`);
        }
      } catch { /* llm unavailable */ }
      markNewsCycle(classified);
    }
    // Macro shock detection from news
    for (const item of classified) {
      if (['Reuters','Bloomberg','Associated Press','CNBC','Financial Times'].includes(item.source)) {
        const shockKeywords = ['sanctions','crash','war','emergency','bankruptcy','default','crisis','collapse','ban','tariff'];
        const lower = item.headline.toLowerCase();
        for (const kw of shockKeywords) {
          if (lower.includes(kw)) {
            markMacroShock(true, `${item.source}: ${item.headline.slice(0, 120)}`);
            return;
          }
        }
      }
    }
    if (classified.length > 0) markMacroShock(false, '');
  } catch (e) { warn(`News cycle error: ${e}`); }
}

async function runAILearningCycle(): Promise<void> {
  if (shuttingDown) return;
  try {
    const result = await runAdaptiveLearning();
    markAILearning(`adjusted ${result.adjusted} weights, ${result.newWeights.totalSamples} samples`);
    log(`AI learning cycle done: ${result.adjusted} weights adjusted`);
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

async function runMLCycle(): Promise<void> {
  if (shuttingDown) return;
  log('ML cycle starting...');
  const supabase = getServiceClient();
  if (!supabase) log('ML cycle: no Supabase service client — predictions not persisted');
  let trained = 0, preds = 0;
  for (const ticker of ALL_TICKERS) {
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
          markActiveFetches(activeFetches.size);
          await dbPromise;
          activeFetches.delete(dbPromise);
          markActiveFetches(activeFetches.size);
        } catch (e) { markError(`ml-supabase: ${ticker} ${e}`); }
      }
    } catch (e) { markError(`ml-ticker: ${ticker} ${e}`); }
    await new Promise(r => setTimeout(r, 1000)); // throttle: 500ms -> 1000ms
  }
  markMLCycle(trained, preds);
  log(`ML cycle done: ${trained} models, ${preds} predictions`);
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

  // Throttled: quotes every 3s instead of 1s (reduces Render CPU ~67%)
  quoteTimer = setInterval(async () => {
    if (shuttingDown) return;
    try {
      const data = await fetchQuotesFromYahoo();
      const body = JSON.stringify({ ...data, timestamp: Date.now() });
      markQuote(body);
    } catch (e) { warn(`Quote fetch failed: ${e}`); markError(`quote-fetch: ${e}`); }
    checkMemory();
  }, 3000);

  // Cold start: stagger intervals to avoid CPU spike
  const scheduleML = () => {
    if (shuttingDown) return;
    mlTimer = setTimeout(async () => {
      try { await runMLCycle(); } catch (e) { warn(`ML cycle error: ${e}`); markError(`ml-cycle: ${e}`); }
      scheduleML();
    }, 5 * 60 * 1000);
  };
  // First ML cycle delayed to 30s (was 10s) — let cold start settle
  mlTimer = setTimeout(async () => {
    try { await runMLCycle(); } catch (e) { warn(`Initial ML cycle error: ${e}`); markError(`initial-ml: ${e}`); }
    scheduleML();
  }, 30000);

  // News cycle every 3 minutes (was 2) — less CPU, still fresh
  newsTimer = setInterval(async () => {
    if (shuttingDown) return;
    await runNewsCycle();
  }, 180000);
  setTimeout(() => runNewsCycle(), 15000); // first at 15s (was 5s)

  // AI learning cycle every 20 minutes (was 15) — less CPU
  aiTimer = setInterval(async () => {
    if (shuttingDown) return;
    await runAILearningCycle();
  }, 1200000);
  setTimeout(() => runAILearningCycle(), 180000); // first at 3min (was 2min)

  log(`Engine v${ENGINE_VERSION} started — 3s quotes, 5min ML, 3min news, 20min AI`);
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
  markEngineRunning(); // keep state accessible but indicate stopped
  const fetches = activeFetches.size;
  if (fetches > 0) {
    log(`Waiting for ${fetches} active fetch(es)...`);
    Promise.allSettled([...activeFetches]).then(() => log('Shutdown complete'));
  } else { log('Shutdown complete'); }
}
