import React, { useState } from 'react';
import { formatRuNumber } from '../lib/exportUtils';

const FONT_SERIF = '"Source Serif 4", Georgia, "Times New Roman", serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, monospace';

/**
 * Shared monochrome hatch/stipple SVG <defs> for publication-grade B&W print clarity.
 */
function HatchDefs({ idPrefix }: { idPrefix: string }) {
  return (
    <defs>
      <pattern id={`${idPrefix}-solid-black`} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#111111" />
      </pattern>
      <pattern id={`${idPrefix}-diag-r`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="#ffffff" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="#111111" strokeWidth="1.4" />
      </pattern>
      <pattern id={`${idPrefix}-diag-l`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width="6" height="6" fill="#f0f0f0" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="#333333" strokeWidth="1.3" />
      </pattern>
      <pattern id={`${idPrefix}-cross`} width="6" height="6" patternUnits="userSpaceOnUse">
        <rect width="6" height="6" fill="#f5f5f5" />
        <path d="M 0 0 L 6 6 M 6 0 L 0 6" stroke="#222222" strokeWidth="0.9" />
      </pattern>
      <pattern id={`${idPrefix}-dots`} width="5" height="5" patternUnits="userSpaceOnUse">
        <rect width="5" height="5" fill="#ffffff" />
        <circle cx="1.5" cy="1.5" r="0.9" fill="#222222" />
        <circle cx="4" cy="4" r="0.7" fill="#666666" />
      </pattern>
      <pattern id={`${idPrefix}-horiz`} width="6" height="4" patternUnits="userSpaceOnUse">
        <rect width="6" height="4" fill="#fafafa" />
        <line x1="0" y1="2" x2="6" y2="2" stroke="#444444" strokeWidth="0.9" />
      </pattern>
    </defs>
  );
}

export interface LineSeriesDef {
  id: string;
  label: string;
  values: number[];
  stroke?: string;
  strokeWidth?: number;
  dash?: string; // undefined = solid
  marker?: 'circle' | 'square' | 'triangle' | 'diamond' | 'none';
  markerFill?: string;
}

export interface MultiLineChartProps {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  labels: string[];
  series: LineSeriesDef[];
  yLabel: string;
  xLabel?: string;
  yUnit?: string;
  zeroLine?: boolean;
  refLineY?: { value: number; label: string; dash?: string };
  shadeBand?: { lower: number[]; upper: number[]; label?: string };
  highlightZones?: { startIdx: number; endIdx: number; label?: string }[];
  height?: number;
  yDigits?: number;
}

function niceTicks(minVal: number, maxVal: number, count = 5): number[] {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0];
  let lo = minVal;
  let hi = maxVal;
  if (Math.abs(hi - lo) < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const range = hi - lo;
  const roughStep = range / count;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let step = mag;
  if (norm > 5) step = 10 * mag;
  else if (norm > 2.5) step = 5 * mag;
  else if (norm > 1.5) step = 2 * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  return ticks;
}

function renderMarker(
  kind: LineSeriesDef['marker'],
  x: number,
  y: number,
  stroke: string,
  fill: string,
  key: string,
) {
  if (kind === 'circle') {
    return <circle key={key} cx={x} cy={y} r={2.8} fill={fill} stroke={stroke} strokeWidth={1.1} />;
  }
  if (kind === 'square') {
    return <rect key={key} x={x - 2.6} y={y - 2.6} width={5.2} height={5.2} fill={fill} stroke={stroke} strokeWidth={1.1} />;
  }
  if (kind === 'triangle') {
    const pts = `${x},${y - 3.3} ${x + 3.1},${y + 2.4} ${x - 3.1},${y + 2.4}`;
    return <polygon key={key} points={pts} fill={fill} stroke={stroke} strokeWidth={1.0} />;
  }
  if (kind === 'diamond') {
    const pts = `${x},${y - 3.4} ${x + 3.1},${y} ${x},${y + 3.4} ${x - 3.1},${y}`;
    return <polygon key={key} points={pts} fill={fill} stroke={stroke} strokeWidth={1.0} />;
  }
  return null;
}

export function AcademicMultiLineChart({
  svgId,
  svgRef,
  labels,
  series,
  yLabel,
  xLabel,
  yUnit = '',
  zeroLine = false,
  refLineY,
  shadeBand,
  highlightZones = [],
  height = 310,
  yDigits = 2,
}: MultiLineChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 680;
  const H = height;
  const m = { top: 34, right: 20, bottom: xLabel ? 52 : 36, left: 66 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const allVals: number[] = [];
  series.forEach((s) => s.values.forEach((v) => { if (Number.isFinite(v)) allVals.push(v); }));
  if (shadeBand) {
    shadeBand.lower.forEach((v) => { if (Number.isFinite(v)) allVals.push(v); });
    shadeBand.upper.forEach((v) => { if (Number.isFinite(v)) allVals.push(v); });
  }
  if (zeroLine) allVals.push(0);
  if (refLineY) allVals.push(refLineY.value);

  const rawMin = allVals.length ? Math.min(...allVals) : 0;
  const rawMax = allVals.length ? Math.max(...allVals) : 1;
  const pad = Math.max(0.01, (rawMax - rawMin) * 0.08);
  const yTicks = niceTicks(rawMin - pad, rawMax + pad, 5);
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];

  const n = Math.max(2, labels.length);
  const xPos = (i: number) => m.left + (i / (n - 1)) * pW;
  const yPos = (v: number) => m.top + pH - ((v - yMin) / Math.max(1e-9, yMax - yMin)) * pH;

  const xTickStep = Math.max(1, Math.ceil(n / 7));
  const xTickIndices: number[] = [];
  for (let i = 0; i < n; i += xTickStep) xTickIndices.push(i);
  if (xTickIndices[xTickIndices.length - 1] !== n - 1) xTickIndices.push(n - 1);

  const markerStep = Math.max(1, Math.floor(n / 10));

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < m.left || relX > W - m.right) {
      setHoverIdx(null);
      return;
    }
    const idx = Math.round(((relX - m.left) / pW) * (n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  // Build shade polygon path if present
  let bandPath = '';
  if (shadeBand && shadeBand.lower.length === labels.length) {
    const topPts = shadeBand.upper.map((v, i) => `${i === 0 ? 'M' : 'L'}${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`).join(' ');
    const botPts = [...shadeBand.lower]
      .reverse()
      .map((v, i) => `L${xPos(n - 1 - i).toFixed(1)},${yPos(v).toFixed(1)}`)
      .join(' ');
    bandPath = `${topPts} ${botPts} Z`;
  }

  return (
    <svg
      ref={svgRef}
      id={svgId}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block select-none cursor-crosshair"
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setHoverIdx(null)}
    >
      <HatchDefs idPrefix={svgId} />

      {/* Top inline academic legend */}
      <g transform={`translate(${m.left}, 14)`} style={{ fontFamily: FONT_SERIF, fontSize: 11 }}>
        {(() => {
          let cursorX = 0;
          return series.map((s) => {
            const stroke = s.stroke ?? '#111111';
            const fill = s.markerFill ?? '#111111';
            const startX = cursorX;
            const estWidth = 34 + s.label.length * 6.0;
            cursorX += estWidth + 14;
            return (
              <g key={s.id} transform={`translate(${startX}, 0)`}>
                <line
                  x1={0}
                  y1={0}
                  x2={22}
                  y2={0}
                  stroke={stroke}
                  strokeWidth={s.strokeWidth ?? 1.6}
                  strokeDasharray={s.dash}
                />
                {s.marker && s.marker !== 'none' && renderMarker(s.marker, 11, 0, stroke, fill, `lg-${s.id}`)}
                <text x={28} y={3.5} fill="#111111">
                  {s.label}
                </text>
              </g>
            );
          });
        })()}
      </g>

      {/* Highlighted hatch zones (e.g. margin call breach intervals) */}
      {highlightZones.map((hz, i) => {
        const x1 = xPos(hz.startIdx);
        const x2 = xPos(Math.max(hz.startIdx + 0.5, hz.endIdx));
        return (
          <g key={`hz-${i}`}>
            <rect
              x={x1}
              y={m.top}
              width={Math.max(4, x2 - x1)}
              height={pH}
              fill={`url(#${svgId}-cross)`}
              opacity={0.75}
            />
            {hz.label && (
              <text
                x={(x1 + x2) / 2}
                y={m.top + 12}
                textAnchor="middle"
                fill="#000000"
                style={{ fontFamily: FONT_MONO, fontSize: 9 }}
              >
                {hz.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Shaded band */}
      {bandPath && <path d={bandPath} fill="#e8e8e8" opacity={0.65} />}

      {/* Horizontal faint gridlines & Y ticks */}
      {yTicks.map((tv) => {
        const y = yPos(tv);
        return (
          <g key={tv}>
            <line x1={m.left} y1={y} x2={W - m.right} y2={y} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
            <line x1={m.left} y1={y} x2={m.left + 4.5} y2={y} stroke="#111111" strokeWidth={0.9} />
            <line x1={W - m.right - 4.5} y1={y} x2={W - m.right} y2={y} stroke="#111111" strokeWidth={0.9} />
            <text
              x={m.left - 7}
              y={y + 3.5}
              textAnchor="end"
              fill="#111111"
              style={{ fontFamily: FONT_MONO, fontSize: 10 }}
            >
              {formatRuNumber(tv, yDigits)}
              {yUnit}
            </text>
          </g>
        );
      })}

      {/* Zero line */}
      {zeroLine && yMin < 0 && yMax > 0 && (
        <line x1={m.left} y1={yPos(0)} x2={W - m.right} y2={yPos(0)} stroke="#111111" strokeWidth={1.0} strokeDasharray="4,2" />
      )}

      {/* Custom reference line */}
      {refLineY && refLineY.value >= yMin && refLineY.value <= yMax && (
        <g>
          <line
            x1={m.left}
            y1={yPos(refLineY.value)}
            x2={W - m.right}
            y2={yPos(refLineY.value)}
            stroke="#111111"
            strokeWidth={1.1}
            strokeDasharray={refLineY.dash ?? '5,3'}
          />
          <text
            x={W - m.right - 4}
            y={yPos(refLineY.value) - 4}
            textAnchor="end"
            fill="#111111"
            style={{ fontFamily: FONT_SERIF, fontSize: 10, fontStyle: 'italic' }}
          >
            {refLineY.label}
          </text>
        </g>
      )}

      {/* X axis inward ticks and date labels */}
      {xTickIndices.map((idx) => {
        const x = xPos(idx);
        return (
          <g key={idx}>
            <line x1={x} y1={m.top + pH} x2={x} y2={m.top + pH - 4.5} stroke="#111111" strokeWidth={0.9} />
            <text
              x={x}
              y={m.top + pH + 15}
              textAnchor="middle"
              fill="#111111"
              style={{ fontFamily: FONT_MONO, fontSize: 10 }}
            >
              {labels[idx]}
            </text>
          </g>
        );
      })}

      {/* Data series */}
      {series.map((s) => {
        const d = s.values
          .map((v, i) => `${i === 0 ? 'M' : 'L'}${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`)
          .join(' ');
        const stroke = s.stroke ?? '#111111';
        const fill = s.markerFill ?? '#111111';
        return (
          <g key={s.id}>
            <path d={d} fill="none" stroke={stroke} strokeWidth={s.strokeWidth ?? 1.6} strokeDasharray={s.dash} strokeLinejoin="round" />
            {s.marker &&
              s.marker !== 'none' &&
              s.values.map((v, i) =>
                i % markerStep === 0 || i === s.values.length - 1
                  ? renderMarker(s.marker, xPos(i), yPos(v), stroke, fill, `${s.id}-m-${i}`)
                  : null,
              )}
          </g>
        );
      })}

      {/* Journal outer frame box */}
      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />

      {/* Axis labels */}
      <text
        transform={`translate(16, ${m.top + pH / 2}) rotate(-90)`}
        textAnchor="middle"
        fill="#111111"
        style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}
      >
        {yLabel}
      </text>
      {xLabel && (
        <text
          x={m.left + pW / 2}
          y={H - 12}
          textAnchor="middle"
          fill="#111111"
          style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}
        >
          {xLabel}
        </text>
      )}

      {/* Interactive crosshair overlay (excluded on export!) */}
      {hoverIdx !== null && (
        <g data-export-exclude="true">
          <line x1={xPos(hoverIdx)} y1={m.top} x2={xPos(hoverIdx)} y2={m.top + pH} stroke="#595959" strokeWidth={0.85} strokeDasharray="3,2" />
          {series.map((s) => (
            <circle
              key={`hc-${s.id}`}
              cx={xPos(hoverIdx)}
              cy={yPos(s.values[hoverIdx])}
              r={3.5}
              fill="#000000"
              stroke="#ffffff"
              strokeWidth={1.2}
            />
          ))}
          {(() => {
            const boxW = 168;
            const boxH = 22 + series.length * 14;
            const rawX = xPos(hoverIdx) + 10;
            const tx = rawX + boxW > W - m.right ? xPos(hoverIdx) - boxW - 10 : rawX;
            const ty = m.top + 8;
            return (
              <g transform={`translate(${tx}, ${ty})`}>
                <rect width={boxW} height={boxH} fill="#ffffff" stroke="#111111" strokeWidth={0.9} />
                <text x={8} y={13} fill="#000000" style={{ fontFamily: FONT_MONO, fontSize: 9.5, fontWeight: 600 }}>
                  {labels[hoverIdx]}
                </text>
                {series.map((s, si) => (
                  <text key={s.id} x={8} y={27 + si * 14} fill="#262626" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
                    {s.label.slice(0, 14)}: {formatRuNumber(s.values[hoverIdx], yDigits)}
                    {yUnit}
                  </text>
                ))}
              </g>
            );
          })()}
        </g>
      )}
    </svg>
  );
}

/**
 * Monochrome grouped/single bar chart with SVG hatch patterns for B&W publication legibility.
 */
export interface BarSeriesDef {
  id: string;
  label: string;
  values: number[];
  pattern: 'solid-black' | 'diag-r' | 'diag-l' | 'cross' | 'dots' | 'horiz';
}

export function AcademicBarChart({
  svgId,
  svgRef,
  categories,
  series,
  yLabel,
  yUnit = '',
  yDigits = 1,
  horizontal = false,
  height = 295,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  categories: string[];
  series: BarSeriesDef[];
  yLabel: string;
  yUnit?: string;
  yDigits?: number;
  horizontal?: boolean;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = horizontal ? { top: 30, right: 26, bottom: 42, left: 150 } : { top: 32, right: 20, bottom: 56, left: 62 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const vals: number[] = [0];
  series.forEach((s) => s.values.forEach((v) => { if (Number.isFinite(v)) vals.push(v); }));
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals) * 1.1, 5);
  const vMin = ticks[0];
  const vMax = ticks[ticks.length - 1];

  const vScale = (v: number) => ((v - vMin) / Math.max(1e-9, vMax - vMin)) * (horizontal ? pW : pH);
  const zeroOffset = vScale(0);

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      <HatchDefs idPrefix={svgId} />

      {/* Legend */}
      {series.length > 1 && (
        <g transform={`translate(${m.left}, 14)`} style={{ fontFamily: FONT_SERIF, fontSize: 11 }}>
          {(() => {
            let cx = 0;
            return series.map((s) => {
              const sx = cx;
              cx += 26 + s.label.length * 6.0 + 14;
              return (
                <g key={s.id} transform={`translate(${sx}, -5)`}>
                  <rect width={16} height={10} fill={`url(#${svgId}-${s.pattern})`} stroke="#111111" strokeWidth={0.9} />
                  <text x={22} y={9} fill="#111111">
                    {s.label}
                  </text>
                </g>
              );
            });
          })()}
        </g>
      )}

      {/* Grid & numeric axis */}
      {ticks.map((tv) => {
        if (horizontal) {
          const x = m.left + vScale(tv);
          return (
            <g key={tv}>
              <line x1={x} y1={m.top} x2={x} y2={m.top + pH} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
              <line x1={x} y1={m.top + pH} x2={x} y2={m.top + pH - 4} stroke="#111111" strokeWidth={0.9} />
              <text x={x} y={m.top + pH + 14} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
                {formatRuNumber(tv, yDigits)}
                {yUnit}
              </text>
            </g>
          );
        }
        const y = m.top + pH - vScale(tv);
        return (
          <g key={tv}>
            <line x1={m.left} y1={y} x2={W - m.right} y2={y} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
            <line x1={m.left} y1={y} x2={m.left + 4} y2={y} stroke="#111111" strokeWidth={0.9} />
            <text x={m.left - 7} y={y + 3.5} textAnchor="end" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
              {formatRuNumber(tv, yDigits)}
              {yUnit}
            </text>
          </g>
        );
      })}

      {/* Bars */}
      {categories.map((cat, ci) => {
        const groupSize = (horizontal ? pH : pW) / Math.max(1, categories.length);
        const usable = groupSize * 0.72;
        const barThick = usable / series.length;
        const groupStart = (horizontal ? m.top : m.left) + ci * groupSize + (groupSize - usable) / 2;

        return (
          <g key={cat}>
            {series.map((s, si) => {
              const val = s.values[ci] ?? 0;
              if (horizontal) {
                const y = groupStart + si * barThick;
                const xZero = m.left + zeroOffset;
                const xVal = m.left + vScale(val);
                const x = Math.min(xZero, xVal);
                const w = Math.max(0.5, Math.abs(xVal - xZero));
                return (
                  <rect
                    key={s.id}
                    x={x}
                    y={y}
                    width={w}
                    height={Math.max(2, barThick - 1)}
                    fill={`url(#${svgId}-${s.pattern})`}
                    stroke="#111111"
                    strokeWidth={0.85}
                  />
                );
              }
              const x = groupStart + si * barThick;
              const yZero = m.top + pH - zeroOffset;
              const yVal = m.top + pH - vScale(val);
              const y = Math.min(yZero, yVal);
              const h = Math.max(0.5, Math.abs(yVal - yZero));
              return (
                <rect
                  key={s.id}
                  x={x}
                  y={y}
                  width={Math.max(3, barThick - 1.5)}
                  height={h}
                  fill={`url(#${svgId}-${s.pattern})`}
                  stroke="#111111"
                  strokeWidth={0.85}
                />
              );
            })}
            {horizontal ? (
              <text
                x={m.left - 8}
                y={groupStart + usable / 2 + 3.5}
                textAnchor="end"
                fill="#111111"
                style={{ fontFamily: FONT_SERIF, fontSize: 10.5 }}
              >
                {cat}
              </text>
            ) : (
              <text
                x={groupStart + usable / 2}
                y={m.top + pH + 15}
                textAnchor="middle"
                fill="#111111"
                style={{ fontFamily: FONT_SERIF, fontSize: 10 }}
              >
                {cat.length > 14 ? cat.slice(0, 13) + '…' : cat}
              </text>
            )}
          </g>
        );
      })}

      {/* Zero line */}
      {vMin < 0 && vMax > 0 && (
        horizontal ? (
          <line x1={m.left + zeroOffset} y1={m.top} x2={m.left + zeroOffset} y2={m.top + pH} stroke="#111111" strokeWidth={1.1} />
        ) : (
          <line x1={m.left} y1={m.top + pH - zeroOffset} x2={W - m.right} y2={m.top + pH - zeroOffset} stroke="#111111" strokeWidth={1.1} />
        )
      )}

      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />

      {horizontal ? (
        <text x={m.left + pW / 2} y={H - 10} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
          {yLabel}
        </text>
      ) : (
        <text transform={`translate(16, ${m.top + pH / 2}) rotate(-90)`} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
          {yLabel}
        </text>
      )}
    </svg>
  );
}

/**
 * Monochrome academic heatmap for cost (c) × margin reserve (λ) grid.
 * Margin-call cells get crisp diagonal cross-hatching so they never rely on color alone.
 */
export function AcademicHeatmapChart({
  svgId,
  svgRef,
  rowLabels,
  colLabels,
  cells,
  xTitle,
  yTitle,
  height = 290,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  rowLabels: string[];
  colLabels: string[];
  cells: { row: number; col: number; value: number; subLabel: string; hatched: boolean }[];
  xTitle: string;
  yTitle: string;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = { top: 28, right: 120, bottom: 52, left: 90 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const vals = cells.map((c) => c.value);
  const minV = Math.min(...vals, -1);
  const maxV = Math.max(...vals, 1);

  const cellW = pW / colLabels.length;
  const cellH = pH / rowLabels.length;

  const grayForValue = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - minV) / Math.max(1e-6, maxV - minV)));
    // High positive return = crisp white/light gray; low/negative = dark graphite
    const lum = Math.round(72 + t * 176); // 72..248
    return `rgb(${lum},${lum},${lum})`;
  };

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      <HatchDefs idPrefix={svgId} />

      {cells.map((c) => {
        const x = m.left + c.col * cellW;
        const y = m.top + c.row * cellH;
        const bg = grayForValue(c.value);
        const lum = Math.round(72 + Math.max(0, Math.min(1, (c.value - minV) / Math.max(1e-6, maxV - minV))) * 176);
        const textColor = lum < 145 ? '#ffffff' : '#0a0a0a';

        return (
          <g key={`${c.row}-${c.col}`}>
            <rect x={x} y={y} width={cellW} height={cellH} fill={bg} stroke="#111111" strokeWidth={0.9} />
            {c.hatched && (
              <rect x={x} y={y} width={cellW} height={cellH} fill={`url(#${svgId}-cross)`} opacity={0.42} stroke="#111111" strokeWidth={0.9} />
            )}
            <rect x={x + cellW * 0.22} y={y + cellH * 0.20} width={cellW * 0.56} height={cellH * 0.60} fill={bg} opacity={c.hatched ? 0.9 : 0} />
            <text
              x={x + cellW / 2}
              y={y + cellH / 2 - 2}
              textAnchor="middle"
              fill={textColor}
              style={{ fontFamily: FONT_MONO, fontSize: 11.5, fontWeight: 600 }}
            >
              {c.value > 0 ? '+' : ''}
              {formatRuNumber(c.value, 2)}%
            </text>
            <text
              x={x + cellW / 2}
              y={y + cellH / 2 + 12}
              textAnchor="middle"
              fill={textColor}
              style={{ fontFamily: FONT_MONO, fontSize: 8.8 }}
            >
              {c.subLabel}
            </text>
          </g>
        );
      })}

      {/* Row labels */}
      {rowLabels.map((lbl, r) => (
        <text
          key={lbl}
          x={m.left - 8}
          y={m.top + r * cellH + cellH / 2 + 3.5}
          textAnchor="end"
          fill="#111111"
          style={{ fontFamily: FONT_MONO, fontSize: 10.5 }}
        >
          {lbl}
        </text>
      ))}

      {/* Column labels */}
      {colLabels.map((lbl, c) => (
        <text
          key={lbl}
          x={m.left + c * cellW + cellW / 2}
          y={m.top + pH + 17}
          textAnchor="middle"
          fill="#111111"
          style={{ fontFamily: FONT_MONO, fontSize: 10.5 }}
        >
          {lbl}
        </text>
      ))}

      {/* Outer box */}
      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.2} />

      {/* Titles */}
      <text x={m.left + pW / 2} y={H - 12} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {xTitle}
      </text>
      <text transform={`translate(20, ${m.top + pH / 2}) rotate(-90)`} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {yTitle}
      </text>

      {/* Grayscale legend bar */}
      <g transform={`translate(${W - 96}, ${m.top})`}>
        <text x={0} y={-8} fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 10 }}>
          Доходность, % год.
        </text>
        {Array.from({ length: 10 }).map((_, i) => {
          const frac = 1 - i / 9;
          const lum = Math.round(72 + frac * 176);
          const stepH = (pH - 44) / 10;
          return (
            <rect
              key={i}
              x={0}
              y={i * stepH}
              width={14}
              height={stepH + 0.5}
              fill={`rgb(${lum},${lum},${lum})`}
              stroke="none"
            />
          );
        })}
        <rect x={0} y={0} width={14} height={pH - 44} fill="none" stroke="#111111" strokeWidth={0.8} />
        <text x={20} y={9} fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9 }}>
          {formatRuNumber(maxV, 1)}%
        </text>
        <text x={20} y={pH - 46} fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9 }}>
          {formatRuNumber(minV, 1)}%
        </text>
        <rect x={0} y={pH - 26} width={14} height={14} fill={`url(#${svgId}-cross)`} stroke="#111111" strokeWidth={0.8} />
        <text x={20} y={pH - 16} fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 9.5 }}>
          Маржин-колл ≥10%
        </text>
      </g>
    </svg>
  );
}

/**
 * Forest plot for regression coefficients with 95% confidence interval whiskers.
 */
export function AcademicForestPlot({
  svgId,
  svgRef,
  items,
  xLabel,
  height = 250,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  items: { label: string; coef: number; ciLow: number; ciHigh: number; significant: boolean }[];
  xLabel: string;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = { top: 24, right: 26, bottom: 44, left: 215 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const vals: number[] = [0];
  items.forEach((it) => { vals.push(it.ciLow, it.ciHigh); });
  const ticks = niceTicks(Math.min(...vals) * 1.12, Math.max(...vals) * 1.12, 6);
  const xMin = ticks[0];
  const xMax = ticks[ticks.length - 1];
  const xPos = (v: number) => m.left + ((v - xMin) / Math.max(1e-9, xMax - xMin)) * pW;
  const rowH = pH / Math.max(1, items.length);

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      {/* Grid */}
      {ticks.map((tv) => {
        const x = xPos(tv);
        return (
          <g key={tv}>
            <line x1={x} y1={m.top} x2={x} y2={m.top + pH} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
            <line x1={x} y1={m.top + pH} x2={x} y2={m.top + pH - 4} stroke="#111111" strokeWidth={0.9} />
            <text x={x} y={m.top + pH + 15} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
              {formatRuNumber(tv, 2)}
            </text>
          </g>
        );
      })}

      {/* Zero reference line */}
      <line x1={xPos(0)} y1={m.top} x2={xPos(0)} y2={m.top + pH} stroke="#111111" strokeWidth={1.1} strokeDasharray="4,2" />

      {items.map((it, i) => {
        const y = m.top + i * rowH + rowH / 2;
        const xL = xPos(it.ciLow);
        const xH = xPos(it.ciHigh);
        const xC = xPos(it.coef);
        return (
          <g key={it.label}>
            <line x1={m.left} y1={y} x2={W - m.right} y2={y} stroke="#f3f3f3" strokeWidth={0.75} />
            <line x1={xL} y1={y} x2={xH} y2={y} stroke="#111111" strokeWidth={1.4} />
            <line x1={xL} y1={y - 4} x2={xL} y2={y + 4} stroke="#111111" strokeWidth={1.2} />
            <line x1={xH} y1={y - 4} x2={xH} y2={y + 4} stroke="#111111" strokeWidth={1.2} />
            <circle cx={xC} cy={y} r={4.2} fill={it.significant ? '#000000' : '#ffffff'} stroke="#000000" strokeWidth={1.4} />
            <text x={m.left - 10} y={y + 3.5} textAnchor="end" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11 }}>
              {it.label}
            </text>
          </g>
        );
      })}

      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />
      <text x={m.left + pW / 2} y={H - 10} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {xLabel}
      </text>

      {/* Mini legend top right */}
      <g transform={`translate(${W - 210}, 13)`} style={{ fontFamily: FONT_SERIF, fontSize: 9.5 }}>
        <circle cx={0} cy={-3} r={3.5} fill="#000000" stroke="#000000" />
        <text x={8} y={0} fill="#111111">p &lt; 0,05</text>
        <circle cx={75} cy={-3} r={3.5} fill="#ffffff" stroke="#000000" strokeWidth={1.2} />
        <text x={83} y={0} fill="#111111">незначимо (95% ДИ)</text>
      </g>
    </svg>
  );
}

/**
 * Monochrome scatter plot with distinct geometric shapes for viable vs margin-call observations + OLS line.
 */
export function AcademicScatterChart({
  svgId,
  svgRef,
  points,
  xLabel,
  yLabel,
  height = 290,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  points: { x: number; y: number; flagged: boolean }[];
  xLabel: string;
  yLabel: string;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = { top: 28, right: 20, bottom: 48, left: 62 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xTicks = niceTicks(Math.min(...xs, 0), Math.max(...xs, 1), 6);
  const yTicks = niceTicks(Math.min(...ys, -5), Math.max(...ys, 5), 5);
  const xMin = xTicks[0];
  const xMax = xTicks[xTicks.length - 1];
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];

  const xPos = (v: number) => m.left + ((v - xMin) / Math.max(1e-9, xMax - xMin)) * pW;
  const yPos = (v: number) => m.top + pH - ((v - yMin) / Math.max(1e-9, yMax - yMin)) * pH;

  // Simple OLS trendline
  const mx = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const my = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
  let num = 0;
  let den = 0;
  points.forEach((p) => {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  });
  const slope = den > 1e-12 ? num / den : 0;
  const intercept = my - slope * mx;
  const x1 = Math.min(...xs);
  const x2 = Math.max(...xs);

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      {/* Legend */}
      <g transform={`translate(${m.left}, 14)`} style={{ fontFamily: FONT_SERIF, fontSize: 10.5 }}>
        <circle cx={4} cy={-3} r={2.8} fill="#404040" opacity={0.75} />
        <text x={12} y={0} fill="#111111">Удерживаемая позиция</text>
        <polygon points="150,-6 153,-1 147,-1" fill="#ffffff" stroke="#000000" strokeWidth={1.1} />
        <text x={158} y={0} fill="#111111">Дефицит ликвидности</text>
        <line x1={296} y1={-3} x2={316} y2={-3} stroke="#000000" strokeWidth={1.5} strokeDasharray="5,3" />
        <text x={322} y={0} fill="#111111">Линейный тренд (МНК)</text>
      </g>

      {yTicks.map((tv) => (
        <g key={tv}>
          <line x1={m.left} y1={yPos(tv)} x2={W - m.right} y2={yPos(tv)} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
          <line x1={m.left} y1={yPos(tv)} x2={m.left + 4} y2={yPos(tv)} stroke="#111111" strokeWidth={0.9} />
          <text x={m.left - 7} y={yPos(tv) + 3.5} textAnchor="end" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
            {formatRuNumber(tv, 0)}%
          </text>
        </g>
      ))}
      {xTicks.map((tv) => (
        <g key={tv}>
          <line x1={xPos(tv)} y1={m.top + pH} x2={xPos(tv)} y2={m.top + pH - 4} stroke="#111111" strokeWidth={0.9} />
          <text x={xPos(tv)} y={m.top + pH + 14} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
            {formatRuNumber(tv, 2)}
          </text>
        </g>
      ))}

      {yMin < 0 && yMax > 0 && (
        <line x1={m.left} y1={yPos(0)} x2={W - m.right} y2={yPos(0)} stroke="#111111" strokeWidth={1.0} strokeDasharray="4,2" />
      )}

      {points.map((p, i) => {
        const cx = xPos(p.x);
        const cy = yPos(p.y);
        if (p.flagged) {
          return (
            <polygon
              key={i}
              points={`${cx},${cy - 3.2} ${cx + 2.8},${cy + 2.2} ${cx - 2.8},${cy + 2.2}`}
              fill="#ffffff"
              stroke="#000000"
              strokeWidth={0.9}
              opacity={0.85}
            />
          );
        }
        return <circle key={i} cx={cx} cy={cy} r={2.2} fill="#333333" opacity={0.42} />;
      })}

      {/* OLS trendline */}
      {points.length > 2 && (
        <line
          x1={xPos(x1)}
          y1={yPos(slope * x1 + intercept)}
          x2={xPos(x2)}
          y2={yPos(slope * x2 + intercept)}
          stroke="#000000"
          strokeWidth={1.8}
          strokeDasharray="6,3"
        />
      )}

      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />
      <text x={m.left + pW / 2} y={H - 10} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {xLabel}
      </text>
      <text transform={`translate(16, ${m.top + pH / 2}) rotate(-90)`} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {yLabel}
      </text>
    </svg>
  );
}

/**
 * Monochrome histogram with normal density overlay & zero line.
 */
export function AcademicHistogram({
  svgId,
  svgRef,
  values,
  xLabel,
  height = 265,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  values: number[];
  xLabel: string;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = { top: 24, right: 20, bottom: 44, left: 58 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const minV = Math.floor((Math.min(...values, -10) / 5)) * 5;
  const maxV = Math.ceil((Math.max(...values, 10) / 5)) * 5;
  const bins = 20;
  const step = (maxV - minV) / bins;
  const counts = new Array<number>(bins).fill(0);
  values.forEach((v) => {
    const idx = Math.max(0, Math.min(bins - 1, Math.floor((v - minV) / step)));
    counts[idx]++;
  });
  const total = Math.max(1, values.length);
  const pcts = counts.map((c) => (c / total) * 100);
  const yTicks = niceTicks(0, Math.max(...pcts, 5) * 1.15, 5);
  const yMax = yTicks[yTicks.length - 1];

  const xPos = (v: number) => m.left + ((v - minV) / (maxV - minV)) * pW;
  const yPos = (v: number) => m.top + pH - (v / Math.max(1e-9, yMax)) * pH;

  // Normal density curve scaled to bin percentages
  const mu = values.reduce((a, b) => a + b, 0) / total;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, total - 1)) || 1;
  const curvePts = Array.from({ length: 60 }).map((_, i) => {
    const v = minV + (i / 59) * (maxV - minV);
    const pdf = (1 / (sd * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((v - mu) / sd) ** 2);
    return `${i === 0 ? 'M' : 'L'}${xPos(v).toFixed(1)},${yPos(pdf * step * 100).toFixed(1)}`;
  }).join(' ');

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      <HatchDefs idPrefix={svgId} />
      {yTicks.map((tv) => (
        <g key={tv}>
          <line x1={m.left} y1={yPos(tv)} x2={W - m.right} y2={yPos(tv)} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
          <text x={m.left - 7} y={yPos(tv) + 3.5} textAnchor="end" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
            {formatRuNumber(tv, 0)}%
          </text>
        </g>
      ))}
      {pcts.map((pct, i) => {
        const bx = xPos(minV + i * step);
        const bw = Math.max(2, pW / bins - 1);
        const by = yPos(pct);
        const isNeg = minV + (i + 0.5) * step < 0;
        return (
          <rect
            key={i}
            x={bx}
            y={by}
            width={bw}
            height={m.top + pH - by}
            fill={isNeg ? `url(#${svgId}-diag-l)` : '#dcdcdc'}
            stroke="#111111"
            strokeWidth={0.85}
          />
        );
      })}
      <path d={curvePts} fill="none" stroke="#000000" strokeWidth={1.6} strokeDasharray="5,2" />
      {minV < 0 && maxV > 0 && (
        <line x1={xPos(0)} y1={m.top} x2={xPos(0)} y2={m.top + pH} stroke="#000000" strokeWidth={1.3} />
      )}
      {Array.from({ length: 7 }).map((_, i) => {
        const v = minV + (i / 6) * (maxV - minV);
        return (
          <text key={i} x={xPos(v)} y={m.top + pH + 15} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
            {formatRuNumber(v, 0)}%
          </text>
        );
      })}
      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />
      <text x={m.left + pW / 2} y={H - 10} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {xLabel}
      </text>
      <text transform={`translate(16, ${m.top + pH / 2}) rotate(-90)`} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        Доля наблюдений, %
      </text>
      <g transform={`translate(${W - 220}, 14)`} style={{ fontFamily: FONT_SERIF, fontSize: 9.5 }}>
        <rect x={0} y={-8} width={12} height={8} fill={`url(#${svgId}-diag-l)`} stroke="#111111" strokeWidth={0.7} />
        <text x={16} y={-1} fill="#111111">Убыток (&lt;0)</text>
        <line x1={96} y1={-4} x2={116} y2={-4} stroke="#000000" strokeWidth={1.5} strokeDasharray="5,2" />
        <text x={121} y={-1} fill="#111111">Нормальное распр.</text>
      </g>
    </svg>
  );
}

/**
 * Monochrome academic box plot (median, IQR box, 5/95% whiskers) across quarters or sectors.
 */
export function AcademicBoxPlot({
  svgId,
  svgRef,
  groups,
  yLabel,
  height = 265,
}: {
  svgId: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
  groups: { label: string; min: number; q25: number; median: number; q75: number; max: number }[];
  yLabel: string;
  height?: number;
}) {
  const W = 680;
  const H = height;
  const m = { top: 20, right: 20, bottom: 52, left: 62 };
  const pW = W - m.left - m.right;
  const pH = H - m.top - m.bottom;

  const vals = groups.flatMap((g) => [g.min, g.max]);
  const yTicks = niceTicks(Math.min(...vals, -5), Math.max(...vals, 5), 5);
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];
  const yPos = (v: number) => m.top + pH - ((v - yMin) / Math.max(1e-9, yMax - yMin)) * pH;
  const stepW = pW / Math.max(1, groups.length);
  const boxW = Math.min(44, stepW * 0.48);

  return (
    <svg ref={svgRef} id={svgId} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none">
      {yTicks.map((tv) => (
        <g key={tv}>
          <line x1={m.left} y1={yPos(tv)} x2={W - m.right} y2={yPos(tv)} stroke="#e5e5e5" strokeWidth={0.75} strokeDasharray="2,3" />
          <text x={m.left - 7} y={yPos(tv) + 3.5} textAnchor="end" fill="#111111" style={{ fontFamily: FONT_MONO, fontSize: 9.5 }}>
            {formatRuNumber(tv, 0)}%
          </text>
        </g>
      ))}
      {yMin < 0 && yMax > 0 && (
        <line x1={m.left} y1={yPos(0)} x2={W - m.right} y2={yPos(0)} stroke="#111111" strokeWidth={1.0} strokeDasharray="4,2" />
      )}
      {groups.map((g, i) => {
        const cx = m.left + i * stepW + stepW / 2;
        return (
          <g key={g.label}>
            <line x1={cx} y1={yPos(g.min)} x2={cx} y2={yPos(g.max)} stroke="#111111" strokeWidth={1.0} strokeDasharray="3,2" />
            <line x1={cx - boxW * 0.35} y1={yPos(g.min)} x2={cx + boxW * 0.35} y2={yPos(g.min)} stroke="#111111" strokeWidth={1.2} />
            <line x1={cx - boxW * 0.35} y1={yPos(g.max)} x2={cx + boxW * 0.35} y2={yPos(g.max)} stroke="#111111" strokeWidth={1.2} />
            <rect
              x={cx - boxW / 2}
              y={yPos(g.q75)}
              width={boxW}
              height={Math.max(2, yPos(g.q25) - yPos(g.q75))}
              fill="#f0f0f0"
              stroke="#111111"
              strokeWidth={1.2}
            />
            <line x1={cx - boxW / 2} y1={yPos(g.median)} x2={cx + boxW / 2} y2={yPos(g.median)} stroke="#000000" strokeWidth={2.2} />
            <text x={cx} y={m.top + pH + 16} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 10 }}>
              {g.label}
            </text>
          </g>
        );
      })}
      <rect x={m.left} y={m.top} width={pW} height={pH} fill="none" stroke="#111111" strokeWidth={1.1} />
      <text transform={`translate(16, ${m.top + pH / 2}) rotate(-90)`} textAnchor="middle" fill="#111111" style={{ fontFamily: FONT_SERIF, fontSize: 11.5 }}>
        {yLabel}
      </text>
    </svg>
  );
}
