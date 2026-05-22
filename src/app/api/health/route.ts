import { envHealthy } from '@/lib/env';
import { getEngineState } from '@/lib/engineState';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const now = Date.now();
  const engine = getEngineState();
  const quoteAge = engine.lastQuote ? now - engine.lastQuote : -1;
  const mlAge = engine.lastMLCycle ? now - engine.lastMLCycle : -1;
  const newsAge = engine.lastNewsCycle ? now - engine.lastNewsCycle : -1;
  const aiAge = engine.lastAILearning ? now - engine.lastAILearning : -1;
  const healthy = engine.running && quoteAge < 10000 && envHealthy();

  return Response.json({
    status: healthy ? 'healthy' : 'degraded',
    uptime: process.uptime(),
    timestamp: now,
    env: { valid: envHealthy() },
    engine: {
      running: engine.running,
      lastQuoteAge: quoteAge > 0 ? `${Math.round(quoteAge / 1000)}s ago` : 'never',
      lastMLCycleAge: mlAge > 0 ? `${Math.round(mlAge / 60 / 1000)}min ago` : 'never',
      lastNewsCycleAge: newsAge > 0 ? `${Math.round(newsAge / 1000)}s ago` : 'never',
      lastAILearningAge: aiAge > 0 ? `${Math.round(aiAge / 60 / 1000)}min ago` : 'never',
      modelsTrained: engine.modelsTrained,
      predictionsStored: engine.predictionsStored,
      historyEntries: engine.historyEntries,
      newsItems: engine.newsItems.length,
      macroShock: engine.macroShockActive ? engine.macroShockInfo : null,
      aiLearningResult: engine.aiLearningResult || null,
    },
  });
}
