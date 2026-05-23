// SSE Manager — broadcasts engine's cached quote payload to connected clients.
// Does NOT poll Yahoo Finance directly. Eliminates duplicate 1s fetch.
// Relies entirely on backgroundEngine.ts which stores payload via markQuote().
// Single source of truth: one SSE endpoint, one broadcast loop, zero external fetches.

import { getEngineState, markSSEClients } from './engineState';

type SSEController = ReadableStreamDefaultController<Uint8Array>;
const clients = new Map<string, SSEController>();
const encoder = new TextEncoder();
let broadcastTimer: ReturnType<typeof setInterval> | null = null;

function broadcast(): void {
  const engine = getEngineState();
  const payload = engine.quotesPayload;
  if (!payload) return;
  const msg = `event: quote\ndata: ${payload}\n\n`;
  const encoded = encoder.encode(msg);
  const deadIds: string[] = [];
  for (const [id, controller] of clients) {
    try { controller.enqueue(encoded); }
    catch { deadIds.push(id); }
  }
  for (const id of deadIds) clients.delete(id);
  if (clients.size === 0 && broadcastTimer) {
    clearInterval(broadcastTimer);
    broadcastTimer = null;
  }
}

export function addStreamClient(id: string, controller: SSEController): void {
  clients.set(id, controller);
  markSSEClients(clients.size);
  if (clients.size === 1) {
    const intervalMs = process.env.RENDER === 'true' ? 1000 : 500;
    broadcastTimer = setInterval(broadcast, intervalMs);
    broadcast();
  }
}

export function removeStreamClient(id: string): void {
  clients.delete(id);
  markSSEClients(clients.size);
  if (clients.size === 0 && broadcastTimer) {
    clearInterval(broadcastTimer);
    broadcastTimer = null;
  }
}
