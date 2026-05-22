import { getEngineState } from '@/lib/engineState';
import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';

const cache: { data: string | null; timestamp: number; promise: Promise<string> | null } = {
  data: null, timestamp: 0, promise: null,
};
const CACHE_TTL = 2_000;

export async function GET() {
  const engine = getEngineState();

  // When engine is running, serve from engine cache — zero extra Yahoo calls
  if (engine.running && engine.quotesPayload) {
    return new Response(engine.quotesPayload, {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Fallback: direct Yahoo fetch with short cache
  const now = Date.now();
  if (cache.data && now - cache.timestamp < CACHE_TTL) {
    return new Response(cache.data, { status: 200, headers: { 'content-type': 'application/json' } });
  }

  if (cache.promise) {
    const body = await cache.promise;
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  }

  cache.promise = (async () => {
    try {
      const data = await fetchQuotesFromYahoo();
      const body = JSON.stringify({ ...data, timestamp: Date.now() });
      cache.data = body;
      cache.timestamp = Date.now();
      return body;
    } catch (error) {
      return JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error', timestamp: Date.now() });
    } finally {
      cache.promise = null;
    }
  })();

  const body = await cache.promise;
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
}
