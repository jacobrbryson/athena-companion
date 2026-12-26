import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { noon } from './HealthPage';
import { axisOf } from './healthRecordMath';

/**
 * A trend on a true time axis, so results months apart look months apart, with
 * decimal steps and the lab's own range behind it (HealthPage's LineChart
 * spaces points evenly and rounds to whole numbers). Drawn at its real width,
 * so its text is the size it says.
 */
export interface TrendSeries {
  name: string; color: string;
  /** Dots. `open` is a limit ("<0.3"), not a measured value. */
  points: { date: string; value: number; open?: boolean }[];
  /** Joined by lines, breaking at a null. */
  line: { date: string; value: number | null }[];
}
/** What the range was from each date on; it steps when the lab changes. */
export interface TrendBand { date: string; low: number | null; high: number | null }

const H = 230, TOP = 12, BOTTOM = 28;
const day = (date: string, o: Intl.DateTimeFormatOptions) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', ...o });

export function HealthTrendChart({ series, band = [], from, to, label, tip }: {
  series: TrendSeries[]; band?: TrendBand[]; from: string; to: string; label: string;
  /** What to say about a date with dots on it. */
  tip: (date: string) => string[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const seen = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    seen.observe(box.current);
    return () => seen.disconnect();
  }, []);

  const values = series.flatMap(s => [...s.points.map(p => p.value), ...s.line.flatMap(p => (p.value == null ? [] : [p.value]))]);
  if (!values.length) return null;
  // A range edge joins the axis when it's near the data, or a value is past it: 0–150 mustn't flatten 60–64.
  const spread = Math.max(...values) - Math.min(...values) || Math.abs(values[0]) * 0.2 || 1;
  const near = (v: number) => v >= Math.min(...values) - spread * 1.5 && v <= Math.max(...values) + spread * 1.5;
  const past = (b: TrendBand, edge: 'low' | 'high') => series.some(s => s.points.some(p => p.date === b.date && (edge === 'low' ? p.value < b.low! : p.value > b.high!)));
  const edges = band.flatMap(b => (['low', 'high'] as const).flatMap(edge => (b[edge] != null && (near(b[edge]!) || past(b, edge)) ? [b[edge]!] : [])));
  const axis = axisOf([...values, ...edges]);
  const left = 14 + Math.max(...axis.ticks.map(t => String(t).length)) * 7;
  const right = width - 12;
  const t0 = noon(from).getTime(), t1 = Math.max(noon(to).getTime(), t0 + 86400000);
  const x = (date: string) => left + ((noon(date).getTime() - t0) / (t1 - t0)) * (right - left);
  const y = (v: number) => TOP + (1 - (Math.min(axis.hi, Math.max(axis.lo, v)) - axis.lo) / (axis.hi - axis.lo)) * (H - TOP - BOTTOM);
  const dates = [...new Set(series.flatMap(s => s.points.map(p => p.date)))].sort();
  const years = from.slice(0, 4) !== to.slice(0, 4);
  const marks = width < 420 ? 2 : 4;
  const labels = Array.from({ length: marks + 1 }, (_, i) => new Date(t0 + ((t1 - t0) * i) / marks).toISOString().slice(0, 10));
  const path = (s: TrendSeries) => s.line.reduce<{ d: string; up: boolean }>((a, p) => (p.value == null ? { d: a.d, up: true } : { d: `${a.d}${a.up ? 'M' : 'L'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`, up: false }), { d: '', up: true }).d;
  const move = (e: PointerEvent) => {
    const px = e.clientX - box.current!.getBoundingClientRect().left;
    setAt(dates.reduce((best, d) => (Math.abs(x(d) - px) < Math.abs(x(best) - px) ? d : best), dates[0]));
  };

  return <div className="hr-chart" ref={box} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
    {width > 0 && <svg width={width} height={H} role="img" aria-label={label}>
      {band.map((b, i) => {
        if (b.low == null && b.high == null) return null;
        const start = i ? x(b.date) : left, end = band[i + 1] ? x(band[i + 1].date) : right;
        const top = y(b.high ?? axis.hi), bottom = y(b.low ?? axis.lo);
        return <rect key={b.date} className="hr-band" x={start} y={top} width={Math.max(0, end - start)} height={Math.max(0, bottom - top)} />;
      })}
      {axis.ticks.map(t => <g key={t}><line className="hr-grid" x1={left} x2={right} y1={y(t)} y2={y(t)} /><text x={left - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
      {labels.map((d, i) => <text key={i} x={x(d)} y={H - 6} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>{day(d, years ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' })}</text>)}
      {at && <line className="hr-cross" x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} />}
      {series.map(s => <g key={s.name}>
        <path d={path(s)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" />
        {s.points.map((p, i) => <circle key={i} cx={x(p.date)} cy={y(p.value)} r={at === p.date ? 5.5 : 4} fill={p.open ? '#0a1d33' : s.color} stroke={p.open ? s.color : '#0a1d33'} strokeWidth="2" />)}
      </g>)}
    </svg>}
    {at && <div className="hr-tip" style={x(at) > width / 2 ? { right: width - x(at) + 10 } : { left: x(at) + 10 }}>
      <strong>{day(at, { month: 'short', day: 'numeric', year: 'numeric' })}</strong>{tip(at).map((line, i) => <span key={i}>{line}</span>)}
    </div>}
  </div>;
}
