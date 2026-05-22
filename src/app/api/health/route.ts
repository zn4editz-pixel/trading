import { envHealthy } from '@/lib/env';
import { getEngineState } from '@/lib/engineState';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const now = Date.now();
  const engine = getEngineState();
  const quoteAge = engine.lastQuote ? now - engine.lastQuote : -1;
  const mlAge = engine.lastMLCycle ? now - engine.lastMLCycle : -1;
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
      modelsTrained: engine.modelsTrained,
      predictionsStored: engine.predictionsStored,
      historyEntries: engine.historyEntries,
    },
  });
}
