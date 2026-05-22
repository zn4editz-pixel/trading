'use client';
import { useEffect, useRef } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';
import { resolvePending, getPendingResolutions, getAllPredictions, type StoredPrediction } from '@/lib/predictionStore';
import { runAILearningOnResolved } from '@/lib/aiLearningIntegration';
import { isSupabaseActive } from '@/lib/dataSync';
import { getSupabase } from '@/lib/supabase';
import { runAdaptiveLearning } from '@/lib/ai/knowledgeBase';

export default function AISelfLearningLoop() {
  const { stocks } = useMarketData();
  const stocksRef = useRef(stocks);
  useEffect(() => { stocksRef.current = stocks; }, [stocks]);
  const lastRunRef = useRef(0);
  const runningRef = useRef(false);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (now - lastRunRef.current < 60000 || runningRef.current) return;
      lastRunRef.current = now;
      runningRef.current = true;

      // Use a non-blocking chain to avoid overlapping runs
      const run = async () => {
        try {
          const currentStocks = stocksRef.current;
          const stockPrices: Record<string, { price: number }> = {};
          for (const [ticker, data] of Object.entries(currentStocks)) {
            if (data?.price && data.price > 0) stockPrices[ticker] = { price: data.price };
          }

          if (Object.keys(stockPrices).length === 0) return;

          const pending: StoredPrediction[] = getPendingResolutions();
          if (pending.length === 0) return;

          resolvePending(stockPrices);
          runAILearningOnResolved();

          if (isSupabaseActive()) {
            const all = getAllPredictions();
            const resolved = all.filter(p => p.resolved && p.actualPrice && p.result);
            if (resolved.length > 0) {
              const supabase = getSupabase();
              const { data: existing } = await supabase
                .from('resolved_predictions_archive')
                .select('prediction_id')
                .limit(5000) as unknown as { data: { prediction_id: string }[] | null };

              const existingIds = new Set(existing?.map(r => r.prediction_id) || []);
              const toInsert = resolved
                .filter(p => !existingIds.has(p.id))
                .map(p => ({
                  prediction_id: p.id, ticker: p.ticker, direction: p.direction, result: p.result || 'WRONG',
                  accuracy_percent: p.accuracyPercent, deviation_percent: p.deviationPercent,
                  confidence: p.confidence, regime: p.regime || '',
                  day_of_week: new Date(p.createdAt).getDay(), session_label: '',
                  rsi: p.taSnapshot?.rsi || 50, adx: p.taSnapshot?.adx || 20, macd_histogram: p.taSnapshot?.macd || 0,
                  pct_change: p.actualPrice && p.entryPrice > 0 ? ((p.actualPrice - p.entryPrice) / p.entryPrice) * 100 : 0,
                  entry_price: p.entryPrice, actual_price: p.actualPrice || 0,
                  created_at: p.createdAt, resolved_at: p.resolvedAt || Date.now(), archived_at: Date.now(),
                }));
              if (toInsert.length > 0) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                await supabase.from('resolved_predictions_archive').upsert(toInsert as any);
              }
            }
            await runAdaptiveLearning();
          }
        } catch { /* fire-and-forget */ }
      };

      run().finally(() => { runningRef.current = false; });
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  return null;
}
