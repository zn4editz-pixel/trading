import { getEngineState } from '@/lib/engineState';
import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';
import { ensureBackgroundEngine } from '@/lib/ensureEngine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Module-level cache — always has the last successful response
let lastGoodResponse: string | null = null;
let inflightFetch: Promise<string> | null = null;

export async function GET() {
  ensureBackgroundEngine();
  const engine = getEngineState();

  // 1. Use engine cache (fastest path, no Yahoo API calls)
  if (engine.quotesPayload) {
    lastGoodResponse = engine.quotesPayload;
    return new Response(engine.quotesPayload, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-source': 'engine',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  }

  // 2. Fallback: single shared in-flight Yahoo fetch (prevents stampedes)
  try {
    if (!inflightFetch) {
      inflightFetch = (async () => {
        const data = await fetchQuotesFromYahoo();
        return JSON.stringify({ ...data, timestamp: Date.now() });
      })().finally(() => { inflightFetch = null; });
    }
    const body = await inflightFetch;
    lastGoodResponse = body;
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/json',
        'x-source': 'direct',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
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
