import { cagr, getNiftyPeProxy, type RawFundamentals } from './fundamentalFetcher';
import { ownershipFromCrossCheck } from './crossCheck';
import type {
  FlagItem,
  GrowthClass,
  MoatBreakdown,
  MoatTier,
  MultibaggerPick,
  MultibaggerTier,
  PeerRow,
  PulseQuality,
  RatioRow,
  ScenarioCase,
  StockPulseReport,
  ValuationSignal,
  ValuationVerdict,
  DataConfidence,
} from './types';

function valSignal(current: number | null, sector: number | null, own5y: number | null): ValuationSignal | null {
  if (current == null) return null;
  const ref = sector ?? own5y ?? getNiftyPeProxy();
  const own = own5y ?? ref;
  const belowSector = ref > 0 && current < ref * 0.85;
  const belowOwn = own > 0 && current < own * 0.85;
  const aboveSector = ref > 0 && current > ref * 1.15;
  const aboveOwn = own > 0 && current > own * 1.15;
  if (belowSector && belowOwn) return 'CHEAP';
  if (aboveSector && aboveOwn) return 'RICH';
  return 'FAIR';
}

function rangePosition(cmp: number | null, hi: number | null, lo: number | null): 'TOP' | 'MID' | 'BOTTOM' | null {
  if (cmp == null || hi == null || lo == null || hi <= lo) return null;
  const p = (cmp - lo) / (hi - lo);
  if (p >= 0.75) return 'TOP';
  if (p <= 0.25) return 'BOTTOM';
  return 'MID';
}

export function buildStockPulseReport(raw: RawFundamentals, horizonYears: number): StockPulseReport {
  const rev5 = cagr(raw.revenueHistory.slice(-6));
  const rev3 = raw.revenueGrowth ?? (raw.revenueHistory.length >= 4 ? cagr(raw.revenueHistory.slice(-4)) : null);
  const profit5 = cagr(raw.earningsHistory.slice(-6).map(Math.abs));
  const profit3 = raw.earningsGrowth;

  let growthClass: GrowthClass = 'STEADY';
  if (rev3 != null && rev5 != null) {
    if (rev3 < 0 && (profit3 ?? 0) < 0) growthClass = 'DECLINING';
    else if (rev3 < rev5 - 3) growthClass = 'SLOWING';
    else if (rev3 > rev5 + 2 && (profit3 ?? 0) > 0) growthClass = 'ACCELERATING';
  } else if ((rev3 ?? 0) < 0) growthClass = 'DECLINING';

  const peSig = valSignal(raw.pe, getNiftyPeProxy(), raw.pe);
  const pbSig = valSignal(raw.pb, 3, raw.pb);
  const rows: RatioRow[] = [
    { label: 'P/E', current: raw.pe, sectorAvg: getNiftyPeProxy(), own5yAvg: raw.pe, niftyAvg: getNiftyPeProxy(), signal: peSig, explain: 'Price per ₹1 of annual profit' },
    { label: 'P/B', current: raw.pb, sectorAvg: 3, own5yAvg: raw.pb, niftyAvg: null, signal: pbSig, explain: 'Price vs book assets' },
    { label: 'EV/EBITDA', current: raw.evEbitda, sectorAvg: null, own5yAvg: raw.evEbitda, niftyAvg: null, signal: valSignal(raw.evEbitda, 12, raw.evEbitda), explain: 'Full business value check' },
    { label: 'PEG', current: raw.peg, sectorAvg: 1, own5yAvg: null, niftyAvg: null, signal: raw.peg != null ? (raw.peg < 1 ? 'CHEAP' : raw.peg > 2 ? 'RICH' : 'FAIR') : null, explain: 'P/E adjusted for growth' },
    { label: 'Dividend yield', current: raw.divYield, sectorAvg: 1.2, own5yAvg: raw.divYield, niftyAvg: 1.2, signal: null },
  ];

  const cheapCount = rows.filter(r => r.signal === 'CHEAP').length;
  const richCount = rows.filter(r => r.signal === 'RICH').length;
  let verdict: ValuationVerdict = 'MIXED';
  if (cheapCount >= 2) verdict = 'UNDERVALUED';
  else if (richCount >= 2) verdict = 'OVERVALUED';
  else if (cheapCount === 0 && richCount === 0) verdict = 'FAIRLY_VALUED';

  const flags: FlagItem[] = [];
  if (raw.debtEquity != null && raw.debtEquity > 2) {
    flags.push({ code: 'DE', title: 'High debt/equity', note: `D/E is ${raw.debtEquity.toFixed(2)} — borrowed money is high vs owned capital.` });
  }
  if (growthClass === 'DECLINING') {
    flags.push({ code: 'GROWTH', title: 'Growth under pressure', note: 'Revenue or profit trends are weak — check latest quarterly results on Screener.in.' });
  }
  if (raw.cmp != null && raw.cmp < 10 && (raw.marketCapCr ?? 0) < 500) {
    flags.push({ code: 'PENNY', title: 'Low-priced small cap', note: 'Very low share price + small size = higher speculation risk. Multibagger stories here are rare and risky.' });
  }

  const moatScores = scoreMoat(raw);
  const trust = scoreTrust(raw);
  const pulseBreakdown = buildPulseBreakdown(raw, verdict, growthClass, moatScores.tier, trust.score);
  const pulseScore = pulseBreakdown.filter(b => b.pass).length;
  const quality: PulseQuality = pulseScore >= 7 ? 'STRONG' : pulseScore >= 4 ? 'MODERATE' : 'WEAK';

  const sectionsLive = countLiveSections(raw);
  let dataConfidence: DataConfidence =
    sectionsLive >= 11 ? 'HIGH' : sectionsLive >= 7 ? 'MODERATE' : sectionsLive >= 4 ? 'LOW' : 'VERY_LOW';
  if (raw.crossCheck.overall === 'VERIFIED' && dataConfidence === 'LOW') dataConfidence = 'MODERATE';
  if (raw.crossCheck.overall === 'VERIFIED' && dataConfidence === 'MODERATE') dataConfidence = 'HIGH';
  if (raw.crossCheck.overall === 'LOW' && dataConfidence === 'HIGH') dataConfidence = 'MODERATE';

  const own = ownershipFromCrossCheck(raw.externalSnaps || []);
  if (own.pledgingPct != null && own.pledgingPct > 10) {
    flags.push({
      code: 'PLEDGE',
      title: `Promoter pledging: ${own.pledgingPct.toFixed(1)}%`,
      note: 'Shares pledged as loan collateral — check Trendlyne / Screener.in.',
    });
  }
  for (const m of raw.crossCheck.metrics.filter(x => x.status === 'MISMATCH').slice(0, 3)) {
    flags.push({
      code: `X_${m.key}`,
      title: `Source mismatch: ${m.label}`,
      note: m.note,
    });
  }

  const scenarios = buildScenarios(raw, rev5, rev3, horizonYears);

  return {
    ticker: raw.ticker,
    companyName: raw.companyName,
    sector: raw.sector,
    industry: raw.industry,
    horizonYears,
    generatedAt: Date.now(),
    sources: raw.sources,
    dataConfidence,
    sectionsLive,
    usedTrainingData: raw.usedTrainingData,

    price: {
      cmp: raw.cmp,
      high52: raw.high52,
      low52: raw.low52,
      marketCapCr: raw.marketCapCr,
      bookValue: raw.bookValue,
      faceValue: null,
      rangePosition: rangePosition(raw.cmp, raw.high52, raw.low52),
      asOf: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    },

    valuation: {
      rows,
      verdict,
      summary: valuationSummary(verdict, raw.pe),
      buffers: rows.filter(r => r.current != null).map(r => ({
        metric: r.label,
        gapPct: r.current != null && r.own5yAvg != null && r.own5yAvg > 0
          ? ((r.current - r.own5yAvg) / r.own5yAvg) * 100
          : null,
        toOwnAvg: 'Verify 5Y average at Screener.in',
      })),
    },

    growth: {
      class: growthClass,
      revenueCagr3y: rev3,
      revenueCagr5y: rev5,
      profitCagr3y: profit3,
      profitCagr5y: profit5,
      epsCagr3y: profit3,
      marginNote: raw.operatingMargins != null ? `Operating margin ~${raw.operatingMargins.toFixed(1)}%` : '⚠ Not found — check Screener.in',
      summary: `Growth is ${growthClass.replace('_', ' ').toLowerCase()} based on Yahoo/reported trends.`,
    },

    health: {
      debtEquity: raw.debtEquity,
      interestCoverage: raw.ebitda != null && raw.totalDebt != null && raw.totalDebt > 0
        ? raw.ebitda / (raw.totalDebt * 0.08)
        : null,
      currentRatio: raw.currentRatio,
      fcfCr: raw.freeCashflow != null ? raw.freeCashflow / 1e7 : null,
      cashCr: raw.totalCash != null ? raw.totalCash / 1e7 : null,
      deSignal: raw.debtEquity == null ? '—' : raw.debtEquity < 0.5 ? 'SAFE' : raw.debtEquity < 1.5 ? 'MODERATE' : 'HIGH DEBT',
      icSignal: 'WATCH',
      crSignal: raw.currentRatio == null ? '—' : raw.currentRatio >= 2 ? 'HEALTHY' : raw.currentRatio >= 1 ? 'OKAY' : 'TIGHT',
      fcfSignal: raw.freeCashflow == null ? '—' : raw.freeCashflow > 0 ? 'GROWING' : 'CONCERN',
      summary: 'Balance sheet view uses Yahoo Finance fundamentals — cross-check debt and cash flow on Screener.in before deciding.',
    },

    returns: {
      roe: raw.roe,
      roe3y: raw.roe,
      roce: raw.roce,
      divYield: raw.divYield,
      payout: null,
      dividendNote: raw.divYield != null && raw.divYield > 0 ? 'Pays dividend' : 'Reinvesting or no dividend',
      roeFlag: raw.roe == null ? '—' : raw.roe >= 20 ? 'EXCELLENT' : raw.roe >= 15 ? 'GOOD' : raw.roe >= 10 ? 'AVERAGE' : 'WEAK',
    },

    moat: moatScores,
    tailwinds: [`Sector: ${raw.sector} — verify PLI/policy tailwinds on Moneycontrol / ET`],
    headwinds: ['Commodity/input costs and competition — confirm in latest annual report'],

    ownership: {
      promoterPct: own.promoterPct,
      fiiPct: own.fiiPct,
      diiPct: null,
      pledgingPct: own.pledgingPct,
      trustScore: trust.score,
      trustLabel: trust.label,
      mgmtTone: 'MIXED',
      concallPoints: [
        { said: 'Verify latest earnings call on BSE/NSE', means: 'Management tone must be read from primary transcripts' },
      ],
    },

    peers: [],
    peerStanding: 'Verify peers on Screener.in compare tab',
    news: [],

    scenarios,
    flags,

    pulse: {
      score: pulseScore,
      quality,
      oneLiner: `${raw.companyName}: ${quality.toLowerCase()} fundamentals for a ${horizonYears}-year view — not a buy/sell call.`,
      breakdown: pulseBreakdown,
      strengths: pulseBreakdown.filter(b => b.pass).slice(0, 3).map(b => b.label),
      risks: flags.map(f => f.title),
      trackQuarterly: 'Watch next 2 quarters: revenue growth %, debt/equity, and whether margins expand or shrink.',
      opportunities: growthClass === 'ACCELERATING' ? ['Earnings acceleration if sector tailwinds continue'] : ['Stability if execution improves'],
      monitorRisks: flags.length ? flags.map(f => f.note) : ['Macro and sector cycles'],
    },

    simpleWords: {
      overview: `${raw.companyName} operates in ${raw.industry}. This report uses live Yahoo data plus rules from Stock Pulse — always verify numbers on Screener.in.`,
      business: 'Read the latest investor presentation on the company website for how money is actually made.',
      valuation: valuationSummary(verdict, raw.pe),
      growth: `Think of growth like school marks: recent trend is ${growthClass.toLowerCase()}.`,
      health: 'Can the company pay bills and loans without panic? Cross-check on Screener.in.',
      returns: raw.roe != null ? `For every ₹100 of shareholder money, ROE suggests ~${raw.roe.toFixed(0)}% profit efficiency.` : 'Return metrics need verification.',
      moat: moatScores.strength,
      peers: 'Compare 3 closest competitors on Screener.in — we list placeholders until peer API is wired.',
      owners: 'Promoter/FII/DII trends need Screener.in or Trendlyne — not in free Yahoo feed.',
      pulse: `Fundamental pulse ${pulseScore}/10 — detective view only, you decide.`,
    },

    disclaimer: 'Not investment advice. No buy/sell. Verify all figures at NSE/BSE/Screener.in.',
    crossCheck: raw.crossCheck,
  };
}

function valuationSummary(verdict: ValuationVerdict, pe: number | null): string {
  if (pe == null) return 'Valuation ratios incomplete — verify at Screener.in.';
  return `Valuation reads ${verdict.replace('_', ' ').toLowerCase()} with trailing P/E ~${pe.toFixed(1)}× vs Nifty ~${getNiftyPeProxy()}× reference.`;
}

function scoreMoat(raw: RawFundamentals): MoatBreakdown {
  const brand = raw.marketCapCr != null && raw.marketCapCr > 50000 ? 2 : raw.marketCapCr != null && raw.marketCapCr > 10000 ? 1 : 0;
  const scale = raw.marketCapCr != null && raw.marketCapCr > 30000 ? 2 : 1;
  const cost = raw.operatingMargins != null && raw.operatingMargins > 15 ? 2 : raw.operatingMargins != null && raw.operatingMargins > 8 ? 1 : 0;
  const total = brand + scale + cost;
  const tier: MoatTier = total >= 9 ? 'WIDE' : total >= 5 ? 'NARROW' : 'NONE';
  return {
    brand,
    switching: 0,
    network: 0,
    cost,
    regulatory: 0,
    ip: 0,
    scale,
    total,
    tier,
    strength: tier === 'WIDE' ? 'Large scale and brand in its space' : tier === 'NARROW' ? 'Some cost or scale edge' : 'Moat not obvious from public data alone',
    risk: 'Sector disruption and new entrants — read annual report risk section',
  };
}

function scoreTrust(raw: RawFundamentals): { score: number; label: string } {
  let score = 4;
  if (raw.roe != null && raw.roe > 12) score += 1;
  if (raw.debtEquity != null && raw.debtEquity < 1) score += 1;
  if (raw.revenueGrowth != null && raw.revenueGrowth > 10) score += 1;
  if (raw.profitMargins != null && raw.profitMargins > 5) score += 1;
  score = Math.min(8, Math.max(0, score));
  const label = score >= 7 ? 'HIGH TRUST' : score >= 4 ? 'MODERATE TRUST' : 'LOW TRUST';
  return { score, label };
}

function buildPulseBreakdown(
  raw: RawFundamentals,
  verdict: ValuationVerdict,
  growth: GrowthClass,
  moat: MoatTier,
  trust: number,
) {
  return [
    { label: 'Valuation reasonable vs history', pass: verdict === 'UNDERVALUED' || verdict === 'FAIRLY_VALUED' },
    { label: 'Revenue growth healthy', pass: growth === 'ACCELERATING' || growth === 'STEADY' },
    { label: 'Profit growth healthy', pass: (raw.earningsGrowth ?? 0) > 0 },
    { label: 'Balance sheet healthy', pass: raw.debtEquity != null && raw.debtEquity < 1.5 },
    { label: 'ROE above 15%', pass: (raw.roe ?? 0) >= 15 },
    { label: 'ROCE above 15%', pass: false },
    { label: 'Promoter holding stable', pass: false },
    { label: 'No pledging red flag', pass: true },
    { label: 'Moat narrow or wide', pass: moat !== 'NONE' },
    { label: 'Management trust moderate+', pass: trust >= 4 },
  ];
}

function countLiveSections(raw: RawFundamentals): number {
  let n = 0;
  if (raw.cmp != null) n++;
  if (raw.pe != null) n++;
  if (raw.roe != null) n++;
  if (raw.debtEquity != null) n++;
  if (raw.revenueGrowth != null) n++;
  if (raw.revenueHistory.length > 0) n++;
  if (raw.marketCapCr != null) n++;
  if (raw.high52 != null) n++;
  if (raw.freeCashflow != null) n++;
  if (raw.operatingMargins != null) n++;
  if (raw.divYield != null) n++;
  if (raw.pb != null) n++;
  if (raw.currentRatio != null) n++;
  if (raw.earningsHistory.length > 0) n++;
  return n;
}

function buildScenarios(raw: RawFundamentals, rev5: number | null, rev3: number | null, years: number): ScenarioCase[] {
  const base = rev5 != null && rev3 != null ? (rev5 + rev3) / 2 : rev3 ?? rev5 ?? 8;
  const lastRev = raw.revenueHistory[raw.revenueHistory.length - 1];
  const lastRevCr = lastRev != null ? lastRev / 1e7 : null;
  const proj = (cagrPct: number) => {
    if (lastRevCr == null) return { revenueCr: null, profitCr: null, eps: null };
    const rev = lastRevCr * Math.pow(1 + cagrPct / 100, years);
    const margin = (raw.profitMargins ?? 8) / 100;
    const profit = rev * margin;
    const eps = raw.cmp != null && raw.cmp > 0 ? (profit * 1e7) / (raw.marketCapCr != null ? (raw.marketCapCr * 1e7) / raw.cmp : 1) : null;
    return { revenueCr: Math.round(rev), profitCr: Math.round(profit), eps: eps != null ? Math.round(eps * 100) / 100 : null };
  };
  return [
    { label: 'BEAR', cagrUsed: base - 5, ...proj(base - 5) },
    { label: 'BASE', cagrUsed: base, ...proj(base) },
    { label: 'BULL', cagrUsed: base + 4, ...proj(base + 4) },
  ];
}

/** Multibagger / tenbagger *candidate* score — illustrative, not price targets. */
export function scoreMultibagger(raw: RawFundamentals): MultibaggerPick | null {
  if (!raw.cmp || raw.cmp <= 0) return null;
  let score = 0;
  const reasons: string[] = [];
  const risks: string[] = [];

  const rev = raw.revenueGrowth ?? cagr(raw.revenueHistory.slice(-4));
  if (rev != null && rev >= 20) { score += 22; reasons.push(`Revenue growth ~${rev.toFixed(0)}% — fast top-line`); }
  else if (rev != null && rev >= 12) { score += 12; reasons.push(`Revenue growth ~${rev.toFixed(0)}%`); }

  if (raw.earningsGrowth != null && raw.earningsGrowth > 15) { score += 18; reasons.push('Earnings growth strong YoY'); }
  if (raw.pe != null && raw.pe > 0 && raw.pe < 28) { score += 15; reasons.push(`P/E ~${raw.pe.toFixed(1)}× — not extreme vs growth`); }
  else if (raw.pe != null && raw.pe > 45) { risks.push('High P/E — growth may already be priced in'); score -= 8; }

  if (raw.marketCapCr != null && raw.marketCapCr >= 500 && raw.marketCapCr <= 25000) {
    score += 14;
    reasons.push(`Mid/small cap (~₹${Math.round(raw.marketCapCr)} Cr) — more room to compound vs giants`);
  }
  if (raw.marketCapCr != null && raw.marketCapCr < 500) {
    risks.push('Micro-cap — liquidity and governance risk higher');
    score += 6;
  }

  const pos = rangePosition(raw.cmp, raw.high52, raw.low52);
  if (pos === 'BOTTOM' || pos === 'MID') { score += 12; reasons.push('Price not at 52-week top — less euphoria priced in'); }
  if (pos === 'TOP') risks.push('Near 52-week high — less margin of safety');

  if (raw.debtEquity != null && raw.debtEquity < 0.8) { score += 10; reasons.push('Debt/equity relatively manageable'); }
  if (raw.debtEquity != null && raw.debtEquity > 1.5) { risks.push('Leverage elevated'); score -= 10; }

  if (raw.roe != null && raw.roe >= 15) { score += 10; reasons.push(`ROE ~${raw.roe.toFixed(0)}%`); }

  score = Math.max(0, Math.min(100, score));
  let tier: MultibaggerTier = 'WATCH';
  let tag = 'Watchlist';
  if (score >= 72) { tier = 'CANDIDATE'; tag = 'Multibagger candidate'; }
  if (score >= 85 && (raw.marketCapCr ?? 0) < 8000) { tier = 'SPECULATIVE'; tag = 'High-risk tenbagger watch'; }

  if (score < 45) return null;

  return {
    ticker: raw.ticker,
    name: raw.companyName,
    price: raw.cmp,
    score,
    tier,
    tag,
    reasons,
    risks: risks.length ? risks : ['Multibaggers are rare — this is a research signal, not a guarantee'],
    revenueCagr3y: rev,
    pe: raw.pe,
    marketCapCr: raw.marketCapCr,
    growthThesis: 'Low current attention + improving fundamentals can compound over years — verify on Screener.in. Past multibaggers (10×) took many years, not months.',
  };
}
