'use client';
import { useEffect } from 'react';
import { setupGlobalErrorHandling } from '@/lib/errorTracker';
import { initializeDatabase } from '@/lib/dataSync';

export default function AppInit({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const cleanup = setupGlobalErrorHandling();
    initializeDatabase().catch(() => {});
    return () => cleanup();
  }, []);

  return <>{children}</>;
}
