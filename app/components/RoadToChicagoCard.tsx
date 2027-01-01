import Link from "next/link";
import {
  CHICAGO_CYCLE_START_KEY,
  CHICAGO_CYCLE_WEEKS,
  CHICAGO_GOAL,
  CHICAGO_ROAD_START_KEY,
  getChicagoCycleStatus,
  getChicagoRoad,
  type ChicagoCycleStatus,
} from "../lib/chicago";
import { formatDayMonth, formatPace } from "../lib/format";
import { formatCountdown } from "../lib/home-week";

function phaseText(status: ChicagoCycleStatus) {
  if (status.phase === "race-day") return "É hoje. Boa prova!";
  if (status.phase === "base") {
    return `Sorteado em ${formatDayMonth(CHICAGO_ROAD_START_KEY)}. Ciclo específico de ${CHICAGO_CYCLE_WEEKS} semanas a partir de ${formatDayMonth(CHICAGO_CYCLE_START_KEY)}.`;
  }
  return `Semana ${status.cycleWeek} de ${CHICAGO_CYCLE_WEEKS} do ciclo específico.`;
}

/** Banner da meta da temporada, no topo da página inicial. Some depois da prova. */
export default function RoadToChicagoCard({ todayKey }: { todayKey: string }) {
  const status = getChicagoCycleStatus(todayKey);
  const road = getChicagoRoad(todayKey);
  if (!status || !road || status.phase === "done") return null;
  const countdown = formatCountdown(status.daysToRace);

  return (
    <section className="ui-card ui-card--pad ui-stack road" aria-labelledby="road-title">
      <div className="ui-section__head" style={{ padding: 0, alignItems: "center" }}>
        <p className="ui-label-accent">Road to Chicago</p>
        <span className="ui-chip">Meta da temporada</span>
      </div>
      <div>
        <h2 id="road-title" className="hoje-race__title">{CHICAGO_GOAL.raceName}</h2>
        <p className="ui-muted" style={{ fontSize: 14, marginTop: 4 }}>domingo, 10 out 2027 · EUA · 42,2 km</p>
      </div>
      <div className="hoje-race__row">
        <p className="hoje-race__count">
          <span className="hoje-race__count-value">{countdown.value}</span>
          {countdown.unit ? <span className="hoje-race__count-unit">{countdown.unit}</span> : null}
        </p>
        <p className="hoje-race__pr">
          <span className="ui-muted" style={{ fontSize: 12 }}>Meta</span>
          <span className="hoje-race__pr-value">sub-3:30</span>
          <span className="ui-muted" style={{ fontSize: 12 }}>{formatPace(CHICAGO_GOAL.targetPaceSecPerKm)}</span>
        </p>
      </div>
      <div>
        <div className="road-track" role="img" aria-label={`${Math.round(road.progress * 100)}% do caminho até a prova`}>
          {road.segments.map((segment) => (
            <span key={segment.id} className="road-track__segment" style={{ flexGrow: segment.share }} />
          ))}
          <span className="road-track__done" style={{ width: `${road.progress * 100}%` }} />
          <span className="road-track__dot" style={{ left: `clamp(8px, ${road.progress * 100}%, calc(100% - 8px))` }} />
        </div>
        <div className="road-labels" aria-hidden="true">
          {road.segments.map((segment) => (
            <span key={segment.id} data-current={segment.id === status.phase ? "" : undefined} style={{ flexGrow: segment.share }}>
              {segment.id === "taper" ? "10 out" : segment.label}
            </span>
          ))}
        </div>
      </div>
      <p className="ui-muted">{phaseText(status)}</p>
      <Link href="/chicago" className="ui-btn">Ver o caminho até Chicago</Link>
    </section>
  );
}
