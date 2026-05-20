import YahooFinance from 'yahoo-finance2';
import { type OHLC } from '@/lib/technicalAnalysis';

const yahooFinance = new YahooFinance();

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const symbol = searchParams.get('symbol');
    if (!symbol) {
      return Response.json({ error: 'symbol parameter is required' }, { status: 400 });
    }

    const now = new Date();
    const period1 = new Date(now);
    period1.setFullYear(period1.getFullYear() - 2);

    const result = await yahooFinance.chart(symbol, {
      period1,
      period2: now,
      interval: '1d',
      return: 'array',
    });

    const candles: OHLC[] = [];
    for (const q of result.quotes) {
      if (q.open != null && q.high != null && q.low != null && q.close != null && q.volume != null) {
        candles.push({
          open: q.open,
          high: q.high,
          low: q.low,
          close: q.close,
          volume: q.volume,
        });
      }
    }

    return Response.json({ symbol, candles, count: candles.length, timestamp: Date.now() });
  } catch (error) {
    return Response.json({
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: Date.now(),
    }, { status: 500 });
  }
}
