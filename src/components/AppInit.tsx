'use client';
import { useEffect } from 'react';
import { setupGlobalErrorHandling } from '@/lib/errorTracker';
import { initializeDatabase } from '@/lib/dataSync';
import { hydrateWeightsFromCloud } from '@/lib/ai/knowledgeBase';

export default function AppInit({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const cleanup = setupGlobalErrorHandling();
    initializeDatabase().catch(() => {});
    hydrateWeightsFromCloud();
    return () => cleanup();
  }, []);

  return <>{children}</>;
}
