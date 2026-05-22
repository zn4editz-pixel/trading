import { getEngineState } from '@/lib/engineState';
import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';

// Module-level cache — always has the last successful response
let lastGoodResponse: string | null = null;

export async function GET() {
  const engine = getEngineState();

  // 1. Use engine cache (fastest path, no Yahoo API calls)
  if (engine.running && engine.quotesPayload) {
    lastGoodResponse = engine.quotesPayload;
    return new Response(engine.quotesPayload, {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-source': 'engine' },
    });
  }

  // 2. Fallback: fetch directly from Yahoo Finance
  try {
    const data = await fetchQuotesFromYahoo();
    const body = JSON.stringify({ ...data, timestamp: Date.now() });
    lastGoodResponse = body;
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'application/json', 'x-source': 'direct' },
    });
  } catch (error) {
    // 3. Last resort: return cached response, even if from an older cycle
    if (lastGoodResponse) {
      return new Response(lastGoodResponse, {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-source': 'stale-cache' },
      });
    }
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error', timestamp: Date.now() }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }
}
