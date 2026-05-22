import { ALL_TICKERS, tickerToYahoo } from '@/lib/marketConfig';
import { classifySentiment } from '@/lib/newsStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function sanitizeHeadline(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/[<>"'&]/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '&': '&amp;' }[c] || c));
}

// Server-side dedup cache
const seenHeadlines = new Set<string>();
const DEDUP_WINDOW_MS = 300_000; // 5 min dedup window

function isDuplicate(headline: string): boolean {
  const key = headline.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (seenHeadlines.has(key)) return true;
  seenHeadlines.add(key);
  // Prune cache periodically by keeping only recent entries
  if (seenHeadlines.size > 500) {
    seenHeadlines.clear();
  }
  return false;
}

async function fetchYahooFinanceNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const sampleTickers = ALL_TICKERS.map(t => tickerToYahoo(t)).join(',');
    const url = `https://query1.finance.yahoo.com/v1/finance/news?symbols=${sampleTickers}&region=US&lang=en-US`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawItems: Record<string, unknown>[] | undefined =
      (Array.isArray(data?.main) ? data.main : undefined) ??
      (Array.isArray(data?.items) ? data.items : undefined) ??
      (Array.isArray(data?.data) ? data.data : undefined) ??
      (Array.isArray(data) ? data : undefined) ??
      null;
    if (!rawItems) return null;
    return rawItems.slice(0, 30).map((item: Record<string, unknown>) => ({
      headline: typeof item.title === 'string' ? item.title : typeof item.headline === 'string' ? item.headline : '',
      source: typeof item.publisher === 'string' ? item.publisher : 'Yahoo Finance',
      tickers: (Array.isArray(item.relatedTickers) ? item.relatedTickers : []).map((t: unknown) => String(t).replace('.NS', '')).filter((t: string) => ALL_TICKERS.includes(t)),
      url: typeof item.link === 'string' ? item.link : typeof item.url === 'string' ? item.url : undefined,
    })).filter((item: { headline: string }) => item.headline.length > 10 && !isDuplicate(item.headline));
    } catch (e) {
    console.warn('[News] Yahoo Finance fetch failed:', e);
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
    for (let i = 0; i < Math.min(titles.length, links.length, 20); i++) {
      if (isDuplicate(titles[i])) continue;
      const tickersFound = ALL_TICKERS.filter(t => titles[i].toUpperCase().includes(t));
      items.push({ headline: titles[i], source: 'MarketWatch', tickers: tickersFound, url: links[i] });
    }
    return items.length > 0 ? items : null;
  } catch (e) {
    console.warn('[News] MarketWatch fetch failed:', e);
    return null;
  }
}

async function fetchMoneycontrolNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const url = 'https://www.moneycontrol.com/rss/MCtopnews.xml';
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
      if (!t.startsWith('Moneycontrol') && !t.includes('News')) titles.push(t);
    }
    while ((m = linkRegex.exec(text)) !== null) {
      const l = m[1].trim();
      if (l.startsWith('http')) links.push(l);
    }
    for (let i = 0; i < Math.min(titles.length, links.length, 20); i++) {
      if (isDuplicate(titles[i])) continue;
      const tickersFound = ALL_TICKERS.filter(t => titles[i].toUpperCase().includes(t));
      items.push({ headline: titles[i], source: 'Moneycontrol', tickers: tickersFound, url: links[i] });
    }
    return items.length > 0 ? items : null;
  } catch (e) {
    console.warn('[News] Moneycontrol fetch failed:', e);
    return null;
  }
}

export async function GET() {
  // Fetch all three sources in parallel
  const [yahooNews, marketWatchNews, moneycontrolNews] = await Promise.all([
    fetchYahooFinanceNews(),
    fetchMarketWatchNews(),
    fetchMoneycontrolNews(),
  ]);

  const rawItems: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
  if (yahooNews) {
    for (const item of yahooNews) {
      rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
    }
  }
  if (marketWatchNews) {
    for (const item of marketWatchNews) {
      rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
    }
  }
  if (moneycontrolNews) {
    for (const item of moneycontrolNews) {
      rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
    }
  }

  const classifiedNews = rawItems.map((item, idx) => {
    const sentiment = classifySentiment(item.headline);
    const hasIndianTickers = item.tickers.some(t => !['AAPL','MSFT','GOOGL','AMZN','NVDA','META','TSLA','JPM','V','JNJ','WMT','PG','MA','UNH','HD','AMD','PLTR','NFLX','DIS','ADBE','CRM','INTC','CSCO','ORCL','IBM','QCOM','AVGO','TXN','AMAT','MU','NOW','ABNB','COST','PEP','KO','BA'].includes(t));
    const wordCount = item.headline.split(' ').length;
    const impactBase = sentiment === 'BULLISH' ? 55 : sentiment === 'BEARISH' ? 55 : 30;
    const tickerBonus = Math.min(25, item.tickers.length * 8);
    const lengthBonus = Math.min(10, wordCount * 1.5);
    const impactScore = Math.min(95, impactBase + tickerBonus + lengthBonus);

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
