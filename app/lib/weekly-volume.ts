import { isRunActivity } from "./strava-activity";

// Volume semanal (segunda a domingo), média móvel das últimas 4 semanas fechadas
// e projeção de crescimento com semana leve. Tudo com chaves AAAA-MM-DD no horário
// local da atividade, como em home-week.ts.

export const WEEKLY_VOLUME_CONFIG = {
  /** Semanas fechadas mostradas no gráfico. */
  historyWeeks: 6,
  /** Semanas da média móvel. */
  averageWeeks: 4,
  /** Semanas projetadas, a contar da semana atual. */
  projectionWeeks: 6,
  /** Taxas de crescimento por semana (cada uma vira uma linha). */
  rates: [0.07, 0.1],
  /** A cada quantas semanas projetadas entra uma semana leve (4 = 3 subindo, 1 leve). */
  deloadEvery: 4,
  /** Corte da semana leve sobre a semana mais alta até ali. */
  deloadCut: 0.2,
  /**
   * Dias cujas corridas contam na semana anterior (ex.: o longão de domingo
   * que foi feito na segunda). Acrescente a data do treino aqui quando acontecer.
   */
  shiftToPreviousWeek: ["2026-12-07"],
};

/** Dias de busca para cobrir o histórico e a média da primeira semana mostrada. */
export const WEEKLY_VOLUME_LOOKBACK_DAYS =
  (WEEKLY_VOLUME_CONFIG.historyWeeks + WEEKLY_VOLUME_CONFIG.averageWeeks) * 7 + 7;

type VolumeActivity = {
  type?: string | null;
  sport_type?: string | null;
  distance: number;
  start_date_local?: string | null;
};

export type VolumeWeek = {
  /** Segunda-feira da semana. */
  startKey: string;
  /** Domingo da semana. */
  endKey: string;
  km: number;
  runs: number;
  isCurrent: boolean;
  /** Média das 4 semanas fechadas terminando nesta; null se faltar histórico ou se a semana está em andamento. */
  rollingAvgKm: number | null;
};

export type ProjectedWeek = {
  startKey: string;
  endKey: string;
  isDeload: boolean;
  /** Um valor por taxa, na mesma ordem de `rates`. */
  kmByRate: number[];
};

const DAY_MS = 86_400_000;

function keyToUtc(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function utcToKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number): string {
  const time = keyToUtc(dateKey);
  return time === null ? dateKey : utcToKey(time + days * DAY_MS);
}

/** Segunda-feira da semana que contém o dia. */
export function getMondayKey(dateKey: string): string {
  const time = keyToUtc(dateKey);
  if (time === null) return dateKey;
  const weekdayFromMonday = (new Date(time).getUTCDay() + 6) % 7;
  return utcToKey(time - weekdayFromMonday * DAY_MS);
}

/** Semana em que a corrida conta, já com os dias movidos para a semana anterior. */
export function getVolumeWeekKey(dateKey: string, shiftToPreviousWeek: readonly string[] = []): string {
  const monday = getMondayKey(dateKey);
  return shiftToPreviousWeek.includes(dateKey) ? addDays(monday, -7) : monday;
}

export function buildWeeklyVolume(
  activities: VolumeActivity[],
  todayKey: string,
  options: { historyWeeks?: number; averageWeeks?: number; shiftToPreviousWeek?: readonly string[] } = {},
): VolumeWeek[] {
  const historyWeeks = options.historyWeeks ?? WEEKLY_VOLUME_CONFIG.historyWeeks;
  const averageWeeks = options.averageWeeks ?? WEEKLY_VOLUME_CONFIG.averageWeeks;
  const shift = options.shiftToPreviousWeek ?? WEEKLY_VOLUME_CONFIG.shiftToPreviousWeek;

  const totals = new Map<string, { km: number; runs: number }>();
  for (const activity of activities) {
    if (!isRunActivity(activity)) continue;
    const dateKey = activity.start_date_local?.slice(0, 10);
    if (!dateKey || dateKey > todayKey) continue;
    const weekKey = getVolumeWeekKey(dateKey, shift);
    const current = totals.get(weekKey) ?? { km: 0, runs: 0 };
    current.km += activity.distance / 1000;
    current.runs += 1;
    totals.set(weekKey, current);
  }

  const currentMonday = getMondayKey(todayKey);
  // Semanas fechadas extras só para a média das primeiras mostradas.
  const totalClosed = historyWeeks + averageWeeks - 1;
  const closed = Array.from({ length: totalClosed }, (_, index) => {
    const startKey = addDays(currentMonday, -7 * (totalClosed - index));
    return { startKey, km: totals.get(startKey)?.km ?? 0, runs: totals.get(startKey)?.runs ?? 0 };
  });

  const weeks: VolumeWeek[] = closed.slice(averageWeeks - 1).map((week, index) => {
    const window = closed.slice(index, index + averageWeeks);
    return {
      startKey: week.startKey,
      endKey: addDays(week.startKey, 6),
      km: week.km,
      runs: week.runs,
      isCurrent: false,
      rollingAvgKm: window.reduce((sum, item) => sum + item.km, 0) / averageWeeks,
    };
  });

  weeks.push({
    startKey: currentMonday,
    endKey: addDays(currentMonday, 6),
    km: totals.get(currentMonday)?.km ?? 0,
    runs: totals.get(currentMonday)?.runs ?? 0,
    isCurrent: true,
    rollingAvgKm: null,
  });

  return weeks;
}

/**
 * Projeta a partir da última semana fechada. Cada semana sobe `rate` sobre a mais alta
 * até ali; a cada `deloadEvery` semanas entra uma leve (`deloadCut` abaixo dessa mais alta),
 * e a seguinte volta a subir a partir da mais alta, não da leve.
 */
export function projectVolume(
  baseKm: number,
  rate: number,
  weeks: number,
  deloadEvery: number = WEEKLY_VOLUME_CONFIG.deloadEvery,
  deloadCut: number = WEEKLY_VOLUME_CONFIG.deloadCut,
): number[] {
  const result: number[] = [];
  let peak = baseKm;
  for (let index = 1; index <= weeks; index += 1) {
    if (deloadEvery > 0 && index % deloadEvery === 0) {
      result.push(peak * (1 - deloadCut));
    } else {
      peak *= 1 + rate;
      result.push(peak);
    }
  }
  return result;
}

/** Semanas projetadas começando pela semana atual (`firstStartKey`). */
export function buildProjection(
  baseKm: number,
  firstStartKey: string,
  options: { rates?: readonly number[]; weeks?: number; deloadEvery?: number; deloadCut?: number } = {},
): ProjectedWeek[] {
  const rates = options.rates ?? WEEKLY_VOLUME_CONFIG.rates;
  const weeks = options.weeks ?? WEEKLY_VOLUME_CONFIG.projectionWeeks;
  const deloadEvery = options.deloadEvery ?? WEEKLY_VOLUME_CONFIG.deloadEvery;
  const deloadCut = options.deloadCut ?? WEEKLY_VOLUME_CONFIG.deloadCut;
  const series = rates.map((rate) => projectVolume(baseKm, rate, weeks, deloadEvery, deloadCut));

  return Array.from({ length: weeks }, (_, index) => {
    const startKey = addDays(firstStartKey, 7 * index);
    return {
      startKey,
      endKey: addDays(startKey, 6),
      isDeload: deloadEvery > 0 && (index + 1) % deloadEvery === 0,
      kmByRate: series.map((values) => values[index]),
    };
  });
}
