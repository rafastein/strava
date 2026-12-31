import { formatNumber } from "../lib/format";
import { DRIFT_MIN_DURATION_SEC, describeDrift, type HrDrift } from "../lib/hr-drift";
import { getHrDrifts } from "../lib/hr-drift-cache";

export type DriftMap = Map<number, HrDrift | null>;

/** Uma busca só para a página toda; cada linha espera por ela sem segurar o resto. */
export function loadRaceDrifts(
  races: { activityId: number | null; timeSec: number | null }[],
  accessToken: string | null,
): Promise<DriftMap> {
  const ids = races.flatMap((race) =>
    race.activityId && (race.timeSec ?? 0) >= DRIFT_MIN_DURATION_SEC ? [race.activityId] : [],
  );
  return accessToken && ids.length ? getHrDrifts(ids, accessToken) : Promise.resolve(new Map());
}

/** " · deriva 4,4%" no fim da linha de uma prova. Some se a prova for curta ou irregular. */
export async function RaceDriftInline({ drifts, activityId }: { drifts: Promise<DriftMap>; activityId: number }) {
  const drift = (await drifts).get(activityId);
  if (!drift?.steady) return null;
  return (
    <>
      {" · "}
      <span style={{ whiteSpace: "nowrap" }}>
        deriva <span style={{ color: describeDrift(drift.driftPct).color }}>{formatNumber(drift.driftPct, 1)}%</span>
      </span>
    </>
  );
}

/** Item de <dl> com o valor e a leitura. */
export async function RaceDriftStat({ drifts, activityId }: { drifts: Promise<DriftMap>; activityId: number }) {
  const drift = (await drifts).get(activityId);
  if (!drift?.steady) return null;
  const reading = describeDrift(drift.driftPct);
  return (
    <div>
      <dt>Deriva de FC</dt>
      <dd style={{ color: reading.color }}>{formatNumber(drift.driftPct, 1)}% {reading.label.toLowerCase()}</dd>
    </div>
  );
}
