// Deriva de FC (desacoplamento aeróbico): quanto a relação velocidade/FC cai da primeira
// para a segunda metade da corrida. Lógica pura, sem Strava nem React.
//
//   deriva = (EF1 − EF2) ÷ EF1, com EF = velocidade ajustada à inclinação ÷ FC
//
// Referências:
//   Friel J — abaixo de 5% em esforço contínuo indica boa resistência aeróbica
//   Minetti AE et al. (2002) — custo energético da corrida por inclinação

export type DriftStreams = {
  time: number[];
  distance: number[];
  heartrate: number[];
  altitude?: number[];
};

export type DriftHalf = { paceSec: number; hr: number };

export type HrDrift = {
  /** Positivo: rendeu menos por batimento na segunda metade. */
  driftPct: number;
  /** Pace já ajustado à inclinação. */
  first: DriftHalf;
  second: DriftHalf;
  /** Falso em tiros e blocos muito diferentes: aí a deriva não diz nada sobre resistência. */
  steady: boolean;
};

/** Início ignorado: a FC ainda está subindo e o sensor óptico costuma errar. */
export const DRIFT_WARMUP_SEC = 600;
/** Corrida mais curta que isso não tem tempo de mostrar deriva. */
export const DRIFT_MIN_DURATION_SEC = 3600;
export const DRIFT_GOOD_PCT = 5;
export const DRIFT_HIGH_PCT = 8;

const SEGMENT_M = 200;
const MIN_MOVING_SPEED = 0.5;
const MAX_GRADE = 0.3;
/** Variação do pace por km (desvio ÷ média) acima da qual o treino não é contínuo. */
const MAX_PACE_VARIATION = 0.12;

/** Custo de correr numa inclinação, em J/kg/m (Minetti 2002). */
function runningCost(grade: number) {
  const g = Math.max(-MAX_GRADE, Math.min(MAX_GRADE, grade));
  return 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
}

type Piece = { seconds: number; meters: number; hr: number };

function buildPieces({ time, distance, heartrate, altitude }: DriftStreams, warmupSec: number): Piece[] {
  const n = Math.min(time.length, distance.length, heartrate.length);
  const pieces: Piece[] = [];
  let start = 0;
  let seconds = 0;
  let beats = 0;
  for (let i = 1; i < n; i += 1) {
    const dt = time[i] - time[i - 1];
    // Parado no semáforo não conta nem como tempo nem como FC.
    if (dt > 0 && heartrate[i] > 0 && (distance[i] - distance[i - 1]) / dt > MIN_MOVING_SPEED) {
      seconds += dt;
      beats += heartrate[i] * dt;
    }
    const meters = distance[i] - distance[start];
    if (meters < SEGMENT_M) continue;
    if (seconds > 0 && time[start] - time[0] >= warmupSec) {
      const grade = altitude && altitude.length >= n ? (altitude[i] - altitude[start]) / meters : 0;
      pieces.push({ seconds, meters: (meters * runningCost(grade)) / runningCost(0), hr: beats / seconds });
    }
    start = i;
    seconds = 0;
    beats = 0;
  }
  return pieces;
}

function summarize(pieces: Piece[]) {
  const seconds = pieces.reduce((sum, piece) => sum + piece.seconds, 0);
  const meters = pieces.reduce((sum, piece) => sum + piece.meters, 0);
  const hr = pieces.reduce((sum, piece) => sum + piece.hr * piece.seconds, 0) / seconds;
  return { speed: meters / seconds, hr };
}

function paceVariation(pieces: Piece[]) {
  const perKm = SEGMENT_M > 0 ? Math.round(1000 / SEGMENT_M) : 1;
  const speeds: number[] = [];
  for (let i = 0; i + perKm <= pieces.length; i += perKm) speeds.push(summarize(pieces.slice(i, i + perKm)).speed);
  if (speeds.length < 2) return 0;
  const mean = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
  const variance = speeds.reduce((sum, speed) => sum + (speed - mean) ** 2, 0) / speeds.length;
  return Math.sqrt(variance) / mean;
}

/** Deriva clássica, para longos: 1 h ou mais, sem os 10 primeiros minutos. */
export function computeHrDrift(streams: DriftStreams): HrDrift | null {
  return computeDrift(streams, DRIFT_MIN_DURATION_SEC, DRIFT_WARMUP_SEC);
}

/** Corrida mais curta que isso não rende duas metades comparáveis. */
const SHORT_MIN_DURATION_SEC = 900;

export type RunDrift = HrDrift & {
  /** Menos de 1 h: compara as metades, mas a referência de 5% não vale. */
  short: boolean;
  warmupSec: number;
};

/** Para a página da corrida: em corrida curta, ignora só os primeiros 20% do tempo. */
export function computeRunDrift(streams: DriftStreams): RunDrift | null {
  const { time } = streams;
  const duration = time.length ? time[time.length - 1] - time[0] : 0;
  const short = duration < DRIFT_MIN_DURATION_SEC;
  const warmupSec = short ? Math.min(DRIFT_WARMUP_SEC, Math.round((duration * 0.2) / 60) * 60) : DRIFT_WARMUP_SEC;
  const drift = computeDrift(streams, short ? SHORT_MIN_DURATION_SEC : DRIFT_MIN_DURATION_SEC, warmupSec);
  return drift ? { ...drift, short, warmupSec } : null;
}

function computeDrift(streams: DriftStreams, minDurationSec: number, warmupSec: number): HrDrift | null {
  const { time } = streams;
  if (time.length < 2 || time[time.length - 1] - time[0] < minDurationSec) return null;
  const pieces = buildPieces(streams, warmupSec);
  const total = pieces.reduce((sum, piece) => sum + piece.seconds, 0);
  // Sensor que falhou em boa parte da corrida não serve de base.
  if (total < (minDurationSec - warmupSec) * 0.8) return null;

  let elapsed = 0;
  let split = 0;
  while (split < pieces.length && elapsed + pieces[split].seconds / 2 < total / 2) {
    elapsed += pieces[split].seconds;
    split += 1;
  }
  if (split === 0 || split === pieces.length) return null;

  const first = summarize(pieces.slice(0, split));
  const second = summarize(pieces.slice(split));
  const firstEf = first.speed / first.hr;
  const secondEf = second.speed / second.hr;
  const half = ({ speed, hr }: { speed: number; hr: number }) => ({ paceSec: Math.round(1000 / speed), hr: Math.round(hr) });
  return {
    driftPct: Math.round(((firstEf - secondEf) / firstEf) * 1000) / 10,
    first: half(first),
    second: half(second),
    steady: paceVariation(pieces) <= MAX_PACE_VARIATION,
  };
}

export type DriftReading = { label: string; color: string; text: string };

export function describeDrift(driftPct: number): DriftReading {
  if (driftPct < DRIFT_GOOD_PCT) {
    return { label: "Baixa", color: "var(--ui-good)", text: "Ritmo e FC andaram juntos até o fim: bom sinal de resistência." };
  }
  if (driftPct < DRIFT_HIGH_PCT) {
    return { label: "Moderada", color: "var(--ui-accent)", text: "O mesmo ritmo passou a custar mais batimentos na segunda metade." };
  }
  return { label: "Alta", color: "#ff8a7a", text: "A segunda metade custou bem mais. Calor, falta de água ou de carboidrato e ritmo forte no começo pesam aqui." };
}
