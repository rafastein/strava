"use client";

import { useEffect, useRef } from "react";
import { formatDayMonth, formatNumber } from "../../lib/format";
import { applyChartTheme } from "../../lib/chart-theme";
import type { LoadProjection } from "../../lib/load-projection";
import { STATUS_META, classifyStatus, describeTsb, type DayLoad } from "../../lib/training-load";

const PAST_DAYS = 14;

type Colors = { ctl: string; atl: string; tsb: string };

function signed(value: number) {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${formatNumber(Math.abs(rounded), 0)}`;
}

function shortDate(dateKey: string) {
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

/** Forma, fadiga e frescor daqui para a frente, com os treinos que já estão no COROS. */
export default function ProjectionCard({ history, projection, colors }: { history: DayLoad[]; projection: LoadProjection; colors: Colors }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const today = history[history.length - 1];
  const last = projection.days[projection.days.length - 1];
  const gain = last.ctl - today.ctl;

  useEffect(() => {
    let chart: { destroy: () => void } | null = null;
    let cancelled = false;
    const firstProjected = projection.days[0].date;
    const past = history.filter((day) => day.date < firstProjected).slice(-PAST_DAYS);
    const series = [...past, ...projection.days];
    const todayIndex = past.length - 1;
    const tick = { color: "#9ba1a9", font: { size: 12 } };
    // Cheio até hoje, tracejado no que ainda é plano.
    const segment = { borderDash: (ctx: { p1DataIndex: number }) => (ctx.p1DataIndex > todayIndex ? [5, 4] : undefined) };

    import("chart.js/auto").then(({ default: Chart }) => {
      if (cancelled || !canvasRef.current) return;
      applyChartTheme(Chart);
      chart = new Chart(canvasRef.current, {
        type: "line",
        data: {
          labels: series.map((day) => shortDate(day.date)),
          datasets: [
            { label: "Forma", data: series.map((day) => day.ctl), borderColor: colors.ctl, borderWidth: 2.5, pointRadius: 0, tension: 0.3, segment },
            { label: "Fadiga", data: series.map((day) => day.atl), borderColor: colors.atl, borderWidth: 2, pointRadius: 0, tension: 0.3, segment },
            { label: "Frescor", data: series.map((day) => day.tsb), borderColor: colors.tsb, borderWidth: 1.5, pointRadius: 0, tension: 0.3, segment },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => `${items[0].label}${items[0].dataIndex > todayIndex ? " · previsto" : ""}`,
                label: (ctx) => ` ${ctx.dataset.label}: ${formatNumber(Number(ctx.raw), 0)}`,
              },
            },
          },
          scales: {
            x: { ticks: { ...tick, maxTicksLimit: 6, maxRotation: 0 }, grid: { display: false } },
            y: { ticks: { ...tick, maxTicksLimit: 6 }, grid: { color: (ctx) => (ctx.tick.value === 0 ? "#4a505a" : "#262a2f") } },
          },
        },
        plugins: [{
          id: "hoje",
          afterDatasetsDraw({ ctx, chartArea, scales }) {
            if (todayIndex < 0) return;
            const x = scales.x.getPixelForValue(todayIndex);
            ctx.save();
            ctx.strokeStyle = "#6b727c";
            ctx.beginPath();
            ctx.moveTo(x, chartArea.top);
            ctx.lineTo(x, chartArea.bottom);
            ctx.stroke();
            ctx.fillStyle = "#9ba1a9";
            ctx.font = "12px sans-serif";
            ctx.fillText("hoje", x + 5, chartArea.top + 10);
            ctx.restore();
          },
        }],
      });
    });

    return () => {
      cancelled = true;
      chart?.destroy();
    };
  }, [history, projection, colors]);

  return (
    <section className="ui-card ui-card--pad ui-stack" aria-labelledby="projecao-titulo">
      <div>
        <h2 id="projecao-titulo" className="ui-h2">Projeção</h2>
        <p className="ui-muted">Se você cumprir o plano do COROS até {formatDayMonth(projection.endKey)}</p>
      </div>

      <p style={{ fontSize: 15, color: "var(--ui-text-2)", textWrap: "pretty" }}>
        Forma de <strong style={{ color: colors.ctl }}>{formatNumber(today.ctl, 0)}</strong> para{" "}
        <strong style={{ color: colors.ctl }}>{formatNumber(last.ctl, 0)}</strong> ({signed(gain)}).
        {projection.adherencePct !== null && projection.ctlAtAdherence !== null
          ? ` Nas últimas 4 semanas você fez ${projection.adherencePct}% dos km planejados; repetindo isso, chegaria a ${formatNumber(projection.ctlAtAdherence, 0)}.`
          : ""}
      </p>

      <div className="carga-chart">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Forma, fadiga e frescor previstos até ${formatDayMonth(projection.endKey)}. Os valores por semana estão na tabela abaixo.`}
        />
      </div>
      <div className="carga-legend">
        {[["Forma", colors.ctl], ["Fadiga", colors.atl], ["Frescor", colors.tsb]].map(([label, color]) => (
          <span key={label} className="carga-legend__item">
            <span className="carga-legend__line" style={{ background: color }} />
            {label}
          </span>
        ))}
        <span className="carga-legend__item">tracejado = previsto</span>
      </div>

      {projection.keyDays.length ? (
        <div className="projecao-keys">
          {projection.keyDays.map((day) => (
            <div key={day.date} className="projecao-key">
              <span style={{ minWidth: 0 }}>
                <span className="ui-row__title">{day.name}</span>
                <span className="ui-muted" style={{ display: "block" }}>{formatDayMonth(day.date)} · {describeTsb(day.tsb).label.toLowerCase()}</span>
              </span>
              <span className="ui-num" style={{ fontSize: 20 }}>{signed(day.tsb)}</span>
            </div>
          ))}
          <p className="ui-muted" style={{ fontSize: 12 }}>Frescor previsto na manhã do dia. Para prova, a faixa típica é de +5 a +25.</p>
        </div>
      ) : null}

      <table className="projecao-table">
        <thead>
          <tr><th scope="col">Semana</th><th scope="col">Carga</th><th scope="col">Forma</th><th scope="col">Frescor mín.</th><th scope="col">Aguda/crôn.</th></tr>
        </thead>
        <tbody>
          {projection.weeks.map((week) => {
            const status = classifyStatus(week.maxRatio);
            const alert = status === "caution" || status === "spike";
            return (
              <tr key={week.startKey}>
                <th scope="row">{shortDate(week.startKey)}–{shortDate(week.endKey)}</th>
                <td>{formatNumber(week.load, 0)}</td>
                <td>{formatNumber(week.ctl, 0)}</td>
                <td>{signed(week.minTsb)}</td>
                <td style={alert ? { color: STATUS_META[status].color } : undefined}>{formatNumber(week.maxRatio, 2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {projection.raceBeyondPlan ? (
        <p className="ui-muted">
          {projection.raceBeyondPlan.name} ({formatDayMonth(projection.raceBeyondPlan.dateKey)}) fica depois do último treino publicado. O frescor da prova
          aparece aqui quando os treinos até lá entrarem no COROS.
        </p>
      ) : null}

      <details className="ui-details projecao-how">
        <summary>Como é calculado</summary>
        <p className="ui-muted">
          Cada treino do COROS vem com uma carga prevista, em outra escala. Multiplico por {formatNumber(projection.scale, 2)}
          {projection.calibrationDays > 0
            ? `, a relação entre o previsto e o que o site mediu em ${projection.calibrationDays} dias seus com a distância cumprida.`
            : ", um valor padrão enquanto não há dias suficientes para calibrar com os seus treinos."}
          {projection.estimatedWorkouts > 0
            ? ` ${projection.estimatedWorkouts === 1 ? "Um treino veio" : `${projection.estimatedWorkouts} treinos vieram`} sem carga: estimei pela distância, sem contar o aquecimento.`
            : ""}{" "}
          Calor, sono e ritmo real mudam o resultado.
        </p>
      </details>
    </section>
  );
}
