import { INDIAN_EQUITY_TICKERS, NIFTY_50_TICKERS } from '@/lib/marketConfig';
import { fetchRawFundamentals } from './fundamentalFetcher';
import { scoreMultibagger } from './scoring';
import type { MultibaggerPick } from './types';

const N50 = new Set<string>(NIFTY_50_TICKERS);
const SCAN_POOL = [
  ...NIFTY_50_TICKERS,
  ...INDIAN_EQUITY_TICKERS.filter(t => !N50.has(t)).slice(0, 120),
];

let rotateOffset = 0;

export async function scanMultibaggerCandidates(batchSize = 24, maxResults = 8): Promise<MultibaggerPick[]> {
  const pool = SCAN_POOL;
  const batch: string[] = [];
  for (let i = 0; batch.length < batchSize; i++) {
    const t = pool[(rotateOffset + i) % pool.length];
    if (!batch.includes(t)) batch.push(t);
  }
  rotateOffset = (rotateOffset + batchSize) % pool.length;

  const picks: MultibaggerPick[] = [];
  for (const ticker of batch) {
    try {
      const raw = await fetchRawFundamentals(ticker);
      if (!raw) continue;
      const pick = scoreMultibagger(raw);
      if (pick) picks.push(pick);
    } catch { /* skip */ }
    await new Promise(r => setTimeout(r, 80));
  }

  return picks
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}
