import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'LLM not configured. Set OPENAI_API_KEY or LLM_API_KEY.' }, { status: 501 });
  }

  let body: { action: string; headline?: string; source?: string; tickers?: string[]; ticker?: string; direction?: string; confidence?: number; rsi?: number; macdHistogram?: number; adx?: number; regime?: string; volatilityRegime?: string; news?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { analyzeNewsWithLLM, generateLLMExplanation } = await import('@/lib/llmIntegration');

  try {
    if (body.action === 'test') {
      // Direct fetch test to see real error
      const { getApiConfig } = await import('@/lib/llmIntegration');
      const config = getApiConfig();
      if (!config) return NextResponse.json({ error: 'No LLM config available', envKeySet: !!apiKey }, { status: 502 });
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20000);
        const testRes = await fetch(config.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.key}` },
          body: JSON.stringify({ model: config.model, messages: [{ role: 'user', content: 'Say hello in one word' }], max_tokens: 10 }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        const testBody = await testRes.text();
        return NextResponse.json({ ok: testRes.ok, status: testRes.status, bodyPreview: testBody.slice(0, 300), url: config.url, model: config.model, keyPrefix: config.key.slice(0, 8) + '...' });
      } catch (e) {
        return NextResponse.json({ error: String(e), url: config.url, model: config.model, keyPrefix: config.key.slice(0, 8) + '...' }, { status: 502 });
      }
    }

    if (body.action === 'analyze-news' && body.headline) {
      const result = await analyzeNewsWithLLM(body.headline, body.source || '', body.tickers || []);
      if (!result) return NextResponse.json({ error: 'LLM analysis returned no result. Check server logs for details.' }, { status: 502 });
      return NextResponse.json(result);
    }

    if (body.action === 'raw-llm' && body.headline) {
      // Direct test reproducing analyzeNewsWithLLM exactly
      const { getApiConfig } = await import('@/lib/llmIntegration');
      const cfg = getApiConfig();
      if (!cfg) return NextResponse.json({ error: 'no config' }, { status: 502 });
      const systemPrompt = `You are a financial news analyst. Analyze the given news headline and return ONLY a valid JSON object with these fields:
{
  "sentiment": "BULLISH" | "BEARISH" | "NEUTRAL",
  "sentimentScore": 0-100,
  "affectedTickers": ["list", "of", "relevant", "tickers"],
  "impactLevel": "HIGH" | "MODERATE" | "LOW",
  "reasoning": "brief explanation of analysis",
  "keyEntities": ["company", "person", "market", "etc"],
  "urgency": 0-100
}`;
      const userPrompt = `News source: ${body.source || ''}\nHeadline: ${body.headline}\nKnown related tickers: ${(body.tickers || []).join(', ') || 'none'}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const raw = await fetch(cfg.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.key}` },
          body: JSON.stringify({ model: cfg.model, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }], max_tokens: 250, temperature: 0.3 }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        const text = await raw.text();
        return NextResponse.json({ ok: raw.ok, status: raw.status, body: text.slice(0, 500), url: cfg.url, model: cfg.model });
      } catch (e) {
        clearTimeout(timer);
        return NextResponse.json({ error: String(e), url: cfg.url, model: cfg.model }, { status: 502 });
      }
    }

    if (body.action === 'explain-prediction' && body.ticker) {
      const result = await generateLLMExplanation(
        body.ticker, body.direction || 'NEUTRAL', body.confidence || 50,
        body.rsi || 50, body.macdHistogram || 0, body.adx || 20,
        body.regime || 'UNKNOWN', body.volatilityRegime || 'MODERATE',
        body.news || [],
      );
      if (!result) return NextResponse.json({ error: 'LLM explanation returned no result. Check server logs.' }, { status: 502 });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Invalid action. Use "analyze-news" or "explain-prediction".' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export async function GET() {
  const configured = !!(process.env.OPENAI_API_KEY || process.env.LLM_API_KEY);
  return NextResponse.json({
    configured,
    provider: configured ? (process.env.LLM_API_URL ? 'custom' : 'groq-free') : 'none',
    model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
    url: process.env.LLM_API_URL || 'https://api.groq.com/v1',
  });
}
