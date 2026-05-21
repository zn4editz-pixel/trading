'use client';
import { useEffect, useRef } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';
import { resolvePending, getPendingResolutions, type StoredPrediction } from '@/lib/predictionStore';
import { runAILearningOnResolved } from '@/lib/aiLearningIntegration';

export default function AISelfLearningLoop() {
  const { stocks } = useMarketData();
  const lastRunRef = useRef(0);

  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      if (now - lastRunRef.current < 60000) return;
      lastRunRef.current = now;

      const stockPrices: Record<string, { price: number }> = {};
      for (const [ticker, data] of Object.entries(stocks)) {
        if (data?.price && data.price > 0) stockPrices[ticker] = { price: data.price };
      }

      if (Object.keys(stockPrices).length === 0) return;

      const pending: StoredPrediction[] = getPendingResolutions();
      if (pending.length === 0) return;

      resolvePending(stockPrices);
      runAILearningOnResolved();
    }, 30000);

    return () => clearInterval(interval);
  }, [stocks]);

  return null;
}
