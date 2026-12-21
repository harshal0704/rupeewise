import React, { useEffect, useRef, memo } from 'react';
import { useTheme } from '../context/ThemeContext';

export const TradingViewChart = memo(({ symbol = 'NSE:RELIANCE' }: { symbol?: string }) => {
  const container = useRef<HTMLDivElement>(null);
  const { resolvedIsLight } = useTheme();

  useEffect(() => {
    if (!container.current) return;

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol,
      interval: 'D',
      timezone: 'Asia/Kolkata',
      theme: resolvedIsLight ? 'light' : 'dark',
      style: '1',
      locale: 'in',
      enable_publishing: false,
      allow_symbol_change: false,
      calendar: false,
      support_host: 'https://www.tradingview.com',
    });

    container.current.innerHTML = '';
    container.current.appendChild(script);
  }, [symbol, resolvedIsLight]);

  return (
    <div
      className="tradingview-widget-container overflow-hidden rounded-2xl border border-surface-3"
      ref={container}
      style={{ height: '100%', width: '100%' }}
    >
      <div
        className="tradingview-widget-container__widget"
        style={{ height: '100%', width: '100%' }}
      />
    </div>
  );
});

TradingViewChart.displayName = 'TradingViewChart';

export default TradingViewChart;
