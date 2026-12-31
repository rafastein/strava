import { NextResponse, after } from "next/server";
import { syncCorosIfStale } from "../../../lib/coros-sync";
import { buildLoadProjection, type LoadProjection } from "../../../lib/load-projection";
import { getAllStructuredPlannedWorkouts, isStructuredRunningWorkout } from "../../../lib/planned-workout";
import { getRaceCalendarData, getRaceCalendarTodayKey, getUpcomingManagedRaces } from "../../../lib/race-calendar";
import { STRAVA_AGGREGATE_LIMIT, enforceRateLimit } from "../../../lib/rate-limit";
import { getValidStravaAccessToken } from "../../../lib/strava-auth";
import { getTrainingLoadSnapshot, type TrainingLoadSnapshot } from "../../../lib/training-load-snapshot";

/** A projeção é um complemento: sem plano ou com erro, a página de carga continua. */
async function getProjection(snapshot: TrainingLoadSnapshot): Promise<LoadProjection | null> {
  try {
    const [workouts, calendar] = await Promise.all([getAllStructuredPlannedWorkouts(), getRaceCalendarData()]);
    return buildLoadProjection({
      history: snapshot.days,
      plan: workouts.flatMap(({ date, data }) =>
        data && isStructuredRunningWorkout(data)
          ? [{
              date,
              title: data.title.replace(/^\d{2}\/\d{2}\s+\S+\s+-\s+(?:Corrida\s+)?/i, "").replace(/\s+[\d,.]+(?:\s*-\s*[\d,.]+)?\s*km$/i, ""),
              distanceKm: data.distanceKm,
              loadTl: data.loadTl ?? null,
              isKey: data.type === "prova_curta" || data.type === "prova_longa" || /teste|prova/i.test(data.title),
            }]
          : [],
      ),
      races: getUpcomingManagedRaces(calendar.races, getRaceCalendarTodayKey()).map(({ name, dateKey }) => ({ name, dateKey })),
      kmByDate: snapshot.kmByDate,
    });
  } catch (error) {
    console.error("Erro ao projetar a carga:", error);
    return null;
  }
}

export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, STRAVA_AGGREGATE_LIMIT);
  if (limited) return limited;

  const token = await getValidStravaAccessToken();
  if (!token) {
    return NextResponse.json({ error: "Token inválido" }, { status: 401 });
  }

  try {
    // Plano em dia para a próxima visita, sem atrasar esta.
    after(() => syncCorosIfStale(getRaceCalendarTodayKey()));
    const snapshot = await getTrainingLoadSnapshot(token);
    return NextResponse.json({ ...snapshot, projection: await getProjection(snapshot) });
  } catch (err) {
    console.error("Erro ao calcular training load:", err);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
