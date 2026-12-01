import { useState } from 'react';
import { Group, Text } from '@mantine/core';
import './chartTokens.css';

const HEIGHT = 96;
const PAD_Y = 8;
const PAD_X = 3;

/** x (0-100) of point `i` of `n`. */
const xOf = (i, n) => (n === 1 ? 50 : PAD_X + (i * (100 - 2 * PAD_X)) / (n - 1));

/** The line as path segments, broken where a value is missing. */
function linePath(points, y) {
  let d = '';
  let pen = false;
  points.forEach((p, i) => {
    if (p.value === null || p.value === undefined) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${xOf(i, points.length)},${y(p.value)} `;
    pen = true;
  });
  return d.trim();
}

/**
 * One series over time (e.g. followers by week): a 2 px line in series colour 1 on a recessive
 * grid, the latest value labelled, the high and low on the axis, and a crosshair with the week's
 * value on hover, focus or tap. Missing values break the line; a point's `emptyText` says why. Single series, so no legend: the
 * title names it. Pair with a table view on the page.
 */
export function LineChart({ title, label, points, format = String }) {
  const [picked, setPicked] = useState(null);
  const values = points.map((p) => p.value).filter((v) => v !== null && v !== undefined);
  const latest = [...points].reverse().find((p) => p.value !== null && p.value !== undefined);
  let lo = values.length ? Math.min(...values) : 0;
  let hi = values.length ? Math.max(...values) : 1;
  if (lo === hi) {
    lo = Math.max(0, lo - 1);
    hi += 1;
  }
  const y = (v) => PAD_Y + (1 - (v - lo) / (hi - lo)) * (HEIGHT - 2 * PAD_Y);
  const shown = picked === null ? null : points[picked];
  const dot = (i, p) => ({ left: `${xOf(i, points.length)}%`, top: y(p.value) });

  const last = points.at(-1);
  const latestText = latest ? `${format(latest.value)}${latest === last ? '' : ` (${latest.label})`}` : '—';
  return (
    <div role="group" aria-label={label}>
      <Group justify="space-between" align="baseline" wrap="nowrap" mb={4}>
        <Text fw={600} size="sm">
          {label}
        </Text>
        <Text fw={600} size="lg" className="vs-figures">
          {latestText}
        </Text>
      </Group>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 6 }}>
      <div style={{ position: 'relative', height: HEIGHT, textAlign: 'right' }} aria-hidden>
        <Text size="xs" c="var(--vs-chart-axis)" className="vs-figures" lh={1} style={{ visibility: 'hidden' }}>
          {format(hi).length >= format(lo).length ? format(hi) : format(lo)}
        </Text>
        {[
          [hi, PAD_Y],
          [lo, HEIGHT - PAD_Y],
        ].map(([v, top]) => (
          <Text key={top} size="xs" c="var(--vs-chart-axis)" className="vs-figures" lh={1} style={{ position: 'absolute', right: 0, top, transform: 'translateY(-50%)' }}>
            {format(v)}
          </Text>
        ))}
      </div>
      <div style={{ position: 'relative', height: HEIGHT }}>
        <svg role="img" aria-label={title} viewBox={`0 0 100 ${HEIGHT}`} width="100%" height={HEIGHT} preserveAspectRatio="none" style={{ display: 'block' }}>
          {[PAD_Y, HEIGHT / 2, HEIGHT - PAD_Y].map((gy) => (
            <line key={gy} x1={0} x2={100} y1={gy} y2={gy} stroke="var(--vs-chart-grid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {shown && shown.value !== null && shown.value !== undefined && (
            <line x1={xOf(picked, points.length)} x2={xOf(picked, points.length)} y1={0} y2={HEIGHT} stroke="var(--vs-chart-axis)" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          )}
          <path d={linePath(points, y)} fill="none" stroke="var(--vs-chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Markers and axis text are HTML so the stretched SVG never distorts them. */}
        {points.map((p, i) =>
          p.value !== null && p.value !== undefined && (i === picked || p === latest) ? (
            <span key={p.label} className="vs-line-dot" style={dot(i, p)} aria-hidden />
          ) : null,
        )}
        <div style={{ position: 'absolute', inset: 0, display: 'flex' }} onMouseLeave={() => setPicked(null)}>
          {points.map((p, i) => (
            <button
              key={p.label}
              type="button"
              className="vs-line-hit"
              aria-label={`${p.label}: ${p.value === null || p.value === undefined ? (p.emptyText ?? 'no figure') : format(p.value)}`}
              aria-pressed={picked === i}
              onMouseEnter={() => setPicked(i)}
              onFocus={() => setPicked(i)}
              onClick={() => setPicked(picked === i ? null : i)}
            />
          ))}
        </div>
      </div>
      </div>
      <Group justify="space-between" mt={2} wrap="nowrap">
        <Text size="xs" c="var(--vs-chart-axis)">
          {points[0]?.label}
        </Text>
        <Text role="status" size="xs" c="var(--vs-ink)" className="vs-figures" fw={600}>
          {shown ? `${shown.label}: ${shown.value === null || shown.value === undefined ? (shown.emptyText ?? 'no figure') : format(shown.value)}` : ''}
        </Text>
        <Text size="xs" c="var(--vs-chart-axis)">
          {points.at(-1)?.label}
        </Text>
      </Group>
    </div>
  );
}
