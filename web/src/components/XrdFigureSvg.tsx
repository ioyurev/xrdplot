import { scaleLinear, ScaleLinear } from 'd3-scale';
import React, { useMemo, useState } from 'react';
import {
  GridPlacement,
  PanelLayout,
  ProcessedProfile,
  buildGlobalPhaseOrder,
  buildLegendEntries,
  calculateInsetYBounds,
  calculatePanelLayout,
  computeGridPlacements,
  processDiffractogram,
  resolveXLimForPanel,
} from '../core/layout';
import { MathSvgText } from '../core/mathText';
import {
  Diffractogram,
  InsetSettings,
  PlotSettings,
  TAB10_COLORS,
  formatSigFigs,
} from '../core/models';

const MM_TO_PX = 96 / 25.4;
const PT_TO_PX = 96 / 72;

export interface XrdFigureSvgProps {
  diffractograms: Diffractogram[];
  settings: PlotSettings;
  svgRef: React.RefObject<SVGSVGElement | null>;
  selectedPanelIndex: number;
  onSelectPanel: (idx: number) => void;
  onUpdateInset: (panelIndex: number, nextInset: InsetSettings) => void;
  onUpdateLegendOffset: (panelIndex: number, offset: [number, number] | null) => void;
}

interface DragState {
  kind: 'inset-move' | 'inset-resize' | 'legend-move';
  panelIndex: number;
  startClientX: number;
  startClientY: number;
  plotBox: { x: number; y: number; w: number; h: number };
  initialBounds?: [number, number, number, number];
  initialOffset?: [number, number];
  moved?: boolean;
}

const DRAG_THRESHOLD_PX = 3;
const KEYBOARD_STEP = 0.01;
const KEYBOARD_STEP_COARSE = 0.05;

function formatTickNumber(v: number): string {
  if (Math.abs(v) < 1e-10) return '0';
  if (Math.abs(v) >= 10000 || (Math.abs(v) > 0 && Math.abs(v) < 1e-2)) {
    return v.toExponential(1);
  }
  return Number(v.toPrecision(6)).toString();
}

function buildPolylinePoints(
  xs: number[],
  ys: number[],
  xScale: (v: number) => number,
  yScale: (v: number) => number,
  yShift = 0,
): string {
  const parts: string[] = [];
  for (let i = 0; i < xs.length; i += 1) {
    const xv = xs[i];
    const yv = ys[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    parts.push(`${xScale(xv).toFixed(2)},${yScale(yv + yShift).toFixed(2)}`);
  }
  return parts.join(' ');
}

function buildBandPolygonPoints(
  xs: number[],
  sigma: number[],
  mult: number,
  xScale: (v: number) => number,
  yScale: (v: number) => number,
): string {
  if (xs.length === 0) return '';
  const upper: string[] = [];
  const lower: string[] = [];
  for (let i = 0; i < xs.length; i += 1) {
    const px = xScale(xs[i]).toFixed(2);
    const band = mult * sigma[i];
    upper.push(`${px},${yScale(band).toFixed(2)}`);
    lower.push(`${px},${yScale(-band).toFixed(2)}`);
  }
  lower.reverse();
  return [...upper, ...lower].join(' ');
}

export const XrdFigureSvg: React.FC<XrdFigureSvgProps> = ({
  diffractograms,
  settings,
  svgRef,
  selectedPanelIndex,
  onSelectPanel,
  onUpdateInset,
  onUpdateLegendOffset,
}) => {
  const [drag, setDrag] = useState<DragState | null>(null);

  const baseFontPx = settings.baseFontSizePt * PT_TO_PX;
  const tickFontPx = Math.max(7, baseFontPx * 0.88);
  const legendDefaultFontPx =
    (settings.legendFontSizePt ?? settings.baseFontSizePt * 0.88) * PT_TO_PX;

  const globalPhaseOrder = useMemo(
    () => buildGlobalPhaseOrder(diffractograms),
    [diffractograms],
  );

  const profiles: ProcessedProfile[] = useMemo(
    () => diffractograms.map((d) => processDiffractogram(d, settings, globalPhaseOrder)),
    [diffractograms, settings, globalPhaseOrder],
  );

  const placements: GridPlacement[] = useMemo(() => {
    if (settings.layoutMode === 'cascade') {
      return [];
    }
    return computeGridPlacements(diffractograms, settings.ncols, settings.layoutMode);
  }, [diffractograms, settings.ncols, settings.layoutMode]);

  const totalRows =
    settings.layoutMode === 'cascade'
      ? 1
      : placements.length > 0
        ? placements[0].totalRows
        : 1;
  const totalCols =
    settings.layoutMode === 'cascade'
      ? 1
      : placements.length > 0
        ? placements[0].totalCols
        : 1;

  const widthPx = Math.max(200, Math.round(settings.figureWidthMm * MM_TO_PX));
  const panelHeightPx = Math.max(120, Math.round(settings.panelHeightMm * MM_TO_PX));
  const outerMargin = {
    left: Math.round(baseFontPx * 4.5),
    right: Math.round(baseFontPx * 1.4),
    top: Math.round(baseFontPx * (settings.panelLabelPosition === 'outside' ? 2.4 : 1.4)),
    bottom: Math.round(baseFontPx * 3.8),
  };

  const heightPx =
    settings.layoutMode === 'cascade'
      ? Math.max(
          260,
          Math.round(
            outerMargin.top +
              outerMargin.bottom +
              panelHeightPx * Math.max(1.2, 0.7 + diffractograms.length * 0.45),
          ),
        )
      : outerMargin.top +
        outerMargin.bottom +
        totalRows * panelHeightPx +
        Math.max(0, totalRows - 1) *
          Math.round(
            baseFontPx *
              (settings.xAxisScope === 'per-panel'
                ? 2.8
                : settings.panelLabelPosition === 'outside'
                  ? 2.0
                  : 0.9),
          );

  const cellGapX = Math.round(baseFontPx * 2.2);
  const cellGapY = Math.round(
    baseFontPx *
      (settings.xAxisScope === 'per-panel'
        ? 2.8
        : settings.panelLabelPosition === 'outside'
          ? 2.0
          : 0.9),
  );

  const plotAreaWidth = Math.max(80, widthPx - outerMargin.left - outerMargin.right);
  const plotAreaHeight = Math.max(80, heightPx - outerMargin.top - outerMargin.bottom);

  const colUnitWidth =
    totalCols > 1
      ? (plotAreaWidth - cellGapX * (totalCols - 1)) / totalCols
      : plotAreaWidth;
  const rowUnitHeight =
    totalRows > 1
      ? (plotAreaHeight - cellGapY * (totalRows - 1)) / totalRows
      : plotAreaHeight;

  const getPlotBox = (pl: GridPlacement): { x: number; y: number; w: number; h: number } => {
    const x = outerMargin.left + pl.col * (colUnitWidth + cellGapX);
    const y = outerMargin.top + pl.row * (rowUnitHeight + cellGapY);
    const w = pl.colSpan * colUnitWidth + (pl.colSpan - 1) * cellGapX;
    const h = pl.rowSpan * rowUnitHeight + (pl.rowSpan - 1) * cellGapY;
    return { x, y, w, h };
  };

  // Обработка drag-n-drop врезок и легенды
  const startDrag = (event: React.PointerEvent, next: DragState): void => {
    svgRef.current?.setPointerCapture?.(event.pointerId);
    setDrag({ ...next, moved: false });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (!drag) return;
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rawDx = e.clientX - drag.startClientX;
    const rawDy = e.clientY - drag.startClientY;
    if (!drag.moved) {
      if (Math.hypot(rawDx, rawDy) < DRAG_THRESHOLD_PX) return;
      setDrag({ ...drag, moved: true });
    }
    const rect = svgEl.getBoundingClientRect();
    const scaleX = widthPx / Math.max(1, rect.width);
    const scaleY = heightPx / Math.max(1, rect.height);
    const dx = rawDx * scaleX;
    const dy = rawDy * scaleY;
    const { plotBox } = drag;

    if (drag.kind === 'inset-move' && drag.initialBounds) {
      const diff = diffractograms[drag.panelIndex];
      if (!diff?.inset) return;
      const [bx, by, bw, bh] = drag.initialBounds;
      const nx = Math.max(0.02, Math.min(0.98 - bw, bx + dx / plotBox.w));
      const ny = Math.max(0.02, Math.min(0.98 - bh, by - dy / plotBox.h));
      onUpdateInset(drag.panelIndex, {
        ...diff.inset,
        bounds: [Number(nx.toFixed(3)), Number(ny.toFixed(3)), bw, bh],
      });
    } else if (drag.kind === 'inset-resize' && drag.initialBounds) {
      const diff = diffractograms[drag.panelIndex];
      if (!diff?.inset) return;
      const [bx, by, bw, bh] = drag.initialBounds;
      const nw = Math.max(0.15, Math.min(0.96 - bx, bw + dx / plotBox.w));
      const nh = Math.max(0.15, Math.min(0.96 - by, bh - dy / plotBox.h));
      onUpdateInset(drag.panelIndex, {
        ...diff.inset,
        bounds: [bx, by, Number(nw.toFixed(3)), Number(nh.toFixed(3))],
      });
    } else if (drag.kind === 'legend-move' && drag.initialOffset) {
      const [ox, oy] = drag.initialOffset;
      const nx = Number((ox + dx / plotBox.w).toFixed(3));
      const ny = Number((oy + dy / plotBox.h).toFixed(3));
      onUpdateLegendOffset(drag.panelIndex, [nx, ny]);
    }
  };

  const handlePointerUp = (e?: React.PointerEvent<SVGSVGElement>): void => {
    if (e && svgRef.current?.hasPointerCapture?.(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
    if (drag) setDrag(null);
  };

  const applyInsetNudge = (
    idx: number,
    inset: InsetSettings,
    dx: number,
    dy: number,
    resize: boolean,
  ): void => {
    const [bx, by, bw, bh] = inset.bounds;
    let next: [number, number, number, number];
    if (resize) {
      const nw = Math.max(0.15, Math.min(0.96 - bx, bw + dx));
      const nh = Math.max(0.15, Math.min(0.96 - by, bh + dy));
      next = [bx, by, nw, nh];
    } else {
      const nx = Math.max(0.02, Math.min(0.98 - bw, bx + dx));
      const ny = Math.max(0.02, Math.min(0.98 - bh, by + dy));
      next = [nx, ny, bw, bh];
    }
    onUpdateInset(idx, {
      ...inset,
      bounds: [
        Number(next[0].toFixed(3)),
        Number(next[1].toFixed(3)),
        Number(next[2].toFixed(3)),
        Number(next[3].toFixed(3)),
      ],
    });
  };

  const handleInsetKeyDown = (
    e: React.KeyboardEvent,
    idx: number,
    inset: InsetSettings,
  ): void => {
    const step = e.shiftKey ? KEYBOARD_STEP_COARSE : KEYBOARD_STEP;
    const resize = e.altKey;
    let handled = true;
    if (e.key === 'ArrowLeft') applyInsetNudge(idx, inset, -step, 0, resize);
    else if (e.key === 'ArrowRight') applyInsetNudge(idx, inset, step, 0, resize);
    else if (e.key === 'ArrowUp') applyInsetNudge(idx, inset, 0, step, resize);
    else if (e.key === 'ArrowDown') applyInsetNudge(idx, inset, 0, -step, resize);
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      onSelectPanel(idx);
    }
  };

  const handleLegendKeyDown = (
    e: React.KeyboardEvent,
    idx: number,
    offset: [number, number],
  ): void => {
    const step = e.shiftKey ? KEYBOARD_STEP_COARSE : KEYBOARD_STEP;
    let handled = true;
    if (e.key === 'ArrowLeft') onUpdateLegendOffset(idx, [offset[0] - step, offset[1]]);
    else if (e.key === 'ArrowRight') onUpdateLegendOffset(idx, [offset[0] + step, offset[1]]);
    else if (e.key === 'ArrowUp') onUpdateLegendOffset(idx, [offset[0], offset[1] - step]);
    else if (e.key === 'ArrowDown') onUpdateLegendOffset(idx, [offset[0], offset[1] + step]);
    else if (e.key === 'Home' || e.key === 'Delete' || e.key === 'Backspace') {
      onUpdateLegendOffset(idx, null);
    } else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      onSelectPanel(idx);
    }
  };

  if (diffractograms.length === 0) {
    return (
      <svg
        ref={svgRef as React.RefObject<SVGSVGElement>}
        xmlns="http://www.w3.org/2000/svg"
        width={widthPx}
        height={240}
        viewBox={`0 0 ${widthPx} 240`}
        style={{ fontFamily: settings.fontFamily, background: '#ffffff' }}
      >
        <rect x={0} y={0} width={widthPx} height={240} fill="#ffffff" />
        <text
          x={widthPx / 2}
          y={120}
          textAnchor="middle"
          fill="#6b7280"
          fontSize={14}
        >
          {settings.locale === 'ru'
            ? 'Перетащите сюда файлы .HPF или *_XRD_Export.txt'
            : 'Drop .HPF or *_XRD_Export.txt files here'}
        </text>
      </svg>
    );
  }

  // Режим каскада ("водопад" в одних осях)
  if (settings.layoutMode === 'cascade') {
    const plotBox = {
      x: outerMargin.left,
      y: outerMargin.top,
      w: plotAreaWidth,
      h: plotAreaHeight,
    };
    const [xMin, xMax] = settings.xlim;
    const xScale = scaleLinear().domain([xMin, xMax]).range([plotBox.x, plotBox.x + plotBox.w]);
    const xTicks = xScale.ticks(7);

    // Вычисляем амплитуду каждого профиля внутри xlim для каскадного шага
    const spans = profiles.map((prof) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < prof.x.length; i += 1) {
        if (prof.x[i] >= xMin && prof.x[i] <= xMax) {
          if (prof.iObs[i] < lo) lo = prof.iObs[i];
          if (prof.iObs[i] > hi) hi = prof.iObs[i];
        }
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
        return { lo: 0, hi: 1, span: 1 };
      }
      return { lo, hi, span: Math.max(1e-6, hi - lo) };
    });

    const maxSpan = Math.max(...spans.map((s) => s.span), 1);
    const step = maxSpan * Math.max(0.25, settings.cascadeStepFactor);
    const baselines = profiles.map((_, idx) => idx * step - spans[idx].lo);
    const yMin = -0.08 * maxSpan;
    const topIdx = profiles.length - 1;
    const yMax = baselines[topIdx] + spans[topIdx].hi + 0.12 * maxSpan;
    const yScale = scaleLinear()
      .domain([yMin, yMax])
      .range([plotBox.y + plotBox.h, plotBox.y]);
    const yTicks = yScale.ticks(6);

    return (
      <svg
        ref={svgRef as React.RefObject<SVGSVGElement>}
        xmlns="http://www.w3.org/2000/svg"
        width={widthPx}
        height={heightPx}
        viewBox={`0 0 ${widthPx} ${heightPx}`}
        style={{ fontFamily: settings.fontFamily, background: '#ffffff', userSelect: 'none' }}
      >
        <defs>
          <clipPath id="clip-cascade">
            <rect x={plotBox.x} y={plotBox.y} width={plotBox.w} height={plotBox.h} />
          </clipPath>
        </defs>
        <rect x={0} y={0} width={widthPx} height={heightPx} fill="#ffffff" />

        <g clipPath="url(#clip-cascade)">
          {profiles.map((prof, idx) => {
            const diff = diffractograms[idx];
            const curveColor =
              prof.sortedPhases[0]?.color || TAB10_COLORS[idx % TAB10_COLORS.length];
            const b = baselines[idx];
            const pts = buildPolylinePoints(prof.x, prof.iObs, xScale, yScale, b);
            const labelY = yScale(b + spans[idx].lo + 0.35 * spans[idx].span);
            return (
              <g
                key={diff.id}
                onClick={() => onSelectPanel(idx)}
                style={{ cursor: 'pointer' }}
                tabIndex={0}
                role="button"
                aria-label={
                  settings.locale === 'ru'
                    ? `Выбрать панель ${idx + 1}: ${diff.title}`
                    : `Select panel ${idx + 1}: ${diff.title}`
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPanel(idx);
                  }
                }}
              >
                <polyline
                  fill="none"
                  stroke={curveColor}
                  strokeWidth={settings.calcLineWidth}
                  points={pts}
                />
                {settings.showBragg &&
                  prof.sortedPhases.map((ph, pIdx) =>
                    ph.angles.map((ang, aIdx) => (
                      <line
                        key={`${ph.phaseId}-${aIdx}`}
                        x1={xScale(ang)}
                        x2={xScale(ang)}
                        y1={yScale(b + spans[idx].lo) + 4 + pIdx * 5}
                        y2={yScale(b + spans[idx].lo) + 8 + pIdx * 5}
                        stroke={ph.color || curveColor}
                        strokeWidth={0.9}
                      />
                    )),
                  )}
                <MathSvgText
                  text={diff.title}
                  x={plotBox.x + plotBox.w - 8}
                  y={labelY}
                  fontSizePx={baseFontPx * 0.92}
                  fill={curveColor}
                  textAnchor="end"
                />
              </g>
            );
          })}
        </g>

        <rect
          x={plotBox.x}
          y={plotBox.y}
          width={plotBox.w}
          height={plotBox.h}
          fill="none"
          stroke="#111111"
          strokeWidth={1}
        />

        {xTicks.map((t) => (
          <g key={`cx-${t}`}>
            <line
              x1={xScale(t)}
              x2={xScale(t)}
              y1={plotBox.y + plotBox.h}
              y2={plotBox.y + plotBox.h - 4}
              stroke="#111111"
            />
            <line
              x1={xScale(t)}
              x2={xScale(t)}
              y1={plotBox.y}
              y2={plotBox.y + 4}
              stroke="#111111"
            />
            <text
              x={xScale(t)}
              y={plotBox.y + plotBox.h + tickFontPx + 3}
              textAnchor="middle"
              fontSize={tickFontPx}
              fill="#111111"
            >
              {formatTickNumber(t)}
            </text>
          </g>
        ))}

        {yTicks.map((t) => (
          <g key={`cy-${t}`}>
            <line x1={plotBox.x} x2={plotBox.x + 4} y1={yScale(t)} y2={yScale(t)} stroke="#111111" />
            <line
              x1={plotBox.x + plotBox.w}
              x2={plotBox.x + plotBox.w - 4}
              y1={yScale(t)}
              y2={yScale(t)}
              stroke="#111111"
            />
            <text
              x={plotBox.x - 5}
              y={yScale(t) + tickFontPx * 0.35}
              textAnchor="end"
              fontSize={tickFontPx}
              fill="#111111"
            >
              {formatTickNumber(t)}
            </text>
          </g>
        ))}

        <MathSvgText
          text={settings.xlabel}
          x={plotBox.x + plotBox.w / 2}
          y={heightPx - baseFontPx * 0.5}
          fontSizePx={baseFontPx}
          textAnchor="middle"
        />
        <MathSvgText
          text={settings.ylabel}
          x={baseFontPx * 1.15}
          y={plotBox.y + plotBox.h / 2}
          fontSizePx={baseFontPx}
          textAnchor="middle"
          transform={`rotate(-90 ${baseFontPx * 1.15} ${plotBox.y + plotBox.h / 2})`}
        />
      </svg>
    );
  }

  return (
    <svg
      ref={svgRef as React.RefObject<SVGSVGElement>}
      xmlns="http://www.w3.org/2000/svg"
      width={widthPx}
      height={heightPx}
      viewBox={`0 0 ${widthPx} ${heightPx}`}
      style={{ fontFamily: settings.fontFamily, background: '#ffffff', userSelect: 'none' }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <title>
        {settings.locale === 'ru'
          ? 'Дифрактограмма XRD: выберите панель, двигайте легенду и врезку'
          : 'XRD diffractogram: select a panel, move the legend and inset'}
      </title>
      <rect x={0} y={0} width={widthPx} height={heightPx} fill="#ffffff" />

      {placements.map((pl) => {
        const idx = pl.panelIndex;
        const diff = diffractograms[idx];
        const prof = profiles[idx];
        const box = getPlotBox(pl);
        const [xMin, xMax] = resolveXLimForPanel(diffractograms, idx, settings);
        const maskIndices: number[] = [];
        for (let k = 0; k < prof.x.length; k += 1) {
          if (prof.x[k] >= xMin && prof.x[k] <= xMax) maskIndices.push(k);
        }

        const layout: PanelLayout = calculatePanelLayout(prof, {
          showDiff: settings.showDiff,
          showBragg: settings.showBragg,
          showSigmaBand: settings.showSigmaBand,
          sigmaBandMultiplier: settings.sigmaBandMultiplier,
          ymaxOffset: diff.ymaxOffset,
          maskIndices: maskIndices.length > 0 ? maskIndices : null,
        });

        const xScale = scaleLinear().domain([xMin, xMax]).range([box.x, box.x + box.w]);
        const yScale = scaleLinear()
          .domain([layout.yMinAuto, layout.yMaxAuto])
          .range([box.y + box.h, box.y]);

        const xTicks = xScale.ticks(Math.max(4, Math.floor(box.w / 70)));
        const yTicks = yScale.ticks(Math.max(4, Math.floor(box.h / 45)));
        const showXLabels = settings.xAxisScope === 'per-panel' || pl.isBottomRow;

        const obsPts = maskIndices
          .map((mi) => ({ cx: xScale(prof.x[mi]), cy: yScale(prof.iObs[mi] + layout.dataBaseline) }))
          .filter((pt) => Number.isFinite(pt.cx) && Number.isFinite(pt.cy));

        const calcLine = buildPolylinePoints(
          maskIndices.map((mi) => prof.x[mi]),
          maskIndices.map((mi) => prof.iCalc[mi]),
          xScale,
          yScale,
          layout.dataBaseline,
        );
        const diffLine = settings.showDiff
          ? buildPolylinePoints(
              maskIndices.map((mi) => prof.x[mi]),
              maskIndices.map((mi) => prof.iDiff[mi]),
              xScale,
              yScale,
              0,
            )
          : '';
        const canBand = settings.showDiff && settings.showSigmaBand && !prof.sigmaBandDisabledByScale;
        const bandPoly = canBand
          ? buildBandPolygonPoints(
              maskIndices.map((mi) => prof.x[mi]),
              maskIndices.map((mi) => prof.sigma[mi]),
              settings.sigmaBandMultiplier,
              xScale,
              yScale,
            )
          : '';

        const legendEntries = settings.showBragg
          ? buildLegendEntries(diff, prof.sortedPhases, settings)
          : [];
        const legendFontPx =
          diff.legendFontSize !== null ? diff.legendFontSize * PT_TO_PX : legendDefaultFontPx;
        const legendLineH = legendFontPx * 1.28;
        const legendAnchorX =
          box.x +
          (settings.legendLoc.includes('left') ? 10 : box.w - 10) +
          (diff.legendOffset ? diff.legendOffset[0] * box.w : 0);
        const legendAnchorY =
          box.y +
          10 +
          (diff.legendOffset ? diff.legendOffset[1] * box.h : 0);
        const legendTextAnchor: 'start' | 'end' = settings.legendLoc.includes('left') ? 'start' : 'end';

        const panelLetter = settings.panelLetters[idx] ?? `${idx + 1}`;
        const clipId = `clip-panel-${idx}`;
        const insetClipId = `clip-inset-${idx}`;

        // Врезка (inset)
        const inset = diff.inset;
        let insetGeometry: {
          ix: number;
          iy: number;
          iw: number;
          ih: number;
          ixScale: ScaleLinear<number, number>;
          iyScale: ScaleLinear<number, number>;
          zoomX1: number;
          zoomX2: number;
          zoomY1: number;
          zoomY2: number;
          iyDomain: [number, number];
        } | null = null;

        if (inset) {
          const [bx, by, bw, bh] = inset.bounds;
          const iw = bw * box.w;
          const ih = bh * box.h;
          const ix = box.x + bx * box.w;
          const iy = box.y + (1 - by - bh) * box.h;
          const iyDomain = calculateInsetYBounds(
            prof,
            inset,
            layout.dataBaseline,
            settings.showSigmaBand,
            settings.sigmaBandMultiplier,
          );
          const ixScale = scaleLinear().domain(inset.xlim).range([ix, ix + iw]);
          const iyScale = scaleLinear().domain(iyDomain).range([iy + ih, iy]);
          insetGeometry = {
            ix,
            iy,
            iw,
            ih,
            ixScale,
            iyScale,
            zoomX1: xScale(inset.xlim[0]),
            zoomX2: xScale(inset.xlim[1]),
            zoomY1: yScale(iyDomain[1]),
            zoomY2: yScale(iyDomain[0]),
            iyDomain,
          };
        }

        const isSelected = idx === selectedPanelIndex;

        return (
          <g
            key={diff.id}
            onClick={() => onSelectPanel(idx)}
            style={{ cursor: diffractograms.length > 1 ? 'pointer' : 'default' }}
            tabIndex={diffractograms.length > 1 ? 0 : undefined}
            role={diffractograms.length > 1 ? 'button' : undefined}
            aria-label={
              diffractograms.length > 1
                ? settings.locale === 'ru'
                  ? `Выбрать панель ${idx + 1}: ${diff.title}`
                  : `Select panel ${idx + 1}: ${diff.title}`
                : undefined
            }
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && diffractograms.length > 1) {
                e.preventDefault();
                onSelectPanel(idx);
              }
            }}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={box.x} y={box.y} width={box.w} height={box.h} />
              </clipPath>
              {insetGeometry && (
                <clipPath id={insetClipId}>
                  <rect
                    x={insetGeometry.ix}
                    y={insetGeometry.iy}
                    width={insetGeometry.iw}
                    height={insetGeometry.ih}
                  />
                </clipPath>
              )}
            </defs>

            {/* Рамка выделения активной панели (исключается при экспорте) */}
            {isSelected && diffractograms.length > 1 && (
              <rect
                data-export-ignore="true"
                x={box.x - 3}
                y={box.y - 3}
                width={box.w + 6}
                height={box.h + 6}
                fill="none"
                stroke="#2563eb"
                strokeWidth={1.2}
                strokeDasharray="4 3"
              />
            )}

            {/* Основной график */}
            <g clipPath={`url(#${clipId})`}>
              {bandPoly && (
                <polygon
                  points={bandPoly}
                  fill={settings.sigmaBandColor}
                  fillOpacity={settings.sigmaBandAlpha}
                />
              )}
              {diffLine && (
                <polyline
                  fill="none"
                  stroke={settings.colorDiff}
                  strokeWidth={0.7}
                  strokeOpacity={0.85}
                  points={diffLine}
                />
              )}
              {obsPts.map((pt, pIdx) => (
                <circle
                  key={pIdx}
                  cx={pt.cx}
                  cy={pt.cy}
                  r={Math.max(0.7, Math.sqrt(settings.markerSize) * 0.85)}
                  fill={settings.colorObs}
                />
              ))}
              {calcLine && (
                <polyline
                  fill="none"
                  stroke={settings.colorCalc}
                  strokeWidth={settings.calcLineWidth}
                  points={calcLine}
                />
              )}

              {/* Штрихи Брэгга */}
              {settings.showBragg &&
                prof.sortedPhases.map((phase, phIdx) => {
                  const yTop =
                    layout.braggTopStart - phIdx * (prof.tickHeight + prof.tickRowGap);
                  const y1 = yScale(yTop);
                  const y2 = yScale(yTop - prof.tickHeight);
                  return (
                    <g key={`${phase.phaseId}-${phIdx}`}>
                      {phase.angles.map((ang, aIdx) => {
                        if (ang < xMin || ang > xMax) return null;
                        const px = xScale(ang);
                        return (
                          <line
                            key={aIdx}
                            x1={px}
                            x2={px}
                            y1={y1}
                            y2={y2}
                            stroke={phase.color || '#1f77b4'}
                            strokeWidth={1.0}
                          />
                        );
                      })}
                    </g>
                  );
                })}
            </g>

            {/* Коннекторы indicate_inset_zoom и врезка */}
            {inset && insetGeometry && (
              <g>
                {/* Область зума на основном графике */}
                <rect
                  x={insetGeometry.zoomX1}
                  y={insetGeometry.zoomY1}
                  width={Math.max(2, insetGeometry.zoomX2 - insetGeometry.zoomX1)}
                  height={Math.max(2, insetGeometry.zoomY2 - insetGeometry.zoomY1)}
                  fill="none"
                  stroke="#111111"
                  strokeOpacity={0.35}
                  strokeWidth={0.8}
                />
                {/* Трапециевидные соединительные линии */}
                <line
                  x1={insetGeometry.zoomX1}
                  y1={insetGeometry.zoomY1}
                  x2={insetGeometry.ix}
                  y2={insetGeometry.iy}
                  stroke="#111111"
                  strokeOpacity={0.3}
                  strokeWidth={0.8}
                />
                <line
                  x1={insetGeometry.zoomX2}
                  y1={insetGeometry.zoomY2}
                  x2={insetGeometry.ix + insetGeometry.iw}
                  y2={insetGeometry.iy + insetGeometry.ih}
                  stroke="#111111"
                  strokeOpacity={0.3}
                  strokeWidth={0.8}
                />

                {/* Фон врезки */}
                <rect
                  x={insetGeometry.ix}
                  y={insetGeometry.iy}
                  width={insetGeometry.iw}
                  height={insetGeometry.ih}
                  fill="#ffffff"
                  stroke="#111111"
                  strokeWidth={0.9}
                  style={{ cursor: 'move', touchAction: 'none' }}
                  tabIndex={0}
                  role="group"
                  aria-label={
                    settings.locale === 'ru'
                      ? 'Врезка: стрелки — переместить, Alt+стрелки — изменить размер'
                      : 'Inset: arrows move, Alt+arrows resize'
                  }
                  onKeyDown={(e) => handleInsetKeyDown(e, idx, inset)}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectPanel(idx);
                    startDrag(e, {
                      kind: 'inset-move',
                      panelIndex: idx,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      plotBox: box,
                      initialBounds: [...inset.bounds],
                    });
                  }}
                />

                {/* Содержимое врезки */}
                <g clipPath={`url(#${insetClipId})`} style={{ pointerEvents: 'none' }}>
                  {(() => {
                    const ixMask: number[] = [];
                    for (let k = 0; k < prof.x.length; k += 1) {
                      if (prof.x[k] >= inset.xlim[0] && prof.x[k] <= inset.xlim[1]) ixMask.push(k);
                    }
                    const ixObs = ixMask.map((mi) => ({
                      cx: insetGeometry.ixScale(prof.x[mi]),
                      cy: insetGeometry.iyScale(prof.iObs[mi] + layout.dataBaseline),
                    }));
                    const ixCalc = buildPolylinePoints(
                      ixMask.map((mi) => prof.x[mi]),
                      ixMask.map((mi) => prof.iCalc[mi]),
                      insetGeometry.ixScale,
                      insetGeometry.iyScale,
                      layout.dataBaseline,
                    );
                    const ixDiff = inset.showDiff
                      ? buildPolylinePoints(
                          ixMask.map((mi) => prof.x[mi]),
                          ixMask.map((mi) => prof.iDiff[mi]),
                          insetGeometry.ixScale,
                          insetGeometry.iyScale,
                          0,
                        )
                      : '';
                    return (
                      <>
                        {ixDiff && (
                          <polyline
                            fill="none"
                            stroke={settings.colorDiff}
                            strokeWidth={0.65}
                            points={ixDiff}
                          />
                        )}
                        {ixObs.map((pt, pIdx) => (
                          <circle
                            key={pIdx}
                            cx={pt.cx}
                            cy={pt.cy}
                            r={Math.max(0.65, Math.sqrt(settings.markerSize) * 0.75)}
                            fill={settings.colorObs}
                          />
                        ))}
                        {ixCalc && (
                          <polyline
                            fill="none"
                            stroke={settings.colorCalc}
                            strokeWidth={settings.calcLineWidth * 0.9}
                            points={ixCalc}
                          />
                        )}
                        {inset.showBragg &&
                          prof.sortedPhases.map((phase, phIdx) =>
                            phase.angles.map((ang, aIdx) => {
                              if (ang < inset.xlim[0] || ang > inset.xlim[1]) return null;
                              const px = insetGeometry.ixScale(ang);
                              const yb =
                                insetGeometry.iy +
                                insetGeometry.ih -
                                5 -
                                phIdx * 5;
                              return (
                                <line
                                  key={`${phIdx}-${aIdx}`}
                                  x1={px}
                                  x2={px}
                                  y1={yb - 4}
                                  y2={yb}
                                  stroke={phase.color || '#1f77b4'}
                                  strokeWidth={0.9}
                                />
                              );
                            }),
                          )}
                      </>
                    );
                  })()}
                </g>

                {/* Тики врезки */}
                {inset.showXTicks &&
                  insetGeometry.ixScale.ticks(4).map((t) => (
                    <g key={`ixt-${t}`}>
                      <line
                        x1={insetGeometry.ixScale(t)}
                        x2={insetGeometry.ixScale(t)}
                        y1={insetGeometry.iy + insetGeometry.ih}
                        y2={insetGeometry.iy + insetGeometry.ih - 3}
                        stroke="#111111"
                      />
                      {inset.showXTickLabels && (
                        <text
                          x={insetGeometry.ixScale(t)}
                          y={insetGeometry.iy + insetGeometry.ih + tickFontPx * 0.9}
                          textAnchor="middle"
                          fontSize={tickFontPx * 0.85}
                          fill="#111111"
                        >
                          {formatTickNumber(t)}
                        </text>
                      )}
                    </g>
                  ))}

                {/* Ручка изменения размера врезки (исключается при экспорте) */}
                <rect
                  data-export-ignore="true"
                  x={insetGeometry.ix + insetGeometry.iw - 4}
                  y={insetGeometry.iy - 4}
                  width={8}
                  height={8}
                  fill="#2563eb"
                  stroke="#ffffff"
                  strokeWidth={1}
                  style={{ pointerEvents: 'none' }}
                />
                <rect
                  data-export-ignore="true"
                  x={insetGeometry.ix + insetGeometry.iw - 16}
                  y={insetGeometry.iy - 16}
                  width={32}
                  height={32}
                  fill="rgba(0, 0, 0, 0)"
                  style={{ cursor: 'nesw-resize', touchAction: 'none' }}
                  aria-label={
                    settings.locale === 'ru'
                      ? 'Изменить размер врезки'
                      : 'Resize inset'
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectPanel(idx);
                    startDrag(e, {
                      kind: 'inset-resize',
                      panelIndex: idx,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      plotBox: box,
                      initialBounds: [...inset.bounds],
                    });
                  }}
                />
              </g>
            )}

            {/* Рамка и тики панели */}
            <rect
              x={box.x}
              y={box.y}
              width={box.w}
              height={box.h}
              fill="none"
              stroke="#111111"
              strokeWidth={1}
              style={{ pointerEvents: 'none' }}
            />

            {xTicks.map((t) => (
              <g key={`xt-${t}`}>
                <line
                  x1={xScale(t)}
                  x2={xScale(t)}
                  y1={box.y + box.h}
                  y2={box.y + box.h - 4}
                  stroke="#111111"
                />
                <line
                  x1={xScale(t)}
                  x2={xScale(t)}
                  y1={box.y}
                  y2={box.y + 4}
                  stroke="#111111"
                />
                {showXLabels && (
                  <text
                    x={xScale(t)}
                    y={box.y + box.h + tickFontPx + 3}
                    textAnchor="middle"
                    fontSize={tickFontPx}
                    fill="#111111"
                  >
                    {formatTickNumber(t)}
                  </text>
                )}
              </g>
            ))}

            {yTicks.map((t) => (
              <g key={`yt-${t}`}>
                <line x1={box.x} x2={box.x + 4} y1={yScale(t)} y2={yScale(t)} stroke="#111111" />
                <line
                  x1={box.x + box.w}
                  x2={box.x + box.w - 4}
                  y1={yScale(t)}
                  y2={yScale(t)}
                  stroke="#111111"
                />
                <text
                  x={box.x - 5}
                  y={yScale(t) + tickFontPx * 0.35}
                  textAnchor="end"
                  fontSize={tickFontPx}
                  fill="#111111"
                >
                  {formatTickNumber(t)}
                </text>
              </g>
            ))}

            {/* Подпись панели (a), (b), ... */}
            {settings.showPanelLabels && (
              <text
                x={settings.panelLabelPosition === 'outside' ? box.x : box.x + 7}
                y={
                  settings.panelLabelPosition === 'outside'
                    ? box.y - baseFontPx * 0.45
                    : box.y + baseFontPx * 1.25
                }
                fontSize={baseFontPx * 1.2}
                fill="#111111"
              >
                ({panelLetter})
              </text>
            )}

            {/* Заголовок образца / Rwp в тексте */}
            {(settings.showRwp === 'text' || diff.title) &&
              settings.showRwp === 'text' && (
                <g>
                  <MathSvgText
                    text={
                      diff.stats?.Rwp && diff.stats.Rwp.value > 0
                        ? `${diff.title} ($R_{wp}=${formatSigFigs(diff.stats.Rwp, 2)}\\%$)`
                        : diff.title
                    }
                    x={box.x + 8}
                    y={box.y + (settings.showPanelLabels && settings.panelLabelPosition === 'inside' ? baseFontPx * 2.7 : baseFontPx * 1.25)}
                    fontSizePx={baseFontPx * 0.92}
                  />
                </g>
              )}

            {/* Легенда фаз (перетаскиваемая мышью и стрелками) */}
            {legendEntries.length > 0 && (
              <g
                style={{ cursor: 'grab', touchAction: 'none' }}
                tabIndex={0}
                role="button"
                aria-label={
                  settings.locale === 'ru'
                    ? 'Легенда фаз: стрелки — переместить, Backspace — сбросить положение'
                    : 'Phase legend: arrows move, Backspace resets position'
                }
                onKeyDown={(e) =>
                  handleLegendKeyDown(
                    e,
                    idx,
                    diff.legendOffset ? [diff.legendOffset[0], diff.legendOffset[1]] : [0, 0],
                  )
                }
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectPanel(idx);
                  startDrag(e, {
                    kind: 'legend-move',
                    panelIndex: idx,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    plotBox: box,
                    initialOffset: diff.legendOffset ? [...diff.legendOffset] : [0, 0],
                  });
                }}
              >
                {!settings.legendTransparent && (
                  <rect
                    x={legendTextAnchor === 'end' ? legendAnchorX - box.w * 0.44 : legendAnchorX - 4}
                    y={legendAnchorY - legendFontPx}
                    width={box.w * 0.44 + 8}
                    height={legendEntries.length * legendLineH + 6}
                    fill="#ffffff"
                    fillOpacity={0.85}
                    rx={2}
                  />
                )}
                {legendEntries.map((entry, eIdx) => (
                  <MathSvgText
                    key={`${entry.text}-${eIdx}`}
                    text={entry.text}
                    x={legendAnchorX}
                    y={legendAnchorY + (eIdx + 0.75) * legendLineH - legendFontPx * 0.5}
                    fontSizePx={legendFontPx}
                    fill={entry.color}
                    textAnchor={legendTextAnchor}
                  />
                ))}
              </g>
            )}
          </g>
        );
      })}

      {/* Общие подписи осей X и Y */}
      <MathSvgText
        text={settings.xlabel}
        x={outerMargin.left + plotAreaWidth / 2}
        y={heightPx - baseFontPx * 0.55}
        fontSizePx={baseFontPx}
        textAnchor="middle"
      />
      <MathSvgText
        text={settings.ylabel}
        x={baseFontPx * 1.15}
        y={outerMargin.top + plotAreaHeight / 2}
        fontSizePx={baseFontPx}
        textAnchor="middle"
        transform={`rotate(-90 ${baseFontPx * 1.15} ${outerMargin.top + plotAreaHeight / 2})`}
      />
    </svg>
  );
};
