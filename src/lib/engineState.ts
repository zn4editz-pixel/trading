export interface ClassifiedNewsItem {
  id: string; timestamp: number; source: string; region: string;
  headline: string; summary: string; sentiment: string;
  impactScore: number; tickers: string[]; url?: string;
}

export interface EngineHealth {
  running: boolean;
  startedAt: number;
  lastQuote: number;
  lastMLCycle: number;
  modelsTrained: number;
  predictionsStored: number;
  historyEntries: number;
  lastNewsCycle: number;
  newsItems: ClassifiedNewsItem[];
  lastAILearning: number;
  aiLearningResult: string;
  macroShockActive: boolean;
  macroShockInfo: string;
  quotesPayload: string | null;
  sseClients: number;
  memoryMB: number;
  activeFetches: number;
  lastMemoryCheck: number;
  lastShutdownSignal: string;
  cycleCounters: {
    quotes: number;
    ml: number;
    news: number;
    ai: number;
  };
  errors: string[];
  selfAwareness: {
    overallAccuracy: number;
    selfAwarenessScore: number;
    metaConfidence: number;
    strengths: number;
    weaknesses: number;
    trend: string;
  };
  llmConfigured: boolean;
  llmAnalysisCount: number;
  llmCacheEntries: number;
  strategyVariants: number;
  strategyActiveVariants: number;
  strategyBestScore: number;
  strategyBestName: string;
  lastStrategyExplore: number;
  lastLLMNewsAnalysis: number;
}

const state: EngineHealth = {
  running: false, startedAt: 0, lastQuote: 0, lastMLCycle: 0,
  modelsTrained: 0, predictionsStored: 0, historyEntries: 0,
  lastNewsCycle: 0, newsItems: [],
  lastAILearning: 0, aiLearningResult: '',
  macroShockActive: false, macroShockInfo: '',
  quotesPayload: null,
  sseClients: 0,
  memoryMB: 0,
  activeFetches: 0,
  lastMemoryCheck: 0,
  lastShutdownSignal: '',
  cycleCounters: { quotes: 0, ml: 0, news: 0, ai: 0 },
  errors: [],
  selfAwareness: { overallAccuracy: 0, selfAwarenessScore: 0, metaConfidence: 0, strengths: 0, weaknesses: 0, trend: 'STABLE' },
  llmConfigured: false,
  llmAnalysisCount: 0,
  llmCacheEntries: 0,
  strategyVariants: 0,
  strategyActiveVariants: 0,
  strategyBestScore: 0,
  strategyBestName: '',
  lastStrategyExplore: 0,
  lastLLMNewsAnalysis: 0,
};

export function getEngineState(): EngineHealth { return state; }

const MAX_NEWS_ITEMS = 50;

export function markEngineRunning() { state.running = true; state.startedAt = Date.now(); (globalThis as any).__engineRunning = true; (globalThis as any).__engineStateRef = state; }
export function markQuote(payload?: string) { state.lastQuote = Date.now(); if (payload) state.quotesPayload = payload; state.cycleCounters.quotes++; }
export function markMLCycle(trained: number, stored: number) {
  state.lastMLCycle = Date.now();
  state.modelsTrained = trained;
  state.predictionsStored = stored;
  state.cycleCounters.ml++;
}
export function markHistoryCount(n: number) { state.historyEntries = n; }
export function markNewsCycle(items: ClassifiedNewsItem[]) {
  state.lastNewsCycle = Date.now();
  state.newsItems = items.slice(0, MAX_NEWS_ITEMS);
  state.cycleCounters.news++;
}
export function markAILearning(result: string) {
  state.lastAILearning = Date.now();
  state.aiLearningResult = result;
  state.cycleCounters.ai++;
}
export function markMacroShock(active: boolean, info: string) {
  state.macroShockActive = active;
  state.macroShockInfo = info;
}
export function markMemoryMB(mb: number) { state.memoryMB = mb; state.lastMemoryCheck = Date.now(); }
export function markSSEClients(n: number) { state.sseClients = n; }
export function markActiveFetches(n: number) { state.activeFetches = n; }
export function markError(msg: string) {
  state.errors.push(msg);
  if (state.errors.length > 100) state.errors.splice(0, state.errors.length - 100);
}
export function markSelfAwareness(accuracy: number, score: number, metaConf: number, strengths: number, weaknesses: number, trend: string) {
  state.selfAwareness = { overallAccuracy: accuracy, selfAwarenessScore: score, metaConfidence: metaConf, strengths, weaknesses, trend };
}
export function markLLMConfigured(configured: boolean) { state.llmConfigured = configured; }
export function markLLMAnalysis(count: number, cache: number) { state.llmAnalysisCount = count; state.llmCacheEntries = cache; state.lastLLMNewsAnalysis = Date.now(); }
export function markStrategyExplore(active: number, total: number, bestScore: number, bestName: string) { state.strategyVariants = total; state.strategyActiveVariants = active; state.strategyBestScore = bestScore; state.strategyBestName = bestName; state.lastStrategyExplore = Date.now(); }
