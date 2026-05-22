export interface ClassifiedNewsItem {
  id: string; timestamp: number; source: string; region: string;
  headline: string; summary: string; sentiment: string;
  impactScore: number; tickers: string[]; url?: string;
}

export interface EngineHealth {
  running: boolean;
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
}

const state: EngineHealth = {
  running: false, lastQuote: 0, lastMLCycle: 0,
  modelsTrained: 0, predictionsStored: 0, historyEntries: 0,
  lastNewsCycle: 0, newsItems: [],
  lastAILearning: 0, aiLearningResult: '',
  macroShockActive: false, macroShockInfo: '',
};

export function getEngineState(): EngineHealth { return state; }

export function markEngineRunning() { state.running = true; }
export function markQuote() { state.lastQuote = Date.now(); }
export function markMLCycle(trained: number, stored: number) {
  state.lastMLCycle = Date.now();
  state.modelsTrained = trained;
  state.predictionsStored = stored;
}
export function markHistoryCount(n: number) { state.historyEntries = n; }
export function markNewsCycle(items: ClassifiedNewsItem[]) {
  state.lastNewsCycle = Date.now();
  state.newsItems = items;
}
export function markAILearning(result: string) {
  state.lastAILearning = Date.now();
  state.aiLearningResult = result;
}
export function markMacroShock(active: boolean, info: string) {
  state.macroShockActive = active;
  state.macroShockInfo = info;
}
