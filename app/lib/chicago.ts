// Maratona de Chicago 2027: a meta da temporada.
// Lógica pura (sem Strava/Redis) para a página /chicago e para os testes.

export const CHICAGO_RACE_DATE_KEY = "2027-10-10";
/** Largada da primeira onda, horário de Chicago (CDT, UTC-5). */
export const CHICAGO_RACE_ISO = "2027-10-10T07:30:00-05:00";
export const CHICAGO_DISTANCE_KM = 42.195;

/** Meta: sub-3:30, correndo a 4:58/km. */
export const CHICAGO_GOAL_TIME_SEC = 3 * 3600 + 30 * 60;
export const CHICAGO_GOAL_PACE_SEC_PER_KM = 298;

/** Ciclo específico: 18 semanas, de segunda 07/06 até a prova. */
export const CHICAGO_CYCLE_START_KEY = "2027-06-07";
export const CHICAGO_CYCLE_WEEKS = 18;
/** Últimas 3 semanas: polimento. */
export const CHICAGO_TAPER_START_KEY = "2027-09-20";

export const CHICAGO_GOAL = {
  raceName: "Maratona de Chicago",
  dateKey: CHICAGO_RACE_DATE_KEY,
  dateIso: CHICAGO_RACE_ISO,
  distanceKm: CHICAGO_DISTANCE_KM,
  goalTimeSec: CHICAGO_GOAL_TIME_SEC,
  targetPaceSecPerKm: CHICAGO_GOAL_PACE_SEC_PER_KM,
  cycleStartKey: CHICAGO_CYCLE_START_KEY,
  cycleWeeks: CHICAGO_CYCLE_WEEKS,
} as const;

const DAY_MS = 86_400_000;

function dateKeyToUtcMs(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function daysBetween(fromKey: string, toKey: string) {
  const from = dateKeyToUtcMs(fromKey);
  const to = dateKeyToUtcMs(toKey);
  if (from === null || to === null) return null;
  return Math.round((to - from) / DAY_MS);
}

export type ChicagoPhaseId = "base" | "specific" | "taper" | "race-day" | "done";

export type ChicagoCycleStatus = {
  phase: ChicagoPhaseId;
  phaseLabel: string;
  daysToRace: number;
  weeksToRace: number;
  /** Dias até o ciclo específico começar (0 quando já começou). */
  daysToCycleStart: number;
  /** Semana do ciclo específico (1–18), ou null fora dele. */
  cycleWeek: number | null;
  /** Fração do ciclo específico já cumprida (0–1). */
  cycleProgress: number;
};

const PHASE_LABELS: Record<ChicagoPhaseId, string> = {
  base: "Base",
  specific: "Ciclo específico",
  taper: "Polimento",
  "race-day": "Dia de prova",
  done: "Concluída",
};

export function getChicagoCycleStatus(todayKey: string): ChicagoCycleStatus | null {
  const daysToRace = daysBetween(todayKey, CHICAGO_RACE_DATE_KEY);
  const daysFromCycleStart = daysBetween(CHICAGO_CYCLE_START_KEY, todayKey);
  if (daysToRace === null || daysFromCycleStart === null) return null;

  let phase: ChicagoPhaseId;
  if (daysToRace < 0) phase = "done";
  else if (daysToRace === 0) phase = "race-day";
  else if (todayKey >= CHICAGO_TAPER_START_KEY) phase = "taper";
  else if (daysFromCycleStart >= 0) phase = "specific";
  else phase = "base";

  const inCycle = daysFromCycleStart >= 0 && daysToRace >= 0;
  const cycleWeek = inCycle
    ? Math.min(CHICAGO_CYCLE_WEEKS, Math.floor(daysFromCycleStart / 7) + 1)
    : null;
  const cycleDays = CHICAGO_CYCLE_WEEKS * 7;
  const cycleProgress = Math.min(1, Math.max(0, (daysFromCycleStart + 1) / cycleDays));

  return {
    phase,
    phaseLabel: PHASE_LABELS[phase],
    daysToRace: Math.max(0, daysToRace),
    weeksToRace: Math.max(0, Math.ceil(daysToRace / 7)),
    daysToCycleStart: Math.max(0, -daysFromCycleStart),
    cycleWeek,
    cycleProgress,
  };
}

/** O caminho até Chicago começa com a temporada de 2027. */
export const CHICAGO_ROAD_START_KEY = "2027-01-01";

export type ChicagoRoad = {
  /** Fração do caminho já percorrida (0–1). */
  progress: number;
  /** Trechos em ordem, com a fração de cada um. */
  segments: Array<{ id: "base" | "specific" | "taper"; label: string; share: number }>;
};

/** Caminho do início da temporada até a prova, dividido nas três fases. */
export function getChicagoRoad(todayKey: string): ChicagoRoad | null {
  const total = daysBetween(CHICAGO_ROAD_START_KEY, CHICAGO_RACE_DATE_KEY);
  const done = daysBetween(CHICAGO_ROAD_START_KEY, todayKey);
  const toCycle = daysBetween(CHICAGO_ROAD_START_KEY, CHICAGO_CYCLE_START_KEY);
  const toTaper = daysBetween(CHICAGO_ROAD_START_KEY, CHICAGO_TAPER_START_KEY);
  if (total === null || done === null || toCycle === null || toTaper === null) return null;
  return {
    progress: Math.min(1, Math.max(0, done / total)),
    segments: [
      { id: "base", label: PHASE_LABELS.base, share: toCycle / total },
      { id: "specific", label: PHASE_LABELS.specific, share: (toTaper - toCycle) / total },
      { id: "taper", label: PHASE_LABELS.taper, share: (total - toTaper) / total },
    ],
  };
}

/** Metas para o quadro de passagens; a meta oficial do ciclo continua sub-3:30. */
export const CHICAGO_PACE_GOALS = [
  { key: "sub300", label: "sub-3:00", goalTimeSec: 3 * 3600 },
  { key: "sub310", label: "sub-3:10", goalTimeSec: 3 * 3600 + 10 * 60 },
  { key: "sub320", label: "sub-3:20", goalTimeSec: 3 * 3600 + 20 * 60 },
  { key: "sub330", label: "sub-3:30", goalTimeSec: CHICAGO_GOAL_TIME_SEC },
] as const;

export type ChicagoPaceGoalKey = (typeof CHICAGO_PACE_GOALS)[number]["key"];

/** Pace inteiro (s/km) que fecha abaixo da meta: 3:30 → 298 (4:58/km), 3:00 → 255 (4:15/km). */
export function paceForGoal(goalTimeSec: number) {
  return Math.floor(goalTimeSec / CHICAGO_DISTANCE_KM);
}

export type PaceCheckpoint = { label: string; km: number; elapsedSec: number };

/** Passagens em pace constante: a cada 5 km, na meia e na chegada. */
export function buildChicagoPacePlan(paceSecPerKm = CHICAGO_GOAL_PACE_SEC_PER_KM): PaceCheckpoint[] {
  const marks: Array<{ label: string; km: number }> = [];
  for (let km = 5; km <= 40; km += 5) {
    marks.push({ label: `${km} km`, km });
    if (km === 20) marks.push({ label: "Meia", km: CHICAGO_DISTANCE_KM / 2 });
  }
  marks.push({ label: "Chegada", km: CHICAGO_DISTANCE_KM });
  return marks.map((mark) => ({ ...mark, elapsedSec: Math.round(mark.km * paceSecPerKm) }));
}

export const KM_PER_MILE = 1.609344;
export const CHICAGO_DISTANCE_MI = CHICAGO_DISTANCE_KM / KM_PER_MILE;

/** Pace por milha a partir do pace por km: 298 s/km → 480 s/mi (8:00/mi). */
export function paceSecPerMile(paceSecPerKm = CHICAGO_GOAL_PACE_SEC_PER_KM) {
  return Math.round(paceSecPerKm * KM_PER_MILE);
}

/** Passagens nas placas de milha de Chicago (1 a 26), na meia e na chegada. */
export function buildChicagoPacePlanMiles(paceSecPerKm = CHICAGO_GOAL_PACE_SEC_PER_KM): PaceCheckpoint[] {
  const marks: Array<{ label: string; km: number }> = [];
  for (let mile = 1; mile <= 26; mile += 1) {
    marks.push({ label: `Milha ${mile}`, km: mile * KM_PER_MILE });
    if (mile === 13) marks.push({ label: "Meia", km: CHICAGO_DISTANCE_KM / 2 });
  }
  marks.push({ label: "Chegada", km: CHICAGO_DISTANCE_KM });
  return marks.map((mark) => ({ ...mark, elapsedSec: Math.round(mark.km * paceSecPerKm) }));
}

export type ProjectionGap = {
  projectedSec: number;
  /** Positivo: projeção acima da meta (falta tirar esse tempo). */
  gapSec: number;
  gapPerKmSec: number;
  onTarget: boolean;
};

export function compareWithChicagoGoal(
  projectedMarathonPaceSecPerKm: number | null | undefined,
  goalTimeSec = CHICAGO_GOAL_TIME_SEC,
): ProjectionGap | null {
  if (!projectedMarathonPaceSecPerKm || !Number.isFinite(projectedMarathonPaceSecPerKm) || projectedMarathonPaceSecPerKm <= 0) {
    return null;
  }
  const projectedSec = Math.round(projectedMarathonPaceSecPerKm * CHICAGO_DISTANCE_KM);
  const gapSec = projectedSec - goalTimeSec;
  return {
    projectedSec,
    gapSec,
    gapPerKmSec: Math.round((gapSec / CHICAGO_DISTANCE_KM) * 10) / 10,
    onTarget: gapSec <= 0,
  };
}

/** 3:29:34; abaixo de 1 h, 24:50. */
export function formatRaceClock(totalSec: number) {
  const sec = Math.round(Math.abs(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor(sec / 60) % 60;
  const s = sec % 60;
  if (h === 0) return `${m}:${String(s).padStart(2, "0")}`;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** "3 min 12 s" para diferenças. */
export function formatGap(totalSec: number) {
  const sec = Math.round(Math.abs(totalSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}
