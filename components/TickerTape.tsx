import React, { useEffect, useRef, memo } from 'react';
import { useTheme } from '../context/ThemeContext';

export const TickerTape = memo(() => {
  const container = useRef<HTMLDivElement>(null);
  const { resolvedIsLight } = useTheme();

  useEffect(() => {
    if (!container.current) return;

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      symbols: [
        { description: 'Nifty 50', proName: 'NSE:NIFTY' },
        { description: 'Sensex', proName: 'BSE:SENSEX' },
        { description: 'Bank Nifty', proName: 'NSE:BANKNIFTY' },
        { description: 'Reliance', proName: 'NSE:RELIANCE' },
        { description: 'TCS', proName: 'NSE:TCS' },
        { description: 'HDFC Bank', proName: 'NSE:HDFCBANK' },
      ],
      showSymbolLogo: true,
      colorTheme: resolvedIsLight ? 'light' : 'dark',
      isTransparent: true,
      displayMode: 'adaptive',
      locale: 'in',
    });

    container.current.innerHTML = '';
    container.current.appendChild(script);
  }, [resolvedIsLight]);

  return (
    <div className="tradingview-widget-container overflow-hidden rounded-2xl border border-surface-3 bg-surface-1" ref={container}>
      <div className="tradingview-widget-container__widget" />
    </div>
  );
});

TickerTape.displayName = 'TickerTape';

export default TickerTape;
