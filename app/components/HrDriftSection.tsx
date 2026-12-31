import Link from "next/link";
import { formatDayMonth, formatKm, formatNumber } from "../lib/format";
import { DRIFT_GOOD_PCT, describeDrift } from "../lib/hr-drift";
import { getHrDrifts } from "../lib/hr-drift-cache";
import { cleanRaceActivityName } from "../lib/season-results";
import { getValidStravaAccessToken } from "../lib/strava-auth";
import { isRunActivity, type StravaActivitySummary } from "../lib/strava-client";

type Props = {
  /** Corridas já escolhidas pela página (longões, meias…). */
  activities: StravaActivitySummary[];
  hint: string;
  max?: number;
  /** Falso quando todas têm a mesma distância: sobra espaço para o nome. */
  showDistance?: boolean;
};

/** Lista com a deriva de cada corrida, da mais recente para a mais antiga. */
export default async function HrDriftSection({ activities, hint, max = 12, showDistance = true }: Props) {
  const runs = activities
    .filter((run) => isRunActivity(run) && run.average_heartrate)
    .filter((run) => !run.private && run.visibility !== "only_me")
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1))
    .slice(0, max);
  const token = await getValidStravaAccessToken();
  if (!token || runs.length === 0) return null;

  const drifts = await getHrDrifts(runs.map((run) => run.id), token);
  const rows = runs.flatMap((run) => {
    const drift = drifts.get(run.id);
    return drift?.steady ? [{ run, drift }] : [];
  });
  if (rows.length === 0) return null;

  // Só leva o ano o que é de temporada anterior à da corrida mais recente.
  const latestYear = (rows[0].run.start_date_local ?? rows[0].run.start_date).slice(0, 4);
  const scaleMax = Math.max(10, ...rows.map(({ drift }) => drift.driftPct));

  return (
    <section className="ui-section" style={{ marginTop: 12 }} aria-labelledby="deriva-titulo">
      <div className="ui-section__head">
        <h2 id="deriva-titulo" className="ui-h2">Deriva de FC</h2>
        <span className="ui-muted">{hint}</span>
      </div>
      <div className="ui-card">
        <div className="ui-list">
          {rows.map(({ run, drift }) => {
            const reading = describeDrift(drift.driftPct);
            const dateKey = (run.start_date_local ?? run.start_date).slice(0, 10);
            return (
              <Link key={run.id} href={`/corrida/${run.id}`} prefetch={false} className="ui-row deriva-row">
                <span className="deriva-row__date">{formatDayMonth(dateKey)}{dateKey.slice(0, 4) === latestYear ? "" : ` ${dateKey.slice(2, 4)}`}</span>
                <span className="deriva-row__main">
                  <span className="deriva-row__name">
                    {showDistance ? <><strong>{formatKm(run.distance / 1000)}</strong> · </> : null}
                    {cleanRaceActivityName(run.name)}
                  </span>
                  <span className="deriva-row__track" aria-hidden="true">
                    <span className="deriva-row__bar" style={{ width: `${(Math.max(0, drift.driftPct) / scaleMax) * 100}%`, background: reading.color }} />
                    <span className="deriva-row__limit" style={{ left: `${(DRIFT_GOOD_PCT / scaleMax) * 100}%` }} />
                  </span>
                </span>
                <span className="deriva-row__side">
                  <span className="ui-row__value">{formatNumber(drift.driftPct, 1)}%</span>
                  <span style={{ fontSize: 12, color: reading.color }}>{reading.label.toLowerCase()}</span>
                </span>
              </Link>
            );
          })}
        </div>
        <p className="ui-muted deriva-foot">
          Quanto a relação ritmo/FC caiu da primeira para a segunda metade, já descontada a subida. O risco marca{" "}
          {DRIFT_GOOD_PCT}%, a referência de boa resistência. Calor aumenta a deriva: compare dias parecidos.
        </p>
      </div>
    </section>
  );
}
