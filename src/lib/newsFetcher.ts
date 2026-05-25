import { ALL_TICKERS, NIFTY_50_TICKERS, INDIAN_EQUITY_TICKERS, tickerToYahoo } from './marketConfig';
import { classifySentiment } from './newsStore';
import { isEliteSource, isIndianEliteSource } from './eliteSources';
import { ELITE_OFFICIAL_FEEDS, INDIAN_MACRO_RSS_FEEDS } from './eliteOfficialFeeds';
import { detectNewsRegion } from './indianMacro';
import type { ClassifiedNewsItem } from './engineState';

const seenHeadlines = new Set<string>();

function isDuplicate(headline: string): boolean {
  const key = headline.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (seenHeadlines.has(key)) return true;
  seenHeadlines.add(key);
  if (seenHeadlines.size > 500) seenHeadlines.clear();
  return false;
}

function sanitizeHeadline(text: string): string {
  return text.replace(/<[^>]*>/g, '').replace(/[<>"'&]/g, c => ({ '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '&': '&amp;' }[c] || c));
}

/** Match tickers with word boundaries — avoids false hits like V, MA, BA in prose. */
export function findTickersInText(text: string): string[] {
  const upper = text.toUpperCase();
  const found: string[] = [];
  for (const t of ALL_TICKERS) {
    const re = new RegExp(`(?:^|[^A-Z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[^A-Z0-9]|$)`);
    if (re.test(upper)) found.push(t);
  }
  return found;
}

async function fetchYahooNewsForSymbols(
  tickers: string[],
  region: 'US' | 'IN',
): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const sampleTickers = tickers.map(t => tickerToYahoo(t)).join(',');
    const lang = region === 'IN' ? 'en-IN' : 'en-US';
    const url = `https://query1.finance.yahoo.com/v1/finance/news?symbols=${sampleTickers}&region=${region}&lang=${lang}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawItems: Record<string, unknown>[] | undefined =
      (Array.isArray(data?.main) ? data.main : undefined) ??
      (Array.isArray(data?.items) ? data.items : undefined) ??
      (Array.isArray(data?.data) ? data.data : undefined) ??
      (Array.isArray(data) ? data : undefined) ?? null;
    if (!rawItems) return null;
    return rawItems.slice(0, 30).map((item: Record<string, unknown>) => ({
      headline: typeof item.title === 'string' ? item.title : typeof item.headline === 'string' ? item.headline : '',
      source: typeof item.publisher === 'string' ? item.publisher : 'Yahoo Finance',
      tickers: (Array.isArray(item.relatedTickers) ? item.relatedTickers : [])
        .map((t: unknown) => String(t).replace('.NS', ''))
        .filter((t: string) => ALL_TICKERS.includes(t)),
      url: typeof item.link === 'string' ? item.link : typeof item.url === 'string' ? item.url : undefined,
    })).filter((item: { headline: string }) => item.headline.length > 10 && !isDuplicate(item.headline));
  } catch {
    return null;
  }
}

async function fetchYahooFinanceNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  const [us, india] = await Promise.all([
    fetchYahooNewsForSymbols(ALL_TICKERS.slice(0, 20), 'US'),
    fetchYahooNewsForSymbols([...NIFTY_50_TICKERS.slice(0, 15), ...INDIAN_EQUITY_TICKERS.slice(0, 15)], 'IN'),
  ]);
  const merged = [...(us || []), ...(india || [])];
  return merged.length > 0 ? merged : null;
}

async function fetchRssNews(feedUrl: string, source: string, skipTitlePrefixes: string[]): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[] | null> {
  try {
    const res = await fetch(feedUrl, { signal: AbortSignal.timeout(6000) });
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
      if (!skipTitlePrefixes.some(p => t.startsWith(p))) titles.push(t);
    }
    while ((m = linkRegex.exec(text)) !== null) {
      const l = m[1].trim();
      if (l.startsWith('http')) links.push(l);
    }
    for (let i = 0; i < Math.min(titles.length, links.length, 20); i++) {
      if (isDuplicate(titles[i])) continue;
      items.push({
        headline: titles[i],
        source,
        tickers: findTickersInText(titles[i]),
        url: links[i],
      });
    }
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

function classifyAndFormat(rawItems: { headline: string; source: string; tickers: string[]; url?: string }[]): ClassifiedNewsItem[] {
  const classifiedNews = rawItems.map((item, idx) => {
    const sentiment = classifySentiment(item.headline);
    const region = detectNewsRegion(item.headline, item.tickers);
    const wordCount = item.headline.split(' ').length;
    const impactBase = sentiment === 'BULLISH' ? 55 : sentiment === 'BEARISH' ? 55 : 30;
    const tickerBonus = Math.min(25, item.tickers.length * 8);
    const lengthBonus = Math.min(10, wordCount * 1.5);
    const indiaBonus = region === 'INDIAN' ? 8 : 0;
    const eliteBonus = (isEliteSource(item.source) || isIndianEliteSource(item.source)) ? 10 : 0;
    const impactScore = Math.min(95, impactBase + tickerBonus + lengthBonus + indiaBonus + eliteBonus);
    return {
      id: `news-${Date.now()}-${idx}`,
      timestamp: Date.now(),
      source: item.source,
      region,
      headline: item.headline,
      summary: item.headline,
      sentiment,
      impactScore,
      tickers: item.tickers,
      url: item.url,
      isElite: isEliteSource(item.source) || isIndianEliteSource(item.source),
    };
  });
  return classifiedNews.filter(item => item.headline.length > 10);
}

const RSS_FEEDS: { url: string; source: string; skip: string[] }[] = [
  { url: 'https://feeds.content.dowjones.io/public/rss/mw_top_stories', source: 'MarketWatch', skip: ['MarketWatch', 'Top Stories'] },
  { url: 'https://feeds.reuters.com/reuters/topNews', source: 'Reuters', skip: ['Reuters'] },
  { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', source: 'BBC News', skip: ['BBC News'] },
  { url: 'https://news.google.com/rss/search?q=stock+market+OR+fed+OR+war+OR+sanctions&hl=en-US&gl=US&ceid=US:en', source: 'Google News', skip: ['Google News'] },
  ...INDIAN_MACRO_RSS_FEEDS,
];

/** Free elite intake: official RSS + Google News per @handle (no paid Twitter API). */
async function fetchEliteOfficialNews(): Promise<{ headline: string; source: string; tickers: string[]; url?: string }[]> {
  const batches = await Promise.all(
    ELITE_OFFICIAL_FEEDS.map(async entry => {
      const batch = await fetchRssNews(entry.url, entry.handle, entry.skipTitles);
      if (!batch) return [];
      return batch.slice(0, 8).map(item => ({
        ...item,
        source: entry.handle,
        tickers: [...new Set([...item.tickers, ...findTickersInText(item.headline)])],
      }));
    }),
  );
  return batches.flat();
}

export async function fetchClassifiedNews(): Promise<ClassifiedNewsItem[]> {
  const [yahooNews, eliteNews, ...rssResults] = await Promise.all([
    fetchYahooFinanceNews(),
    fetchEliteOfficialNews(),
    ...RSS_FEEDS.map(f => fetchRssNews(f.url, f.source, f.skip)),
  ]);
  const rawItems: { headline: string; source: string; tickers: string[]; url?: string }[] = [];
  if (yahooNews) {
    for (const item of yahooNews) rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
  }
  for (const item of eliteNews) {
    rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
  }
  for (const batch of rssResults) {
    if (!batch) continue;
    for (const item of batch) rawItems.push({ ...item, headline: sanitizeHeadline(item.headline) });
  }
  return classifyAndFormat(rawItems);
}
