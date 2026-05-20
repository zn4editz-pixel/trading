import YahooFinance from 'yahoo-finance2';
/* eslint-disable @typescript-eslint/no-explicit-any */

const yahooFinance = new YahooFinance();

const STOCK_SYMBOLS = [
  'RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ICICIBANK.NS',
  'SBIN.NS', 'BHARTIARTL.NS', 'ITC.NS', 'KOTAKBANK.NS', 'LT.NS',
  'WIPRO.NS', 'AXISBANK.NS', 'BAJFINANCE.NS', 'MARUTI.NS', 'TITAN.NS',
  'ASIANPAINT.NS', 'NTPC.NS', 'POWERGRID.NS', 'ONGC.NS', 'ADANIENT.NS',
  'TATASTEEL.NS', 'ZOMATO.NS', 'IRFC.NS', 'CDSL.NS',
  'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA',
  'JPM', 'V', 'JNJ', 'WMT', 'PG', 'MA', 'UNH', 'HD',
  'AMD', 'PLTR',
];

const INDEX_SYMBOLS = ['^NSEI', '^BSESN', '^GSPC', '^IXIC'];

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const allSymbols = [...STOCK_SYMBOLS, ...INDEX_SYMBOLS];
    const result: any = await yahooFinance.quote(allSymbols);
    const quotes: any[] = Array.isArray(result) ? result : [result];

    const stocks: Record<string, any> = {};
    const indices: Record<string, any> = {};

    for (const q of quotes) {
      const sym = String(q?.symbol || '');
      const entry = {
        price: q.regularMarketPrice,
        change: q.regularMarketChange,
        changePercent: q.regularMarketChangePercent,
        high: q.regularMarketDayHigh,
        low: q.regularMarketDayLow,
        open: q.regularMarketOpen,
        prevClose: q.regularMarketPreviousClose,
        volume: q.regularMarketVolume,
        bid: q.bid,
        ask: q.ask,
        marketCap: q.marketCap,
        pe: q.trailingPE,
        dividendYield: q.dividendYield,
        name: q.longName || q.shortName || sym,
        timestamp: Date.now(),
      };

      if (INDEX_SYMBOLS.includes(sym)) {
        indices[sym] = entry;
      } else {
        stocks[sym] = entry;
      }
    }

    return Response.json({ stocks, indices, timestamp: Date.now() });
  } catch (error: any) {
    return Response.json({ error: error.message, timestamp: Date.now() }, { status: 500 });
  }
}
