export interface NewsEvent {
  id: string;
  timestamp: number;
  source: string;
  region: 'INDIAN' | 'INTERNATIONAL';
  headline: string;
  summary: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  impactScore: number;
  tickers: string[];
  url?: string;
}

const STORAGE_KEY = 'news-store';
const MAX_NEWS = 500;
let newsCache: NewsEvent[] | undefined;

function loadNews(): NewsEvent[] {
  if (newsCache) return newsCache!;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    newsCache = raw ? (JSON.parse(raw) || []) : [];
  } catch {
    newsCache = [];
  }
  return newsCache!;
}

function saveNews() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newsCache?.slice(0, MAX_NEWS) || []));
  } catch { /* localStorage full, silently fail */ }
}

export function addNewsEvent(event: NewsEvent) {
  const list = loadNews();
  list.unshift(event);
  newsCache = list.slice(0, MAX_NEWS);
  saveNews();
}

export function addNewsEvents(events: NewsEvent[]) {
  const list = loadNews();
  list.unshift(...events);
  newsCache = list.slice(0, MAX_NEWS);
  saveNews();
}

export function getNewsFeed(limit = 20): NewsEvent[] {
  return loadNews().slice(0, limit);
}

export function getNewsForTicker(ticker: string, hoursBack = 72): NewsEvent[] {
  const cutoff = Date.now() - hoursBack * 60 * 60 * 1000;
  return loadNews().filter(n => n.timestamp >= cutoff && n.tickers.includes(ticker));
}

export function getNewsSentiment(ticker: string, hoursBack = 72): number {
  const events = getNewsForTicker(ticker, hoursBack);
  if (events.length === 0) return 0;
  let score = 0;
  for (const e of events) {
    if (e.sentiment === 'BULLISH') score += e.impactScore;
    else if (e.sentiment === 'BEARISH') score -= e.impactScore;
  }
  return score / events.length;
}

export function classifySentiment(headline: string, summary?: string): 'BULLISH' | 'BEARISH' | 'NEUTRAL' {
  const text = `${headline} ${summary || ''}`.toLowerCase();
  const bullishWords = ['surge', 'rally', 'gain', 'breakout', 'bullish', 'upgrade', 'positive', 'growth', 'profit', 'rise', 'higher', 'beat', 'strong', 'bull', 'outperform', 'buy', 'overweight', 'upbeat', 'recovery', 'expansion', 'boom', 'opportunity', 'green', 'record high', 'all-time high'];
  const bearishWords = ['drop', 'slide', 'decline', 'sell', 'bearish', 'downgrade', 'negative', 'loss', 'fall', 'lower', 'miss', 'weak', 'bear', 'underperform', 'reduce', 'sell-off', 'crash', 'plunge', 'tumble', 'slump', 'downturn', 'recession', 'slowdown', 'red', 'cut', 'warning', 'risk', 'volatile', 'uncertainty'];
  let bullishScore = 0, bearishScore = 0;
  for (const w of bullishWords) {
    if (text.includes(w)) bullishScore++;
  }
  for (const w of bearishWords) {
    if (text.includes(w)) bearishScore++;
  }
  if (bullishScore > bearishScore + 1) return 'BULLISH';
  if (bearishScore > bullishScore + 1) return 'BEARISH';
  return 'NEUTRAL';
}

export function extractRelevantTickers(headline: string, summary?: string): string[] {
  const allTickersJson = typeof window !== 'undefined' ? localStorage.getItem('all-tickers') : null;
  if (!allTickersJson) return [];
  const allTickers: string[] = JSON.parse(allTickersJson);
  const text = `${headline} ${summary || ''}`.toUpperCase();
  return allTickers.filter(t => text.includes(t));
}
