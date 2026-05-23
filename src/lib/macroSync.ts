'use client';

import { isEliteSource } from './eliteSources';
import { matchGeopoliticalEvent, getMacroShockSeverity } from './geoPoliticalMap';
import { fireMacroShock, clearMacroShock, getCurrentShock } from './macroInterruptHandler';
import type { EngineMacroShock } from './engineState';

export interface ServerMacroPayload {
  active: boolean;
  detail?: EngineMacroShock | null;
  info?: string | null;
}

/** Apply server-detected macro shock so client AI algorithms align with backend. */
export function applyServerMacroShock(payload: ServerMacroPayload): void {
  if (!payload.active || !payload.detail?.headline) {
    if (getCurrentShock()?.active) clearMacroShock();
    return;
  }

  const d = payload.detail;
  const impacts = matchGeopoliticalEvent(d.headline);
  const regime = d.forcedRegime || (impacts.length > 0 ? getMacroShockSeverity(impacts) : 'HIGH_VOLATILITY');
  const tier1Source = /^@/.test(d.source) || isEliteSource(d.source);

  if (impacts.length > 0 && tier1Source) {
    fireMacroShock(d.source, d.headline, impacts, regime);
    return;
  }

  if (d.impactIds?.includes('llm-emergency') && tier1Source) {
    fireMacroShock(d.source, d.headline, impacts, regime);
  }
}
