// Candlestick + volume chart (lightweight-charts, lazy). Renders only real candles.
import { useEffect, useRef } from 'react';
import type { Candle } from '../data/sources';

export default function PriceChart({ candles }: { candles: Candle[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || !candles.length) return;
    let dispose = () => {};
    let dead = false;
    import('lightweight-charts').then(({ createChart, CrosshairMode }) => {
      if (dead) return;
      const chart = createChart(el, {
        autoSize: true,
        layout: { background: { color: 'transparent' }, textColor: '#c9d3f5', fontFamily: 'Nunito, system-ui, sans-serif', fontSize: 12, attributionLogo: false } as any,
        grid: { vertLines: { color: 'rgba(80,110,180,.16)' }, horzLines: { color: 'rgba(80,110,180,.16)' } },
        rightPriceScale: { borderColor: 'rgba(80,110,180,.35)', scaleMargins: { top: 0.12, bottom: 0.28 }, minimumWidth: 78 },
        timeScale: { borderColor: 'rgba(80,110,180,.35)', timeVisible: true, secondsVisible: false },
        crosshair: { mode: CrosshairMode.Normal },
        localization: { priceFormatter: (p: number) => (p < 0.01 ? p.toPrecision(3) : p.toFixed(4)) },
      });
      const series = chart.addCandlestickSeries({ upColor: '#3fd16b', downColor: '#ff5a5a', borderVisible: false, wickUpColor: '#3fd16b', wickDownColor: '#ff5a5a', priceFormat: { type: 'price', precision: 8, minMove: 0.00000001 } });
      const sorted = [...candles].sort((a, b) => a.time - b.time).map((c) => ({ ...c, time: (c.time > 1e12 ? Math.floor(c.time / 1000) : c.time) as any }));
      series.setData(sorted);
      series.applyOptions({ priceLineVisible: true, lastValueVisible: true });
      if (sorted.some((c) => c.volume !== undefined)) {
        const vol = chart.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
        vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        vol.setData(sorted.map((c) => ({ time: c.time, value: c.volume ?? 0, color: c.close >= c.open ? 'rgba(63,209,107,.55)' : 'rgba(255,90,90,.55)' })));
      }
      chart.timeScale().fitContent();
      dispose = () => chart.remove();
    });
    return () => { dead = true; dispose(); };
  }, [candles]);
  // TradingView attribution is shown as a visible link under the chart (required by the lightweight-charts licence)
  return <><div ref={ref} className="chart" /><p className="cp-chart__credit">Chart by <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></p></>;
}
