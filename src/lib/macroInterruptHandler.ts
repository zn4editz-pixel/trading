// Macro Interrupt Handler — The "God Mode" AI Override
// Fires MACRO_SHOCK events that force global regime shifts, veto signals,
// and auto-generate safe-haven recommendations.

import type { GeopoliticalImpact } from './geoPoliticalMap';

export interface MacroShockEvent {
  detectedAt: number;
  source: string;
  headline: string;
  impacts: GeopoliticalImpact[];
  forcedRegime: 'PANIC' | 'HIGH_VOLATILITY';
  vetoedTickers: string[];
  safeHavenTickers: string[];
  bullishTickers: string[];
  active: boolean;
}

let currentShock: MacroShockEvent | null = null;
let shockStartTime = 0;
const SHOCK_DURATION_MS = 30 * 60 * 1000; // 30 minutes before auto-expiry
let subscribers: Array<(event: MacroShockEvent | null) => void> = [];

export function getCurrentShock(): MacroShockEvent | null {
  // Auto-expire after 30 minutes
  if (currentShock && Date.now() - shockStartTime > SHOCK_DURATION_MS) {
    clearMacroShock();
  }
  return currentShock;
}

export function isMacroShockActive(): boolean {
  return getCurrentShock()?.active ?? false;
}

export function getForcedRegime(): 'PANIC' | 'HIGH_VOLATILITY' | null {
  return getCurrentShock()?.forcedRegime ?? null;
}

export function subscribeToMacroShock(listener: (event: MacroShockEvent | null) => void): () => void {
  subscribers.push(listener);
  return () => {
    subscribers = subscribers.filter(l => l !== listener);
  };
}

export function fireMacroShock(
  source: string,
  headline: string,
  impacts: GeopoliticalImpact[],
  forcedRegime: 'PANIC' | 'HIGH_VOLATILITY',
): MacroShockEvent {
  const event: MacroShockEvent = {
    detectedAt: Date.now(),
    source,
    headline,
    impacts,
    forcedRegime,
    vetoedTickers: [...new Set(impacts.flatMap(i => i.affectedMarkets))],
    safeHavenTickers: [...new Set(impacts.flatMap(i => i.safeHavens))],
    bullishTickers: [...new Set(impacts.filter(i => i.action === 'BULLISH').flatMap(i => i.tickers))],
    active: true,
  };

  currentShock = event;
  shockStartTime = Date.now();

  for (const cb of subscribers) {
    try { cb(event); } catch { /* subscriber error */ }
  }

  return event;
}

export function clearMacroShock(): void {
  if (currentShock) {
    currentShock = { ...currentShock, active: false };
    for (const cb of subscribers) {
      try { cb(null); } catch { /* subscriber error */ }
    }
  }
  currentShock = null;
}

// React hook helper — called from components to get reactive state
import { useState, useEffect } from 'react';

export function useMacroShock(): MacroShockEvent | null {
  const [shock, setShock] = useState<MacroShockEvent | null>(getCurrentShock);

  useEffect(() => {
    const unsub = subscribeToMacroShock(setShock);
    // Re-check on mount and every 30s for auto-expiry
    const timer = setInterval(() => {
      setShock(getCurrentShock());
    }, 30000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  return shock;
}
