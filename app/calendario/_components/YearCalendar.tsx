"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDuration, formatKm, formatLongDate, formatNumber, formatPaceFromDistance } from "../../lib/format";
import { YEAR_LEVELS_KM, type YearMonth } from "../../lib/run-year";

const WEEKDAYS = ["S", "T", "Q", "Q", "S", "S", "D"];
const [LOW, MID, HIGH] = YEAR_LEVELS_KM;
const LEGEND = [`até ${LOW}`, `${LOW}–${MID}`, `${MID}–${HIGH}`, `${HIGH}+ km`];

export default function YearCalendar({ months, todayKey }: { months: YearMonth[]; todayKey: string }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const runDays = months.flatMap((month) => month.days).filter((day) => day.runs.length > 0);
  const index = runDays.findIndex((day) => day.dateKey === selectedKey);
  const selected = index >= 0 ? runDays[index] : null;

  return (
    <>
      <div className="ano-legend" aria-hidden="true">
        {LEGEND.map((label, i) => (
          <span key={label}><i className="ano-day" data-level={i + 1} />{label}</span>
        ))}
        <span><i className="ano-day" data-race="" />prova</span>
      </div>

      <div className="ano-months">
        {months.map((month) => (
          <section key={month.label} className="ui-card ano-month" aria-label={month.label}>
            <h2 className="ano-month__head">
              <span>{month.label}</span>
              <span className="ui-muted">{month.km > 0 ? formatKm(month.km, 0) : ""}</span>
            </h2>
            <div className="ano-grid">
              {WEEKDAYS.map((weekday, i) => <span key={i} className="ano-weekday" aria-hidden="true">{weekday}</span>)}
              {month.days.map((day, i) => {
                const style = i === 0 ? { gridColumnStart: month.offset + 1 } : undefined;
                const today = day.dateKey === todayKey ? "" : undefined;
                if (!day.runs.length) {
                  return (
                    <span key={day.dateKey} className="ano-day" data-today={today} data-future={day.dateKey > todayKey ? "" : undefined} style={style} aria-hidden="true">
                      {day.day}
                    </span>
                  );
                }
                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    className="ano-day"
                    data-level={day.level}
                    data-race={day.race ? "" : undefined}
                    data-today={today}
                    aria-pressed={day.dateKey === selectedKey}
                    aria-label={`${formatLongDate(day.dateKey)}, ${formatKm(day.km)}${day.race ? ", prova" : ""}`}
                    onClick={() => setSelectedKey(day.dateKey === selectedKey ? null : day.dateKey)}
                    style={style}
                  >
                    {day.day}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {selected ? <div className="ano-detail-space" /> : null}
      {selected ? (
        <section className="ano-detail" aria-label="Dia escolhido" aria-live="polite">
          <div className="ano-detail__head">
            <button type="button" className="ano-nav__btn" aria-label="Corrida anterior" disabled={index === 0} onClick={() => setSelectedKey(runDays[index - 1].dateKey)}>‹</button>
            <span className="ano-detail__date">{formatLongDate(selected.dateKey)}</span>
            <button type="button" className="ano-nav__btn" aria-label="Próxima corrida" disabled={index === runDays.length - 1} onClick={() => setSelectedKey(runDays[index + 1].dateKey)}>›</button>
            <button type="button" className="ano-nav__btn" aria-label="Fechar" onClick={() => setSelectedKey(null)}>×</button>
          </div>
          {selected.runs.map((run, i) => {
            const content = (
              <>
                <span className="ano-run__name">{run.name}</span>
                <span className="ui-muted">
                  {formatNumber(run.distanceM / 1000, 2)} km · {formatDuration(run.timeSec)} · {formatPaceFromDistance(run.distanceM, run.timeSec)}
                </span>
              </>
            );
            return run.id === null ? (
              <div key={i} className="ano-run">{content}</div>
            ) : (
              <Link key={i} className="ano-run" href={`/corrida/${run.id}`}>{content}<span className="ano-run__go" aria-hidden="true">›</span></Link>
            );
          })}
        </section>
      ) : null}
    </>
  );
}
