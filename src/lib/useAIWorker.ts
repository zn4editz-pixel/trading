'use client';

import { useEffect, useRef, useCallback } from 'react';
import type { OHLC, TAIndicators } from './technicalAnalysis';
import type { SmartMoneySignal } from './technicalAnalysis';

export interface WorkerResult {
  indicators: Record<string, TAIndicators>;
  smartMoney: Record<string, SmartMoneySignal>;
  errors: Record<string, string>;
}

export function useAIWorker(
  onResult: (result: WorkerResult) => void,
  onError?: (error: string) => void,
): (tickers: string[], histories: Record<string, OHLC[]>, prices: Record<string, { price: number; volume: number; prevClose: number }>, sessionHighs: Record<string, { high: number; low: number }>) => void {
  const workerRef = useRef<Worker | null>(null);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);

  useEffect(() => { onResultRef.current = onResult; }, [onResult]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL('../workers/aiEngine.worker.ts', import.meta.url),
        { type: 'module' },
      );

      worker.onmessage = (e: MessageEvent) => {
        if (e.data.type === 'INDICATORS_RESULT') {
          onResultRef.current(e.data);
        }
      };

      worker.onerror = (err) => {
        onErrorRef.current?.(err.message || 'Worker computation failed');
      };

      workerRef.current = worker;
    } catch {
      // Worker creation not supported — fallback to main thread computation
    }

    return () => {
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  const compute = useCallback(
    (
      tickers: string[],
      histories: Record<string, OHLC[]>,
      prices: Record<string, { price: number; volume: number; prevClose: number }>,
      sessionHighs: Record<string, { high: number; low: number }>,
    ) => {
      workerRef.current?.postMessage({
        type: 'COMPUTE_INDICATORS',
        tickers,
        histories,
        prices,
        sessionHighs,
      });
    },
    [],
  );

  return compute;
}
