import { NextResponse } from 'next/server';
import { fetchRawFundamentals, normalizeTicker } from '@/lib/stockPulse/fundamentalFetcher';
import { buildStockPulseReport } from '@/lib/stockPulse/scoring';
import { scanMultibaggerCandidates } from '@/lib/stockPulse/multibaggerScanner';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  if (searchParams.get('action') === 'multibagger') {
    const limit = Math.min(12, Math.max(3, parseInt(searchParams.get('limit') || '8', 10)));
    const batch = Math.min(40, Math.max(12, parseInt(searchParams.get('batch') || '24', 10)));
    try {
      const picks = await scanMultibaggerCandidates(batch, limit);
      return NextResponse.json({ picks, timestamp: Date.now() });
    } catch (e) {
      return NextResponse.json({ error: String(e), picks: [] }, { status: 500 });
    }
  }
  return NextResponse.json({ error: 'Use ?action=multibagger or POST ticker' }, { status: 400 });
}

export async function POST(req: Request) {
  let body: { ticker?: string; horizonYears?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const ticker = normalizeTicker(body.ticker || '');
  const horizonYears = Math.min(15, Math.max(3, body.horizonYears || 5));
  if (!ticker) {
    return NextResponse.json({ error: 'ticker required' }, { status: 400 });
  }

  try {
    const raw = await fetchRawFundamentals(ticker);
    if (!raw) {
      return NextResponse.json({ error: 'Could not fetch fundamentals for this symbol' }, { status: 404 });
    }
    const report = buildStockPulseReport(raw, horizonYears);
    return NextResponse.json({ report, timestamp: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
