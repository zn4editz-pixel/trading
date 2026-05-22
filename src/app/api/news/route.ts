import { getEngineState } from '@/lib/engineState';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  const engine = getEngineState();

  // If engine is running, return cached news from the 24/7 background engine
  if (engine.running && engine.newsItems.length > 0) {
    const age = Date.now() - engine.lastNewsCycle;
    return Response.json({
      news: engine.newsItems,
      generated: false,
      count: engine.newsItems.length,
      cached: true,
      age: `${Math.round(age / 1000)}s`,
      macroShock: engine.macroShockActive ? engine.macroShockInfo : null,
    });
  }

  // Fallback: return empty — engine will populate soon
  return Response.json({ news: [], generated: false, count: 0, cached: false });
}
