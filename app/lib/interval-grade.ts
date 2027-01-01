import type { PlannedWorkoutStep } from "./planned-workout";

// Nota dos tiros: cada repetição feita (volta do relógio) contra a faixa de pace prescrita.
// O relógio marca uma volta por etapa do treino, então etapas e voltas são casadas em ordem,
// pela distância ou pelo tempo de cada uma.

export type GradeLap = {
  distance: number;
  moving_time: number;
  elapsed_time?: number;
  average_heartrate?: number | null;
};

export type PaceRange = { fastSec: number; slowSec: number };

/** "dentro", "rapido" ou "lento"; "subida" não é julgada pelo pace; "sem-volta" não foi achada no relógio. */
export type RepStatus = "dentro" | "rapido" | "lento" | "subida" | "sem-volta";

export type GradedRep = {
  label: string;
  range: PaceRange;
  paceSec: number | null;
  hr: number | null;
  status: RepStatus;
  /** Segundos por km fora da faixa (0 quando dentro). */
  offSec: number;
};

export type GradeGroup = {
  title: string;
  /** Faixa única do grupo; null quando cada bloco tem a sua (progressivos e pirâmides). */
  range: PaceRange | null;
  uphill: boolean;
  reps: GradedRep[];
};

export type GradeCount = { inRange: number; fast: number; slow: number; total: number };

export type IntervalGrade = {
  groups: GradeGroup[];
  work: GradeCount;
  recovery: GradeCount | null;
};

type FlatStep = {
  step: PlannedWorkoutStep;
  range: PaceRange | null;
  /** Só as etapas de dentro de "Repetir Nx" têm grupo. */
  groupKey: string | null;
  repeat: number;
};

export function parsePaceRange(target: string | null | undefined): PaceRange | null {
  const match = /(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(target ?? "");
  if (!match) return null;
  const a = Number(match[1]) * 60 + Number(match[2]);
  const b = Number(match[3]) * 60 + Number(match[4]);
  return a > 0 && b > 0 ? { fastSec: Math.min(a, b), slowSec: Math.max(a, b) } : null;
}

function flatten(steps: PlannedWorkoutStep[]): FlatStep[] {
  const flat: FlatStep[] = [];
  steps.forEach((step, stepIndex) => {
    if (!step.children?.length) {
      flat.push({ step, range: parsePaceRange(step.target), groupKey: null, repeat: 1 });
      return;
    }
    const repeat = Math.min(100, Math.max(1, Math.round(step.repeat ?? 1)));
    for (let round = 0; round < repeat; round += 1) {
      step.children.forEach((child, childIndex) => {
        flat.push({
          step: child,
          range: parsePaceRange(child.target),
          // "Repetir 1x" é uma sequência de blocos diferentes: fica num grupo só.
          groupKey: repeat === 1 ? `${stepIndex}` : `${stepIndex}-${childIndex}`,
          repeat,
        });
      });
    }
  });
  return flat;
}

/** 0 = não casa; até 1 = quanto a volta se parece com a etapa. */
function similarity(step: PlannedWorkoutStep, lap: GradeLap) {
  let error: number;
  let tolerance: number;
  if (step.distanceKm) {
    const meters = step.distanceKm * 1000;
    error = Math.abs(lap.distance - meters);
    tolerance = Math.max(10, meters * 0.05);
  } else if (step.durationMin) {
    const seconds = step.durationMin * 60;
    error = Math.min(...[lap.moving_time, lap.elapsed_time ?? lap.moving_time].map((time) => Math.abs(time - seconds)));
    tolerance = Math.max(3, seconds * 0.05);
  } else {
    return 0;
  }
  return error > tolerance ? 0 : 1 - 0.1 * (error / tolerance);
}

/** Casa etapas e voltas em ordem, pulando o que sobrar dos dois lados. Devolve a volta de cada etapa. */
function alignLaps(steps: FlatStep[], laps: GradeLap[]): Array<number | null> {
  const rows = steps.length;
  const cols = laps.length;
  const best = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      const score = similarity(steps[i].step, laps[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], score > 0 ? score + best[i + 1][j + 1] : 0);
    }
  }

  const result = new Array<number | null>(rows).fill(null);
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    const score = similarity(steps[i].step, laps[j]);
    if (score > 0 && best[i][j] === score + best[i + 1][j + 1]) {
      result[i] = j;
      i += 1;
      j += 1;
    } else if (best[i][j] === best[i][j + 1]) {
      j += 1;
    } else {
      i += 1;
    }
  }
  return result;
}

function judge(lap: GradeLap, range: PaceRange): { paceSec: number; status: "dentro" | "rapido" | "lento"; offSec: number } {
  const paceSec = (lap.moving_time / lap.distance) * 1000;
  // O relógio arredonda a volta para o segundo inteiro: em 100 m, meio segundo já são 5 s/km.
  const margin = Math.max(1, 500 / lap.distance);
  if (paceSec < range.fastSec - margin) {
    return { paceSec, status: "rapido", offSec: Math.max(1, Math.round(range.fastSec - paceSec)) };
  }
  if (paceSec > range.slowSec + margin) {
    return { paceSec, status: "lento", offSec: Math.max(1, Math.round(paceSec - range.slowSec)) };
  }
  return { paceSec, status: "dentro", offSec: 0 };
}

export function amountLabel(step: PlannedWorkoutStep) {
  if (step.distanceKm) {
    const meters = Math.round(step.distanceKm * 1000);
    return meters < 1000 ? `${meters} m` : `${String(Math.round(meters / 10) / 100).replace(".", ",")} km`;
  }
  const seconds = Math.round((step.durationMin ?? 0) * 60);
  if (seconds < 60) return `${seconds} s`;
  const rest = seconds % 60;
  return rest ? `${Math.floor(seconds / 60)}min${String(rest).padStart(2, "0")}` : `${seconds / 60} min`;
}

function emptyCount(): GradeCount {
  return { inRange: 0, fast: 0, slow: 0, total: 0 };
}

function addTo(count: GradeCount, status: RepStatus) {
  if (status === "subida") return;
  count.total += 1;
  if (status === "dentro") count.inRange += 1;
  if (status === "rapido") count.fast += 1;
  if (status === "lento") count.slow += 1;
}

/**
 * Nota do treino, ou null quando não há tiros com faixa prescrita ou quando as voltas
 * do relógio não seguem o treino (menos da metade dos tiros encontrada).
 */
export function gradeIntervals(steps: PlannedWorkoutStep[], laps: GradeLap[]): IntervalGrade | null {
  const flat = flatten(steps);
  const isWork = (item: FlatStep) => item.groupKey !== null && item.range !== null && item.step.kind === "bloco";
  const planned = flat.filter(isWork).length;
  if (planned < 2) return null;

  const validLaps = laps.filter((lap) => lap.moving_time > 0 || (lap.elapsed_time ?? 0) > 0);
  const match = alignLaps(flat, validLaps);
  const found = flat.filter((item, index) => isWork(item) && match[index] !== null).length;
  if (found < 2 || found < planned / 2) return null;

  const groups = new Map<string, GradeGroup>();
  const work = emptyCount();
  const recovery = emptyCount();

  flat.forEach((item, index) => {
    if (item.groupKey === null || item.range === null) return;
    const lapIndex = match[index];
    const lap = lapIndex === null ? null : validLaps[lapIndex];
    const measured = lap && lap.distance > 0 && lap.moving_time > 0 ? judge(lap, item.range) : null;

    if (!isWork(item)) {
      if (item.step.kind === "recuperacao" && measured) addTo(recovery, measured.status);
      return;
    }

    const uphill = item.step.uphill === true;
    const status: RepStatus = !measured ? "sem-volta" : uphill ? "subida" : measured.status;
    const sequence = item.repeat === 1;
    const amount = amountLabel(item.step);
    const group: GradeGroup = groups.get(item.groupKey) ?? {
      title: sequence ? "Blocos" : `${item.repeat}× ${amount}`,
      range: sequence ? null : item.range,
      uphill,
      reps: [],
    };
    group.reps.push({
      label: sequence ? amount : String(group.reps.length + 1),
      range: item.range,
      paceSec: measured?.paceSec ?? null,
      hr: lap?.average_heartrate ? Math.round(lap.average_heartrate) : null,
      status,
      offSec: measured && status !== "subida" ? measured.offSec : 0,
    });
    groups.set(item.groupKey, group);
    if (!uphill) addTo(work, status);
  });

  return { groups: [...groups.values()], work, recovery: recovery.total ? recovery : null };
}

/**
 * Posição (0–100%) do pace na régua: a faixa ocupa o terço do meio, mais lento à esquerda
 * e mais rápido à direita.
 */
export function paceMarkerPosition(paceSec: number, range: PaceRange) {
  const width = Math.max(1, range.slowSec - range.fastSec);
  const position = ((range.slowSec + width - paceSec) / (width * 3)) * 100;
  return Math.round(Math.min(98, Math.max(2, position)) * 10) / 10;
}

/** Frase do resultado. */
export function describeGrade({ work }: IntervalGrade) {
  if (work.total === 0) return "Tiros em subida: o pace não serve de régua, vale o esforço.";
  const missing = work.total - work.inRange - work.fast - work.slow;
  const parts = [
    work.fast ? `${work.fast} mais ${work.fast === 1 ? "rápido" : "rápidos"} que o pedido` : null,
    work.slow ? `${work.slow} mais ${work.slow === 1 ? "lento" : "lentos"}` : null,
    missing ? `${missing} sem volta no relógio` : null,
  ].filter(Boolean);
  return parts.length ? `Fora da faixa: ${parts.join(", ")}.` : "Todos dentro da faixa pedida.";
}
