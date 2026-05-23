// Geopolitical & Macroeconomic Event Mapping — The Macro Brain
// Maps keywords to affected sectors, tickers, and market actions

export interface GeopoliticalImpact {
  id: string;
  keywords: string[];
  sectors: string[];
  tickers: string[];
  action: 'BULLISH' | 'BEARISH' | 'VOLATILE';
  affectedMarkets: string[];
  safeHavens: string[];
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
}

export const GEOPOLITICAL_MAP: GeopoliticalImpact[] = [
  // Middle East / Oil Shock
  {
    id: 'oil-shock',
    keywords: ['iran', 'middle east', 'crude oil', 'opec', 'energy crisis', 'oil supply', 'gas crisis',
               'strait of hormuz', 'saudi arabia', 'gulf war', 'drone strike', 'missile strike'],
    sectors: ['Energy', 'Defense', 'Shipping'],
    tickers: ['CL=F', 'XLE', 'LMT', 'NOC', 'GD', 'XOM', 'CVX'],
    action: 'BULLISH',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'NIFTY_50'],
    safeHavens: ['GC=F', '^VIX', 'GLD'],
    severity: 'HIGH',
  },
  // Central Bank / Rate Decisions
  {
    id: 'rate-shock',
    keywords: ['emergency rate cut', 'emergency rate hike', 'surprise rate cut', 'surprise rate hike',
               'fomc decision', 'fed raises rates', 'fed cuts rates', 'jerome powell',
               'quantitative easing', 'quantitative tightening', 'basis points'],
    sectors: ['Financials', 'Real Estate', 'Technology'],
    tickers: ['SPY', 'QQQ', 'TLT', 'XLF'],
    action: 'VOLATILE',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'NIFTY_50', 'DX-Y.NYB'],
    safeHavens: ['GC=F', 'TLT'],
    severity: 'HIGH',
  },
  // Trade War / Tariffs
  {
    id: 'trade-war',
    keywords: ['tariff', 'trade war', 'trade dispute', 'import tax', 'duties',
               'trade deal', 'section 301', 'reciprocal tariff', 'trade barrier',
               'export control', 'sanctions'],
    sectors: ['Industrials', 'Consumer Goods', 'Technology'],
    tickers: ['XLI', 'XLP', 'CAT', 'DE'],
    action: 'BEARISH',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'EEM', 'NIFTY_50'],
    safeHavens: ['GC=F', '^VIX', 'TLT'],
    severity: 'HIGH',
  },
  // War / Armed Conflict
  {
    id: 'armed-conflict',
    keywords: ['war declared', 'military strike', 'nuclear', 'invasion',
               'armed conflict', 'declares war', 'hostilities', 'act of war',
               'terrorist attack', 'homeland security', 'mobilization'],
    sectors: ['Defense', 'Energy', 'Gold'],
    tickers: ['LMT', 'NOC', 'GD', 'XLE', 'GC=F', '^VIX'],
    action: 'BULLISH',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'EEM', 'NIFTY_50'],
    safeHavens: ['GC=F', '^VIX', 'USD'],
    severity: 'HIGH',
  },
  // Pandemic / Health Crisis
  {
    id: 'health-crisis',
    keywords: ['pandemic', 'lockdown', 'health emergency', 'virus outbreak',
               'quarantine', 'state of emergency', 'public health'],
    sectors: ['Healthcare', 'Technology', 'Consumer Staples'],
    tickers: ['XLV', 'XLK', 'XLP', 'AMZN', 'WMT'],
    action: 'VOLATILE',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'NIFTY_50'],
    safeHavens: ['TLT', 'GC=F', '^VIX'],
    severity: 'HIGH',
  },
  // Currency / Debt Crisis
  {
    id: 'currency-crisis',
    keywords: ['debt default', 'sovereign debt', 'currency crisis', 'banking crisis',
               'financial collapse', 'credit crunch', 'systemic risk', 'contagion',
               'debt ceiling', 'government shutdown', 'credit rating downgrade'],
    sectors: ['Financials', 'Real Estate'],
    tickers: ['XLF', 'TLT', 'HYG', 'SPY'],
    action: 'BEARISH',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'NIFTY_50', 'DX-Y.NYB'],
    safeHavens: ['GC=F', '^VIX', 'USD'],
    severity: 'HIGH',
  },
  // Geopolitical Escalation
  {
    id: 'geopolitical-escalation',
    keywords: ['nato', 'putin', 'xi jinping', 'south china sea', 'taiwan',
               'ukraine', 'russia', 'nuclear threat', 'escalation', 'retaliation'],
    sectors: ['Defense', 'Energy'],
    tickers: ['LMT', 'NOC', 'XLE', 'GC=F', '^VIX', 'SPY'],
    action: 'VOLATILE',
    affectedMarkets: ['SPY', 'QQQ', '^NSEI', 'NIFTY_50', 'EEM'],
    safeHavens: ['GC=F', '^VIX', 'USD'],
    severity: 'MEDIUM',
  },
];

export function matchGeopoliticalEvent(headline: string, summary?: string): GeopoliticalImpact[] {
  const text = `${headline} ${summary || ''}`.toLowerCase();
  const matches: GeopoliticalImpact[] = [];
  for (const entry of GEOPOLITICAL_MAP) {
    for (const kw of entry.keywords) {
      if (text.includes(kw.toLowerCase())) {
        matches.push(entry);
        break;
      }
    }
  }
  return matches;
}

export function getAffectedTickers(impacts: GeopoliticalImpact[]): string[] {
  return [...new Set(impacts.flatMap(i => i.tickers))];
}

export function getSafeHavenTickers(impacts: GeopoliticalImpact[]): string[] {
  return [...new Set(impacts.flatMap(i => i.safeHavens))];
}

export function getVetoedTickers(impacts: GeopoliticalImpact[]): string[] {
  return [...new Set(impacts.flatMap(i => i.affectedMarkets))];
}

export function getMacroShockSeverity(impacts: GeopoliticalImpact[]): 'PANIC' | 'HIGH_VOLATILITY' {
  if (impacts.some(i => i.severity === 'HIGH' && i.id === 'armed-conflict')) return 'PANIC';
  if (impacts.some(i => i.severity === 'HIGH' && (i.action === 'BEARISH' || i.action === 'BULLISH'))) return 'HIGH_VOLATILITY';
  return 'HIGH_VOLATILITY';
}
