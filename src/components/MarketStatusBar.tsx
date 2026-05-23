'use client';
import { useEffect, useState } from 'react';
import { useMarketData } from '@/lib/MarketDataContext';

export default function MarketStatusBar() {
  const { market, connectionStatus, lastFetchAt, priceChangeCount, feedPulse, stocks, pricesStreaming } = useMarketData();
  const [llmOn, setLlmOn] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [ageSec, setAgeSec] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
    fetch('/api/llm').then(r => r.json()).then(d => setLlmOn(!!d.configured)).catch(() => setLlmOn(false));
    const t = setInterval(() => {
      fetch('/api/llm').then(r => r.json()).then(d => setLlmOn(!!d.configured)).catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const tick = () => {
      setAgeSec(lastFetchAt > 0 ? Math.max(0, Math.round((Date.now() - lastFetchAt) / 1000)) : null);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lastFetchAt, mounted]);

  const stockCount = Object.keys(stocks).length;
  const connected = connectionStatus !== 'disconnected';

  const connColor = !connected
    ? 'text-red-400 border-red-500/30 bg-red-950/30'
    : connectionStatus === 'stale'
      ? 'text-amber-400 border-amber-500/30 bg-amber-950/30'
      : 'text-emerald-400 border-emerald-500/30 bg-emerald-950/30';

  const refreshLabel = !mounted || ageSec === null ? '…' : `${ageSec}s ago`;

  return (
    <div className={`mb-3 sm:mb-4 rounded-xl border px-3 sm:px-4 py-2 sm:py-2.5 flex flex-wrap items-center gap-2 sm:gap-3 ${connColor}`}>
      <span className={`h-2 w-2 rounded-full shrink-0 ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
      <div className="flex-1 min-w-0">
        <div className="text-[9px] sm:text-[10px] font-mono font-bold flex flex-wrap items-center gap-2">
          <span className={`uppercase tracking-wider ${pricesStreaming ? 'text-emerald-300' : 'text-amber-300'}`}>
            {pricesStreaming ? 'Live prices' : 'Last close (market closed)'}
          </span>
          {mounted ? <span className="text-slate-400 font-normal">#{feedPulse}</span> : null}
        </div>
        <div className="text-[7px] sm:text-[8px] font-mono opacity-90 mt-0.5" suppressHydrationWarning>{market.statusMessage}</div>
        {mounted && (
          <div className="text-[7px] sm:text-[8px] font-mono opacity-70 mt-0.5">
            NSE {market.nse.label} ({market.nse.localTime}) · US {market.us.label} ({market.us.localTime})
          </div>
        )}
      </div>
      <div className="text-[7px] sm:text-[8px] font-mono text-right shrink-0 space-y-0.5">
        <div>{stockCount} symbols · refresh {refreshLabel}</div>
        {mounted && (
          <>
            <div>Price ticks: {priceChangeCount} · polls: {feedPulse}</div>
            <div className={llmOn ? 'text-violet-300' : 'text-slate-500'}>AI/LLM news: {llmOn ? 'ON' : 'off (set LLM_API_KEY)'}</div>
          </>
        )}
      </div>
    </div>
  );
}
