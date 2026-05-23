'use client';
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type LineData, type Time, CrosshairMode, ColorType } from 'lightweight-charts';
import { useMarketData, type QuoteData } from '@/lib/MarketDataContext';
import { calculateIndicators, type OHLC, type TAIndicators } from '@/lib/technicalAnalysis';
import { ALL_TICKERS, INTERNATIONAL_TICKERS, INDEX_SYMBOLS, INDEX_NAMES, getTickerName, tickerToYahoo } from '@/lib/marketConfig';
import { detectPatterns, generatePatternSignal, type CandlePattern } from '@/lib/patternDetection';

interface ChartCandle { time: Time; open: number; high: number; low: number; close: number; volume: number; }
interface StockOption { ticker: string; label: string; isIndex: boolean; }

const INDEX_OPTIONS: StockOption[] = INDEX_SYMBOLS.map(s => ({ ticker: s, label: INDEX_NAMES[s] || s, isIndex: true }));
const STOCK_OPTIONS: StockOption[] = ALL_TICKERS.map(t => ({ ticker: t, label: `${t} — ${getTickerName(t)}`, isIndex: false }));
const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d', '1wk', '1mo'] as const;
type Timeframe = typeof TIMEFRAMES[number];

const TIMEFRAME_GROUPS = [
  { label: 'Min', items: ['1m', '5m', '15m'] as Timeframe[] },
  { label: 'Hr', items: ['1h', '4h'] as Timeframe[] },
  { label: 'Day', items: ['1d', '1wk', '1mo'] as Timeframe[] },
];

const REFRESH_MS: Record<string, number> = {
  '1m': 5_000, '5m': 10_000, '15m': 15_000, '1h': 30_000,
  '4h': 60_000, '1d': 30_000, '1wk': 120_000, '1mo': 120_000,
};
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  return fetch(url).then(r => {
    if (!r.ok && retries > 0) {
      return new Promise<Response>(resolve => setTimeout(resolve, RETRY_DELAY_MS)).then(() => fetchWithRetry(url, retries - 1));
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  });
}

function makeSearchOptions(query: string): StockOption[] {
  const q = query.toUpperCase();
  if (!q) return [];
  return [...INDEX_OPTIONS, ...STOCK_OPTIONS]
    .filter(s => s.ticker.toUpperCase().includes(q) || s.label.toUpperCase().includes(q))
    .slice(0, 20);
}

function getWatchlist(): string[] {
  try { return JSON.parse(localStorage.getItem('watchlist') || '[]'); } catch { return []; }
}

function saveWatchlist(list: string[]) {
  localStorage.setItem('watchlist', JSON.stringify(list));
}

export default function TradingChart() {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ma20Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const ma50Ref = useRef<ISeriesApi<'Line'> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const supportLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const resistanceLineRef = useRef<ISeriesApi<'Line'> | null>(null);

  const { getHistory, stocks, indices, connectionStatus, pricesStreaming } = useMarketData();
  const [selectedTicker, setSelectedTicker] = useState('^NSEI');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const [candles, setCandles] = useState<ChartCandle[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [timeframe, setTimeframe] = useState<Timeframe>('1d');
  const [watchlist, setWatchlist] = useState<string[]>(getWatchlist);
  const [showWatchlist, setShowWatchlist] = useState(false);
  const [showAIPanel, setShowAIPanel] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const timeframeRef = useRef(timeframe);
  timeframeRef.current = timeframe;
  const [lastUpdated, setLastUpdated] = useState(0);
  const liveCandleRef = useRef<{ time: Time; open: number; high: number; low: number; close: number } | null>(null);
  const cancellerRef = useRef(false);

  const quoteData: QuoteData | undefined = selectedTicker.startsWith('^') ? indices[selectedTicker] : stocks[selectedTicker];

  function toChartCandles(hist: OHLC[]): ChartCandle[] {
    const seen = new Set<number>();
    const out: ChartCandle[] = [];
    for (const c of hist) {
      if (c.date == null) continue;
      if (seen.has(c.date)) continue;
      seen.add(c.date);
      out.push({ time: c.date as Time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume });
    }
    return out;
  }

  // Derived: ohlc from quote data or candles
  const ohlc = useMemo(() => {
    if (quoteData?.price) {
      return { open: quoteData.open || 0, high: quoteData.high || 0, low: quoteData.low || 0, close: quoteData.price, volume: quoteData.volume || 0, change: quoteData.change || 0, changePercent: quoteData.changePercent || 0 };
    }
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      return { open: last.open, high: last.high, low: last.low, close: last.close, volume: last.volume, change: 0, changePercent: 0 };
    }
    return { open: 0, high: 0, low: 0, close: 0, volume: 0, change: 0, changePercent: 0 };
  }, [quoteData, candles]);

  // Derived: TA and patterns from candles
  const ta = useMemo(() => {
    if (candles.length < 50) return null;
    return calculateIndicators(candles.map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })));
  }, [candles]);

  const patterns = useMemo(() => {
    if (candles.length < 50) return [];
    return detectPatterns(candles.map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })));
  }, [candles]);

  const latestCandle = useMemo(() => {
    if (candles.length === 0) return null;
    const last = candles[candles.length - 1];
    if (!quoteData?.price) return null;
    const currentTime = last.time;
    if (!liveCandleRef.current || liveCandleRef.current.time !== currentTime) {
      liveCandleRef.current = { time: currentTime, open: last.open, high: last.high, low: last.low, close: last.close };
    }
    const ref = liveCandleRef.current;
    ref.high = Math.max(ref.high, quoteData.price);
    ref.low = Math.min(ref.low, quoteData.price);
    ref.close = quoteData.price;
    return { time: ref.time as Time, open: ref.open, high: ref.high, low: ref.low, close: ref.close, volume: quoteData.volume || last.volume };
  }, [candles, quoteData]);

  // Fetch history with retry, cancellation, and error state
  useEffect(() => {
    cancellerRef.current = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    liveCandleRef.current = null;
    setCandles([]);
    setLastUpdated(0);
    setFetchError(null);

    const fetchHistory = () => {
      if (cancellerRef.current) return;
      if (['1m', '5m', '15m', '1h', '4h'].includes(timeframe)) {
        // intraday must fetch from API
      } else {
        const hist = getHistory(selectedTicker);
        if (hist && hist.length >= 5 && timeframe === '1d') {
          setCandles(toChartCandles(hist));
          setLastUpdated(Date.now());
          return;
        }
      }
      setHistoryLoading(true);
      setFetchError(null);
      const yahooSym = selectedTicker.startsWith('^') ? selectedTicker : tickerToYahoo(selectedTicker);
      fetchWithRetry(`/api/history?symbol=${encodeURIComponent(yahooSym)}&interval=${timeframe}`)
        .then(r => r.json())
        .then(data => {
          if (cancellerRef.current) return;
          if (data.candles && data.candles.length >= 5) {
            setCandles(toChartCandles(data.candles));
            setLastUpdated(Date.now());
          } else {
            setFetchError('Insufficient data for this timeframe');
          }
        })
        .catch((err: Error) => {
          if (!cancellerRef.current) setFetchError(err.message || 'Failed to load chart data');
        })
        .finally(() => { if (!cancellerRef.current) setHistoryLoading(false); });
    };

    fetchHistory();

    const intervalMs = REFRESH_MS[timeframe] || 60_000;
    const scheduleNext = () => {
      if (cancellerRef.current) return;
      pollTimer = setTimeout(() => {
        if (cancellerRef.current) return;
        fetchHistory();
        scheduleNext();
      }, intervalMs);
    };
    scheduleNext();

    return () => { cancellerRef.current = true; if (pollTimer) clearTimeout(pollTimer); };
  }, [getHistory, selectedTicker, timeframe]);

  // Create chart once on mount — ResizeObserver for proper container tracking
  useEffect(() => {
    if (!chartContainerRef.current) return;
    if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }

    const container = chartContainerRef.current;
    const chart = createChart(container, {
      width: container.clientWidth, height: container.clientHeight,
      layout: { background: { type: ColorType.Solid, color: '#0a0e17' }, textColor: '#6b7280', fontSize: 10, fontFamily: "'JetBrains Mono', 'Fira Code', monospace" },
      grid: { vertLines: { color: '#1a2030', style: 2 }, horzLines: { color: '#1a2030', style: 2 } },
      crosshair: { mode: CrosshairMode.Magnet, vertLine: { color: '#3b82f6', width: 1, style: 2, labelBackgroundColor: '#1e293b' }, horzLine: { color: '#3b82f6', width: 1, style: 2, labelBackgroundColor: '#1e293b' } },
      rightPriceScale: { borderColor: '#1e293b', scaleMargins: { top: 0.05, bottom: 0.25 }, textColor: '#6b7280', entireTextOnly: true },
      timeScale: { borderColor: '#1e293b', timeVisible: true, secondsVisible: ['1m', '5m'].includes(timeframe), tickMarkFormatter: (time: number) => { const d = new Date(time * 1000); const tf = timeframeRef.current; return ['1m','5m','15m','1h','4h'].includes(tf) ? d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}) : d.toLocaleDateString('en-IN',{day:'2-digit',month:'2-digit'}); } },
    });
    candleSeriesRef.current = chart.addSeries(CandlestickSeries, { upColor: '#22c55e', downColor: '#ef4444', borderDownColor: '#ef4444', borderUpColor: '#22c55e', wickDownColor: '#ef4444', wickUpColor: '#22c55e', priceFormat: { type: 'price', precision: 2, minMove: 0.05 } });
    volumeSeriesRef.current = chart.addSeries(HistogramSeries, { color: '#22c55e33', priceFormat: { type: 'volume' }, priceScaleId: 'volume' });
    volumeSeriesRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.85, bottom: 0 }, visible: true });
    ma20Ref.current = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    ma50Ref.current = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    bbUpperRef.current = chart.addSeries(LineSeries, { color: '#06b6d433', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    bbLowerRef.current = chart.addSeries(LineSeries, { color: '#06b6d433', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    supportLineRef.current = chart.addSeries(LineSeries, { color: '#22c55e66', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, lineStyle: 2 });
    resistanceLineRef.current = chart.addSeries(LineSeries, { color: '#ef444466', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, lineStyle: 2 });
    chartRef.current = chart;

    const ro = new ResizeObserver(entries => {
      for (const e of entries) {
        const { width, height } = e.contentRect;
        if (chartRef.current && width > 0 && height > 0) chartRef.current.applyOptions({ width, height });
      }
    });
    ro.observe(container);

    return () => { ro.disconnect(); chart.remove(); chartRef.current = null; candleSeriesRef.current = null; volumeSeriesRef.current = null; ma20Ref.current = null; ma50Ref.current = null; bbUpperRef.current = null; bbLowerRef.current = null; supportLineRef.current = null; resistanceLineRef.current = null; };
  }, []); // only mount/unmount

  // Update timeScale seconds option when timeframe changes
  useEffect(() => {
    chartRef.current?.timeScale().applyOptions({ secondsVisible: ['1m', '5m'].includes(timeframe) });
  }, [timeframe]);

  // Toggle volume visibility
  useEffect(() => { volumeSeriesRef.current?.applyOptions({ visible: showVolume }); }, [showVolume]);

  useEffect(() => {
    if (!candleSeriesRef.current || candles.length === 0) return;
    let allCandles: ChartCandle[];
    if (latestCandle) {
      const last = candles[candles.length - 1];
      if (last.time === latestCandle.time) {
        allCandles = [...candles.slice(0, -1), latestCandle];
      } else {
        allCandles = [...candles, latestCandle];
      }
    } else {
      allCandles = candles;
    }
    candleSeriesRef.current.setData(allCandles);
    if (volumeSeriesRef.current) volumeSeriesRef.current.setData(allCandles.map(c => ({ time: c.time, value: c.volume, color: c.close >= c.open ? '#22c55e33' : '#ef444433' })));
    if (allCandles.length >= 50) {
      const closes = allCandles.map(c => c.close);
      if (ma20Ref.current) {
        const d: LineData[] = [];
        for (let i = 19; i < closes.length; i++) d.push({ time: allCandles[i].time, value: closes.slice(i - 19, i + 1).reduce((a, b) => a + b, 0) / 20 });
        if (d.length > 0) ma20Ref.current.setData(d);
      }
      if (ma50Ref.current) {
        const d: LineData[] = [];
        for (let i = 49; i < closes.length; i++) d.push({ time: allCandles[i].time, value: closes.slice(i - 49, i + 1).reduce((a, b) => a + b, 0) / 50 });
        if (d.length > 0) ma50Ref.current.setData(d);
      }
      if (bbUpperRef.current && bbLowerRef.current) {
        const up: LineData[] = []; const lo: LineData[] = [];
        for (let i = 19; i < closes.length; i++) {
          const slice = closes.slice(i - 19, i + 1);
          const mean = slice.reduce((a, b) => a + b, 0) / 20;
          const std = Math.sqrt(slice.reduce((s, v) => s + (v - mean) ** 2, 0) / 20);
          up.push({ time: allCandles[i].time, value: mean + 2 * std });
          lo.push({ time: allCandles[i].time, value: mean - 2 * std });
        }
        if (up.length > 0) bbUpperRef.current.setData(up);
        if (lo.length > 0) bbLowerRef.current.setData(lo);
      }
      if (ta && supportLineRef.current && ta.support > 0) supportLineRef.current.setData([{ time: allCandles[0].time, value: ta.support }, { time: allCandles[allCandles.length - 1].time, value: ta.support }]);
      if (ta && resistanceLineRef.current && ta.resistance > 0) resistanceLineRef.current.setData([{ time: allCandles[0].time, value: ta.resistance }, { time: allCandles[allCandles.length - 1].time, value: ta.resistance }]);
    }
  }, [candles, latestCandle, ta]);

  useEffect(() => {
    function handleClick(e: MouseEvent) { if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowSearch(false); }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const toggleWatchlist = useCallback((ticker: string) => {
    setWatchlist(prev => {
      const next = prev.includes(ticker) ? prev.filter(t => t !== ticker) : [...prev, ticker];
      saveWatchlist(next);
      return next;
    });
  }, []);

  const searchResults = useMemo(() => makeSearchOptions(searchQuery), [searchQuery]);
  const isUp = ohlc.close >= ohlc.open;       // current candle direction
  const isGreen = ohlc.change >= 0;            // daily P&L direction
  const selectedLabel = INDEX_NAMES[selectedTicker] || getTickerName(selectedTicker) || selectedTicker;
  const patternSignal = useMemo(() => candles.length >= 3 ? generatePatternSignal(selectedTicker, candles.map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }))) : null, [candles, selectedTicker]);

  return (
    <div className="relative w-full h-full flex flex-col select-none rounded-2xl overflow-hidden border border-slate-800/80 bg-slate-950 shadow-2xl">
      {/* Top bar */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 px-2 sm:px-3 py-1.5 sm:py-2 bg-slate-900/80 border-b border-slate-800/60 backdrop-blur-md shrink-0 z-10">
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap sm:flex-nowrap">
          {/* Search */}
          <div className="relative" ref={searchRef}>
            <input value={showSearch ? searchQuery : `${selectedTicker} — ${selectedLabel}`}
              onChange={e => { setSearchQuery(e.target.value); setShowSearch(true); }}
              onFocus={() => { setSearchQuery(''); setShowSearch(true); }}
              placeholder="Search stock..."
              className="w-32 sm:w-36 md:w-48 px-2 sm:px-3 py-1 sm:py-1.5 bg-slate-800/80 border border-slate-700/60 rounded-lg text-[10px] sm:text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/20 cursor-pointer" />
            {showSearch && (
              <div className="absolute top-full left-0 mt-1 bg-slate-900 border border-slate-700/60 rounded-lg shadow-2xl shadow-black/50 backdrop-blur-xl z-50 min-w-[280px] sm:min-w-[360px] max-h-[300px] sm:max-h-[400px] overflow-y-auto">
                {searchResults.length === 0 && searchQuery.length > 0 && (
                  <div className="px-3 py-4 text-[10px] font-mono text-slate-500 text-center">No matches</div>
                )}
                {searchResults.length === 0 && searchQuery.length === 0 && (
                  <div className="px-3 py-1.5 text-[8px] font-mono text-slate-600">
                    <div className="font-bold text-slate-500 px-3 py-1 uppercase tracking-wider">Indices</div>
                    {INDEX_OPTIONS.map(s => (
                      <button key={s.ticker} onClick={() => { setSelectedTicker(s.ticker); setShowSearch(false); setSearchQuery(''); }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] font-mono transition-all hover:bg-slate-800/60 ${selectedTicker === s.ticker ? 'text-emerald-400 bg-slate-800/40' : 'text-slate-400'}`}>{s.label}</button>
                    ))}
                    <div className="font-bold text-slate-500 px-3 py-1 mt-1 uppercase tracking-wider border-t border-slate-800/50 pt-2">Watchlist ({watchlist.length})</div>
                    {watchlist.length === 0 && <div className="text-slate-600 px-3 py-2 text-[9px]">Click ★ to add stocks to your watchlist</div>}
                    {watchlist.map(t => (
                      <button key={t} onClick={() => { setSelectedTicker(t); setShowSearch(false); setSearchQuery(''); }}
                        className={`w-full text-left px-3 py-1.5 text-[11px] font-mono transition-all hover:bg-slate-800/60 flex items-center justify-between ${selectedTicker === t ? 'text-emerald-400 bg-slate-800/40' : 'text-slate-400'}`}>
                        <span>{t} — {getTickerName(t)}</span>
                        <span className="text-yellow-400 text-[8px]">★</span>
                      </button>
                    ))}
                    <div className="font-bold text-slate-500 px-3 py-1 mt-1 uppercase tracking-wider border-t border-slate-800/50 pt-2">Stocks ({ALL_TICKERS.length})</div>
                    <div className="text-slate-600 px-3 py-2 text-[9px]">Type to search all stocks...</div>
                  </div>
                )}
                {searchResults.map(s => (
                  <button key={s.ticker} onClick={() => { setSelectedTicker(s.ticker); setShowSearch(false); setSearchQuery(''); }}
                    className={`w-full text-left px-3 py-2 text-[11px] font-mono transition-all hover:bg-slate-800/60 flex items-center justify-between ${selectedTicker === s.ticker ? 'text-emerald-400 bg-slate-800/40' : 'text-slate-400'}`}>
                    <span>{s.isIndex ? s.label : s.ticker}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[8px] text-slate-600">{s.isIndex ? 'INDEX' : (INTERNATIONAL_TICKERS.includes(s.ticker) ? 'US' : 'NSE')}</span>
                      <button onClick={e => { e.stopPropagation(); toggleWatchlist(s.ticker); }}
                        className={`text-[10px] ${watchlist.includes(s.ticker) ? 'text-yellow-400' : 'text-slate-700 hover:text-slate-500'}`}
                        aria-label={`${watchlist.includes(s.ticker) ? 'Remove from' : 'Add to'} watchlist`}>
                        {watchlist.includes(s.ticker) ? '★' : '☆'}
                      </button>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Watchlist button */}
          <button onClick={() => setShowWatchlist(!showWatchlist)}
            className="relative px-1.5 sm:px-2 py-1 sm:py-1.5 text-[9px] sm:text-[10px] font-mono rounded-lg bg-slate-800/60 border border-slate-700/60 text-slate-400 hover:text-yellow-400 hover:border-yellow-500/40 transition-all"
            aria-label={`${showWatchlist ? 'Hide' : 'Show'} watchlist (${watchlist.length} items)`}>
            ★ <span className="text-[7px] sm:text-[8px]">{watchlist.length}</span>
          </button>

          {/* Timeframe selector — professional grouped intervals */}
          <div className="flex bg-slate-800/60 border border-slate-700/60 rounded-lg p-0.5 divide-x divide-slate-700/40">
            {TIMEFRAME_GROUPS.map((group, gi) => (
              <div key={group.label} className="flex items-center gap-0.5 px-0.5">
                {group.items.map(tf => (
                  <button key={tf} onClick={() => setTimeframe(tf)}
                    className={`px-1 sm:px-1.5 py-0.5 sm:py-1 text-[7px] sm:text-[9px] font-bold font-mono rounded-md transition-all ${
                      timeframe === tf
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'text-slate-500 hover:text-white hover:bg-slate-700/40'
                    }`}>
                    {tf.toUpperCase()}
                  </button>
                ))}
              </div>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <button className="px-2 sm:px-3 py-1 sm:py-1.5 text-[9px] sm:text-[10px] font-bold font-mono rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-all">BUY</button>
            <button className="px-2 sm:px-3 py-1 sm:py-1.5 text-[9px] sm:text-[10px] font-bold font-mono rounded-lg bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25 transition-all">SELL</button>
          </div>
        </div>

        {/* OHLC + real-time freshness */}
        <div className="hidden xs:flex items-center gap-2 sm:gap-3 text-[8px] sm:text-[10px] font-mono">
          {historyLoading ? (
            <span className="text-slate-500 text-[8px] animate-pulse">Loading...</span>
          ) : (
            <>
              <div className="flex items-center gap-1"><span className="text-slate-500">O</span><span className={isUp ? 'text-emerald-400' : 'text-red-400'}>{ohlc.open.toFixed(2)}</span></div>
              <div className="flex items-center gap-1"><span className="text-slate-500">H</span><span className={isUp ? 'text-emerald-400' : 'text-red-400'}>{ohlc.high.toFixed(2)}</span></div>
              <div className="flex items-center gap-1"><span className="text-slate-500">L</span><span className={isUp ? 'text-emerald-400' : 'text-red-400'}>{ohlc.low.toFixed(2)}</span></div>
              <div className="flex items-center gap-1"><span className="text-slate-500">C</span><span className={`font-bold ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>{ohlc.close.toFixed(2)}</span></div>
              <div className="hidden sm:block h-3 w-px bg-slate-700/40" />
              <div className={`hidden sm:block font-bold ${isGreen ? 'text-emerald-400' : 'text-red-400'}`}>{ohlc.change >= 0 ? '+' : ''}{ohlc.change.toFixed(2)} ({ohlc.changePercent >= 0 ? '+' : ''}{ohlc.changePercent.toFixed(2)}%)</div>
              <div className="hidden md:block text-slate-500">Vol: {(ohlc.volume / 1e6).toFixed(2)}M</div>
              {lastUpdated > 0 && (
                <div className="hidden lg:flex items-center gap-1 text-[7px] text-slate-600">
                  <span className={`h-1 w-1 rounded-full ${Date.now() - lastUpdated < 10000 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
                  {Date.now() - lastUpdated < 1000 ? 'now' : `${Math.round((Date.now() - lastUpdated) / 1000)}s ago`}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button onClick={() => setShowVolume(!showVolume)}
            className={`px-2 py-1 text-[8px] font-mono rounded-lg border transition-all ${showVolume ? 'bg-slate-800/60 text-slate-400 border-slate-700/50' : 'bg-slate-800/30 text-slate-600 border-slate-800'}`}
            aria-label={`${showVolume ? 'Hide' : 'Show'} volume`}>
            VOL
          </button>
          <button onClick={() => setShowAIPanel(!showAIPanel)}
            className={`px-2 py-1 text-[8px] font-mono rounded-lg border transition-all ${showAIPanel ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-slate-800/40 text-slate-500 border-slate-700/40'}`}
            aria-label={`${showAIPanel ? 'Hide' : 'Show'} AI analysis panel`}>
            {showAIPanel ? '🧠 AI' : '🤖 AI'}
          </button>
          {ta && (
            <span className={`text-[8px] font-bold font-mono px-2 py-0.5 rounded-full border ${ta.rsi > 60 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : ta.rsi < 40 ? 'bg-red-500/10 text-red-400 border-red-500/30' : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'}`}>
              {ta.rsi > 60 ? 'Bullish' : ta.rsi < 40 ? 'Bearish' : 'Neutral'} ({ta.rsi.toFixed(0)})
            </span>
          )}
          <div className={`flex items-center gap-1.5 text-[8px] font-mono px-2 py-0.5 rounded-full border ${
            connectionStatus === 'disconnected' ? 'text-red-400 bg-red-950/30 border-red-900/50'
              : !pricesStreaming ? 'text-amber-400 bg-amber-950/30 border-amber-900/50'
              : Date.now() - lastUpdated < 15000 ? 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50'
              : 'text-slate-500 bg-slate-950/30 border-slate-800'
          }`}>
            <span className={`h-1.5 w-1.5 rounded-full ${
              connectionStatus === 'disconnected' ? 'bg-red-500'
                : !pricesStreaming ? 'bg-amber-500'
                : Date.now() - lastUpdated < 15000 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'
            }`} />
            {connectionStatus === 'disconnected' ? 'OFFLINE'
              : !pricesStreaming ? 'CLOSED'
              : Date.now() - lastUpdated < 5000 ? '◉ LIVE'
              : Date.now() - lastUpdated < 60000 ? 'RT' : 'STALE'}
          </div>
        </div>
      </div>

      {/* Watchlist dropdown */}
      {showWatchlist && (
        <div className="absolute top-12 left-36 bg-slate-900 border border-slate-700/60 rounded-lg shadow-2xl shadow-black/50 backdrop-blur-xl z-50 w-[280px] max-h-[360px] overflow-y-auto">
          <div className="text-[8px] font-bold text-slate-500 uppercase tracking-wider px-3 py-2 border-b border-slate-800">Watchlist ({watchlist.length})</div>
          {watchlist.length === 0 && <div className="px-3 py-4 text-[9px] text-slate-600 text-center font-mono">Your watchlist is empty. Click ☆ on any stock to add it.</div>}
          {watchlist.map(t => {
            const q = stocks[t];
            return (
              <div key={t} className="flex items-center justify-between px-3 py-2 hover:bg-slate-800/40 cursor-pointer transition-all"
                onClick={() => { setSelectedTicker(t); setShowWatchlist(false); }}>
                <div>
                  <div className="text-[11px] font-mono font-bold text-white">{t}</div>
                  <div className="text-[7px] text-slate-600">{getTickerName(t)}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-mono font-bold text-white">{q?.price ? `$${q.price.toFixed(2)}` : '—'}</div>
                  {q && <div className={`text-[8px] font-mono font-bold ${q.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{q.change >= 0 ? '+' : ''}{q.changePercent.toFixed(2)}%</div>}
                </div>
                <button onClick={e => { e.stopPropagation(); toggleWatchlist(t); }} className="text-yellow-400 text-[9px] ml-2 hover:text-yellow-300">★</button>
              </div>
            );
          })}
        </div>
      )}

      {/* Chart */}
      <div className="flex-1 relative">
        <div ref={chartContainerRef} className="absolute inset-0" />

        {/* Error overlay */}
        {fetchError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm z-20">
            <div className="text-center">
              <div className="text-red-400 text-[11px] font-mono mb-1">⚠ {fetchError}</div>
              <div className="text-slate-500 text-[8px] font-mono">Retrying automatically…</div>
            </div>
          </div>
        )}

        {/* S/R levels overlay */}
        {ta && (
          <div className="absolute top-2 left-2 bg-slate-900/70 backdrop-blur-md border border-slate-800/50 rounded-lg p-2.5 text-[8px] font-mono space-y-1 pointer-events-none z-10 min-w-[100px]">
            <div className="text-slate-500 uppercase tracking-wider text-[7px] font-bold">Levels</div>
            <div className="text-emerald-400/80">S: {ta.support.toFixed(2)}</div>
            <div className="text-red-400/80">R: {ta.resistance.toFixed(2)}</div>
          </div>
        )}

        {/* TA indicators */}
        {ta && (
          <div className="absolute top-2 right-36 bg-slate-900/70 backdrop-blur-md border border-slate-800/50 rounded-lg p-2.5 text-[8px] font-mono space-y-1 pointer-events-none z-10 min-w-[110px]">
            <div className="text-slate-500 uppercase tracking-wider text-[7px] font-bold">Indicators</div>
            <div className="flex justify-between"><span className="text-slate-500">RSI</span><span className={ta.rsi > 60 ? 'text-emerald-400' : ta.rsi < 40 ? 'text-red-400' : 'text-yellow-400'}>{ta.rsi.toFixed(1)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ADX</span><span className="text-blue-400">{ta.adx.toFixed(1)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ATR</span><span className="text-slate-300">{ta.atr.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ST</span><span className={ta.supertrend.direction === 'up' ? 'text-emerald-400' : 'text-red-400'}>{ta.supertrend.direction.toUpperCase()}</span></div>
          </div>
        )}

        {/* AI Insight Panel */}
        {showAIPanel && (patternSignal || ta) && (
          <div className="absolute top-2 right-2 bg-slate-900/80 backdrop-blur-md border border-slate-700/60 rounded-lg p-3 z-10 min-w-[200px] max-w-[240px] shadow-2xl shadow-black/40">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[7px] font-bold text-emerald-400 uppercase tracking-wider font-mono">🧠 AI Insight</span>
              <button onClick={() => setShowAIPanel(false)} className="text-slate-600 hover:text-slate-400 text-[8px]">✕</button>
            </div>

            {/* Pattern signals */}
            {patternSignal && patternSignal.patterns.length > 0 && (
              <div className="mb-2">
                <div className={`text-[8px] font-bold font-mono px-1.5 py-0.5 rounded border inline-block mb-1 ${
                  patternSignal.netDirection === 'BULLISH' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-900/40' :
                  patternSignal.netDirection === 'BEARISH' ? 'bg-red-500/15 text-red-400 border-red-900/40' :
                  'bg-slate-500/15 text-slate-400 border-slate-700'
                }`}>
                  {patternSignal.netDirection} Bias {patternSignal.netConfidence}%
                </div>
                {patternSignal.patterns.slice(0, 3).map((p, i) => (
                  <div key={i} className="text-[7px] font-mono text-slate-300 flex items-start gap-1 py-0.5">
                    <span className={`shrink-0 mt-0.5 ${p.direction === 'BULLISH' ? 'text-emerald-400' : p.direction === 'BEARISH' ? 'text-red-400' : 'text-yellow-400'}`}>
                      {p.direction === 'BULLISH' ? '▲' : p.direction === 'BEARISH' ? '▼' : '◆'}
                    </span>
                    <span><b>{p.name}</b> — {p.description}</span>
                  </div>
                ))}
              </div>
            )}

            {/* TA-based direction */}
            {ta && (
              <div className="space-y-1 text-[7px] font-mono border-t border-slate-800/60 pt-2 mt-1">
                <div className="flex justify-between"><span className="text-slate-500">Trend</span><span className={ta.supertrend.direction === 'up' ? 'text-emerald-400' : 'text-red-400'}>{ta.supertrend.direction.toUpperCase()}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Momentum</span><span className={ta.macd.histogram > 0 ? 'text-emerald-400' : 'text-red-400'}>{ta.macd.histogram > 0 ? 'Bullish' : 'Bearish'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Volatility</span><span className={ta.bollinger.width > 8 ? 'text-red-400' : 'text-slate-300'}>{ta.bollinger.width.toFixed(1)}%</span></div>
                {patternSignal && patternSignal.patterns.length === 0 && (
                  <div className="text-slate-600 pt-1">No candlestick patterns detected</div>
                )}
                <div className="text-slate-600 mt-1 text-[6px]">
                  Confidence: <span className="text-white">{patternSignal?.netConfidence || ta ? Math.round(Math.min(ta.adx * 1.5 + 20, 85)) : 0}%</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI View bar */}
        {ta && ta.rsi > 50 && ta.adx > 25 && (
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 bg-yellow-500/10 backdrop-blur-md border border-yellow-500/30 rounded-lg px-3 py-1.5 text-[9px] font-mono text-yellow-400 pointer-events-none z-10 flex items-center gap-2">
            <span>🤖</span>
            <span>AI View: {ta.supertrend.direction === 'up' ? 'Bullish' : 'Bearish'} — RSI {ta.rsi.toFixed(0)}, ADX {ta.adx.toFixed(0)}</span>
            {patternSignal && patternSignal.patterns.length > 0 && (
              <span className="text-emerald-400">| {patternSignal.primaryPattern?.name} ({patternSignal.netConfidence}%)</span>
            )}
          </div>
        )}

        {/* Legend */}
        <div className="absolute bottom-2 left-2 flex items-center gap-3 text-[7px] font-mono pointer-events-none z-10">
          <span className="flex items-center gap-1"><span className="w-3 h-px bg-blue-500" /> MA20</span>
          <span className="flex items-center gap-1"><span className="w-3 h-px bg-purple-500" /> MA50</span>
          <span className="flex items-center gap-1"><span className="w-3 h-px border-t border-dashed border-cyan-500/40" /> BB</span>
          <span className="flex items-center gap-1"><span className="w-3 h-px border-t border-dashed border-emerald-500/40" /> Sup</span>
          <span className="flex items-center gap-1"><span className="w-3 h-px border-t border-dashed border-red-500/40" /> Res</span>
        </div>
      </div>
    </div>
  );
}
