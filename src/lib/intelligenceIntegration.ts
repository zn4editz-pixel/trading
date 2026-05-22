// === Central integration point for all intelligence layers ===
// Coordinates: similarity engine, uncertainty, concept drift, strategy evolution, paper trading

import { getSimilarityAdjustedConfidence, type SimilarityResult } from './historicalSimilarityEngine';
import { assessUncertainty, shouldSuppressPrediction, detectAnomalies, type UncertaintyAssessment } from './uncertaintyEngine';
import { assessDrift, getDriftAdjustedConfidence, type DriftSignal } from './conceptDriftDetector';
import { computeCompositeConfidence, type StrategyWeight } from './adaptiveStrategyEngine';
import { computePaperTradingStats, type PaperTradingStats, type PaperTrade } from './paperTradingValidator';
import type { TAIndicators } from './technicalAnalysis';
import type { FullMarketIntelligence } from './advancedMarketIntelligence';
import { getResolvedPredictions } from './predictionStore';

// === Composite intelligence result for a single prediction ===
export interface CompositeIntelligence {
  ticker: string;
  baseConfidence: number;
  finalConfidence: number;
  adjustments: {
    layer: string;
    delta: number;
    details: string;
  }[];
  uncertainty: UncertaintyAssessment;
  drift: DriftSignal;
  strategyWeight: StrategyWeight;
  similarityResult: SimilarityResult;
  suppressionActive: boolean;
  suppressionReason: string;
  paperTradingStats: PaperTradingStats | null;
  recommendation: string;
}

// === Assess full intelligence for a ticker ===
export function assessFullIntelligence(
  ticker: string,
  baseConfidence: number,
  ta: TAIndicators | null,
  regime: string,
  volatilityRegime: string,
  sessionLabel: string,
  dayOfWeek: number,
  marketIntelligence: FullMarketIntelligence | null,
  sentimentScore?: number,
): CompositeIntelligence {
  const adjustments: CompositeIntelligence['adjustments'] = [];

  // 1. Similarity engine
  let conf = baseConfidence;
  const simResult = ta
    ? getSimilarityAdjustedConfidence(
        baseConfidence,
        ta.rsi, ta.macd.histogram, ta.adx,
        ta.bollinger.width, ta.atr,
        marketIntelligence?.supportResistance.nearestResistance || ta.rsi * 100 || 100,
        1, sentimentScore || 0,
        regime, sessionLabel, dayOfWeek,
        ticker,
      )
    : { adjustedConfidence: baseConfidence, similarityResult: { matches: [], overallWinRate: 0, avgAccuracy: 0, avgDeviation: 0, avgReturn: 0, matchCount: 0, confidence: 0 }, similarityBoost: 0, suppressionActive: false };

  if (simResult.similarityBoost !== 0) {
    conf = simResult.adjustedConfidence;
    adjustments.push({
      layer: 'Historical Similarity',
      delta: simResult.similarityBoost,
      details: `Similarity boost: ${simResult.similarityBoost > 0 ? '+' : ''}${simResult.similarityBoost}% (${simResult.similarityResult.matchCount} matches, ${simResult.similarityResult.overallWinRate}% win rate)`,
    });
  }

  // 2. Uncertainty engine
  const uncertainty = assessUncertainty(ta, marketIntelligence, ticker);
  const uncertaintyCheck = shouldSuppressPrediction(uncertainty, conf);
  if (uncertaintyCheck.suppress) {
    conf = uncertaintyCheck.adjustedConfidence;
    adjustments.push({
      layer: 'Uncertainty',
      delta: -(uncertainty.confidenceSuppression),
      details: `Uncertainty ${uncertainty.overallUncertainty}% — ${uncertainty.primaryRisk}. ${uncertaintyCheck.reason}`,
    });
  }

  // 3. Concept drift
  const drift = assessDrift(ticker);
  const driftAdj = getDriftAdjustedConfidence(conf, ticker);
  if (driftAdj.suppressionPct > 0) {
    conf = driftAdj.adjustedConfidence;
    adjustments.push({
      layer: 'Concept Drift',
      delta: -(drift.driftScore),
      details: `Drift score: ${drift.driftScore} (${drift.severity}). ${drift.recommendation}`,
    });
  }

  // 4. Adaptive strategy weighting
  const composite = computeCompositeConfidence(ticker, conf, regime, volatilityRegime, uncertainty, drift);
  conf = composite.finalConfidence;
  for (const adj of composite.adjustments) {
    adjustments.push({
      layer: adj.layer,
      delta: adj.delta,
      details: `${adj.layer}: ${adj.delta > 0 ? '+' : ''}${adj.delta}%`,
    });
  }

  // 5. Anomaly check
  let anomalyNote = '';
  if (ta) {
    const anomaly = detectAnomalies(ta, marketIntelligence);
    if (anomaly.hasAnomaly) {
      adjustments.push({
        layer: 'Anomaly Detection',
        delta: 0,
        details: `Anomalies: ${anomaly.anomalies.join('; ')}`,
      });
      anomalyNote = anomaly.anomalies[0];
    }
  }

  // 6. Paper trading stats
  const paperStats = computePaperTradingStats();

  // Recommendation
  const recommendation = uncertainty.isHighUncertainty
    ? `HIGH UNCERTAINTY — suppress prediction. ${anomalyNote || uncertainty.primaryRisk}. Confidence reduced from ${baseConfidence}% → ${conf}%`
    : drift.hasDrift
      ? `DRIFT DETECTED — ${drift.recommendation} Final confidence: ${conf}%`
      : `Normal conditions. ${paperStats.totalTrades > 0 ? `Paper trading: ${paperStats.winRate}% win rate (${paperStats.totalTrades} trades, Sharpe ${paperStats.sharpeRatio}).` : ''} Confidence: ${baseConfidence}% → ${conf}%`;

  return {
    ticker,
    baseConfidence,
    finalConfidence: conf,
    adjustments,
    uncertainty,
    drift,
    strategyWeight: composite.strategyWeight,
    similarityResult: simResult.similarityResult,
    suppressionActive: uncertaintyCheck.suppress,
    suppressionReason: uncertaintyCheck.reason,
    paperTradingStats: paperStats.totalTrades > 0 ? paperStats : null,
    recommendation,
  };
}

// === Get intelligence summary for dashboard ===
export function getIntelligenceDashboardSummary(): {
  totalPredictionsEver: number;
  currentDrift: DriftSignal;
  paperTradingStats: PaperTradingStats;
  activeAnomalies: number;
} {
  const resolved = getResolvedPredictions();
  const drift = assessDrift();
  const paperStats = computePaperTradingStats();

  // Count recent anomalies
  let anomalies = 0;
  try {
    const engineRaw = localStorage.getItem('opencode_engine_state');
    if (engineRaw) {
      const engine = JSON.parse(engineRaw);
      if (engine.macroShockActive) anomalies++;
    }
  } catch { /* ignore */ }

  return {
    totalPredictionsEver: resolved.length,
    currentDrift: drift,
    paperTradingStats: paperStats,
    activeAnomalies: anomalies,
  };
}

// === Validate if prediction should be made ===
export function shouldMakePrediction(
  baseConfidence: number,
  intelligence: CompositeIntelligence,
): { allowed: boolean; confidence: number; reason: string } {
  if (intelligence.uncertainty.isHighUncertainty && baseConfidence < 60) {
    return { allowed: false, confidence: 0, reason: `Blocked by uncertainty (${intelligence.uncertainty.overallUncertainty}%). ${intelligence.uncertainty.primaryRisk}.` };
  }
  if (intelligence.drift.severity === 'CRITICAL') {
    return { allowed: false, confidence: 0, reason: `Blocked by critical concept drift. Re-calibration needed.` };
  }
  if (intelligence.suppressionActive && intelligence.finalConfidence < 20) {
    return { allowed: false, confidence: intelligence.finalConfidence, reason: `Confidence suppressed below threshold. ${intelligence.suppressionReason}` };
  }
  if (intelligence.finalConfidence < 15) {
    return { allowed: false, confidence: intelligence.finalConfidence, reason: `Confidence too low (${intelligence.finalConfidence}%) for reliable prediction.` };
  }
  return { allowed: true, confidence: intelligence.finalConfidence, reason: 'Prediction allowed through all intelligence checks.' };
}
