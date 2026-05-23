import { getEngineState } from '@/lib/engineState';
import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';
import { ensureBackgroundEngine } from '@/lib/ensureEngine';
import { NIFTY_TICKERS, INDEX_SYMBOLS, tickerToYahoo } from '@/lib/marketConfig';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Module-level cache — always has the last successful response
let lastGoodResponse: string | null = null;
let lastGoodPrices: Record<string, number> = {};
let inflightFetch: Promise<string> | null = null;

function mergeLastGood(body: string): string {
  try {
    const data = JSON.parse(body);
    if (!data.stocks) return body;
    const now = Date.now();
    const needMerge = Object.values(data.stocks as Record<string, any>).every((s: any) => !s.price || s.price <= 0);
    if (needMerge && Object.keys(lastGoodPrices).length > 0) {
      for (const [sym, entry] of Object.entries(data.stocks as Record<string, any>)) {
        const lastPrice = lastGoodPrices[sym];
        if (lastPrice && (!entry.price || entry.price <= 0)) {
          entry.price = lastPrice;
          entry.priceSource = 'sticky-cache';
        }
      }
      // Also rebuild indices from lastGoodPrices
      for (const sym of INDEX_SYMBOLS) {
        const entry = data.indices?.[sym];
        const lastPrice = lastGoodPrices[sym];
        if (entry && lastPrice && (!entry.price || entry.price <= 0)) {
          entry.price = lastPrice;
          entry.priceSource = 'sticky-cache';
        }
      }
      data.timestamp = now;
      return JSON.stringify(data);
    }
    // Update lastGoodPrices from fresh data
    for (const [sym, entry] of Object.entries(data.stocks as Record<string, any>)) {
      if (entry.price > 0) lastGoodPrices[sym] = entry.price;
    }
    for (const [sym, entry] of Object.entries((data.indices || {}) as Record<string, { price?: number }>)) {
      if (entry?.price && entry.price > 0) lastGoodPrices[sym] = entry.price;
    }
    return body;
  } catch { return body; }
}

export async function GET() {
  ensureBackgroundEngine();
  const engine = getEngineState();

  // 1. Use engine cache (fastest path, no Yahoo API calls)
  if (engine.quotesPayload) {
    const merged = mergeLastGood(engine.quotesPayload);
    lastGoodResponse = merged;
    return new Response(merged, {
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
        const body = JSON.stringify({ ...data, timestamp: Date.now() });
        return mergeLastGood(body);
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
