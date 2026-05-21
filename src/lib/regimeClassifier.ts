// Market regime classification — real volatility & trend detection

import type { OHLC, TAIndicators } from './technicalAnalysis';
import type { MarketSession } from './marketSession';

export type RegimeType =
  | 'HIGH_VOL_BULL'
  | 'LOW_VOL_BULL'
  | 'HIGH_VOL_BEAR'
  | 'LOW_VOL_BEAR'
  | 'RANGING'
  | 'BREAKOUT'
  | 'PANIC';

export interface RegimeResult {
  regime: RegimeType;
  volatilityLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  trendDirection: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  trendStrength: number;
  score: number;
  description: string;
  regimeConfidence: number;
}

export function classifyRegime(ta: TAIndicators, candles: OHLC[], session?: MarketSession): RegimeResult {
  const isBullish = ta.rsi > 50 && ta.supertrend.direction === 'up' && ta.macd.histogram > 0;
  const isBearish = ta.rsi < 50 && ta.supertrend.direction === 'down' && ta.macd.histogram < 0;
  const trendDirection: 'BULLISH' | 'BEARISH' | 'NEUTRAL' = isBullish ? 'BULLISH' : isBearish ? 'BEARISH' : 'NEUTRAL';

  const atrPct = ta.atr && candles.length > 0 && candles[candles.length - 1]?.close > 0
    ? (ta.atr / candles[candles.length - 1].close) * 100 : 0;

  const volatilityLevel: 'HIGH' | 'MEDIUM' | 'LOW' = atrPct > 2.5 ? 'HIGH' : atrPct > 1.0 ? 'MEDIUM' : 'LOW';

  let regime: RegimeType;
  let score: number;
  let description: string;
  let regimeConfidence: number;

  if (ta.adx > 35 && (ta.rsi > 75 || ta.rsi < 25)) {
    regime = 'PANIC';
    score = 10;
    description = 'Extreme momentum — panic-level move detected';
    regimeConfidence = ta.adx > 45 ? 85 : 70;
  } else if (volatilityLevel === 'HIGH' && trendDirection === 'BULLISH') {
    regime = 'HIGH_VOL_BULL';
    score = 80;
    description = 'Strong bullish trend with elevated volatility — momentum-driven';
    regimeConfidence = 70;
  } else if (volatilityLevel === 'HIGH' && trendDirection === 'BEARISH') {
    regime = 'HIGH_VOL_BEAR';
    score = 20;
    description = 'Strong bearish trend with elevated volatility — distribution phase';
    regimeConfidence = 70;
  } else if (volatilityLevel === 'LOW' && trendDirection === 'BULLISH') {
    regime = 'LOW_VOL_BULL';
    score = 65;
    description = 'Steady bullish trend with low volatility — accumulation phase';
    regimeConfidence = 60;
  } else if (volatilityLevel === 'LOW' && trendDirection === 'BEARISH') {
    regime = 'LOW_VOL_BEAR';
    score = 35;
    description = 'Slow grind lower with low volatility — persistent selling';
    regimeConfidence = 60;
  } else if (ta.adx < 20 && ta.bollinger.width < 4) {
    regime = 'RANGING';
    score = 50;
    description = 'Price consolidating in a range — no clear direction';
    regimeConfidence = 55;
  } else if (ta.adx > 30 && ta.bollinger.width > 6) {
    regime = 'BREAKOUT';
    score = 75;
    description = 'Potential breakout — expanding volatility with strong trend';
    regimeConfidence = 65;
  } else {
    regime = 'RANGING';
    score = 50;
    description = 'Mixed signals — market undecided';
    regimeConfidence = 40;
  }

  // Apply session modifier
  if (session) {
    if (session === 'OPENING' && (regime === 'HIGH_VOL_BULL' || regime === 'HIGH_VOL_BEAR')) {
      regimeConfidence = Math.min(95, regimeConfidence - 15);
      description += ' (session: opening volatile, confirm with first 30-min close)';
    }
    if (session === 'CLOSING') {
      regimeConfidence = Math.min(95, regimeConfidence + 10);
      description += ' (session: closing — institutional positioning)';
    }
  }

  return {
    regime,
    volatilityLevel,
    trendDirection,
    trendStrength: ta.adx || 0,
    score,
    description,
    regimeConfidence,
  };
}

export function getRegimeWeight(regime: RegimeType): number {
  const weights: Record<RegimeType, number> = {
    HIGH_VOL_BULL: 1.3,
    LOW_VOL_BULL: 1.1,
    RANGING: 0.8,
    BREAKOUT: 1.4,
    PANIC: 0.5,
    HIGH_VOL_BEAR: 0.7,
    LOW_VOL_BEAR: 0.9,
  };
  return weights[regime] || 1.0;
}

export function getRegimeRecommendation(regime: RegimeType): string {
  const recs: Record<RegimeType, string> = {
    HIGH_VOL_BULL: 'Accumulate on dips, use trailing SL',
    LOW_VOL_BULL: 'Hold existing, add on confirmed breakouts',
    RANGING: 'Sell OTM strangles, avoid directional bets',
    BREAKOUT: 'Pyramid on confirmation with tight SL',
    PANIC: 'Wait for volume exhaustion before re-entry',
    HIGH_VOL_BEAR: 'Reduce longs, raise cash allocation',
    LOW_VOL_BEAR: 'Hedge with puts, avoid bottom-fishing',
  };
  return recs[regime] || 'No recommendation';
}
