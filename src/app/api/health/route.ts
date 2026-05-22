import { envHealthy } from '@/lib/env';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface HealthState {
  engine: { running: boolean; lastQuote: number; lastMLCycle: number; modelsTrained: number; predictionsStored: number; historyEntries: number };
}

const state: HealthState = {
  engine: { running: false, lastQuote: 0, lastMLCycle: 0, modelsTrained: 0, predictionsStored: 0, historyEntries: 0 },
};

export function getHealthState() { return state; }

export function markEngineRunning() { state.engine.running = true; }
export function markQuote() { state.engine.lastQuote = Date.now(); }
export function markMLCycle(trained: number, stored: number) {
  state.engine.lastMLCycle = Date.now();
  state.engine.modelsTrained = trained;
  state.engine.predictionsStored = stored;
}
export function markHistoryCount(n: number) { state.engine.historyEntries = n; }

export async function GET() {
  const now = Date.now();
  const { engine } = state;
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
