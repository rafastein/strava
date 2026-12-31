// O que conta como longão no site. Lógica pura.

export const MIN_LONG_RUN_SEC = 70 * 60;

type RunLike = { name?: string | null; moving_time?: number | null; workout_type?: number | null };

function normalize(name?: string | null) {
  return (name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function isLongRunName(name?: string | null) {
  return normalize(name).includes("longao");
}

/** Prova que não foi feita como longão: "Prova: ..." sim, "Prova/Longão: ..." não. */
export function isRaceOnly(run: RunLike) {
  if (isLongRunName(run.name)) return false;
  return run.workout_type === 1 || normalize(run.name).includes("prova");
}

/** "Longão" no nome, ou 70 minutos ou mais sem ser prova. */
export function isLongRun(run: RunLike) {
  if (isLongRunName(run.name)) return true;
  return !isRaceOnly(run) && (run.moving_time ?? 0) >= MIN_LONG_RUN_SEC;
}
