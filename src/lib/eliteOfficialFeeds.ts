/**
 * Free elite “Twitter-equivalent” intake — no paid X/Twitter API.
 *
 * Paid / gated options we do NOT use: X API, RSS.app paid, OpenRSS whitelist, xcancel whitelist.
 *
 * Instead, each @handle in ELITE_TWITTER_HANDLES is mapped to:
 * - Official .gov / institution RSS where available
 * - Google News RSS scoped to that org’s domain (free, no key)
 *
 * Items are tagged with the handle as `source` (e.g. `@FederalReserve`) so macro / elite rules apply.
 */

import { ELITE_TWITTER_HANDLES, INDIAN_ELITE_HANDLES } from './eliteSources';
import { googleNewsIndiaRss } from './indianMacro';

export type EliteFeedEntry = {
  handle: string;
  url: string;
  skipTitles: string[];
};

const GN = (q: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

/** Direct RSS + Google News proxies per elite handle. */
export const ELITE_OFFICIAL_FEEDS: EliteFeedEntry[] = [
  { handle: '@POTUS', url: GN('site:whitehouse.gov when:7d'), skipTitles: ['Google News'] },
  { handle: '@WhiteHouse', url: GN('site:whitehouse.gov when:7d'), skipTitles: ['Google News'] },
  { handle: '@FederalReserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml', skipTitles: ['FRB:', 'Federal Reserve Board'] },
  { handle: '@SecYellen', url: GN('site:home.treasury.gov when:7d'), skipTitles: ['Google News'] },
  { handle: '@USTreasury', url: GN('site:home.treasury.gov when:7d'), skipTitles: ['Google News'] },
  { handle: '@StateDept', url: GN('site:state.gov when:7d'), skipTitles: ['Google News'] },
  { handle: '@SecBlinken', url: GN('site:state.gov Secretary when:7d'), skipTitles: ['Google News'] },
  { handle: '@UN', url: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', skipTitles: ['UN News'] },
  { handle: '@NATO', url: GN('site:nato.int when:7d'), skipTitles: ['Google News'] },
  { handle: '@IMFNews', url: GN('site:imf.org when:7d'), skipTitles: ['Google News'] },
  { handle: '@WorldBank', url: GN('site:worldbank.org when:7d'), skipTitles: ['Google News'] },
  { handle: '@ECB', url: 'https://www.ecb.europa.eu/rss/press.html', skipTitles: ['ECB - European Central Bank'] },
  { handle: '@WTO', url: GN('site:wto.org when:7d'), skipTitles: ['Google News'] },
  { handle: '@OPECSecretariat', url: GN('OPEC oil production when:7d'), skipTitles: ['Google News'] },
  {
    handle: '@PENTAGON',
    url: 'https://www.defense.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=945&max=20',
    skipTitles: ['Department of War', 'U.S. Department of Defense'],
  },
  // India tier-1 macro authorities (Google News + official domains)
  { handle: '@RBI', url: googleNewsIndiaRss('site:rbi.org.in when:3d'), skipTitles: ['Google News'] },
  { handle: '@SEBI_India', url: googleNewsIndiaRss('site:sebi.gov.in when:3d'), skipTitles: ['Google News'] },
  { handle: '@PIB_India', url: googleNewsIndiaRss('site:pib.gov.in economy OR stock market when:3d'), skipTitles: ['Google News'] },
];

/** Indian macro desk feeds (not @handles — tagged as source name for elite rules). */
export const INDIAN_MACRO_RSS_FEEDS: { url: string; source: string; skip: string[] }[] = [
  { url: googleNewsIndiaRss('RBI OR SEBI OR Nifty OR Sensex OR FII OR rupee when:1d'), source: 'Google News India', skip: ['Google News'] },
  { url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', source: 'Economic Times', skip: ['Economic Times'] },
  { url: 'https://www.livemint.com/rss/markets', source: 'Livemint', skip: ['mint'] },
  { url: 'https://www.moneycontrol.com/rss/MCtopnews.xml', source: 'Moneycontrol', skip: ['Moneycontrol'] },
];

/** Handles covered by ELITE_OFFICIAL_FEEDS (for docs / health). */
export function eliteHandlesCovered(): string[] {
  return [...new Set(ELITE_OFFICIAL_FEEDS.map(f => f.handle))];
}

export function eliteHandlesMissing(): string[] {
  const covered = new Set(eliteHandlesCovered());
  return [...ELITE_TWITTER_HANDLES, ...INDIAN_ELITE_HANDLES].filter(h => !covered.has(h));
}
