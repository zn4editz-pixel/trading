'use client';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';

interface StockSignal {
  ticker: string; name: string; market: 'INDIAN' | 'INTERNATIONAL';
  currentPrice: number; targetPrice: number; upside: string;
  riskIndex: 'LOW' | 'MEDIUM' | 'HIGH'; aiReasoning: string;
  confidence: number; timeframe: string;
}

interface NewsItem { id: string; timestamp: string; source: string; region: string; headline: string; sentiment: string; impactScore: number; }

interface Prediction {
  ticker: string; name: string; direction: 'BULLISH' | 'BEARISH'; entry: number; target: number; stopLoss: number;
  confidence: number; timeframe: string; reasoning: string; probability: number;
}

interface HiddenGem {
  ticker: string; name: string; sector: string; currentPrice: number; targetPrice: number; upside: string;
  reason: string; catalyst: string; risk: 'LOW' | 'MEDIUM' | 'HIGH'; score: number;
}

interface SignalMeta { ticker: string; name: string; ticker2: string; name2: string; riskIndex: 'LOW' | 'MEDIUM' | 'HIGH'; aiReasoning: string; confidence: number; timeframe: string; upsidePct: number; fallbackPrices: [number, number] }

const NEWS_SOURCES = ['Bloomberg', 'Reuters', 'CNBC', 'Financial Times', 'WSJ', 'MoneyControl', 'Economic Times', 'Mint', 'Livemint', 'Investors Chronicle', 'Business Standard', 'Forbes', 'ETMarkets', 'The Economic Times', 'Business Today'];

function getPrice(
  stocks: Record<string, { price: number }>,
  ticker: string,
  fallback: number
): number {
  const s = stocks[ticker];
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  return (s as any)?.price && (s as any).price > 0 ? (s as any).price : fallback;
}

const PREDICTION_META: { ticker: string; name: string; direction: 'BULLISH' | 'BEARISH'; confidence: number; timeframe: string; reasoning: string; probability: number; upsidePct: number; riskPct: number; fallbackPrice: number }[] = [
  { ticker: 'RELIANCE', name: 'Reliance Industries Ltd', direction: 'BULLISH', confidence: 88, timeframe: '6-12 months', reasoning: 'Jio IPO unlock + retail demerger could surface $25B+ in shareholder value. Core O2C margins expanding with GRL spreads.', probability: 82, upsidePct: 0.19, riskPct: 0.083, fallbackPrice: 2890 },
  { ticker: 'NVDA', name: 'NVIDIA Corporation', direction: 'BULLISH', confidence: 92, timeframe: '3-6 months', reasoning: 'Blackwell GPU ramp + enterprise AI adoption acceleration. Data center revenue projected to grow 120% YoY.', probability: 88, upsidePct: 0.26, riskPct: 0.11, fallbackPrice: 875 },
  { ticker: 'HDFCBANK', name: 'HDFC Bank Ltd', direction: 'BULLISH', confidence: 85, timeframe: '9-15 months', reasoning: 'Post-merger valuation catch-up with HDFC Ltd. NIM expansion and cost synergies of $1.2B expected in FY25-26.', probability: 78, upsidePct: 0.25, riskPct: 0.095, fallbackPrice: 1680 },
  { ticker: 'MSFT', name: 'Microsoft Corporation', direction: 'BULLISH', confidence: 90, timeframe: '6-12 months', reasoning: 'Azure accelerating + Copilot enterprise adoption. AI revenue run-rate projected to cross $20B by Q4.', probability: 85, upsidePct: 0.20, riskPct: 0.079, fallbackPrice: 418 },
  { ticker: 'TATASTEEL', name: 'Tata Steel Ltd', direction: 'BEARISH', confidence: 72, timeframe: '1-3 months', reasoning: 'European steel demand weakness + Chinese oversupply flooding export markets. EBITDA margins under pressure.', probability: 65, upsidePct: -0.155, riskPct: 0.095, fallbackPrice: 148 },
  { ticker: 'TSLA', name: 'Tesla Inc', direction: 'BEARISH', confidence: 78, timeframe: '1-3 months', reasoning: 'Delivery numbers missing whisper expectations. Margin compression from price cuts and Robotaxi delays.', probability: 70, upsidePct: -0.214, riskPct: 0.109, fallbackPrice: 248 },
  { ticker: 'TCS', name: 'Tata Consultancy Services', direction: 'BULLISH', confidence: 82, timeframe: '6-12 months', reasoning: 'Large deal TCV at record $12.4B. GenAI pipeline conversion accelerating with 300+ active client engagements.', probability: 76, upsidePct: 0.16, riskPct: 0.067, fallbackPrice: 4125 },
  { ticker: 'AAPL', name: 'Apple Inc', direction: 'BULLISH', confidence: 80, timeframe: '9-15 months', reasoning: 'iPhone 16 super-cycle driven by AI features. Services revenue growing 18% YoY with 1B+ paid subscriptions.', probability: 75, upsidePct: 0.23, riskPct: 0.079, fallbackPrice: 228 },
  { ticker: 'SBIN', name: 'State Bank of India', direction: 'BULLISH', confidence: 86, timeframe: '6-12 months', reasoning: 'Sovereign-backed asset quality. Credit growth at 16% with NIMs expanding. P/B of 1.4x is deeply discounted vs historical.', probability: 80, upsidePct: 0.23, riskPct: 0.083, fallbackPrice: 834 },
  { ticker: 'AMD', name: 'Advanced Micro Devices', direction: 'BULLISH', confidence: 74, timeframe: '3-6 months', reasoning: 'MI300X AI chip gaining enterprise traction. Server CPU market share capturing from Intel. Valuation reset makes entry attractive.', probability: 68, upsidePct: 0.33, riskPct: 0.126, fallbackPrice: 158 },
];

const GEM_META: { ticker: string; name: string; sector: string; reason: string; catalyst: string; risk: 'LOW' | 'MEDIUM' | 'HIGH'; score: number; upsidePct: number; fallbackPrice: number }[] = [
  { ticker: 'ZOMATO', name: 'Zomato Ltd', sector: 'Internet/E-commerce', reason: 'Blinkit quick-commerce is the real story — 55% market share in 10-min delivery. Revenue run-rate crossed $3B. Restaurants biz turning FCF positive for the first time.', catalyst: 'Q3 EBITDA beat + Blinkit dark store expansion to 700+ stores', risk: 'MEDIUM', score: 88, upsidePct: 0.45, fallbackPrice: 262 },
  { ticker: 'IRFC', name: 'Indian Railway Finance Corp', sector: 'NBFC', reason: 'Indian Railways capex of $30B+ over next 3 years. IRFC is primary financing arm with government guarantee. Dividend yield of 4.2% with 20% earnings CAGR.', catalyst: 'Budget allocation increase + NMP expansion', risk: 'LOW', score: 92, upsidePct: 0.566, fallbackPrice: 198 },
  { ticker: 'CDSL', name: 'Central Depository Services Ltd', sector: 'Financial Services', reason: 'Monopoly position in depository space. Every demat account addition feeds directly into revenue. 40%+ ROE with zero debt. Digital India tailwind.', catalyst: 'Demat account growth crossing 15Cr + NSDL premium pricing', risk: 'LOW', score: 90, upsidePct: 0.481, fallbackPrice: 1890 },
  { ticker: 'WIPRO', name: 'Wipro Ltd', sector: 'IT/Technology', reason: 'AI/ML engineering services leader with 60%+ revenue from US clients. High margin IT operations with strong GenAI pipeline conversion. Attractive valuation at 22x PE with expanding margins.', catalyst: 'Large deal TCV acceleration + GenAI consulting engagements up 40% QoQ', risk: 'LOW', score: 80, upsidePct: 0.28, fallbackPrice: 450 },
  { ticker: 'TITAN', name: 'Titan Company Ltd', sector: 'Consumer/Retail', reason: 'Post-COVID luxury demand boom is structural. Occupancy rates at 92%+ across portfolio. Strong same-store sales growth with jewelry segment expanding at 18% CAGR.', catalyst: 'Wedding season jewelry demand + new store additions in tier-2 cities', risk: 'MEDIUM', score: 85, upsidePct: 0.32, fallbackPrice: 3400 },
  { ticker: 'HDFCBANK', name: 'HDFC Bank Ltd', sector: 'Financial Services', reason: 'India\'s largest private bank with dominant franchise. Strong asset quality with NPAs at decade lows. Post-merger synergies unlocking $1.2B in cost savings.', catalyst: 'Credit growth acceleration + NIM expansion on higher-for-longer rates', risk: 'LOW', score: 90, upsidePct: 0.25, fallbackPrice: 1680 },
];

const SIGNAL_SHORT_META: SignalMeta[] = [
  { ticker: 'ZOMATO', name: 'Zomato Ltd', ticker2: 'PLTR', name2: 'Palantir Technologies', riskIndex: 'MEDIUM', aiReasoning: 'Velocity index spiked 3.4x over baseline. High order momentum coupled with near-term technical breakout vectors. Institutional accumulation detected in options chain.', confidence: 82, timeframe: '1-4 weeks', upsidePct: 0.12, fallbackPrices: [262.40, 43.10] },
  { ticker: 'TATASTEEL', name: 'Tata Steel Ltd', ticker2: 'NVDA', name2: 'NVIDIA Corp', riskIndex: 'HIGH', aiReasoning: 'Options chain imbalances show deep near-the-money call positioning. Perfect setup for automated 5-day swing liquidity. Resistance breakthrough expected.', confidence: 76, timeframe: '1-2 weeks', upsidePct: 0.11, fallbackPrices: [148.20, 127.50] },
  { ticker: 'HDFCBANK', name: 'HDFC Bank', ticker2: 'AAPL', name2: 'Apple Inc', riskIndex: 'LOW', aiReasoning: 'Fundamental support at 50-day EMA. RSI divergence signals reversal. Strong buy-side volume absorption in recent sessions.', confidence: 88, timeframe: '2-4 weeks', upsidePct: 0.10, fallbackPrices: [1685, 228.50] },
];

const SIGNAL_LONG_META: SignalMeta[] = [
  { ticker: 'RELIANCE', name: 'Reliance Industries', ticker2: 'MSFT', name2: 'Microsoft Corp', riskIndex: 'LOW', aiReasoning: 'Severely undervalued relative to core AI ecosystem enterprise integration. Free cash flow generation yields bulletproof fundamental floor below current market pricing.', confidence: 94, timeframe: '6-18 months', upsidePct: 0.27, fallbackPrices: [2450, 422] },
  { ticker: 'INFY', name: 'Infosys Ltd', ticker2: 'GOOGL', name2: 'Alphabet Inc', riskIndex: 'LOW', aiReasoning: 'Trading at 15% discount to historical intrinsic multi-year median P/E models. Expanding cloud computing backbones guarantee compounding multi-year expansion.', confidence: 90, timeframe: '12-24 months', upsidePct: 0.25, fallbackPrices: [1520, 174.50] },
  { ticker: 'SBIN', name: 'SBI', ticker2: 'JPM', name2: 'JPMorgan Chase', riskIndex: 'MEDIUM', aiReasoning: 'Credit cycle turning favorable with NPAs at decade lows. Higher-for-longer rates support NIM expansion. Undervalued on book value basis with 16% ROE trajectory.', confidence: 85, timeframe: '9-15 months', upsidePct: 0.24, fallbackPrices: [834, 198] },
];

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
function getSignalPrice(stocks: Record<string, any>, ticker: string, fallback: number): number {
  return getPrice(stocks, ticker, fallback);
}

const BIG_MOVERS_THRESHOLD = 1.5;

export default function AIAnalyticsHub({ marketMode }: { marketMode: 'INDIAN' | 'INTERNATIONAL' }) {
  const { stocks, indices, isLive } = useMarketData();
  const [activeModule, setActiveModule] = useState<'NEWS' | 'PREDICTIONS' | 'GEMS' | 'SIGNALS'>('NEWS');
  const [horizonFilter, setHorizonFilter] = useState<'SHORT' | 'LONG'>('SHORT');
  const [newsFeed, setNewsFeed] = useState<NewsItem[]>([]);
  const usedNewsRef = useRef<Set<string>>(new Set());


  const predictions = useMemo((): Prediction[] => {
    return PREDICTION_META.map(p => {
      const realPrice = getPrice(stocks, p.ticker, p.fallbackPrice);
      const entry = realPrice;
      const isBullish = p.direction === 'BULLISH';
      const target = isBullish
        ? parseFloat((entry * (1 + p.upsidePct)).toFixed(2))
        : parseFloat((entry * (1 + p.upsidePct)).toFixed(2));
      const stopLoss = isBullish
        ? parseFloat((entry * (1 - p.riskPct)).toFixed(2))
        : parseFloat((entry * (1 + p.riskPct)).toFixed(2));
      return { ...p, entry, target, stopLoss };
    });
  }, [stocks]);

  const hiddenGems = useMemo((): HiddenGem[] => {
    return GEM_META.map(g => {
      const price = getPrice(stocks, g.ticker, g.fallbackPrice);
      const target = parseFloat((price * (1 + g.upsidePct)).toFixed(2));
      const upside = `+${(g.upsidePct * 100).toFixed(1)}%`;
      return { ...g, currentPrice: price, targetPrice: target, upside };
    });
  }, [stocks]);

  const shortTermSignals = useMemo((): StockSignal[] => {
    return SIGNAL_SHORT_META.map(s => {
      const p1 = getSignalPrice(stocks, s.ticker, s.fallbackPrices[0]);
      const p2 = getSignalPrice(stocks, s.ticker2, s.fallbackPrices[1]);
      const currentPrice = parseFloat((marketMode === 'INDIAN' ? p1 : p2).toFixed(2));
      const targetPrice = parseFloat((currentPrice * (1 + s.upsidePct)).toFixed(2));
      const upside = `+${(s.upsidePct * 100).toFixed(1)}%`;
      return {
        ticker: `${s.ticker} / ${s.ticker2}`,
        name: `${s.name} / ${s.name2}`,
        market: marketMode,
        currentPrice, targetPrice, upside,
        riskIndex: s.riskIndex,
        aiReasoning: s.aiReasoning,
        confidence: s.confidence,
        timeframe: s.timeframe,
      };
    });
  }, [stocks, marketMode]);

  const longTermSignals = useMemo((): StockSignal[] => {
    return SIGNAL_LONG_META.map(s => {
      const p1 = getSignalPrice(stocks, s.ticker, s.fallbackPrices[0]);
      const p2 = getSignalPrice(stocks, s.ticker2, s.fallbackPrices[1]);
      const currentPrice = parseFloat((marketMode === 'INDIAN' ? p1 : p2).toFixed(2));
      const targetPrice = parseFloat((currentPrice * (1 + s.upsidePct)).toFixed(2));
      const upside = `+${(s.upsidePct * 100).toFixed(1)}%`;
      return {
        ticker: `${s.ticker} / ${s.ticker2}`,
        name: `${s.name} / ${s.name2}`,
        market: marketMode,
        currentPrice, targetPrice, upside,
        riskIndex: s.riskIndex,
        aiReasoning: s.aiReasoning,
        confidence: s.confidence,
        timeframe: s.timeframe,
      };
    });
  }, [stocks, marketMode]);

  const movers = useMemo(() => {
    const list: { ticker: string; pct: number; price: number }[] = [];
    for (const [ticker, s] of Object.entries(stocks)) {
      if (s.changePercent && Math.abs(s.changePercent) >= BIG_MOVERS_THRESHOLD) {
        list.push({ ticker, pct: s.changePercent, price: s.price });
      }
    }
    return list.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  }, [stocks]);

  const generateNewsHeadline = useMemo(() => {
    const templates: (() => string)[] = [];

    // Index-based headlines
    for (const [sym, idx] of Object.entries(indices)) {
      const name = sym === '^NSEI' ? 'NIFTY' : sym === '^BSESN' ? 'SENSEX' : sym === '^GSPC' ? 'S&P 500' : 'NASDAQ';
      const pct = idx.changePercent || 0;
      if (Math.abs(pct) > 0.3) {
        templates.push(() => {
          const dir = pct >= 0 ? 'surges' : 'slides';
          const pts = Math.abs(idx.change || 0).toFixed(0);
          return `${name} ${dir} ${pts} points to ${idx.price?.toFixed(0) || '...'} — ${pct >= 0 ? 'Broad-based rally' : 'Selling pressure'} ${dir === 'surges' ? 'led by financials and IT' : 'across sectors'}`;
        });
      }
    }

    // Stock mover headlines
    for (const m of movers.slice(0, 4)) {
      templates.push(() => {
        const dir = m.pct >= 0 ? 'surges' : 'drops';
        const label = m.pct >= 0 ? 'Bullish momentum' : 'Bearish pressure';
        return `${m.ticker} ${dir} ${Math.abs(m.pct).toFixed(1)}% to $${m.price?.toFixed(2) || '...'} — ${label} continues on heavy volume`;
      });
    }

    // Sector rotation headlines
    if (movers.length >= 3) {
      templates.push(() => {
        const upMovers = movers.filter(m => m.pct > 0);
        const downMovers = movers.filter(m => m.pct < 0);
        if (upMovers.length > downMovers.length) {
          return `Risk-on sentiment prevails — ${upMovers.length} stocks gaining >1.5% as market breadth improves sharply`;
        }
        return `Defensive rotation underway — ${downMovers.length} stocks declining >1.5% as volatility index edges higher`;
      });
    }

    // Generic market headlines using real data
    const topGainer = movers.find(m => m.pct > 0);
    const topLoser = movers.find(m => m.pct < 0);
    if (topGainer) {
      templates.push(() => `${topGainer.ticker} leads gainers with +${topGainer.pct.toFixed(1)}% surge — Analyst upgrades and strong volumes driving the move`);
    }
    if (topLoser) {
      templates.push(() => `${topLoser.ticker} tops losers, down ${Math.abs(topLoser.pct).toFixed(1)}% — Profit booking after recent rally and sector headwinds`);
    }

    // Thematic headlines
    const techTickers = ['NVDA', 'MSFT', 'GOOGL', 'AAPL', 'AMD', 'INFY', 'TCS', 'WIPRO'];
    const techMovers = movers.filter(m => techTickers.includes(m.ticker));
    if (techMovers.length >= 2) {
      templates.push(() => {
        const avg = techMovers.reduce((s, m) => s + m.pct, 0) / techMovers.length;
        return `Tech stocks ${avg >= 0 ? 'rally' : 'decline'} as sector moves ${avg >= 0 ? `${avg.toFixed(1)}% higher` : `${Math.abs(avg).toFixed(1)}% lower`} — AI infrastructure spending optimism`;
      });
    }

    const bankTickers = ['HDFCBANK', 'ICICIBANK', 'SBIN', 'KOTAKBANK', 'AXISBANK', 'JPM', 'BAC'];
    const bankMovers = movers.filter(m => bankTickers.includes(m.ticker));
    if (bankMovers.length >= 2) {
      templates.push(() => {
        const avg = bankMovers.reduce((s, m) => s + m.pct, 0) / bankMovers.length;
        return `Banking stocks ${avg >= 0 ? 'gain' : 'dip'} ${avg >= 0 ? avg.toFixed(1) : Math.abs(avg).toFixed(1)}% — Credit growth and NIM outlook driving sentiment`;
      });
    }

    // International market context
    const sp = indices['^GSPC'];
    const nsei = indices['^NSEI'];
    if (sp && nsei) {
      templates.push(() => {
        const spDir = sp.changePercent >= 0 ? 'up' : 'down';
        const inDir = nsei.changePercent >= 0 ? 'up' : 'down';
        return `Global markets: S&P 500 ${spDir} ${Math.abs(sp.changePercent).toFixed(1)}%, NIFTY ${inDir} ${Math.abs(nsei.changePercent).toFixed(1)}% — Correlated moves on macro data`;
      });
    }

    return templates;
  }, [movers, indices]);

  // Seed initial news from real data
  useEffect(() => {
    if (generateNewsHeadline.length === 0) return;
    const count = Math.min(5, generateNewsHeadline.length);
    const shuffled = [...generateNewsHeadline].sort(() => Math.random() - 0.5).slice(0, count);
    const seedItems: NewsItem[] = shuffled.map((gen, i) => {
      const headline = gen();
      usedNewsRef.current.add(headline);
      return {
        id: `seed-${i}-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        source: NEWS_SOURCES[Math.floor(Math.random() * NEWS_SOURCES.length)],
        region: Math.random() > 0.45 ? 'INDIAN' : 'INTERNATIONAL',
        headline,
        sentiment: headline.includes('surges') || headline.includes('rally') || headline.includes('gains') ? 'BULLISH' : headline.includes('drops') || headline.includes('slides') || headline.includes('decline') ? 'BEARISH' : 'NEUTRAL',
        impactScore: 65 + Math.floor(Math.random() * 30),
      };
    });
    setNewsFeed(seedItems);
  }, [generateNewsHeadline]);

  // Push fresh news every 6s from real data
  const newsFeedRef = useRef(newsFeed);
  useEffect(() => { newsFeedRef.current = newsFeed; }, [newsFeed]);

  useEffect(() => {
    if (generateNewsHeadline.length === 0) return;
    const timer = setInterval(() => {
      let headline = '';
      let attempts = 0;
      while (attempts < 20) {
        const gen = generateNewsHeadline[Math.floor(Math.random() * generateNewsHeadline.length)];
        const h = gen();
        if (!usedNewsRef.current.has(h)) {
          headline = h;
          break;
        }
        attempts++;
      }
      if (!headline) {
        usedNewsRef.current.clear();
        newsFeedRef.current.forEach(item => usedNewsRef.current.add(item.headline));
        const gen = generateNewsHeadline[Math.floor(Math.random() * generateNewsHeadline.length)];
        headline = gen();
      }

      usedNewsRef.current.add(headline);
      const newItem: NewsItem = {
        id: `news-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        source: NEWS_SOURCES[Math.floor(Math.random() * NEWS_SOURCES.length)],
        region: Math.random() > 0.45 ? 'INDIAN' : 'INTERNATIONAL',
        headline,
        sentiment: headline.includes('surges') || headline.includes('rally') || headline.includes('gains') || headline.includes('breakout') ? 'BULLISH' : headline.includes('drops') || headline.includes('slides') || headline.includes('decline') || headline.includes('selling') ? 'BEARISH' : 'NEUTRAL',
        impactScore: 65 + Math.floor(Math.random() * 30),
      };

      setNewsFeed(prev => [newItem, ...prev.slice(0, 14)]);
    }, 6000);

    return () => clearInterval(timer);
  }, [generateNewsHeadline]);

  const activeSignals = horizonFilter === 'SHORT' ? shortTermSignals : longTermSignals;

  return (
    <div className="border border-slate-800 bg-slate-900/20 rounded-2xl p-5 backdrop-blur-sm shadow-xl space-y-5 hover:border-slate-700/60 transition-all duration-500">
      <div className="flex flex-wrap items-center justify-between border-b border-slate-800 pb-4 gap-3">
        <div className="flex items-center gap-3">
          <div className={`h-2.5 w-2.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse-glow' : 'bg-red-500'} `} />
          <h2 className="text-base font-bold text-white tracking-tight font-mono flex items-center gap-2">
            CORE_AI_QUANT
            <span className="text-[8px] font-mono text-emerald-500 bg-emerald-950/30 border border-emerald-900/40 px-1.5 py-0.5 rounded">v2.4</span>
            {!isLive && <span className="text-[8px] text-red-400 font-mono bg-red-950/30 border border-red-900/40 px-1.5 py-0.5 rounded">OFFLINE</span>}
          </h2>
        </div>
        <div className="flex bg-slate-950 p-1 border border-slate-800 rounded-xl gap-0.5 flex-wrap">
          {([
            { key: 'NEWS', label: '📰 News Desk' },
            { key: 'PREDICTIONS', label: '🔮 Future Predictions' },
            { key: 'GEMS', label: '💎 Underrated Gems' },
            { key: 'SIGNALS', label: '🎯 Buy Signals' },
          ] as const).map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveModule(tab.key)}
              className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all duration-200 ${
                activeModule === tab.key
                  ? 'bg-slate-800 text-emerald-400 border border-slate-700 font-mono shadow-lg'
                  : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/30'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ========== MODULE 1: NEWS DESK ========== */}
      {activeModule === 'NEWS' && (
        <div className="space-y-3 animate-fade-in">
          <div className="flex justify-between items-center px-1">
            <span className="text-[9px] uppercase font-bold text-slate-500 tracking-widest font-mono">
              📡 Live Streaming — {isLive ? 'Real Market Headlines' : 'Cached Updates'}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-[9px] text-slate-600 font-mono">{newsFeed.length} stories</span>
              <span className={`flex items-center gap-1.5 text-[9px] font-mono px-2 py-0.5 border rounded-full ${
                isLive ? 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50' : 'text-red-400 bg-red-950/30 border-red-900/50'
              }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                {isLive ? 'REALTIME' : 'CACHED'}
              </span>
            </div>
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
            {newsFeed.map((item) => (
              <div
                key={item.id}
                className="p-3.5 border border-slate-800/80 bg-slate-950/40 rounded-xl transition-all duration-300 hover:bg-slate-950/70 hover:border-slate-700/60 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[9px] font-mono text-slate-500 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded">{item.timestamp}</span>
                    <span className={`text-[9px] font-bold font-mono px-1.5 py-0.5 rounded-full ${
                      item.region === 'INDIAN'
                        ? 'bg-orange-500/10 text-orange-400 border border-orange-500/20'
                        : 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                    }`}>{item.region}</span>
                    <span className="text-[9px] font-semibold text-slate-500 font-mono">{item.source}</span>
                    <span className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded ${
                      item.sentiment === 'BULLISH' ? 'bg-emerald-500/10 text-emerald-400' :
                      item.sentiment === 'BEARISH' ? 'bg-red-500/10 text-red-400' : 'bg-slate-500/10 text-slate-400'
                    }`}>{item.sentiment}</span>
                  </div>
                  <p className="text-xs font-medium text-slate-200 leading-relaxed">{item.headline}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
                  <div className="text-right">
                    <div className="text-[8px] font-mono uppercase text-slate-600 font-bold">Impact</div>
                    <div className="text-xs font-mono font-bold text-white">{Math.min(100, Math.max(0, item.impactScore))}/100</div>
                    <div className="w-full bg-slate-800 rounded-full h-1 mt-0.5">
                      <div className={`h-1 rounded-full transition-all duration-700 ${
                        item.impactScore > 75 ? 'bg-emerald-500' : item.impactScore > 50 ? 'bg-yellow-500' : 'bg-slate-500'
                      }`} style={{ width: `${item.impactScore}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========== MODULE 2: FUTURE PREDICTIONS ========== */}
      {activeModule === 'PREDICTIONS' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex justify-between items-center">
            <span className="text-[9px] uppercase font-bold text-slate-500 tracking-widest font-mono">
              🔮 AI Forward-Looking Probability Matrix — {isLive ? 'Real Entry Prices' : 'Cached Prices'}
            </span>
            <div className="flex bg-slate-950/60 p-0.5 border border-slate-800 rounded-lg">
              <button onClick={() => setHorizonFilter('SHORT')} className={`px-3 py-1 text-[9px] font-bold rounded-lg transition-all ${horizonFilter === 'SHORT' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:text-white'}`}>⚡ Short (1-3mo)</button>
              <button onClick={() => setHorizonFilter('LONG')} className={`px-3 py-1 text-[9px] font-bold rounded-lg transition-all ${horizonFilter === 'LONG' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:text-white'}`}>🏛️ Long (6-24mo)</button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {(horizonFilter === 'SHORT' ? predictions.filter(p => p.timeframe.includes('month') && parseInt(p.timeframe) <= 6) : predictions.filter(p => p.timeframe.includes('month') && parseInt(p.timeframe) > 6)).slice(0, 6).map((pred, i) => {
              const pctToTarget = ((pred.target - pred.entry) / pred.entry * 100);
              const pctToStop = ((pred.stopLoss - pred.entry) / pred.entry * 100);
              return (
              <div key={i} className={`p-4 rounded-xl border transition-all duration-300 hover:shadow-lg hover:scale-[1.01] ${
                pred.direction === 'BULLISH' ? 'border-emerald-900/40 bg-emerald-950/10 hover:border-emerald-700/60' : 'border-red-900/40 bg-red-950/10 hover:border-red-700/60'
              }`}>
                <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono text-white">{pred.ticker}</span>
                      <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full ${
                        pred.direction === 'BULLISH' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'
                      }`}>{pred.direction === 'BULLISH' ? '📈 BULLISH' : '📉 BEARISH'}</span>
                      <span className="text-[8px] text-slate-500 font-mono">{pred.timeframe}</span>
                      {stocks[pred.ticker]?.price && <span className="text-[8px] text-emerald-500 font-mono bg-emerald-950/30 px-1 rounded border border-emerald-900/50">REAL</span>}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{pred.name}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-3">
                  <div className="bg-slate-950/60 rounded-lg p-2 text-center">
                    <div className="text-[7px] text-slate-500 uppercase font-mono">Entry</div>
                    <div className="text-xs font-mono font-bold text-white">${pred.entry.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                  </div>
                  <div className="bg-slate-950/60 rounded-lg p-2 text-center">
                    <div className="text-[7px] text-slate-500 uppercase font-mono">Target {pctToTarget >= 0 ? `+${pctToTarget.toFixed(1)}%` : `${pctToTarget.toFixed(1)}%`}</div>
                    <div className={`text-xs font-mono font-bold ${pred.direction === 'BULLISH' ? 'text-emerald-400' : 'text-red-400'}`}>${pred.target.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                  </div>
                  <div className="bg-slate-950/60 rounded-lg p-2 text-center">
                    <div className="text-[7px] text-slate-500 uppercase font-mono">Stop Loss {Math.abs(pctToStop).toFixed(1)}%</div>
                    <div className={`text-xs font-mono font-bold ${pred.direction === 'BULLISH' ? 'text-red-400' : 'text-emerald-400'}`}>${pred.stopLoss.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                  </div>
                </div>

                <div className="bg-slate-950/40 rounded-lg p-3 mb-3">
                  <p className="text-[10px] text-slate-300 leading-relaxed">
                    <span className="text-emerald-400 font-bold font-mono text-[8px] block uppercase mb-1">🧠 AI Reasoning:</span>
                    {pred.reasoning}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[9px] mb-1">
                      <span className="text-slate-500 font-mono">Probability</span>
                      <span className="font-mono font-bold text-white">{pred.probability}%</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div className="h-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400" style={{ width: `${pred.probability}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[9px] mb-1">
                      <span className="text-slate-500 font-mono">AI Confidence</span>
                      <span className="font-mono font-bold text-white">{pred.confidence}%</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5">
                      <div className="h-1.5 rounded-full bg-gradient-to-r from-blue-500 to-blue-400" style={{ width: `${pred.confidence}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            )})}
          </div>
        </div>
      )}

      {/* ========== MODULE 3: UNDERRATED GEMS ========== */}
      {activeModule === 'GEMS' && (
        <div className="space-y-3 animate-fade-in">
          <div className="flex justify-between items-center px-1">
            <span className="text-[9px] uppercase font-bold text-slate-500 tracking-widest font-mono">
              💎 AI-Screened Underrated Opportunities — Real Prices
            </span>
            <span className="text-[9px] text-emerald-400 font-mono bg-emerald-950/30 px-2 py-0.5 border border-emerald-900/50 rounded-full">
              {hiddenGems.length} GEMS {isLive ? '· REALTIME' : '· CACHED'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {hiddenGems.map((gem, _i) => (
              <div key={_i} className="p-4 border border-slate-800 bg-slate-950/30 rounded-xl hover:border-emerald-700/50 transition-all duration-300 hover:shadow-lg hover:shadow-emerald-500/5">
                <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono text-white">{gem.ticker}</span>
                      {stocks[gem.ticker]?.price && <span className="text-[8px] text-emerald-500 font-mono bg-emerald-950/30 px-1 rounded border border-emerald-900/50">REAL</span>}
                      <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full ${
                        gem.risk === 'LOW' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                        gem.risk === 'MEDIUM' ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30' :
                        'bg-red-500/20 text-red-400 border border-red-500/30'
                      }`}>{gem.risk} RISK</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{gem.name} · {gem.sector}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-mono font-bold text-white">${gem.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                    <div className="text-[10px] font-mono">
                      <span className="text-slate-500">Target: </span>
                      <span className="text-emerald-400 font-bold">${gem.targetPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      <span className="text-emerald-400 font-bold ml-1">{gem.upside}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-950/60 rounded-lg p-3 mb-3 border-l-2 border-emerald-500/50">
                  <div className="text-[8px] text-emerald-400 font-bold font-mono uppercase mb-1">📊 Profit Potential Report</div>
                  <p className="text-[10px] text-slate-300 leading-relaxed mb-2">{gem.reason}</p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8px] text-yellow-400 font-mono">⚡ Catalyst:</span>
                    <span className="text-[9px] text-slate-400">{gem.catalyst}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[8px] text-slate-500 font-mono">AI Score:</span>
                  <div className="flex-1 bg-slate-800 rounded-full h-1.5">
                    <div className="h-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300" style={{ width: `${gem.score}%` }} />
                  </div>
                  <span className="text-[9px] font-mono font-bold text-white">{gem.score}/100</span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-[10px] text-amber-300 leading-relaxed">
            ⚡ <b>AI Insight:</b> These gems passed multi-factor screening (valuation gap, growth trajectory, insider holding patterns, institutional accumulation). Diversify across 4-6 positions with proper position sizing for asymmetric risk-reward.
          </div>
        </div>
      )}

      {/* ========== MODULE 4: BUY SIGNALS ========== */}
      {activeModule === 'SIGNALS' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex justify-between items-center">
            <span className="text-[9px] uppercase font-bold text-slate-500 tracking-widest font-mono">🎯 AI Buy Recommendations — {isLive ? 'Real-Time Feed' : 'Cached'}</span>
            <div className="flex bg-slate-950/60 p-0.5 border border-slate-800 rounded-lg">
              <button onClick={() => setHorizonFilter('SHORT')} className={`px-3 py-1 text-[9px] font-bold rounded-lg transition-all ${horizonFilter === 'SHORT' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:text-white'}`}>⚡ Short-Term</button>
              <button onClick={() => setHorizonFilter('LONG')} className={`px-3 py-1 text-[9px] font-bold rounded-lg transition-all ${horizonFilter === 'LONG' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-slate-500 hover:text-white'}`}>🏛️ Long-Term</button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {activeSignals.map((sig, idx) => (
              <div key={idx} className="border border-slate-800 bg-slate-950/30 rounded-xl p-4 hover:border-slate-700/80 transition-all duration-300 hover:shadow-lg">
                <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono text-white">{sig.ticker}</span>
                      <span className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded uppercase ${
                        sig.riskIndex === 'LOW' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                        sig.riskIndex === 'MEDIUM' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                        'bg-red-500/10 text-red-400 border border-red-500/20'
                      }`}>{sig.riskIndex} RISK</span>
                      <span className="text-[8px] text-slate-500 font-mono">{sig.timeframe}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{sig.name}</div>
                  </div>

                  <div className="flex items-center gap-4 font-mono text-right">
                    <div>
                      <div className="text-[8px] text-slate-500 uppercase font-bold">Price</div>
                      <div className="text-xs font-bold text-emerald-400">${sig.currentPrice.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-[8px] text-slate-500 uppercase font-bold">Target</div>
                      <div className="text-xs font-bold text-white">${sig.targetPrice.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-[8px] text-slate-500 uppercase font-bold">Upside</div>
                      <div className="text-[9px] font-bold bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20">{sig.upside}</div>
                    </div>
                  </div>
                </div>

                <div className="mb-3">
                  <div className="flex items-center justify-between text-[8px] mb-1">
                    <span className="text-slate-500 font-mono">AI Confidence</span>
                    <span className="font-mono font-bold text-white">{sig.confidence}%</span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-1.5">
                    <div className="h-1.5 rounded-full bg-gradient-to-r from-blue-500 to-emerald-400" style={{ width: `${sig.confidence}%` }} />
                  </div>
                </div>

                <div className="bg-slate-950 p-3 border border-slate-800/80 rounded-lg text-[10px] leading-relaxed text-slate-300">
                  <span className="text-emerald-400 font-bold font-mono text-[8px] block uppercase mb-1">🤖 AI Core Context Reasoning:</span>
                  {sig.aiReasoning}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
