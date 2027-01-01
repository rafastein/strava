// Calendário do ano: o km de cada dia, com as provas marcadas.
// Usado também no navegador: não importar nada que fale com o Strava.

export type YearActivity = {
  id: number;
  name: string;
  distance: number;
  moving_time: number;
  start_date_local: string;
  workout_type?: number | null;
  private?: boolean;
  visibility?: string;
};

export type YearRun = {
  /** null quando a atividade é privada: conta no total, mas sem nome nem link. */
  id: number | null;
  name: string;
  distanceM: number;
  timeSec: number;
  race: boolean;
};

export type YearDay = {
  dateKey: string;
  day: number;
  km: number;
  /** 0 = sem corrida; 1 a 4 = cada vez mais km. */
  level: number;
  race: boolean;
  runs: YearRun[];
};

export type YearMonth = {
  label: string;
  km: number;
  /** Casas vazias antes do dia 1, com a semana começando na segunda. */
  offset: number;
  days: YearDay[];
};

export type RunYear = {
  year: number;
  km: number;
  runs: number;
  activeDays: number;
  timeSec: number;
  longestStreak: number;
  races: number;
  months: YearMonth[];
};

const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

/** Limites de km entre um tom e o seguinte. */
export const YEAR_LEVELS_KM = [7, 12, 18] as const;

export function kmLevel(km: number) {
  if (km <= 0) return 0;
  return 1 + YEAR_LEVELS_KM.filter((limit) => km >= limit).length;
}

export function buildRunYear<T extends YearActivity>(
  activities: T[],
  year: number,
  isRace: (activity: T) => boolean = () => false,
): RunYear {
  const byDate = new Map<string, YearRun[]>();
  const ordered = [...activities].sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
  for (const activity of ordered) {
    const dateKey = activity.start_date_local.slice(0, 10);
    if (!dateKey.startsWith(`${year}-`) || !(activity.distance > 0)) continue;
    const hidden = activity.private === true || activity.visibility === "only_me";
    const race = !hidden && (activity.workout_type === 1 || isRace(activity));
    byDate.set(dateKey, [
      ...(byDate.get(dateKey) ?? []),
      {
        id: hidden ? null : activity.id,
        name: hidden ? "Corrida privada" : activity.name,
        distanceM: activity.distance,
        timeSec: activity.moving_time,
        race,
      },
    ]);
  }

  const months = MONTHS.map((label, month): YearMonth => {
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const days = Array.from({ length }, (_, index): YearDay => {
      const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
      const runs = byDate.get(dateKey) ?? [];
      const km = runs.reduce((sum, run) => sum + run.distanceM, 0) / 1000;
      return { dateKey, day: index + 1, km, level: kmLevel(km), race: runs.some((run) => run.race), runs };
    });
    return {
      label,
      km: days.reduce((sum, day) => sum + day.km, 0),
      offset: (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7,
      days,
    };
  });

  const days = months.flatMap((month) => month.days);
  const runs = days.flatMap((day) => day.runs);
  let streak = 0;
  let longestStreak = 0;
  for (const day of days) {
    streak = day.runs.length ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
  }

  return {
    year,
    km: days.reduce((sum, day) => sum + day.km, 0),
    runs: runs.length,
    activeDays: days.filter((day) => day.runs.length > 0).length,
    timeSec: runs.reduce((sum, run) => sum + run.timeSec, 0),
    longestStreak,
    races: runs.filter((run) => run.race).length,
    months,
  };
}

/** Ano pedido na URL, se existir no histórico. */
export function parseYear(value: unknown, firstYear: number, currentYear: number): number | null {
  const year = typeof value === "string" && /^\d{4}$/.test(value) ? Number(value) : NaN;
  return year >= firstYear && year <= currentYear ? year : null;
}
