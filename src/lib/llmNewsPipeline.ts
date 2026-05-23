import type { ClassifiedNewsItem, EngineMacroShock } from './engineState';
import { isEliteSource } from './eliteSources';
import { matchGeopoliticalEvent, getMacroShockSeverity } from './geoPoliticalMap';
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
  if (isBreakingHeadline(item.headline)) score += 20;
  if (item.llmUrgency) score += item.llmUrgency * 0.3;
  return score;
}

export async function enrichNewsWithLLM(items: ClassifiedNewsItem[]): Promise<ClassifiedNewsItem[]> {
  if (!isLLMConfigured() || items.length === 0) return items;

  const sorted = [...items].sort((a, b) => priorityScore(b) - priorityScore(a));
  const toAnalyze = sorted.slice(0, 10);

  await Promise.all(toAnalyze.map(async (item) => {
    try {
      const analysis = await analyzeNewsWithLLM(item.headline, item.source, item.tickers);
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

export function detectMacroFromNews(items: ClassifiedNewsItem[]): EngineMacroShock | null {
  for (const item of items) {
    const impacts = matchGeopoliticalEvent(item.headline, item.summary);
    const tier1 = isEliteSource(item.source) || (item.llmUrgency ?? 0) >= 85;
    const breakingElite = isEliteSource(item.source) && isBreakingHeadline(item.headline);
    if (impacts.length > 0 && (tier1 || breakingElite)) {
      const regime = getMacroShockSeverity(impacts);
      item.macroEventId = impacts[0].id;
      return {
        active: true,
        source: item.source,
        headline: item.headline,
        forcedRegime: regime,
        detectedAt: Date.now(),
        impactIds: impacts.map(i => i.id),
      };
    }
  }

  for (const item of items) {
    if (!isEliteSource(item.source) && (item.llmUrgency ?? 0) < 85) continue;
    const lower = item.headline.toLowerCase();
    const shockWords = ['war', 'invasion', 'nuclear', 'emergency', 'default', 'sanctions', 'crash', 'collapse'];
    if (shockWords.some(w => lower.includes(w))) {
      return {
        active: true,
        source: item.source,
        headline: item.headline,
        forcedRegime: 'HIGH_VOLATILITY',
        detectedAt: Date.now(),
        impactIds: ['llm-emergency'],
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
    item.isElite = isEliteSource(item.source);
  }

  const items = await enrichNewsWithLLM(raw);
  const llmEnhanced = items.filter(i => i.llmAnalyzed).length;
  const macro = detectMacroFromNews(items);

  return { items, macro, llmEnhanced };
}
