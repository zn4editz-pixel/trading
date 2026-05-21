'use client';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type CandlestickData, type HistogramData, type LineData, type Time, CrosshairMode, ColorType } from 'lightweight-charts';
import { useMarketData, type QuoteData } from '@/lib/MarketDataContext';
import { calculateIndicators, type OHLC, type TAIndicators } from '@/lib/technicalAnalysis';

interface ChartCandle {
  time: Time;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const TICKERS = [
  { ticker: '^NSEI', label: 'NIFTY 50' },
  { ticker: '^BSESN', label: 'SENSEX' },
  { ticker: 'RELIANCE', label: 'RELIANCE' },
  { ticker: 'TCS', label: 'TCS' },
  { ticker: 'HDFCBANK', label: 'HDFCBANK' },
  { ticker: 'INFY', label: 'INFY' },
  { ticker: 'SBIN', label: 'SBIN' },
  { ticker: 'ICICIBANK', label: 'ICICIBANK' },
  { ticker: 'BHARTIARTL', label: 'BHARTIARTL' },
  { ticker: 'ITC', label: 'ITC' },
  { ticker: 'LT', label: 'LT' },
  { ticker: 'TATASTEEL', label: 'TATASTEEL' },
  { ticker: 'AAPL', label: 'AAPL' },
  { ticker: 'MSFT', label: 'MSFT' },
  { ticker: 'NVDA', label: 'NVDA' },
];

const US_TICKERS = ['AAPL', 'MSFT', 'NVDA'];

export default function TradingChart({ marketMode = 'INDIAN' }: { marketMode?: 'INDIAN' | 'INTERNATIONAL' }) {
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

  const { getHistory, stocks, indices, connectionStatus } = useMarketData();
  const filteredTickers = useMemo(() =>
    TICKERS.filter(t =>
      marketMode === 'INDIAN' ? !US_TICKERS.includes(t.ticker) : US_TICKERS.includes(t.ticker) || t.ticker.startsWith('^')
    ), [marketMode]);
  const [selectedTicker, setSelectedTicker] = useState('^NSEI');
  useEffect(() => { setSelectedTicker('^NSEI'); }, [marketMode]);
  const [ohlc, setOhlc] = useState({ open: 0, high: 0, low: 0, close: 0, volume: 0, change: 0, changePercent: 0 });
  const [candles, setCandles] = useState<ChartCandle[]>([]);
  const [ta, setTa] = useState<TAIndicators | null>(null);
  const [showTickers, setShowTickers] = useState(false);
  const tickerRef = useRef<HTMLDivElement>(null);

  const quoteData: QuoteData | undefined = selectedTicker.startsWith('^') ? indices[selectedTicker] : stocks[selectedTicker];

  // Build candle history from API data
  useEffect(() => {
    const hist = getHistory(selectedTicker);
    if (!hist || hist.length < 5) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const chartCandles: ChartCandle[] = hist.map((c, i) => {
      const d = new Date(today);
      d.setDate(d.getDate() - (hist.length - i));
      while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
      return { time: (Math.floor(d.getTime() / 1000)) as Time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
    });
    setCandles(chartCandles);
  }, [getHistory, selectedTicker]);

  // Build real-time latest candle
  const latestCandle = useMemo(() => {
    if (candles.length === 0 || !quoteData?.price) return null;
    const last = candles[candles.length - 1];
    const todayTime = Math.floor(Date.now() / 1000) as Time;
    const open = quoteData.open && quoteData.open > 0 ? quoteData.open : last.close;
    const high = quoteData.high && quoteData.high > 0 ? Math.max(quoteData.high, quoteData.price) : Math.max(last.high, quoteData.price);
    const low = quoteData.low && quoteData.low > 0 ? Math.min(quoteData.low, quoteData.price) : Math.min(last.low, quoteData.price);
    return { time: todayTime, open, high, low, close: quoteData.price, volume: quoteData.volume || last.volume };
  }, [candles, quoteData]);

  // Update OHLC display
  useEffect(() => {
    if (quoteData?.price) {
      setOhlc({
        open: quoteData.open || 0, high: quoteData.high || 0, low: quoteData.low || 0,
        close: quoteData.price, volume: quoteData.volume || 0,
        change: quoteData.change || 0, changePercent: quoteData.changePercent || 0,
      });
    } else if (candles.length > 0) {
      const last = candles[candles.length - 1];
      setOhlc(prev => ({ ...prev, open: last.open, high: last.high, low: last.low, close: last.close, volume: last.volume }));
    }
  }, [quoteData, candles]);

  // Compute TA
  useEffect(() => {
    if (candles.length < 50) return;
    const ohlcArray: OHLC[] = candles.map(c => ({ open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
    setTa(calculateIndicators(ohlcArray));
  }, [candles]);

  // Initialize chart (v5 API)
  useEffect(() => {
    if (!chartContainerRef.current) return;
    if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      layout: { background: { type: ColorType.Solid, color: '#0a0e17' }, textColor: '#6b7280', fontSize: 10, fontFamily: "'JetBrains Mono', 'Fira Code', monospace" },
      grid: { vertLines: { color: '#1a2030', style: 2 }, horzLines: { color: '#1a2030', style: 2 } },
      crosshair: { mode: CrosshairMode.Magnet, vertLine: { color: '#3b82f6', width: 1, style: 2, labelBackgroundColor: '#1e293b' }, horzLine: { color: '#3b82f6', width: 1, style: 2, labelBackgroundColor: '#1e293b' } },
      rightPriceScale: { borderColor: '#1e293b', scaleMargins: { top: 0.05, bottom: 0.25 }, textColor: '#6b7280', entireTextOnly: true },
      timeScale: {
        borderColor: '#1e293b', timeVisible: true, secondsVisible: false,
        tickMarkFormatter: (time: number) => {
          const d = new Date(time * 1000);
          return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit' });
        },
      },
    });

    // Candlestick series
    candleSeriesRef.current = chart.addSeries(CandlestickSeries, {
      upColor: '#22c55e', downColor: '#ef4444', borderDownColor: '#ef4444', borderUpColor: '#22c55e',
      wickDownColor: '#ef4444', wickUpColor: '#22c55e',
      priceFormat: { type: 'price', precision: 2, minMove: 0.05 },
    });

    // Volume histogram
    volumeSeriesRef.current = chart.addSeries(HistogramSeries, {
      color: '#22c55e33', priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    volumeSeriesRef.current.priceScale().applyOptions({ scaleMargins: { top: 0.85, bottom: 0 }, visible: true });

    // Moving averages
    ma20Ref.current = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    ma50Ref.current = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    // Bollinger Bands
    bbUpperRef.current = chart.addSeries(LineSeries, { color: '#06b6d433', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    bbLowerRef.current = chart.addSeries(LineSeries, { color: '#06b6d433', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    // S/R lines
    supportLineRef.current = chart.addSeries(LineSeries, { color: '#22c55e66', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, lineStyle: 2 });
    resistanceLineRef.current = chart.addSeries(LineSeries, { color: '#ef444466', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, lineStyle: 2 });

    chartRef.current = chart;

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: chartContainerRef.current.clientWidth, height: chartContainerRef.current.clientHeight });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => { window.removeEventListener('resize', handleResize); chart.remove(); chartRef.current = null; };
  }, [selectedTicker]);

  // Update chart data
  useEffect(() => {
    if (!candleSeriesRef.current || candles.length === 0) return;
    const allCandles = latestCandle ? [...candles.slice(0, -1), latestCandle] : candles;

    candleSeriesRef.current.setData(allCandles);

    if (volumeSeriesRef.current) {
      const volData = allCandles.map(c => ({ time: c.time, value: c.volume, color: c.close >= c.open ? '#22c55e33' : '#ef444433' }));
      volumeSeriesRef.current.setData(volData);
    }

    if (allCandles.length >= 50) {
      const closes = allCandles.map(c => c.close);

      // MA20
      if (ma20Ref.current) {
        const d: LineData[] = [];
        for (let i = 19; i < closes.length; i++) {
          d.push({ time: allCandles[i].time, value: closes.slice(i - 19, i + 1).reduce((a, b) => a + b, 0) / 20 });
        }
        if (d.length > 0) ma20Ref.current.setData(d);
      }

      // MA50
      if (ma50Ref.current) {
        const d: LineData[] = [];
        for (let i = 49; i < closes.length; i++) {
          d.push({ time: allCandles[i].time, value: closes.slice(i - 49, i + 1).reduce((a, b) => a + b, 0) / 50 });
        }
        if (d.length > 0) ma50Ref.current.setData(d);
      }

      // Bollinger Bands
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

      // S/R lines
      if (ta && supportLineRef.current && ta.support > 0) {
        supportLineRef.current.setData([{ time: allCandles[0].time, value: ta.support }, { time: allCandles[allCandles.length - 1].time, value: ta.support }]);
      }
      if (ta && resistanceLineRef.current && ta.resistance > 0) {
        resistanceLineRef.current.setData([{ time: allCandles[0].time, value: ta.resistance }, { time: allCandles[allCandles.length - 1].time, value: ta.resistance }]);
      }
    }
  }, [candles, latestCandle, ta]);

  // Click outside dropdown
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (tickerRef.current && !tickerRef.current.contains(e.target as Node)) setShowTickers(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const isPositive = ohlc.close >= ohlc.open && ohlc.change >= 0;

  return (
    <div className="relative w-full h-full min-h-[520px] flex flex-col select-none rounded-2xl overflow-hidden border border-slate-800/80 bg-slate-950 shadow-2xl">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-slate-900/80 border-b border-slate-800/60 backdrop-blur-md shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="relative" ref={tickerRef}>
            <button onClick={() => setShowTickers(!showTickers)}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/80 border border-slate-700/60 rounded-lg text-sm font-bold font-mono text-white hover:bg-slate-700/60 transition-all">
              {filteredTickers.find(t => t.ticker === selectedTicker)?.label || selectedTicker}
              <svg className="w-3 h-3 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            </button>
            {showTickers && (
              <div className="absolute top-full left-0 mt-1 bg-slate-900 border border-slate-700/60 rounded-lg shadow-2xl shadow-black/50 backdrop-blur-xl z-50 min-w-[160px] max-h-[360px] overflow-y-auto">
                {filteredTickers.map(t => (
                  <button key={t.ticker} onClick={() => { setSelectedTicker(t.ticker); setShowTickers(false); }}
                    className={`w-full text-left px-3 py-2 text-[11px] font-mono transition-all hover:bg-slate-800/60 ${selectedTicker === t.ticker ? 'text-emerald-400 bg-slate-800/40' : 'text-slate-400'}`}>{t.label}</button>
                ))}
              </div>
            )}
          </div>
          <div className="h-6 w-px bg-slate-700/60 mx-1" />
          <div className="flex items-center gap-2">
            <button className="px-3 py-1.5 text-[10px] font-bold font-mono rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25 transition-all">BUY</button>
            <button className="px-3 py-1.5 text-[10px] font-bold font-mono rounded-lg bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25 transition-all">SELL</button>
          </div>
        </div>

        {/* OHLC */}
        <div className="flex items-center gap-4 text-[10px] font-mono">
          <div className="flex items-center gap-1.5"><span className="text-slate-500">O</span><span className={isPositive ? 'text-emerald-400' : 'text-red-400'}>{ohlc.open.toFixed(2)}</span></div>
          <div className="flex items-center gap-1.5"><span className="text-slate-500">H</span><span className={isPositive ? 'text-emerald-400' : 'text-red-400'}>{ohlc.high.toFixed(2)}</span></div>
          <div className="flex items-center gap-1.5"><span className="text-slate-500">L</span><span className={isPositive ? 'text-emerald-400' : 'text-red-400'}>{ohlc.low.toFixed(2)}</span></div>
          <div className="flex items-center gap-1.5"><span className="text-slate-500">C</span><span className={`font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>{ohlc.close.toFixed(2)}</span></div>
          <div className="h-4 w-px bg-slate-700/40" />
          <div className={`font-bold ${ohlc.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{ohlc.change >= 0 ? '+' : ''}{ohlc.change.toFixed(2)} ({ohlc.changePercent >= 0 ? '+' : ''}{ohlc.changePercent.toFixed(2)}%)</div>
          <div className="h-4 w-px bg-slate-700/40" />
          <div className="text-slate-500">Vol: {(ohlc.volume / 1e6).toFixed(2)}M</div>
        </div>

        {/* Signal badges */}
        <div className="flex items-center gap-3">
          {ta && (
            <span className={`text-[8px] font-bold font-mono px-2 py-0.5 rounded-full border ${ta.rsi > 60 ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : ta.rsi < 40 ? 'bg-red-500/10 text-red-400 border-red-500/30' : 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30'}`}>
              {ta.rsi > 60 ? 'Bullish' : ta.rsi < 40 ? 'Bearish' : 'Neutral'} ({ta.rsi.toFixed(0)})
            </span>
          )}
          <div className={`flex items-center gap-1.5 text-[8px] font-mono px-2 py-0.5 rounded-full border ${connectionStatus === 'live' ? 'text-emerald-400 bg-emerald-950/30 border-emerald-900/50' : 'text-slate-500 bg-slate-950/30 border-slate-800'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${connectionStatus === 'live' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
            {connectionStatus === 'live' ? 'LIVE' : connectionStatus.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="flex-1 relative">
        <div ref={chartContainerRef} className="absolute inset-0" />

        {/* Key levels overlay */}
        {ta && (
          <div className="absolute top-2 left-2 bg-slate-900/70 backdrop-blur-md border border-slate-800/50 rounded-lg p-2.5 text-[8px] font-mono space-y-1 pointer-events-none z-10 min-w-[100px]">
            <div className="text-slate-500 uppercase tracking-wider text-[7px] font-bold">Levels</div>
            <div className="text-emerald-400/80">S: {ta.support.toFixed(2)}</div>
            <div className="text-red-400/80">R: {ta.resistance.toFixed(2)}</div>
          </div>
        )}

        {/* TA indicator panel */}
        {ta && (
          <div className="absolute top-2 right-2 bg-slate-900/70 backdrop-blur-md border border-slate-800/50 rounded-lg p-2.5 text-[8px] font-mono space-y-1 pointer-events-none z-10 min-w-[110px]">
            <div className="text-slate-500 uppercase tracking-wider text-[7px] font-bold">Indicators</div>
            <div className="flex justify-between"><span className="text-slate-500">RSI</span><span className={ta.rsi > 60 ? 'text-emerald-400' : ta.rsi < 40 ? 'text-red-400' : 'text-yellow-400'}>{ta.rsi.toFixed(1)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ADX</span><span className="text-blue-400">{ta.adx.toFixed(1)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ATR</span><span className="text-slate-300">{ta.atr.toFixed(2)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">ST</span><span className={ta.supertrend.direction === 'up' ? 'text-emerald-400' : 'text-red-400'}>{ta.supertrend.direction.toUpperCase()}</span></div>
          </div>
        )}

        {/* AI prediction marker */}
        {ta && ta.rsi > 50 && ta.adx > 25 && (
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 bg-yellow-500/10 backdrop-blur-md border border-yellow-500/30 rounded-lg px-3 py-1.5 text-[9px] font-mono text-yellow-400 pointer-events-none z-10 flex items-center gap-2">
            <span>🤖</span>
            <span>AI View: {ta.supertrend.direction === 'up' ? 'Bullish' : 'Bearish'} — RSI {ta.rsi.toFixed(0)}, ADX {ta.adx.toFixed(0)}</span>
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
