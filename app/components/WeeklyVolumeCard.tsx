"use client";

import { useEffect, useRef } from "react";
import type { ChartDataset } from "chart.js";
import { applyChartTheme } from "../lib/chart-theme";
import { formatDateRangeShort, formatDayMonth, formatKm, formatNumber } from "../lib/format";
import type { ProjectedWeek, VolumeWeek } from "../lib/weekly-volume";

type Props = {
  weeks: VolumeWeek[];
  projection: ProjectedWeek[];
  rates: number[];
  deloadEvery: number;
  deloadCut: number;
  shiftedDays: string[];
};

const COLOR_BAR = "rgba(201,205,211,0.38)";
const COLOR_CURRENT = "#f5a623";
const COLOR_AVG = "#6aa8ff";
// Uma cor por taxa, na ordem de `rates`.
const RATE_COLORS = ["#3ddc97", "#ff8a7a", "#c084fc"];

type MixedDataset = ChartDataset<"bar" | "line", (number | null)[]>;

function formatRate(rate: number) {
  return `+${formatNumber(rate * 100)}%`;
}

function shortLabel(dateKey: string) {
  const [, month, day] = dateKey.split("-");
  return `${day}/${month}`;
}

export default function WeeklyVolumeCard({ weeks, projection, rates, deloadEvery, deloadCut, shiftedDays }: Props) {
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstance = useRef<{ destroy: () => void } | null>(null);

  const closedWeeks = weeks.filter((week) => !week.isCurrent);
  const currentWeek = weeks.find((week) => week.isCurrent) ?? null;
  const lastClosed = closedWeeks[closedWeeks.length - 1] ?? null;
  const avgKm = lastClosed?.rollingAvgKm ?? null;
  const vsAvgPct = lastClosed && avgKm ? (lastClosed.km / avgKm - 1) * 100 : null;
  // A projeção começa na semana atual: a primeira linha é o alvo desta semana.
  const currentTarget = projection[0] ?? null;

  useEffect(() => {
    let cancelled = false;

    async function render() {
      if (!chartRef.current || weeks.length === 0) return;
      const { Chart, registerables } = await import("chart.js");
      Chart.register(...registerables);
      applyChartTheme(Chart);
      if (cancelled || !chartRef.current) return;

      chartInstance.current?.destroy();

      // Eixo: semanas fechadas, semana atual e as próximas projetadas.
      const future = projection.slice(1);
      const labels = [...weeks.map((week) => shortLabel(week.startKey)), ...future.map((week) => shortLabel(week.startKey))];
      const pad = (count: number) => Array<null>(count).fill(null);
      const lastClosedIndex = weeks.filter((week) => !week.isCurrent).length - 1;
      const lastClosedKm = lastClosedIndex >= 0 ? weeks[lastClosedIndex].km : null;

      const datasets: MixedDataset[] = [
        {
          type: "bar",
          label: "Volume",
          data: [...weeks.map((week) => week.km), ...pad(future.length)],
          backgroundColor: weeks.map((week) => (week.isCurrent ? COLOR_CURRENT : COLOR_BAR)),
          borderRadius: 6,
          maxBarThickness: 28,
          order: 3,
        },
        {
          type: "line",
          label: "Média 4 semanas",
          data: [...weeks.map((week) => week.rollingAvgKm), ...pad(future.length)],
          borderColor: COLOR_AVG,
          backgroundColor: COLOR_AVG,
          borderWidth: 2,
          pointRadius: 2.5,
          tension: 0.35,
          spanGaps: false,
          order: 1,
        },
        ...rates.map((rate, rateIndex): MixedDataset => {
          const color = RATE_COLORS[rateIndex % RATE_COLORS.length];
          return {
            type: "line",
            label: `Projeção ${formatRate(rate)}`,
            // Começa na última semana fechada para a linha sair do volume real.
            data: [
              ...pad(lastClosedIndex),
              lastClosedKm,
              ...projection.map((week) => week.kmByRate[rateIndex]),
            ],
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2,
            borderDash: [6, 4],
            pointRadius: [
              ...pad(lastClosedIndex).map(() => 0),
              0,
              ...projection.map((week) => (week.isDeload ? 5 : 2.5)),
            ],
            pointStyle: [
              ...pad(lastClosedIndex + 1).map(() => "circle" as const),
              ...projection.map((week) => (week.isDeload ? ("rectRot" as const) : ("circle" as const))),
            ],
            tension: 0.2,
            order: 2,
          };
        }),
      ];

      chartInstance.current = new Chart(chartRef.current, {
        type: "bar",
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              // Esconde o ponto de partida das projeções (é o próprio volume da semana passada).
              filter: (item) =>
                item.raw !== null &&
                item.raw !== undefined &&
                !(String(item.dataset.label).startsWith("Projeção") && item.dataIndex === lastClosedIndex),
              callbacks: {
                label: (ctx) => `${ctx.dataset.label}: ${formatKm(Number(ctx.raw))}`,
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 6 },
            },
            y: {
              beginAtZero: true,
              grid: { color: "rgba(255,255,255,0.06)" },
              ticks: { font: { size: 10 }, maxTicksLimit: 5, callback: (value) => `${value} km` },
            },
          },
        },
      });
    }

    render();
    return () => {
      cancelled = true;
    };
  }, [weeks, projection, rates]);

  useEffect(() => () => chartInstance.current?.destroy(), []);

  const rangeText = (week: ProjectedWeek) =>
    `${formatNumber(Math.min(...week.kmByRate), 1)}–${formatKm(Math.max(...week.kmByRate))}`;

  return (
    <section className="ui-card ui-card--pad ui-stack" aria-label="Volume semanal e progressão">
      <div className="ui-section__head" style={{ padding: 0 }}>
        <h2 className="ui-h2">Volume semanal</h2>
        <span className="ui-muted">média de 4 semanas e projeção</span>
      </div>

      <div className="ui-stat-grid">
        <div className="ui-stat">
          <span className="ui-stat__value">{avgKm !== null ? formatKm(avgKm) : "—"}</span>
          <span className="ui-stat__label">média 4 semanas</span>
        </div>
        <div className="ui-stat">
          <span className="ui-stat__value">{lastClosed ? formatKm(lastClosed.km) : "—"}</span>
          <span className="ui-stat__label">
            semana passada
            {vsAvgPct !== null ? ` · ${vsAvgPct >= 0 ? "+" : ""}${formatNumber(vsAvgPct)}% da média` : ""}
          </span>
        </div>
        <div className="ui-stat">
          <span className="ui-stat__value" style={{ color: COLOR_CURRENT }}>
            {currentWeek ? formatKm(currentWeek.km) : "—"}
          </span>
          <span className="ui-stat__label">
            esta semana{currentTarget ? ` · alvo ${rangeText(currentTarget)}` : ""}
          </span>
        </div>
      </div>

      <div style={{ position: "relative", height: 230 }}>
        <canvas
          ref={chartRef}
          role="img"
          aria-label="Volume por semana, média móvel de 4 semanas e projeção de crescimento"
        />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        <span className="ui-chip"><Dot color={COLOR_BAR} square /> Volume</span>
        <span className="ui-chip"><Dot color={COLOR_CURRENT} square /> Semana atual</span>
        <span className="ui-chip"><Dot color={COLOR_AVG} /> Média 4 sem.</span>
        {rates.map((rate, index) => (
          <span key={rate} className="ui-chip">
            <Dot color={RATE_COLORS[index % RATE_COLORS.length]} /> {formatRate(rate)}/sem.
          </span>
        ))}
      </div>

      <div className="ui-card ui-list" style={{ background: "var(--ui-surface-2)" }}>
        <div className="ui-row" style={{ paddingTop: 10, paddingBottom: 10 }}>
          <span className="ui-muted" style={{ flex: 1 }}>Semana</span>
          {rates.map((rate) => (
            <span key={rate} className="ui-muted" style={{ width: 72, textAlign: "right" }}>{formatRate(rate)}</span>
          ))}
        </div>
        {projection.map((week, index) => (
          <div key={week.startKey} className="ui-row" style={{ paddingTop: 10, paddingBottom: 10 }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="ui-row__title">{formatDateRangeShort(week.startKey, week.endKey)}</span>
              {index === 0 ? <span className="ui-tag-accent"> · atual</span> : null}
              {week.isDeload ? <span className="ui-muted"> · leve</span> : null}
            </span>
            {week.kmByRate.map((km, rateIndex) => (
              <span key={rateIndex} className="ui-num" style={{ width: 72, textAlign: "right", fontSize: 15 }}>
                {formatNumber(km, 1)}
              </span>
            ))}
          </div>
        ))}
      </div>

      <p className="ui-muted" style={{ fontSize: 12 }}>
        Projeção a partir da semana passada{lastClosed ? ` (${formatKm(lastClosed.km)})` : ""}, com uma semana leve a cada{" "}
        {deloadEvery}, {formatNumber(deloadCut * 100)}% abaixo da mais alta.
        {shiftedDays.length
          ? ` Contam na semana anterior: ${shiftedDays.map((key) => formatDayMonth(key)).join(", ")}.`
          : ""}
      </p>
    </section>
  );
}

function Dot({ color, square = false }: { color: string; square?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-block",
        width: 8,
        height: 8,
        marginRight: 4,
        borderRadius: square ? 2 : 999,
        background: color,
        verticalAlign: "middle",
      }}
    />
  );
}
