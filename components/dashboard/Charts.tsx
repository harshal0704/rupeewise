import React, { useState } from 'react';
import { AmountText } from '../ui/AmountText';

export interface SeriesPoint {
  key: string;
  label: string;
  value: number;
}

export const SPENDING_CHART_COLORS = [
  'var(--primary)',
  'var(--secondary)',
  'var(--info)',
  'var(--warning)',
  'var(--error)',
  'var(--accent)',
];

/* ─── Progress Ring ────────────────────────────────────────────── */
export const ProgressRing: React.FC<{
  progress: number;
  size?: number;
  stroke?: number;
  value: React.ReactNode;
  label?: string;
  ariaLabel?: string;
}> = ({ progress, size = 88, stroke = 7, value, label, ariaLabel }) => {
  const clamped = Math.max(0, Math.min(100, progress));
  const radius = (size - stroke) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <div className="flex flex-col items-center">
      <div
        className="relative"
        style={{ width: size, height: size }}
        role="img"
        aria-label={ariaLabel ?? `${Math.round(clamped)} percent`}
      >
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-3)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="url(#rwProgressRingGradient)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="progress-ring-circle"
          />
          <defs>
            <linearGradient id="rwProgressRingGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--primary)" />
              <stop offset="100%" stopColor="var(--secondary)" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {value}
        </div>
      </div>
      {label && <p className="mt-1.5 text-[11px] font-medium text-text-muted">{label}</p>}
    </div>
  );
};

/* ─── Interactive SVG Net Worth Area Chart ─────────────────────── */
function smoothLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export const NetWorthChart: React.FC<{ series: SeriesPoint[] }> = ({ series }) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const width = 640;
  const height = 224;
  const pad = { top: 20, right: 18, bottom: 30, left: 18 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = series.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = rawMax - rawMin;
  const padValue = span > 0 ? span * 0.14 : Math.max(Math.abs(rawMax) * 0.05, 1);
  const min = rawMin - padValue;
  const max = rawMax + padValue;

  const points = series.map((point, index) => {
    const x =
      series.length === 1
        ? pad.left + innerW / 2
        : pad.left + (index / (series.length - 1)) * innerW;
    const y = pad.top + (1 - (point.value - min) / (max - min)) * innerH;
    return { x, y };
  });

  const linePath = smoothLinePath(points);
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${pad.top + innerH} L ${points[0].x} ${pad.top + innerH} Z`
      : '';
  const selectedIndex = activeIndex !== null && series[activeIndex] ? activeIndex : series.length - 1;
  const selectedPoint = series[selectedIndex];
  const selectedCoords = points[selectedIndex];
  const priorValue = selectedIndex > 0 ? series[selectedIndex - 1].value : selectedPoint?.value ?? 0;
  const delta = selectedPoint ? selectedPoint.value - priorValue : 0;

  return (
    <div className="space-y-2">
      {selectedPoint && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-text-muted">
            {selectedPoint.label}
            {activeIndex === null ? ' (latest)' : ''}
          </span>
          <div className="flex items-center gap-2 tabular-nums">
            <span className="font-bold text-text-main">
              <AmountText value={selectedPoint.value} />
            </span>
            {selectedIndex > 0 && (
              <span className={`font-semibold ${delta >= 0 ? 'text-success' : 'text-error'}`}>
                {delta >= 0 ? '+' : '-'}
                <AmountText value={Math.abs(delta)} compact />
              </span>
            )}
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full sm:h-60"
        role="img"
        aria-label="Net worth growth chart"
        onMouseLeave={() => setActiveIndex(null)}
      >
        <defs>
          <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((fraction) => {
          const y = pad.top + innerH * fraction;
          return (
            <line
              key={fraction}
              x1={pad.left}
              x2={width - pad.right}
              y1={y}
              y2={y}
              stroke="var(--surface-3)"
              strokeDasharray="4 6"
              opacity={0.55}
            />
          );
        })}

        {selectedCoords && (
          <line
            x1={selectedCoords.x}
            x2={selectedCoords.x}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke="var(--primary)"
            strokeDasharray="3 4"
            opacity={0.45}
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#netWorthFill)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="var(--primary)"
            strokeWidth={2.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((point, index) => {
          const isSelected = index === selectedIndex;
          const labelStep = series.length > 8 ? 2 : 1;
          const showLabel = index % labelStep === 0 || index === series.length - 1;
          return (
            <g
              key={series[index].key}
              tabIndex={0}
              role="button"
              aria-label={`${series[index].label}: ${Math.round(series[index].value).toLocaleString('en-IN')} rupees`}
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              className="cursor-pointer outline-none"
            >
              <circle cx={point.x} cy={point.y} r={14} fill="transparent" />
              <circle
                cx={point.x}
                cy={point.y}
                r={isSelected ? 5 : 3.25}
                fill={isSelected ? 'var(--primary)' : 'var(--surface-1)'}
                stroke="var(--primary)"
                strokeWidth={2}
              />
              {showLabel && (
                <text
                  x={point.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? 'var(--text-main)' : 'var(--text-muted)'}
                >
                  {series[index].label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ─── Spending Donut ───────────────────────────────────────────── */
export const SpendingDonut: React.FC<{
  data: Array<{ name: string; value: number }>;
  total: number;
  caption?: string;
}> = ({ data, total, caption = 'Spent' }) => {
  const size = 184;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;
  return (
    <div
      className="relative mx-auto h-48 w-48"
      role="img"
      aria-label={`${caption} ${Math.round(total).toLocaleString('en-IN')} rupees across ${data.length} categories`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={stroke}
        />
        {data.slice(0, 6).map((entry, index) => {
          const fraction = total > 0 ? entry.value / total : 0;
          const dash = Math.max(0, fraction * circumference - 2);
          const offset = -cumulative * circumference;
          cumulative += fraction;
          return (
            <circle
              key={entry.name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={SPENDING_CHART_COLORS[index % SPENDING_CHART_COLORS.length]}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
          {caption}
        </span>
        <span className="mt-0.5 text-xl font-extrabold text-text-main tabular-nums">
          <AmountText value={total} compact />
        </span>
      </div>
    </div>
  );
};
