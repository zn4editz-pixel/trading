'use client';

import React, { useState, useCallback } from 'react';
import type { StockPulseReport } from '@/lib/stockPulse/types';
import { recordStockPulseReport, getStockPulseMemory, summarizeLearning } from '@/lib/stockPulse/store';
import LiveTickerPrice from '@/components/LiveTickerPrice';
import type { QuoteData } from '@/lib/MarketDataContext';

const WELCOME = `👋 Welcome to Stock Pulse.
I dig deep into Indian stocks so you don't have to guess. Just tell me two things:
Which stock? Company name or NSE/BSE ticker — e.g. Infosys · Zomato · HDFCBANK · Coal India
How long are you investing? 3 years · 5 years · 7 years · 10 years · or type your own
I'll search for fresh data and build your full report. 🚀`;

type Props = {
  stocks: Record<string, QuoteData>;
};

export default function StockPulsePanel({ stocks }: Props) {
  const [step, setStep] = useState<'ask' | 'loading' | 'report'>('ask');
  const [tickerInput, setTickerInput] = useState('');
  const [horizonInput, setHorizonInput] = useState('');
  const [report, setReport] = useState<StockPulseReport | null>(null);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState('pulse');

  const runAnalysis = useCallback(async (ticker: string, horizon: number) => {
    setStep('loading');
    setError('');
    try {
      const res = await fetch('/api/stock-pulse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticker, horizonYears: horizon }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed');
      setReport(data.report);
      recordStockPulseReport(data.report);
      setStep('report');
      setActiveSection('pulse');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep('ask');
    }
  }, []);

  const onSubmit = () => {
    const t = tickerInput.trim();
    const h = parseInt(horizonInput.replace(/\D/g, ''), 10) || 5;
    if (!t) return;
    void runAnalysis(t, Math.min(15, Math.max(3, h)));
  };

  if (step === 'ask') {
    return (
      <div className="space-y-4 font-mono text-sm">
        <pre className="whitespace-pre-wrap text-slate-300 text-[11px] leading-relaxed bg-slate-950/50 border border-slate-800 rounded-xl p-4">
          {WELCOME}
        </pre>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            value={tickerInput}
            onChange={e => setTickerInput(e.target.value)}
            placeholder="Stock ticker e.g. RELIANCE"
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-[11px] outline-none focus:border-orange-500/50"
          />
          <input
            value={horizonInput}
            onChange={e => setHorizonInput(e.target.value)}
            placeholder="Horizon e.g. 5 years"
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-[11px] outline-none focus:border-orange-500/50"
          />
        </div>
        {error && <p className="text-red-400 text-[10px]">{error}</p>}
        <button
          type="button"
          onClick={onSubmit}
          disabled={!tickerInput.trim()}
          className="px-4 py-2 rounded-lg bg-orange-600/90 hover:bg-orange-500 text-white text-[10px] font-bold disabled:opacity-40"
        >
          Build Stock Pulse report
        </button>
        <p className="text-[9px] text-slate-600">
          No buy/sell advice. Live Yahoo data + rules engine — verify every number at{' '}
          <a href="https://www.screener.in" className="text-orange-400 underline" target="_blank" rel="noreferrer">Screener.in</a>.
        </p>
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div className="py-16 text-center text-slate-400 font-mono text-sm animate-pulse">
        📡 Cross-checking Yahoo · NSE · Screener.in…
      </div>
    );
  }

  if (!report) return null;

  const mem = getStockPulseMemory(report.ticker);
  const learn = summarizeLearning(report.ticker);
  const confClass = report.dataConfidence === 'HIGH' ? 'high' : report.dataConfidence === 'MODERATE' ? 'moderate' : report.dataConfidence === 'LOW' ? 'low' : 'vlow';

  const nav = [
    { id: 'pulse', icon: '📡', label: 'Pulse' },
    { id: 'overview', icon: '🏢', label: 'Overview' },
    { id: 'valuation', icon: '💰', label: 'Valuation' },
    { id: 'growth', icon: '📈', label: 'Growth' },
    { id: 'health', icon: '🏥', label: 'Health' },
    { id: 'moat', icon: '🏰', label: 'Moat' },
  ];

  return (
    <div className="sp-report-root rounded-2xl overflow-hidden border border-[#DDD6CC] bg-[#F7F3EE] text-[#141010] shadow-xl">
      <link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Mono:wght@400;500&family=Lato:wght@400;700&display=swap" rel="stylesheet" />
      <style>{`
        .sp-report-root { font-family: Lato, sans-serif; font-size: 13px; }
        .sp-report-root .sp-nav { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px; background: #141010; }
        .sp-report-root .sp-nav button { color: rgba(255,255,255,0.5); font-size: 10px; padding: 6px 10px; border-radius: 6px; border: none; background: transparent; cursor: pointer; }
        .sp-report-root .sp-nav button.active { color: #fff; background: rgba(232,98,26,0.15); border-left: 2px solid #E8621A; }
        .sp-report-root .num { font-family: 'DM Mono', monospace; }
      `}</style>

      <div className="bg-[#141010] text-white p-5">
        <div className="font-['DM_Serif_Display'] text-2xl">{report.companyName}</div>
        <div className="flex flex-wrap gap-2 mt-2 text-[10px]">
          <span className="text-[#E8621A] font-mono border border-[#E8621A]/40 px-2 py-0.5 rounded">NSE: {report.ticker}</span>
          <span className="text-white/40">{report.sector}</span>
        </div>
        <div className="mt-3 flex items-baseline gap-3 flex-wrap">
          {stocks[report.ticker]?.price ? (
            <LiveTickerPrice ticker={report.ticker} stocks={stocks} decimals={2} className="text-3xl font-mono text-white" />
          ) : (
            <span className="text-3xl font-mono num">{report.price.cmp != null ? `₹${report.price.cmp.toFixed(2)}` : '—'}</span>
          )}
          <span className="text-[10px] text-white/35">Live · {report.price.asOf} IST · {report.horizonYears}Y horizon</span>
        </div>
      </div>

      <div className={`px-4 py-2 text-[10px] font-bold flex flex-col gap-1 ${
        confClass === 'high' ? 'bg-[#E8F3EE] text-[#1A6645]' : confClass === 'moderate' ? 'bg-[#FDF6E3] text-[#B8840A]' : 'bg-[#FAEAEA] text-[#C93030]'
      }`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span>Auto cross-check: {report.crossCheck.overall}</span>
          <span>· {report.crossCheck.verifiedCount} metrics verified</span>
          {report.crossCheck.mismatchCount > 0 && (
            <span className="text-[#C93030]">· {report.crossCheck.mismatchCount} mismatches</span>
          )}
        </div>
        <div className="font-normal opacity-90">
          Sources live: {report.crossCheck.sourcesResponded.join(' · ') || 'Yahoo only'} — consensus values used in report
        </div>
      </div>

      {report.crossCheck.metrics.length > 0 && (
        <div className="px-4 py-3 border-b border-[#DDD6CC] bg-white">
          <div className="text-[9px] font-bold uppercase tracking-wider text-[#7A6F68] mb-2">Automatic source cross-check</div>
          <div className="overflow-x-auto max-h-48 overflow-y-auto custom-scrollbar">
            <table className="w-full text-[10px] border-collapse">
              <thead>
                <tr className="bg-[#EDE8E1] text-left">
                  <th className="p-1.5">Metric</th>
                  <th className="p-1.5">Status</th>
                  <th className="p-1.5">Sources</th>
                  <th className="p-1.5">Used</th>
                </tr>
              </thead>
              <tbody>
                {report.crossCheck.metrics.map(m => (
                  <tr key={m.key} className="border-b border-[#EDE8E1]">
                    <td className="p-1.5 font-medium">{m.label}</td>
                    <td className={`p-1.5 font-bold ${
                      m.status === 'AGREE' ? 'text-[#1A6645]' : m.status === 'CLOSE' ? 'text-[#B8840A]' : m.status === 'MISMATCH' ? 'text-[#C93030]' : 'text-[#7A6F68]'
                    }`}>{m.status}</td>
                    <td className="p-1.5 text-[#3D3530]">
                      {m.readings.map(r => `${r.source}: ${r.display}`).join(' · ') || '—'}
                    </td>
                    <td className="p-1.5 font-mono">
                      {m.adopted != null ? (m.key === 'cmp' || m.key.startsWith('high') || m.key.startsWith('low') ? `₹${m.adopted.toFixed(2)}` : m.adopted.toFixed(2)) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {learn && (
        <div className="px-4 py-2 bg-[#FDF0E8] border-b border-[#F0C0A0] text-[10px] text-[#7A4010]">
          🧠 {learn}
        </div>
      )}

      <div className="sp-nav">
        {nav.map(n => (
          <button key={n.id} type="button" className={activeSection === n.id ? 'active' : ''} onClick={() => setActiveSection(n.id)}>
            {n.icon} {n.label}
          </button>
        ))}
        <button type="button" className="ml-auto text-orange-400" onClick={() => { setStep('ask'); setReport(null); }}>
          New stock
        </button>
      </div>

      <div className="p-5 max-h-[70vh] overflow-y-auto custom-scrollbar">
        {activeSection === 'pulse' && (
          <div className="text-center">
            <svg width="140" height="140" className="mx-auto" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="70" cy="70" r="58" fill="none" stroke="#DDD6CC" strokeWidth="10" />
              <circle
                cx="70" cy="70" r="58" fill="none" stroke={report.pulse.quality === 'STRONG' ? '#1A6645' : report.pulse.quality === 'MODERATE' ? '#B8840A' : '#C93030'}
                strokeWidth="10" strokeLinecap="round"
                strokeDasharray="364"
                strokeDashoffset={364 - (report.pulse.score / 10) * 364}
              />
            </svg>
            <div className="font-['DM_Serif_Display'] text-4xl -mt-24 relative">{report.pulse.score}<span className="text-lg text-[#7A6F68]">/10</span></div>
            <div className={`mt-8 text-xl font-['DM_Serif_Display'] ${
              report.pulse.quality === 'STRONG' ? 'text-[#1A6645]' : report.pulse.quality === 'MODERATE' ? 'text-[#B8840A]' : 'text-[#C93030]'
            }`}>{report.pulse.quality} FUNDAMENTALS</div>
            <p className="mt-3 text-[#3D3530] max-w-lg mx-auto leading-relaxed">{report.pulse.oneLiner}</p>
            {report.flags.map(f => (
              <div key={f.code} className="mt-3 text-left bg-[#FAEAEA] border border-[#F0BABA] rounded-lg p-3 text-[11px]">
                <strong className="text-[#C93030]">⛔ {f.title}</strong>
                <div className="text-[#A04040] mt-1">{f.note}</div>
              </div>
            ))}
            <div className="mt-4 grid grid-cols-2 gap-3 text-left">
              <div className="bg-[#E8F3EE] rounded-lg p-3 border border-[#AADCC2]">
                <div className="text-[9px] font-bold text-[#1A6645] uppercase mb-2">What works</div>
                {report.pulse.strengths.map(s => <div key={s} className="text-[11px] text-[#1A6645]">✓ {s}</div>)}
              </div>
              <div className="bg-[#FAEAEA] rounded-lg p-3 border border-[#F0BABA]">
                <div className="text-[9px] font-bold text-[#C93030] uppercase mb-2">Watch out</div>
                {report.pulse.risks.map(r => <div key={r} className="text-[11px] text-[#C93030]">! {r}</div>)}
              </div>
            </div>
            <div className="eli-box mt-4 text-left bg-[#FDF0E8] border border-[#F0C0A0] rounded-lg p-4 text-[12px] text-[#7A4010]">
              <strong>🎒 In Simple Words</strong>
              <p className="mt-2">{report.simpleWords.pulse}</p>
            </div>
          </div>
        )}

        {activeSection === 'overview' && (
          <div>
            <h3 className="font-['DM_Serif_Display'] text-xl mb-3">Overview</h3>
            <p className="text-[#3D3530] mb-3">{report.simpleWords.overview}</p>
            <table className="w-full text-[12px] border-collapse">
              <tbody>
                <tr className="border-b border-[#DDD6CC]"><td className="py-2 text-[#7A6F68]">52W high</td><td className="num text-right">₹{report.price.high52?.toFixed(2) ?? '⚠ NSE'}</td></tr>
                <tr className="border-b border-[#DDD6CC]"><td className="py-2 text-[#7A6F68]">52W low</td><td className="num text-right">₹{report.price.low52?.toFixed(2) ?? '—'}</td></tr>
                <tr className="border-b border-[#DDD6CC]"><td className="py-2 text-[#7A6F68]">Market cap</td><td className="num text-right">{report.price.marketCapCr != null ? `₹${Math.round(report.price.marketCapCr)} Cr` : '—'}</td></tr>
                <tr><td className="py-2 text-[#7A6F68]">Range position</td><td className="text-right">{report.price.rangePosition ?? '—'}</td></tr>
              </tbody>
            </table>
          </div>
        )}

        {activeSection === 'valuation' && (
          <div>
            <h3 className="font-['DM_Serif_Display'] text-xl mb-3">Valuation — {report.valuation.verdict.replace('_', ' ')}</h3>
            <p className="mb-3">{report.valuation.summary}</p>
            <table className="w-full text-[11px]">
              <thead><tr className="bg-[#EDE8E1]"><th className="p-2 text-left">Ratio</th><th>Now</th><th>Signal</th></tr></thead>
              <tbody>
                {report.valuation.rows.map(r => (
                  <tr key={r.label} className="border-b border-[#DDD6CC]">
                    <td className="p-2">{r.label}</td>
                    <td className="num p-2">{r.current != null ? r.current.toFixed(2) : '⚠'}</td>
                    <td className="p-2">{r.signal ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeSection === 'growth' && (
          <div>
            <h3 className="font-['DM_Serif_Display'] text-xl mb-3">Growth — {report.growth.class}</h3>
            <p>{report.growth.summary}</p>
            <ul className="mt-2 space-y-1 text-[12px]">
              <li>Revenue 3Y: <span className="num">{report.growth.revenueCagr3y?.toFixed(1) ?? '⚠'}%</span></li>
              <li>Revenue 5Y: <span className="num">{report.growth.revenueCagr5y?.toFixed(1) ?? '⚠'}%</span></li>
              <li>Profit growth: <span className="num">{report.growth.profitCagr3y?.toFixed(1) ?? '⚠'}%</span></li>
            </ul>
          </div>
        )}

        {activeSection === 'health' && (
          <div>
            <h3 className="font-['DM_Serif_Display'] text-xl mb-3">Financial health</h3>
            <p className="mb-2">{report.health.summary}</p>
            <p className="text-[11px]">D/E: <span className="num">{report.health.debtEquity?.toFixed(2) ?? '⚠'}</span> ({report.health.deSignal})</p>
            <p className="text-[11px]">Current ratio: <span className="num">{report.health.currentRatio?.toFixed(2) ?? '⚠'}</span></p>
            <p className="text-[11px]">FCF: <span className="num">{report.health.fcfCr != null ? `₹${report.health.fcfCr} Cr` : '⚠'}</span></p>
          </div>
        )}

        {activeSection === 'moat' && (
          <div>
            <h3 className="font-['DM_Serif_Display'] text-xl mb-3">Moat — {report.moat.tier} ({report.moat.total}/14)</h3>
            <p>{report.moat.strength}</p>
            <p className="mt-2 text-[#C93030] text-[11px]">Risk: {report.moat.risk}</p>
          </div>
        )}
      </div>

      <div className="px-5 py-3 border-t border-[#DDD6CC] text-[9px] text-[#7A6F68] leading-relaxed">
        {report.disclaimer} Analyses stored locally: {mem?.analysisCount ?? 1} run(s) for {report.ticker}.
        <a className="text-[#E8621A] ml-1 underline" href={`https://www.screener.in/company/${report.ticker}/`} target="_blank" rel="noreferrer">Open on Screener.in</a>
      </div>
    </div>
  );
}
