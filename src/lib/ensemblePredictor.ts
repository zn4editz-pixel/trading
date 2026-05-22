import { type OHLC, type TAIndicators } from './technicalAnalysis';
import { predictWithModel, type MLModel } from './mlEngine';
import { getSimilarityAdjustedConfidence } from './historicalSimilarityEngine';

export interface ModelVote {
  modelName: string;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  confidence: number;
  weight: number;
  accuracy: number;
  samples: number;
}

export interface EnsembleResult {
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  confidence: number;
  votes: ModelVote[];
  agreementLevel: number;
  weightedConfidence: number;
  consensusStrength: 'STRONG' | 'MODERATE' | 'WEAK' | 'CONFLICTING';
  isReliable: boolean;
}

export interface EnsembleModel {
  name: string;
  weight: number;
  recentAccuracy: number;
  totalPredictions: number;
}

const modelRegistry: EnsembleModel[] = [
  { name: 'ML_Quant', weight: 1.0, recentAccuracy: 0, totalPredictions: 0 },
  { name: 'HistoricalSimilarity', weight: 0.8, recentAccuracy: 0, totalPredictions: 0 },
  { name: 'TechnicalTrend', weight: 0.6, recentAccuracy: 0, totalPredictions: 0 },
];

function computeTrendVote(ta: TAIndicators | null): { direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL'; confidence: number } {
  if (!ta) return { direction: 'NEUTRAL', confidence: 0 };

  let bullishScore = 0;
  let bearishScore = 0;
  let totalFactors = 0;

  if (ta.rsi < 30) { bullishScore += 8; bearishScore += 1; }
  else if (ta.rsi > 70) { bullishScore += 1; bearishScore += 8; }
  else if (ta.rsi > 40 && ta.rsi < 60) { bullishScore += 4; bearishScore += 4; }
  else if (ta.rsi < 40) { bullishScore += 6; bearishScore += 3; }
  else { bullishScore += 3; bearishScore += 6; }
  totalFactors += 8;

  if (ta.macd.histogram > 0) { bullishScore += 7; bearishScore += 2; }
  else { bullishScore += 2; bearishScore += 7; }
  totalFactors += 7;

  if (ta.adx > 25) {
    const ema20 = ta.ema[20] || 0;
    const ema50 = ta.ema[50] || 0;
    if (ema20 > ema50) { bullishScore += 6; bearishScore += 2; }
    else { bullishScore += 2; bearishScore += 6; }
  } else {
    bullishScore += 3; bearishScore += 3;
  }
  totalFactors += 6;

  if (ta.supertrend.direction === 'up') { bullishScore += 5; bearishScore += 2; }
  else { bullishScore += 2; bearishScore += 5; }
  totalFactors += 5;

  const total = totalFactors * 10;
  const bullPct = (bullishScore / total) * 100;
  const bearPct = (bearishScore / total) * 100;
  const confidence = Math.round(Math.max(bullPct, bearPct));

  if (confidence < 55) return { direction: 'NEUTRAL', confidence };

  return {
    direction: bullPct > bearPct ? 'BULLISH' : 'BEARISH',
    confidence: Math.min(95, confidence),
  };
}

export function predictEnsemble(
  ticker: string,
  history: OHLC[],
  mlModel: MLModel | null,
  ta: TAIndicators | null,
  regime: string,
  sessionLabel: string,
  dayOfWeek: number,
  sentimentScore?: number,
): EnsembleResult {
  const votes: ModelVote[] = [];

  // Model 1: ML Quant
  if (mlModel && ta) {
    try {
      const prediction = predictWithModel(mlModel, history);
      if (prediction) {
        const mlAccuracy = modelRegistry.find(m => m.name === 'ML_Quant')?.recentAccuracy || 50;
        votes.push({
          modelName: 'ML_Quant',
          direction: prediction.direction,
          confidence: prediction.confidence,
          weight: modelRegistry[0].weight,
          accuracy: mlAccuracy,
          samples: prediction.modelSamples || 0,
        });
      }
    } catch { /* skip */ }
  }

  // Model 2: Historical Similarity
  if (ta) {
    try {
      const simResult = getSimilarityAdjustedConfidence(
        50, ta.rsi, ta.macd.histogram, ta.adx,
        ta.bollinger.width, ta.atr,
        ta.rsi * 100 || 100, 1, sentimentScore || 0,
        regime, sessionLabel, dayOfWeek, ticker,
      );
      const simAccuracy = modelRegistry.find(m => m.name === 'HistoricalSimilarity')?.recentAccuracy || 50;
      const simConfidence = simResult.adjustedConfidence;
      if (simConfidence > 30 && simResult.similarityResult.matchCount > 0) {
        votes.push({
          modelName: 'HistoricalSimilarity',
          direction: simConfidence >= 50 ? 'BULLISH' : 'BEARISH',
          confidence: simConfidence,
          weight: modelRegistry[1].weight,
          accuracy: simAccuracy,
          samples: simResult.similarityResult.matchCount,
        });
      }
    } catch { /* skip */ }
  }

  // Model 3: Technical Trend
  if (ta) {
    try {
      const trendVote = computeTrendVote(ta);
      if (trendVote.direction !== 'NEUTRAL') {
        const trendAccuracy = modelRegistry.find(m => m.name === 'TechnicalTrend')?.recentAccuracy || 50;
        votes.push({
          modelName: 'TechnicalTrend',
          direction: trendVote.direction,
          confidence: trendVote.confidence,
          weight: modelRegistry[2].weight,
          accuracy: trendAccuracy,
          samples: 0,
        });
      }
    } catch { /* skip */ }
  }

  if (votes.length === 0) {
    return {
      direction: 'NEUTRAL',
      confidence: 0,
      votes: [],
      agreementLevel: 0,
      weightedConfidence: 0,
      consensusStrength: 'WEAK',
      isReliable: false,
    };
  }

  const totalWeight = votes.reduce((s, v) => s + v.weight * (v.accuracy / 100), 0);
  let weightedBullish = 0;
  let weightedBearish = 0;
  let totalConfidence = 0;

  for (const vote of votes) {
    const effectiveWeight = vote.weight * (vote.accuracy / 100);
    const weightedConf = vote.confidence * effectiveWeight;
    if (vote.direction === 'BULLISH') weightedBullish += weightedConf;
    else if (vote.direction === 'BEARISH') weightedBearish += weightedConf;
    totalConfidence += weightedConf;
  }

  const bullPct = totalWeight > 0 ? (weightedBullish / totalWeight) : 0;
  const bearPct = totalWeight > 0 ? (weightedBearish / totalWeight) : 0;
  const direction = bullPct > bearPct ? 'BULLISH' : bearPct > bullPct ? 'BEARISH' : 'NEUTRAL';
  const weightedConfidence = Math.min(98, Math.round(Math.max(bullPct, bearPct)));

  const maxPossible = votes.length * 100;
  const agreementLevel = maxPossible > 0 ? Math.round((totalConfidence / (totalWeight > 0 ? totalWeight : 1)) * 100) : 0;

  const allBullish = votes.every(v => v.direction === 'BULLISH');
  const allBearish = votes.every(v => v.direction === 'BEARISH');
  const hasConflict = votes.some(v => v.direction === 'BULLISH') && votes.some(v => v.direction === 'BEARISH');

  let consensusStrength: 'STRONG' | 'MODERATE' | 'WEAK' | 'CONFLICTING';
  if ((allBullish || allBearish) && votes.length >= 2 && agreementLevel > 70) consensusStrength = 'STRONG';
  else if (hasConflict) consensusStrength = 'CONFLICTING';
  else if (agreementLevel > 60) consensusStrength = 'MODERATE';
  else consensusStrength = 'WEAK';

  const isReliable = consensusStrength !== 'CONFLICTING' && weightedConfidence > 40 && votes.length >= 2;

  return {
    direction,
    confidence: weightedConfidence,
    votes,
    agreementLevel,
    weightedConfidence,
    consensusStrength,
    isReliable,
  };
}

export function updateEnsembleModelAccuracy(modelName: string, wasCorrect: boolean): void {
  const model = modelRegistry.find(m => m.name === modelName);
  if (!model) return;
  model.totalPredictions++;
  const window = Math.min(model.totalPredictions, 50);
  model.recentAccuracy = ((model.recentAccuracy * (window - 1)) + (wasCorrect ? 100 : 0)) / window;
}

export function getEnsembleModelWeights(): EnsembleModel[] {
  return [...modelRegistry];
}

export function getEnsembleConsensusDescription(result: EnsembleResult): string {
  if (result.votes.length === 0) return 'No models able to produce prediction';
  const modelNames = result.votes.map(v => `${v.modelName} (${v.direction}, ${v.confidence}%)`).join(', ');
  return `${result.votes.length} model(s): ${modelNames}. Consensus: ${result.consensusStrength}. Final: ${result.direction} @ ${result.confidence}%`;
}
