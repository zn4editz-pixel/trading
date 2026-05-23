import { getEngineState } from '@/lib/engineState';
import { ensureBackgroundEngine } from '@/lib/ensureEngine';
import { isLLMConfigured, getLLMCacheStats } from '@/lib/llmIntegration';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  ensureBackgroundEngine();
  const engine = getEngineState();
  const now = Date.now();

  return Response.json({
    timestamp: now,
    engine: {
      running: engine.running,
      quotesPerMin: engine.cycleCounters.quotes,
      newsPerHour: Math.round(engine.cycleCounters.news * (3600 / 90)),
      mlCycles: engine.cycleCounters.ml,
      aiLearningCycles: engine.cycleCounters.ai,
      modelsTrained: engine.modelsTrained,
      predictionsStored: engine.predictionsStored,
      newsItems: engine.newsItems.length,
      llmNewsItems: engine.newsItems.filter(n => n.llmAnalyzed).length,
    },
    llm: {
      configured: isLLMConfigured(),
      cache: getLLMCacheStats(),
      lastAnalysisAge: engine.lastLLMNewsAnalysis ? `${Math.round((now - engine.lastLLMNewsAnalysis) / 1000)}s` : 'never',
    },
    macro: {
      active: engine.macroShockActive,
      detail: engine.macroShockDetail,
      info: engine.macroShockInfo,
    },
    selfAwareness: engine.selfAwareness,
    strategy: {
      variants: engine.strategyVariants,
      bestName: engine.strategyBestName,
      bestScore: engine.strategyBestScore,
    },
  });
}
