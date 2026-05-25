import type { ClassifiedNewsItem, EngineMacroShock } from './engineState';
import { isEliteSource, isIndianEliteSource, isTier1MacroSource } from './eliteSources';
import { matchAllMacroEvents, getMacroShockSeverity } from './geoPoliticalMap';
import { headlineSuggestsIndia } from './indianMacro';
import { analyzeNewsWithLLM, isLLMConfigured } from './llmIntegration';
import { ALL_TICKERS } from './marketConfig';

const BREAKING_KEYWORDS = [
  'breaking:', 'breaking news', 'urgent:', 'just in:', 'developing:', 'state of emergency',
  'declares war', 'military strike', 'nuclear', 'invasion', 'market crash', 'circuit breaker',
  'bank run', 'sovereign default', 'missile strike',
];

function normalizeTickers(raw: string[]): string[] {
  const valid = new Set(ALL_TICKERS);
  return [...new Set(raw.map(t => t.toUpperCase().replace('.NS', '')).filter(t => valid.has(t)))];
}

function isBreakingHeadline(headline: string): boolean {
  const lower = headline.toLowerCase();
  return BREAKING_KEYWORDS.some(k => lower.includes(k));
}

function priorityScore(item: ClassifiedNewsItem): number {
  let score = item.impactScore;
  if (isEliteSource(item.source)) score += 25;
  if (isIndianEliteSource(item.source)) score += 22;
  if (item.region === 'INDIAN') score += 12;
  if (isBreakingHeadline(item.headline)) score += 20;
  if (item.llmUrgency) score += item.llmUrgency * 0.3;
  return score;
}

function isTier1MacroItem(item: ClassifiedNewsItem): boolean {
  if (isTier1MacroSource(item.source)) return true;
  if (item.region === 'INDIAN' && (item.llmUrgency ?? 0) >= 72) return true;
  if ((item.llmUrgency ?? 0) >= 85) return true;
  return false;
}

const INDIA_SHOCK_PHRASES = [
  'nifty crash', 'sensex crash', 'circuit breaker', 'rbi emergency', 'fii outflow',
  'fpi outflow', 'rupee record low', 'sebi ban', 'market halt',
];

export async function enrichNewsWithLLM(items: ClassifiedNewsItem[]): Promise<ClassifiedNewsItem[]> {
  if (!isLLMConfigured() || items.length === 0) return items;

  const sorted = [...items].sort((a, b) => priorityScore(b) - priorityScore(a));
  const indianFirst = [
    ...sorted.filter(i => i.region === 'INDIAN'),
    ...sorted.filter(i => i.region !== 'INDIAN'),
  ];
  const toAnalyze = indianFirst.slice(0, 12);

  await Promise.all(toAnalyze.map(async (item) => {
    try {
      const analysis = await analyzeNewsWithLLM(
        item.headline,
        item.source,
        item.tickers,
        item.region === 'INDIAN' ? 'INDIAN' : 'INTERNATIONAL',
      );
      if (!analysis) return;
      item.llmAnalyzed = true;
      item.llmReasoning = analysis.reasoning;
      item.llmUrgency = analysis.urgency;
      item.llmImpactLevel = analysis.impactLevel;
      item.sentiment = analysis.sentiment;
      item.impactScore = Math.round(item.impactScore * 0.35 + analysis.sentimentScore * 0.45 + analysis.urgency * 0.2);
      const merged = normalizeTickers([...item.tickers, ...analysis.affectedTickers]);
      if (merged.length > 0) item.tickers = merged;
      item.summary = analysis.reasoning.slice(0, 280) || item.headline;
    } catch { /* skip item */ }
  }));

  return items;
}

/** Only treat news this fresh as a live macro shock (not days-old RSS). */
export const MACRO_NEWS_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours

function isFreshNewsItem(item: ClassifiedNewsItem, now = Date.now()): boolean {
  if (!item.timestamp || item.timestamp <= 0) return false;
  return now - item.timestamp <= MACRO_NEWS_MAX_AGE_MS;
}

export function isMacroShockFresh(macro: EngineMacroShock | null | undefined, now = Date.now()): boolean {
  if (!macro?.active || !macro.headline) return false;
  const ts = macro.newsTimestamp;
  if (!ts || ts <= 0) return false;
  return now - ts <= MACRO_NEWS_MAX_AGE_MS;
}

export function detectMacroFromNews(items: ClassifiedNewsItem[]): EngineMacroShock | null {
  const now = Date.now();
  const sorted = [...items].sort((a, b) => b.timestamp - a.timestamp);

  for (const item of sorted) {
    if (!isFreshNewsItem(item, now)) continue;
    const impacts = matchAllMacroEvents(item.headline, item.summary);
    const tier1 = isTier1MacroItem(item);
    const breakingElite = isTier1MacroSource(item.source) && isBreakingHeadline(item.headline);
    const indiaMacro = item.region === 'INDIAN' && impacts.some(i => i.id.startsWith('india-'));
    if (impacts.length > 0 && (tier1 || breakingElite || indiaMacro)) {
      const regime = getMacroShockSeverity(impacts);
      item.macroEventId = impacts[0].id;
      const region = item.region === 'INDIAN' || impacts.some(i => i.id.startsWith('india-'))
        ? 'INDIAN' as const
        : 'INTERNATIONAL' as const;
      return {
        active: true,
        source: item.source,
        headline: item.headline,
        forcedRegime: regime,
        detectedAt: now,
        newsTimestamp: item.timestamp,
        impactIds: impacts.map(i => i.id),
        region,
      };
    }
  }

  for (const item of sorted) {
    if (!isFreshNewsItem(item, now)) continue;
    if (!isTier1MacroItem(item)) continue;
    const lower = item.headline.toLowerCase();
    const shockWords = ['war', 'invasion', 'nuclear', 'emergency', 'default', 'sanctions', 'crash', 'collapse'];
    const indiaShock = item.region === 'INDIAN' && INDIA_SHOCK_PHRASES.some(p => lower.includes(p));
    if (shockWords.some(w => lower.includes(w)) || indiaShock) {
      return {
        active: true,
        source: item.source,
        headline: item.headline,
        forcedRegime: 'HIGH_VOLATILITY',
        detectedAt: now,
        newsTimestamp: item.timestamp,
        impactIds: [indiaShock ? 'india-emergency' : 'llm-emergency'],
        region: item.region === 'INDIAN' || headlineSuggestsIndia(item.headline, item.summary)
          ? 'INDIAN' as const
          : 'INTERNATIONAL' as const,
      };
    }
  }

  return null;
}

export async function processNewsPipeline(raw: ClassifiedNewsItem[]): Promise<{
  items: ClassifiedNewsItem[];
  macro: EngineMacroShock | null;
  llmEnhanced: number;
}> {
  for (const item of raw) {
    item.isElite = isEliteSource(item.source) || isIndianEliteSource(item.source);
  }

  const items = await enrichNewsWithLLM(raw);
  const llmEnhanced = items.filter(i => i.llmAnalyzed).length;
  const macro = detectMacroFromNews(items);

  return { items, macro, llmEnhanced };
}
