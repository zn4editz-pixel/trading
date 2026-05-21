import { ALL_TICKERS, tickerToYahoo } from '@/lib/marketConfig';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

async function fetchYahooFinanceNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const sampleTickers = ALL_TICKERS.slice(0, 15).map(t => tickerToYahoo(t)).join(',');
    const url = `https://query1.finance.yahoo.com/v1/finance/news?symbols=${sampleTickers}&region=US&lang=en-US`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.main || !Array.isArray(data.main)) return null;
    return data.main.slice(0, 20).map((item: Record<string, unknown>) => ({
      headline: (item.title as string) || '',
      source: ((item.provider as Record<string, unknown>)?.displayName as string) || (item.publisher as string) || 'Yahoo Finance',
      tickers: ((item.relatedTickers as string[]) || []).map((t: string) => t.replace('.NS', '')).filter((t: string) => ALL_TICKERS.includes(t)),
      url: ((item.clickThroughUrl as Record<string, unknown>)?.url as string) || (item.link as string) || undefined,
    })).filter((item: { headline: string }) => item.headline.length > 10);
  } catch {
    return null;
  }
}

async function fetchMarketWatchNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const url = 'https://feeds.content.dowjones.io/public/rss/mw_top_stories';
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const text = await res.text();
    const items: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
    const titleRegex = /<title[^>]*>([^<]+)<\/title>/gi;
    const linkRegex = /<link[^>]*>([^<]+)<\/link>/gi;
    const titles: string[] = [];
    const links: string[] = [];
    let m;
    while ((m = titleRegex.exec(text)) !== null) {
      const t = m[1].trim();
      if (!t.startsWith('MarketWatch') && !t.startsWith('Top Stories')) titles.push(t);
    }
    while ((m = linkRegex.exec(text)) !== null) {
      const l = m[1].trim();
      if (l.startsWith('http')) links.push(l);
    }
    for (let i = 0; i < Math.min(titles.length, links.length, 15); i++) {
      const tickersFound = ALL_TICKERS.filter(t => titles[i].toUpperCase().includes(t));
      items.push({ headline: titles[i], source: 'MarketWatch', tickers: tickersFound, url: links[i] });
    }
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

export async function GET() {
  let news = await fetchYahooFinanceNews();
  if (!news || news.length === 0) {
    news = await fetchMarketWatchNews();
  }

  if (!news) {
    return Response.json({ news: [], generated: false, count: 0 });
  }
  const classifiedNews = news.map((item, idx) => {
    const text = item.headline.toLowerCase();
    const bullishWords = ['surge', 'rally', 'gain', 'breakout', 'bullish', 'upgrade', 'positive', 'growth', 'profit', 'rise', 'higher', 'beat', 'strong', 'bull', 'outperform', 'buy', 'overweight', 'upbeat', 'recovery', 'expansion', 'boom', 'opportunity', 'record', 'high'];
    const bearishWords = ['drop', 'slide', 'decline', 'sell', 'bearish', 'downgrade', 'negative', 'loss', 'fall', 'lower', 'miss', 'weak', 'bear', 'underperform', 'reduce', 'sell-off', 'crash', 'plunge', 'tumble', 'slump', 'downturn', 'recession', 'slowdown', 'warning', 'risk', 'volatile', 'uncertainty'];
    let bullishScore = 0, bearishScore = 0;
    for (const w of bullishWords) { if (text.includes(w)) bullishScore++; }
    for (const w of bearishWords) { if (text.includes(w)) bearishScore++; }
    let sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = 'NEUTRAL';
    if (bullishScore > bearishScore + 1) sentiment = 'BULLISH';
    else if (bearishScore > bullishScore + 1) sentiment = 'BEARISH';

    const impactScore = Math.min(95, 50 + (Math.abs(bullishScore - bearishScore) * 8) + (item.tickers.length > 0 ? 10 : 0) + Math.floor(Math.random() * 15));
    const hasIndianTickers = item.tickers.some(t => !['AAPL','MSFT','GOOGL','AMZN','NVDA','META','TSLA','JPM','V','JNJ','WMT','PG','MA','UNH','HD','AMD','PLTR','NFLX','DIS','ADBE','CRM','INTC','CSCO','ORCL','IBM','QCOM','AVGO','TXN','AMAT','MU','NOW','ABNB','COST','PEP','KO','BA'].includes(t));

    return {
      id: `news-${Date.now()}-${idx}`,
      timestamp: Date.now(),
      source: item.source,
      region: hasIndianTickers ? 'INDIAN' : 'INTERNATIONAL' as const,
      headline: item.headline,
      summary: item.headline,
      sentiment,
      impactScore,
      tickers: item.tickers,
      url: item.url,
    };
  });

  return Response.json({ news: classifiedNews, generated: false, count: classifiedNews.length });
}
