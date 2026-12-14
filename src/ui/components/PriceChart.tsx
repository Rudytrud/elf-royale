// Candlestick + volume chart (lightweight-charts, lazy). Renders only real candles.
import { useEffect, useRef } from 'react';
import type { Candle } from '../data/sources';

/** One precision for the whole chart: enough significant digits for the price magnitude. */
function adaptiveFormat(candles: Candle[], last?: number) {
  const ref = last ?? candles[candles.length - 1]?.close ?? 1;
  const precision = Math.min(10, Math.max(2, 3 - Math.floor(Math.log10(Math.abs(ref) || 1))));
  return { type: 'price' as const, precision, minMove: Math.pow(10, -precision) };
}

export default function PriceChart({ candles, lastPrice }: { candles: Candle[]; lastPrice?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el || !candles.length) return;
    let dispose = () => {};
    let dead = false;
    import('lightweight-charts').then(({ createChart, CrosshairMode }) => {
      if (dead) return;
      const chart = createChart(el, {
        autoSize: true,
        layout: { background: { color: 'transparent' }, textColor: '#c9d3f5', fontFamily: 'Nunito, system-ui, sans-serif', fontSize: 11, attributionLogo: false } as any,
        grid: { vertLines: { color: 'rgba(80,110,180,.16)' }, horzLines: { color: 'rgba(80,110,180,.16)' } },
        rightPriceScale: { borderColor: 'rgba(80,110,180,.35)', scaleMargins: { top: 0.12, bottom: 0.28 }, minimumWidth: 78, entireTextOnly: true, ticksVisible: false } as any,
        timeScale: { borderColor: 'rgba(80,110,180,.35)', timeVisible: true, secondsVisible: false },
        crosshair: { mode: CrosshairMode.Normal },
        
      });
      const series = chart.addCandlestickSeries({ upColor: '#3fd16b', downColor: '#ff5a5a', borderVisible: false, wickUpColor: '#3fd16b', wickDownColor: '#ff5a5a', priceFormat: adaptiveFormat(candles, lastPrice) });
      const sorted = [...candles].sort((a, b) => a.time - b.time).map((c) => ({ ...c, time: (c.time > 1e12 ? Math.floor(c.time / 1000) : c.time) as any }));
      series.setData(sorted);
      // The header price and the chart's price tag must agree: when the market source gives a live
      // price, the tag shows THAT price; the last candle's own tag is hidden.
      if (lastPrice !== undefined && Number.isFinite(lastPrice)) {
        series.applyOptions({ priceLineVisible: false, lastValueVisible: false });
        // live price marked on the line itself (title), not as an axis tag, so it never covers axis tick labels
        series.createPriceLine({ price: lastPrice, color: '#f7cf6b', lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: `Live ${lastPrice.toFixed(adaptiveFormat(candles, lastPrice).precision)}` });
      }
      if (sorted.some((c) => c.volume !== undefined)) {
        const vol = chart.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
        vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        vol.setData(sorted.map((c) => ({ time: c.time, value: c.volume ?? 0, color: c.close >= c.open ? 'rgba(63,209,107,.4)' : 'rgba(255,90,90,.4)' })));
      }
      chart.timeScale().fitContent();
      dispose = () => chart.remove();
    });
    return () => { dead = true; dispose(); };
  }, [candles, lastPrice]);
  // TradingView attribution is shown as a visible link under the chart (required by the lightweight-charts licence)
  return <><div ref={ref} className="chart" /><p className="cp-chart__credit">Chart by <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></p></>;
}
