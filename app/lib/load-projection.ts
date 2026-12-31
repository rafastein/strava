import { addDaysToDateKey, classifyStatus, stepLoad, type DayLoad } from "./training-load";

// Carga projetada: continua a série de CTL/ATL/TSB com os treinos que já estão no plano.
// Lógica pura, sem Strava, COROS nem Redis.
//
// A carga prevista do COROS (TL) usa outra escala. Aqui ela vira pontos de TSS por um fator
// do próprio atleta: carga medida ÷ carga prevista nos dias em que ele cumpriu a distância.

export type PlannedLoadDay = {
  date: string;
  title: string;
  distanceKm: number | null;
  /** Carga prevista pelo COROS (TL). */
  loadTl: number | null;
  /** Prova ou teste: dia em que o frescor importa. */
  isKey: boolean;
};

export type ProjectionRace = { name: string; dateKey: string };

export type ProjectedWeek = {
  startKey: string;
  endKey: string;
  load: number;
  ctl: number;
  /** Menor frescor da semana. */
  minTsb: number;
  /** Maior relação aguda/crônica da semana. */
  maxRatio: number;
};

export type LoadProjection = {
  days: DayLoad[];
  endKey: string;
  weeks: ProjectedWeek[];
  /** Provas e testes dentro do plano, com o frescor previsto na manhã do dia. */
  keyDays: { date: string; name: string; tsb: number; ctl: number }[];
  /** Próxima prova além do último treino publicado. */
  raceBeyondPlan: ProjectionRace | null;
  scale: number;
  /** Dias usados para calibrar; 0 = fator padrão. */
  calibrationDays: number;
  /** Treinos sem carga do COROS, estimados pela distância. */
  estimatedWorkouts: number;
  /** Km feitos ÷ planejados nas últimas 4 semanas, em %. */
  adherencePct: number | null;
  /** Forma no fim do plano repetindo essa aderência. */
  ctlAtAdherence: number | null;
};

const DEFAULT_SCALE = 0.63;
const MIN_CALIBRATION_DAYS = 6;
const ADHERENCE_DAYS = 28;

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Fator TL → TSS pelos dias em que a distância feita ficou perto da planejada. */
export function calibrateLoadScale(plan: PlannedLoadDay[], history: DayLoad[], kmByDate: Record<string, number>) {
  const loadByDate = new Map(history.map((day) => [day.date, day.load]));
  const pairs = plan.flatMap(({ date, distanceKm, loadTl }) => {
    const done = loadByDate.get(date) ?? 0;
    const km = kmByDate[date] ?? 0;
    if (!loadTl || !distanceKm || done <= 0) return [];
    const ratio = km / distanceKm;
    return ratio >= 0.85 && ratio <= 1.15 ? [{ done, loadTl }] : [];
  });
  if (pairs.length < MIN_CALIBRATION_DAYS) return { scale: DEFAULT_SCALE, days: 0 };
  const scale = sum(pairs.map((pair) => pair.done)) / sum(pairs.map((pair) => pair.loadTl));
  return { scale: Math.min(1.2, Math.max(0.35, scale)), days: pairs.length };
}

function getAdherence(plan: PlannedLoadDay[], kmByDate: Record<string, number>, todayKey: string) {
  const fromKey = addDaysToDateKey(todayKey, -ADHERENCE_DAYS);
  const planned = sum(plan.filter((day) => day.date >= fromKey && day.date < todayKey).map((day) => day.distanceKm ?? 0));
  if (planned <= 0) return null;
  const done = sum(Object.entries(kmByDate).filter(([date]) => date >= fromKey && date < todayKey).map(([, km]) => km));
  return done / planned;
}

function simulate(start: { ctl: number; atl: number }, startKey: string, endKey: string, loads: Map<string, number>): DayLoad[] {
  const days: DayLoad[] = [];
  let { ctl, atl } = start;
  for (let date = startKey; date <= endKey; date = addDaysToDateKey(date, 1)) {
    const load = loads.get(date) ?? 0;
    const tsb = ctl - atl;
    ({ ctl, atl } = stepLoad({ ctl, atl }, load));
    const ratio = ctl > 0 ? atl / ctl : 0;
    days.push({
      date,
      load: round1(load),
      ctl: round1(ctl),
      atl: round1(atl),
      tsb: round1(tsb),
      ratio: Math.round(ratio * 100) / 100,
      status: classifyStatus(ratio),
    });
  }
  return days;
}

function groupWeeks(days: DayLoad[]): ProjectedWeek[] {
  const weeks = new Map<string, DayLoad[]>();
  for (const day of days) {
    const weekday = (new Date(`${day.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    const monday = addDaysToDateKey(day.date, -weekday);
    weeks.set(monday, [...(weeks.get(monday) ?? []), day]);
  }
  return [...weeks.values()].map((week) => ({
    startKey: week[0].date,
    endKey: week[week.length - 1].date,
    load: Math.round(sum(week.map((day) => day.load))),
    ctl: week[week.length - 1].ctl,
    minTsb: Math.min(...week.map((day) => day.tsb)),
    maxRatio: Math.max(...week.map((day) => day.ratio)),
  }));
}

export function buildLoadProjection({
  history,
  plan,
  races,
  kmByDate,
}: {
  /** Série até hoje; o último dia é hoje. */
  history: DayLoad[];
  plan: PlannedLoadDay[];
  races: ProjectionRace[];
  kmByDate: Record<string, number>;
}): LoadProjection | null {
  const today = history[history.length - 1];
  const yesterday = history[history.length - 2];
  if (!today || !yesterday) return null;

  // Treino de hoje ainda não feito entra na conta; já feito, vale o que foi medido.
  const todayPending = today.load <= 0 && plan.some((day) => day.date === today.date);
  const startKey = todayPending ? today.date : addDaysToDateKey(today.date, 1);
  const upcoming = plan.filter((day) => day.date >= startKey && ((day.loadTl ?? 0) > 0 || (day.distanceKm ?? 0) > 0));
  if (upcoming.length === 0) return null;

  // Depois do último treino publicado não há plano: parar ali, e não supor descanso.
  const endKey = upcoming.reduce((max, day) => (day.date > max ? day.date : max), startKey);
  const { scale, days: calibrationDays } = calibrateLoadScale(plan, history, kmByDate);

  const totalKm = sum(history.map((day) => kmByDate[day.date] ?? 0));
  const loadPerKm = totalKm > 0 ? sum(history.map((day) => day.load)) / totalKm : 0;
  let estimatedWorkouts = 0;
  const loads = new Map<string, number>();
  for (const day of upcoming) {
    let load = (day.loadTl ?? 0) * scale;
    if (load <= 0) {
      load = (day.distanceKm ?? 0) * loadPerKm;
      estimatedWorkouts += 1;
    }
    loads.set(day.date, (loads.get(day.date) ?? 0) + load);
  }

  const start = todayPending ? yesterday : today;
  const days = simulate(start, startKey, endKey, loads);
  const byDate = new Map(days.map((day) => [day.date, day]));

  const keyNames = new Map<string, string>();
  for (const day of upcoming) if (day.isKey) keyNames.set(day.date, day.title);
  for (const race of races) if (byDate.has(race.dateKey)) keyNames.set(race.dateKey, race.name);

  const adherence = getAdherence(plan, kmByDate, today.date);
  const reduced = adherence !== null && adherence < 0.95
    ? simulate(start, startKey, endKey, new Map([...loads].map(([date, load]) => [date, load * adherence])))
    : null;

  return {
    days,
    endKey,
    weeks: groupWeeks(days),
    keyDays: [...keyNames].sort(([a], [b]) => a.localeCompare(b)).flatMap(([date, name]) => {
      const day = byDate.get(date);
      return day ? [{ date, name, tsb: day.tsb, ctl: day.ctl }] : [];
    }),
    raceBeyondPlan: races.filter((race) => race.dateKey > endKey).sort((a, b) => a.dateKey.localeCompare(b.dateKey))[0] ?? null,
    scale: Math.round(scale * 100) / 100,
    calibrationDays,
    estimatedWorkouts,
    adherencePct: adherence === null ? null : Math.round(adherence * 100),
    ctlAtAdherence: reduced ? reduced[reduced.length - 1].ctl : null,
  };
}
