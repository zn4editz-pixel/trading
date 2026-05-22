export interface EngineHealth {
  running: boolean;
  lastQuote: number;
  lastMLCycle: number;
  modelsTrained: number;
  predictionsStored: number;
  historyEntries: number;
}

const state: EngineHealth = {
  running: false, lastQuote: 0, lastMLCycle: 0,
  modelsTrained: 0, predictionsStored: 0, historyEntries: 0,
};

export function getEngineState(): EngineHealth { return state; }

export function markEngineRunning() { state.running = true; }
export function markQuote() { state.lastQuote = Date.now(); }
export function markMLCycle(trained: number, stored: number) {
  state.lastMLCycle = Date.now();
  state.modelsTrained = trained;
  state.predictionsStored = stored;
}
export function markHistoryCount(n: number) { state.historyEntries = n; }
