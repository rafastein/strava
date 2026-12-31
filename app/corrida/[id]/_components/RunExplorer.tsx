"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatDuration, formatKm, formatPace } from "../../../lib/format";
import { ROUTE_HEIGHT, ROUTE_WIDTH, paceBuckets, shiftRoute, type RunPoint } from "../../../lib/run-detail";

// Do mais lento ao mais rápido: uma cor só, clareando.
const PACE_COLORS = ["#6e4a12", "#99661a", "#c98620", "#f5a623", "#ffdd9a"];

// Distância do traçado e dos números de km até o eixo da rua, no lado direito de quem corre.
const LINE_SHIFT = 3.5;
const MARK_SHIFT = 17;

const W = 400;
const PLOT_H = 92;

type Scale = { min: number; max: number };

function scaleOf(values: (number | null)[], cut = 0): Scale | null {
  const sorted = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (sorted.length < 2) return null;
  // `cut` descarta os extremos (arrancada, parada no semáforo) para eles não achatarem a linha.
  const min = sorted[Math.floor((sorted.length - 1) * cut)];
  const max = sorted[Math.ceil((sorted.length - 1) * (1 - cut))];
  const pad = Math.max((max - min) * 0.12, 2);
  return { min: min - pad, max: max + pad };
}

function yOf(value: number, { min, max }: Scale, inverted: boolean) {
  const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return (inverted ? ratio : 1 - ratio) * PLOT_H;
}

function linePath(values: (number | null)[], scale: Scale, inverted: boolean) {
  let path = "";
  let open = false;
  values.forEach((value, index) => {
    if (value === null) {
      open = false;
      return;
    }
    const x = (index / (values.length - 1)) * W;
    path += `${open ? "L" : "M"}${x.toFixed(1)} ${yOf(value, scale, inverted).toFixed(1)}`;
    open = true;
  });
  return path;
}

/** Traçado, pace e FC ligados: arrastar o dedo num gráfico mostra o mesmo ponto nos três. */
export default function RunExplorer({ points }: { points: RunPoint[] }) {
  const [active, setActive] = useState<number | null>(null);

  const { segments, route, kmMarks, paceScale, hrScale, pacePath, hrPath, hasRoute } = useMemo(() => {
    const buckets = paceBuckets(points);
    const routeOk = points.every((point) => point.x !== null && point.y !== null);
    const line = routeOk ? shiftRoute(points, LINE_SHIFT) : [];
    const markSpots = routeOk ? shiftRoute(points, MARK_SHIFT) : [];
    const lines: { color: string; d: string }[] = [];
    if (routeOk) {
      for (let i = 1; i < points.length; i += 1) {
        const color = PACE_COLORS[buckets[i]];
        const last = lines[lines.length - 1];
        const to = `L${line[i].x} ${line[i].y}`;
        if (last && last.color === color) last.d += to;
        else lines.push({ color, d: `M${line[i - 1].x} ${line[i - 1].y}${to}` });
      }
    }

    const totalKm = points[points.length - 1].km;
    const step = totalKm > 25 ? 5 : totalKm > 12 ? 2 : 1;
    const marks: { km: number; spot: { x: number; y: number } | undefined }[] = [];
    for (let km = step; km < totalKm - step * 0.15; km += step) {
      marks.push({ km, spot: markSpots[points.findIndex((item) => item.km >= km)] });
    }

    const paces = points.map((point) => point.paceSec);
    const hrs = points.map((point) => point.hr);
    const pScale = scaleOf(paces, 0.02);
    const hScale = scaleOf(hrs);
    return {
      segments: lines,
      route: line,
      kmMarks: marks,
      paceScale: pScale,
      hrScale: hScale,
      pacePath: pScale ? linePath(paces, pScale, true) : "",
      hrPath: hScale ? linePath(hrs, hScale, false) : "",
      hasRoute: routeOk,
    };
  }, [points]);

  const last = points.length - 1;
  const totalKm = points[last].km;
  const current = active === null ? null : points[active];

  function handlePointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setActive(Math.round(Math.min(1, Math.max(0, ratio)) * last));
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -3, ArrowRight: 3 };
    if (event.key === "Escape") setActive(null);
    if (!(event.key in moves)) return;
    event.preventDefault();
    setActive((value) => Math.min(last, Math.max(0, (value ?? 0) + moves[event.key])));
  }

  const charts = [
    { id: "pace", label: "Pace", color: "var(--ui-accent)", scale: paceScale, path: pacePath, inverted: true, value: current?.paceSec ?? null, format: (v: number) => formatPace(v) },
    { id: "hr", label: "FC", color: "#ff8a7a", scale: hrScale, path: hrPath, inverted: false, value: current?.hr ?? null, format: (v: number) => `${Math.round(v)} bpm` },
  ].filter((chart) => chart.scale !== null);

  return (
    <section className="ui-card corrida-explorer" aria-labelledby="corrida-percurso">
      <div className="corrida-explorer__head">
        <h2 id="corrida-percurso" className="ui-h2">{hasRoute ? "Percurso" : "Ritmo"}</h2>
        <span className="ui-muted">
          {current ? `${formatKm(current.km, 2)} · ${formatDuration(current.timeSec)}` : "deslize no gráfico"}
        </span>
      </div>

      {hasRoute ? (
        <>
          <svg className="corrida-route" viewBox={`0 0 ${ROUTE_WIDTH} ${ROUTE_HEIGHT}`} role="img" aria-label="Traçado da corrida, colorido pelo pace">
            <g fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
              {segments.map((segment, index) => (
                <path key={index} d={segment.d} stroke={segment.color} />
              ))}
            </g>
            {kmMarks.map(({ km, spot }) => spot ? (
              <g key={km} transform={`translate(${spot.x} ${spot.y})`}>
                <circle r="8" fill="var(--ui-surface)" stroke="var(--ui-border-strong)" />
                <text y="3.2" textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--ui-text-2)">{km}</text>
              </g>
            ) : null)}
            <circle cx={route[0].x} cy={route[0].y} r="5.5" fill="var(--ui-good)" stroke="var(--ui-surface)" strokeWidth="2" />
            <rect x={route[last].x - 5} y={route[last].y - 5} width="10" height="10" rx="2" fill="var(--ui-text)" stroke="var(--ui-surface)" strokeWidth="2" />
            {active !== null ? (
              <circle cx={route[active].x} cy={route[active].y} r="8" fill="var(--ui-text)" stroke="var(--ui-bg)" strokeWidth="3" />
            ) : null}
          </svg>
          <div className="corrida-legend">
            <span><i className="corrida-legend__start" aria-hidden="true" />largada</span>
            <span><i className="corrida-legend__end" aria-hidden="true" />chegada</span>
            <span className="corrida-legend__scale">
              lento
              {PACE_COLORS.map((color) => <i key={color} style={{ background: color }} aria-hidden="true" />)}
              rápido
            </span>
          </div>
        </>
      ) : null}

      <div
        className="corrida-charts"
        role="slider"
        tabIndex={0}
        aria-label="Ponto da corrida"
        aria-valuemin={0}
        aria-valuemax={totalKm}
        aria-valuenow={current?.km ?? 0}
        aria-valuetext={
          current
            ? `${formatKm(current.km, 2)}, pace ${formatPace(current.paceSec)}${current.hr ? `, FC ${Math.round(current.hr)}` : ""}`
            : "nenhum ponto escolhido"
        }
        onPointerDown={handlePointer}
        onPointerMove={handlePointer}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setActive(null); }}
        onKeyDown={handleKey}
      >
        {charts.map(({ id, label, color, scale, path, inverted, value, format }) => (
          <div key={id} className="corrida-chart">
            <div className="corrida-chart__head">
              <span className="ui-muted">{label}</span>
              <span className="ui-num" style={{ color }}>{value !== null ? format(value) : ""}</span>
            </div>
            <svg viewBox={`0 0 ${W} ${PLOT_H}`} preserveAspectRatio="none" aria-hidden="true">
              {kmMarks.map(({ km }) => (
                <line key={km} x1={(km / totalKm) * W} x2={(km / totalKm) * W} y1="0" y2={PLOT_H} stroke="var(--ui-border)" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {active !== null ? (
                <line x1={(active / last) * W} x2={(active / last) * W} y1="0" y2={PLOT_H} stroke="var(--ui-text)" vectorEffect="non-scaling-stroke" />
              ) : null}
            </svg>
            {active !== null && value !== null && scale ? (
              <span
                className="corrida-chart__dot"
                style={{ left: `${(active / last) * 100}%`, bottom: PLOT_H - yOf(value, scale, inverted), background: color }}
                aria-hidden="true"
              />
            ) : null}
          </div>
        ))}
        <div className="corrida-axis ui-muted" aria-hidden="true">
          {kmMarks.map(({ km }) => <span key={km} style={{ left: `${(km / totalKm) * 100}%` }}>{km}</span>)}
          <span className="corrida-axis__unit">km</span>
        </div>
      </div>
    </section>
  );
}
