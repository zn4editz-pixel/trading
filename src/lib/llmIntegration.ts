// LLM Integration Layer
// Uses OpenAI-compatible API for news analysis, prediction explanations, and market context.
// Gracefully degrades when no API key is configured — system works fully without it.

export interface LLMNewsAnalysis {
  headline: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  sentimentScore: number;
  affectedTickers: string[];
  impactLevel: 'HIGH' | 'MODERATE' | 'LOW';
  reasoning: string;
  keyEntities: string[];
  urgency: number;
}

export interface LLMExplanation {
  summary: string;
  keyFactors: string[];
  risks: string[];
  confidenceAssessment: string;
  marketContext: string;
  alternativeScenario: string;
}

const CACHE_TTL = 300000;
const analysisCache = new Map<string, { result: LLMNewsAnalysis; cachedAt: number }>();
const explanationCache = new Map<string, { result: LLMExplanation; cachedAt: number }>();

function stripMarkdownCodeBlock(s: string): string {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  return m ? m[1].trim() : s;
}

export function getApiConfig(): { key: string; url: string; model: string } | null {
  const key = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || '';
  const url = process.env.LLM_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
  const model = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
  if (!key) return null;
  return { key, url, model };
}

async function callLLM(systemPrompt: string, userPrompt: string, maxTokens = 300): Promise<{ content: string | null; error: string | null }> {
  const config = getApiConfig();
  if (!config) return { content: null, error: 'No API key configured' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.key}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: maxTokens,
        temperature: 0.3,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const errMsg = `API ${res.status}: ${errText.slice(0, 300)}`;
      console.warn(`[LLM] ${errMsg}`);
      return { content: null, error: errMsg };
    }
    const data = await res.json();
    let content = data.choices?.[0]?.message?.content?.trim() || null;
    if (content) {
      content = stripMarkdownCodeBlock(content);
    }
    return { content, error: content ? null : 'Empty response' };
  } catch (e) {
    const errMsg = `Fetch error: ${e}`;
    console.warn(`[LLM] ${errMsg}`);
    return { content: null, error: errMsg };
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeNewsWithLLM(
  headline: string,
  source: string,
  tickers: string[],
  marketFocus: 'INDIAN' | 'INTERNATIONAL' | 'BOTH' = 'BOTH',
): Promise<LLMNewsAnalysis | null> {
  const cacheKey = `${marketFocus}|${source}|${headline.slice(0, 60)}`;
  const cached = analysisCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL) return cached.result;

  const indiaFirst = marketFocus === 'INDIAN'
    ? `PRIMARY focus: Indian markets (NSE Nifty 50, Bank Nifty, NSE stocks). Cover RBI/SEBI/MPC, rupee (INR), FII/FPI flows, Union Budget, Nifty/Sensex moves, sector impact on banking (HDFCBANK, ICICIBANK, SBIN), IT (TCS, INFY), energy (RELIANCE, ONGC), and ADR spillover only if relevant.`
    : marketFocus === 'INTERNATIONAL'
      ? 'PRIMARY focus: US/global equities; mention India only if directly affected.'
      : 'Analyze BOTH Indian (NSE: Nifty, Bank Nifty, large caps) and US equities with equal rigor.';

  const systemPrompt = `You are a senior macro trading desk analyst for a dual-market quant platform (India NSE + US).
${indiaFirst}
Sources include RBI (@RBI), SEBI, Moneycontrol, Economic Times, Reuters, Fed, and geopolitical wires.
Return ONLY valid JSON:
{
  "sentiment": "BULLISH" | "BEARISH" | "NEUTRAL",
  "sentimentScore": 0-100,
  "affectedTickers": ["RELIANCE","HDFCBANK","NIFTY","AAPL","etc"],
  "impactLevel": "HIGH" | "MODERATE" | "LOW",
  "reasoning": "2-3 sentences: what happened, NSE/US impact, trading implication for Indian session",
  "keyEntities": ["entities"],
  "urgency": 0-100
}
Use urgency 80+ for: wars, sanctions, Fed/RBI surprises, Nifty/Sensex crash, circuit breaker, FII outflow, rupee crisis, SEBI action, pandemic, defaults.`;

  const userPrompt = `Market focus: ${marketFocus}\nNews source: ${source}\nHeadline: ${headline}\nKnown related tickers: ${tickers.join(', ') || 'none'}`;

  const { content, error } = await callLLM(systemPrompt, userPrompt, 250);
  if (!content) {
    if (error) console.warn(`[LLM] News analysis failed: ${error}`);
    return null;
  }

  try {
    const parsed = JSON.parse(content) as LLMNewsAnalysis;
    const validSentiments = ['BULLISH', 'BEARISH', 'NEUTRAL'];
    const result: LLMNewsAnalysis = {
      headline,
      sentiment: validSentiments.includes(parsed.sentiment) ? parsed.sentiment : 'NEUTRAL',
      sentimentScore: Math.min(100, Math.max(0, parsed.sentimentScore || 50)),
      affectedTickers: Array.isArray(parsed.affectedTickers) ? parsed.affectedTickers : [],
      impactLevel: ['HIGH', 'MODERATE', 'LOW'].includes(parsed.impactLevel) ? parsed.impactLevel : 'MODERATE',
      reasoning: parsed.reasoning || '',
      keyEntities: Array.isArray(parsed.keyEntities) ? parsed.keyEntities : [],
      urgency: Math.min(100, Math.max(0, parsed.urgency || 50)),
    };
    analysisCache.set(cacheKey, { result, cachedAt: Date.now() });
    if (analysisCache.size > 200) {
      const first = analysisCache.keys().next().value;
      if (first) analysisCache.delete(first);
    }
    return result;
  } catch {
    return null;
  }
}

export async function generateLLMExplanation(
  ticker: string,
  direction: string,
  confidence: number,
  rsi: number,
  macdHistogram: number,
  adx: number,
  regime: string,
  volatilityRegime: string,
  recentNews: string[],
): Promise<LLMExplanation | null> {
  const cacheKey = `${ticker}|${direction}|${Math.round(confidence / 5)}|${Math.round(rsi / 10)}`;
  const cached = explanationCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL) return cached.result;

  const systemPrompt = `You are a trading AI that explains its predictions. Return ONLY valid JSON:
{
  "summary": "1-2 sentence prediction summary",
  "keyFactors": ["factor1", "factor2", "factor3"],
  "risks": ["risk1", "risk2"],
  "confidenceAssessment": "brief confidence explanation",
  "marketContext": "current market context observation",
  "alternativeScenario": "what could invalidate this prediction"
}`;

  const newsContext = recentNews.length > 0 ? `\nRecent news: ${recentNews.join(' | ')}` : '';
  const userPrompt = `Ticker: ${ticker}
Direction: ${direction}
Confidence: ${confidence}%
Technical: RSI=${rsi}, MACD=${macdHistogram > 0 ? '+' : ''}${macdHistogram.toFixed(2)}, ADX=${adx}
Market: ${regime} regime, ${volatilityRegime} volatility${newsContext}`;

  const { content, error } = await callLLM(systemPrompt, userPrompt, 350);
  if (!content) {
    if (error) console.warn(`[LLM] Explanation failed: ${error}`);
    return null;
  }

  try {
    const parsed = JSON.parse(content) as LLMExplanation;
    const result: LLMExplanation = {
      summary: parsed.summary || `Prediction for ${ticker}: ${direction.toLowerCase()} with ${confidence}% confidence`,
      keyFactors: Array.isArray(parsed.keyFactors) ? parsed.keyFactors.slice(0, 5) : [],
      risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 3) : [],
      confidenceAssessment: parsed.confidenceAssessment || '',
      marketContext: parsed.marketContext || '',
      alternativeScenario: parsed.alternativeScenario || '',
    };
    explanationCache.set(cacheKey, { result, cachedAt: Date.now() });
    if (explanationCache.size > 100) {
      const first = explanationCache.keys().next().value;
      if (first) explanationCache.delete(first);
    }
    return result;
  } catch {
    return null;
  }
}

export function isLLMConfigured(): boolean {
  return getApiConfig() !== null;
}

export function getLLMCacheStats(): { analysisCached: number; explanationsCached: number } {
  return { analysisCached: analysisCache.size, explanationsCached: explanationCache.size };
}
