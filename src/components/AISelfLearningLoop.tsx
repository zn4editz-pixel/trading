'use client';
import { useEffect, useRef } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';
import { resolvePending, getPendingResolutions, type StoredPrediction } from '@/lib/predictionStore';
import { runAILearningOnResolved } from '@/lib/aiLearningIntegration';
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

          // Server-side Supabase persistence is handled by the background engine.
          // Client-side: AI learning from local resolved predictions only.
          await runAdaptiveLearning();
        } catch { /* fire-and-forget */ }
      };

      run().finally(() => { runningRef.current = false; });
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  return null;
}
