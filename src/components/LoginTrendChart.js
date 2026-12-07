import React, { useMemo, useRef, useState } from "react";
import dayjs from "dayjs";

// Successful sign-ins per day, as columns. One series, so no legend: the heading names it.
// Plain SVG (the app has no chart library). Mark specs: columns at most 24px wide with a 2px
// surface gap, 4px rounded tops, square at the baseline; hairline gridlines; hover tooltip per day
// (date, logins, failed). The numbers are also in the table under the chart.

const SERIES = "#257de0";       // categorical slot 1
const INK = "#1f1f1f";          // primary text
const INK_2 = "#666666";        // secondary text: axis ticks
const GRID = "#e7e7e7";         // gridline hairline
const BASELINE = "#c2c2c2";     // axis / baseline

const HEIGHT = 220;
const PAD = { top: 16, right: 12, bottom: 28, left: 36 };
const MAX_BAR = 24;
const GAP = 2;

// 0..max split into about 4 whole-number steps.
const ticksFor = (max) => {
  if (max <= 4) return Array.from({ length: Math.max(max, 1) + 1 }, (_, i) => i);
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return ticks;
};

// Path for a column with rounded top corners and a square base.
const columnPath = (x, y, w, h, r) => {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} `
    + `Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
};

export default function LoginTrendChart({ daily = [] }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState(null); // index

  // Fit the width of the container.
  React.useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const max = useMemo(() => daily.reduce((m, d) => Math.max(m, d.logins), 0), [daily]);
  const ticks = useMemo(() => ticksFor(max), [max]);
  const top = ticks[ticks.length - 1] || 1;

  if (!daily.length) {
    return <div className="text-muted" style={{ fontSize: 13 }}>No sign-ins in this range.</div>;
  }

  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / daily.length;
  const barW = Math.max(1, Math.min(MAX_BAR, band - GAP));
  const y = (v) => PAD.top + plotH - (v / top) * plotH;
  const peak = daily.reduce((best, d, i) => (d.logins > daily[best].logins ? i : best), 0);
  // Date labels: about 6 across, always the first and last.
  const every = Math.max(1, Math.ceil(daily.length / 6));
  const showDate = (i) => i === 0 || i === daily.length - 1 || (i % every === 0 && daily.length - 1 - i >= every / 2);

  const h = hover !== null ? daily[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(PAD.left + band * hover + band / 2, 70), width - 70) : 0;

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      <svg width={width} height={HEIGHT} role="img"
        aria-label={`Successful sign-ins per day, ${dayjs(daily[0].date).format("D MMM")} to `
          + `${dayjs(daily[daily.length - 1].date).format("D MMM YYYY")}, peak ${daily[peak].logins}`}
        onMouseLeave={() => setHover(null)} style={{ display: "block", fontFamily: "inherit" }}>
        {ticks.map((t) => (
          <g key={t}>
            {t > 0 && <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />}
            <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_2}>{t}</text>
          </g>
        ))}
        {daily.map((d, i) => {
          const x = PAD.left + band * i + (band - barW) / 2;
          const barH = (d.logins / top) * plotH;
          return (
            <g key={d.date}>
              {d.logins > 0 && (
                <path d={columnPath(x, y(d.logins), barW, barH, 4)} fill={SERIES}
                  opacity={hover === null || hover === i ? 1 : 0.45} />
              )}
              {/* Hit target: the whole band, taller than the mark. */}
              <rect x={PAD.left + band * i} y={PAD.top} width={band} height={plotH}
                fill="transparent" onMouseEnter={() => setHover(i)} />
              {showDate(i) && (
                <text x={PAD.left + band * i + band / 2} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill={INK_2}>
                  {dayjs(d.date).format("D MMM")}
                </text>
              )}
            </g>
          );
        })}
        <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} stroke={BASELINE} strokeWidth={1} />
        {/* One direct label: the busiest day. */}
        {daily[peak].logins > 0 && hover === null && (
          <text x={PAD.left + band * peak + band / 2} y={y(daily[peak].logins) - 5}
            textAnchor="middle" fontSize={11} fontWeight={600} fill={INK}>{daily[peak].logins}</text>
        )}
      </svg>
      {h && (
        <div role="tooltip" style={{
          position: "absolute", top: 0, left: tipLeft, transform: "translateX(-50%)", pointerEvents: "none",
          background: "#fff", border: `1px solid ${GRID}`, borderRadius: 6, padding: "6px 10px",
          boxShadow: "0 2px 8px rgba(0,0,0,0.12)", fontSize: 12, color: INK, whiteSpace: "nowrap",
        }}>
          <div style={{ fontWeight: 600, marginBottom: 2 }}>{dayjs(h.date).format("ddd, D MMM YYYY")}</div>
          <div><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: SERIES, marginRight: 6 }} />
            Logins: <b>{h.logins}</b></div>
          <div style={{ color: INK_2 }}>Failed attempts: {h.failed}</div>
        </div>
      )}
    </div>
  );
}
