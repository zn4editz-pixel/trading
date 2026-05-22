import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';

const cache: { data: Response | null; timestamp: number; promise: Promise<Response> | null } = {
  data: null, timestamp: 0, promise: null,
};
const CACHE_TTL = 5_000;

export async function GET() {
  const now = Date.now();

  if (cache.data && now - cache.timestamp < CACHE_TTL) {
    return cache.data.clone();
  }

  if (cache.promise) {
    if (cache.data) return cache.data.clone();
    return (await cache.promise).clone();
  }

  cache.promise = (async () => {
    try {
      const data = await fetchQuotesFromYahoo();
      const body = JSON.stringify({ ...data, timestamp: Date.now() });
      const response = new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
      cache.data = response;
      cache.timestamp = Date.now();
      return response;
    } catch (error) {
      const body = JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error', timestamp: Date.now() });
      return new Response(body, { status: 500, headers: { 'content-type': 'application/json' } });
    } finally {
      cache.promise = null;
    }
  })();

  if (cache.data) return cache.data.clone();
  return (await cache.promise).clone();
}
