type SSEController = ReadableStreamDefaultController<Uint8Array>;
type ClientEntry = { controller: SSEController; baseUrl: string };

const clients = new Map<string, ClientEntry>();
const encoder = new TextEncoder();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastQuotes: string | null = null;

let activeBaseUrl = '';

function broadcast(payload: string): void {
  const encoded = encoder.encode(payload);
  for (const [id, entry] of clients) {
    try {
      entry.controller.enqueue(encoded);
    } catch {
      entry.controller.close();
      clients.delete(id);
    }
  }
  if (clients.size === 0 && pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function pollQuotes(): Promise<void> {
  if (!activeBaseUrl) return;
  try {
    const res = await fetch(`${activeBaseUrl}/api/quotes`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    const payload = `event: quote\ndata: ${JSON.stringify(data)}\n\n`;
    lastQuotes = payload;
    broadcast(payload);
  } catch {
    if (lastQuotes) broadcast(lastQuotes);
    broadcast(': poll-error\n\n');
  }
}

export function addStreamClient(id: string, controller: SSEController, baseUrl: string): void {
  clients.set(id, { controller, baseUrl });
  activeBaseUrl = baseUrl;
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

export function writeSSE(controller: SSEController, message: string): void {
  try {
    controller.enqueue(encoder.encode(message));
  } catch {
    /* stream closed */
  }
}
