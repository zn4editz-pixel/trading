import { fetchQuotesFromYahoo } from '@/lib/quoteFetcher';

type SSEController = ReadableStreamDefaultController<Uint8Array>;
type ClientEntry = { controller: SSEController };

const clients = new Map<string, ClientEntry>();
const encoder = new TextEncoder();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastQuotes: string | null = null;

async function pollQuotes(): Promise<void> {
  try {
    const data = await fetchQuotesFromYahoo();
    const payload = `event: quote\ndata: ${JSON.stringify(data)}\n\n`;
    lastQuotes = payload;
    broadcast(payload);
  } catch {
    if (lastQuotes) broadcast(lastQuotes);
  }
}

function broadcast(payload: string): void {
  const encoded = encoder.encode(payload);
  for (const [id, entry] of clients) {
    try {
      entry.controller.enqueue(encoded);
    } catch {
      clients.delete(id);
    }
  }
  if (clients.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function addStreamClient(id: string, controller: SSEController): void {
  clients.set(id, { controller });
  if (clients.size === 1) {
    pollTimer = setInterval(pollQuotes, 3000);
    pollQuotes();
  }
}

export function removeStreamClient(id: string): void {
  clients.delete(id);
  if (clients.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
    lastQuotes = null;
  }
}
