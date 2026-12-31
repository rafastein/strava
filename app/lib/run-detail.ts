// Contas da página de uma corrida (/corrida/[id]). Lógica pura, sem Strava nem React.

export type RawStreams = {
  time: number[];
  distance: number[];
  latlng?: [number, number][];
  heartrate?: number[];
  altitude?: number[];
};

/**
 * Ponto do gráfico e do traçado. `x`/`y` já são posições no desenho, não coordenadas:
 * o site é público, então latitude e longitude nunca saem do servidor.
 */
export type RunPoint = {
  km: number;
  timeSec: number;
  paceSec: number | null;
  hr: number | null;
  altitude: number | null;
  x: number | null;
  y: number | null;
};

export const ROUTE_WIDTH = 400;
export const ROUTE_HEIGHT = 300;
const ROUTE_PADDING = 24;

/** Metade da janela usada no pace de cada ponto: suaviza o ruído do GPS sem esconder tiros curtos. */
const PACE_WINDOW_M = 40;
/** Mais lento que isso é parada ou caminhada: vira um vazio na linha de pace. */
const SLOWEST_PACE_SEC = 900;

/** Projeta a rota no quadro, com o norte para cima e sem distorcer a proporção. */
export function projectRoute(latlng: [number, number][]): { x: number; y: number }[] {
  if (latlng.length === 0) return [];
  const lats = latlng.map(([lat]) => lat);
  const lngs = latlng.map(([, lng]) => lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const lngScale = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);

  const spanX = (maxLng - minLng) * lngScale;
  const spanY = maxLat - minLat;
  const innerW = ROUTE_WIDTH - ROUTE_PADDING * 2;
  const innerH = ROUTE_HEIGHT - ROUTE_PADDING * 2;
  const scale = Math.min(
    spanX > 0 ? innerW / spanX : Infinity,
    spanY > 0 ? innerH / spanY : Infinity,
  );
  const safeScale = Number.isFinite(scale) ? scale : 0;
  const offsetX = (ROUTE_WIDTH - spanX * safeScale) / 2;
  const offsetY = (ROUTE_HEIGHT - spanY * safeScale) / 2;

  return latlng.map(([lat, lng]) => ({
    x: Math.round((offsetX + (lng - minLng) * lngScale * safeScale) * 10) / 10,
    y: Math.round((offsetY + (maxLat - lat) * safeScale) * 10) / 10,
  }));
}

/** Reduz os streams a cerca de `count` pontos espaçados por distância. */
export function buildRunPoints(streams: RawStreams, count = 240): RunPoint[] {
  const { time, distance } = streams;
  const n = Math.min(time.length, distance.length);
  const total = n > 0 ? distance[n - 1] : 0;
  if (n < 2 || total <= 0) return [];

  const route = streams.latlng && streams.latlng.length >= n ? projectRoute(streams.latlng.slice(0, n)) : null;
  const at = (values: number[] | undefined, index: number) => {
    const value = values && values.length >= n ? values[index] : undefined;
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  };

  const points: RunPoint[] = [];
  let index = 0;
  let from = 0;
  let to = 0;
  for (let step = 0; step < count; step += 1) {
    const target = (total * step) / (count - 1);
    while (index < n - 1 && distance[index] < target) index += 1;
    while (from < index && distance[from] < target - PACE_WINDOW_M) from += 1;
    to = Math.max(to, index);
    while (to < n - 1 && distance[to] < target + PACE_WINDOW_M) to += 1;

    const meters = distance[to] - distance[from];
    const pace = meters > 0 ? ((time[to] - time[from]) / meters) * 1000 : null;
    points.push({
      km: Math.round(target) / 1000,
      timeSec: time[index],
      paceSec: pace !== null && pace > 0 && pace <= SLOWEST_PACE_SEC ? Math.round(pace) : null,
      hr: at(streams.heartrate, index),
      altitude: at(streams.altitude, index),
      x: route ? route[index].x : null,
      y: route ? route[index].y : null,
    });
  }
  return points;
}

/**
 * Desloca o traçado `amount` unidades para a direita do sentido da corrida.
 * Num percurso de ida e volta pela mesma rua, separa as duas mãos em vez de uma cobrir a outra.
 */
export function shiftRoute(points: Pick<RunPoint, "x" | "y">[], amount: number): { x: number; y: number }[] {
  let normal = { x: 0, y: 0 };
  return points.map((point, index) => {
    const before = points[Math.max(0, index - 2)];
    const after = points[Math.min(points.length - 1, index + 2)];
    const dx = (after.x ?? 0) - (before.x ?? 0);
    const dy = (after.y ?? 0) - (before.y ?? 0);
    const length = Math.hypot(dx, dy);
    // No ponto de retorno a direção some: mantém a anterior.
    if (length > 0.5) normal = { x: -dy / length, y: dx / length };
    return {
      x: Math.round(((point.x ?? 0) + normal.x * amount) * 10) / 10,
      y: Math.round(((point.y ?? 0) + normal.y * amount) * 10) / 10,
    };
  });
}

export const PACE_BUCKETS = 5;

/** Faixa de cor de cada ponto, do mais lento (0) ao mais rápido (4), por quintis da própria corrida. */
export function paceBuckets(points: RunPoint[]): number[] {
  const sorted = points
    .map((point) => point.paceSec)
    .filter((pace): pace is number => pace !== null)
    .sort((a, b) => b - a);
  if (sorted.length === 0) return points.map(() => 0);
  const limits = Array.from({ length: PACE_BUCKETS - 1 }, (_, i) =>
    sorted[Math.floor((sorted.length * (i + 1)) / PACE_BUCKETS)],
  );
  return points.map((point) => {
    const pace = point.paceSec;
    return pace === null ? 0 : limits.filter((limit) => pace <= limit).length;
  });
}

export type Segment = {
  label: string;
  distanceM: number;
  timeSec: number;
  paceSec: number | null;
  hr: number | null;
  elevationM: number | null;
  /** Trecho curto demais para disputar mais rápido/mais lento (o resto do último km). */
  partial: boolean;
};

export type SegmentInput = {
  distance: number;
  moving_time: number;
  average_heartrate?: number | null;
  elevation_difference?: number | null;
};

function toSegment(input: SegmentInput, label: string, partial: boolean): Segment {
  const pace = input.distance > 0 ? (input.moving_time / input.distance) * 1000 : 0;
  return {
    label,
    distanceM: Math.round(input.distance),
    timeSec: input.moving_time,
    paceSec: pace > 0 ? pace : null,
    hr: input.average_heartrate ? Math.round(input.average_heartrate) : null,
    elevationM: typeof input.elevation_difference === "number" ? Math.round(input.elevation_difference) : null,
    partial,
  };
}

export function buildKmSegments(splits: SegmentInput[]): Segment[] {
  return splits
    .filter((split) => split.distance >= 10)
    .map((split, index) => {
      const partial = split.distance < 900;
      return toSegment(split, partial ? `${Math.round(split.distance)} m` : String(index + 1), partial);
    });
}

/**
 * Voltas do relógio. Só interessam quando dizem algo além dos quilômetros (tiros, blocos):
 * voltas automáticas de 1 km devolvem lista vazia.
 */
export function buildLapSegments(laps: SegmentInput[]): Segment[] {
  const valid = laps.filter((lap) => lap.distance >= 10 && lap.moving_time > 0);
  if (valid.length < 2) return [];
  const autoKm = valid.slice(0, -1).every((lap) => Math.abs(lap.distance - 1000) <= 15);
  if (autoKm) return [];
  return valid.map((lap, index) => toSegment(lap, String(index + 1), false));
}

/**
 * Treino intervalado pelas voltas do relógio: o pace salta mais de 20% de uma volta para a outra
 * pelo menos 4 vezes. Aquecimento e desaquecimento, sozinhos, dão no máximo 2 saltos.
 */
export function hasIntervals(laps: Segment[]) {
  let jumps = 0;
  for (let i = 1; i < laps.length; i += 1) {
    const before = laps[i - 1].paceSec;
    const after = laps[i].paceSec;
    if (before && after && Math.max(before, after) / Math.min(before, after) > 1.2) jumps += 1;
  }
  return jumps >= 4;
}

export type SegmentExtremes = { fastest: number | null; slowest: number | null };

export function findExtremes(segments: Segment[]): SegmentExtremes {
  let fastest: number | null = null;
  let slowest: number | null = null;
  segments.forEach((segment, index) => {
    if (segment.partial || segment.paceSec === null) return;
    if (fastest === null || segment.paceSec < (segments[fastest].paceSec as number)) fastest = index;
    if (slowest === null || segment.paceSec > (segments[slowest].paceSec as number)) slowest = index;
  });
  return fastest === slowest ? { fastest: null, slowest: null } : { fastest, slowest };
}

/** Largura da barra (%), proporcional à velocidade: o mais rápido ocupa 100%. */
export function segmentBarWidths(segments: Segment[]): number[] {
  const speeds = segments.map((segment) => (segment.paceSec ? 1000 / segment.paceSec : 0));
  const max = Math.max(0, ...speeds);
  return speeds.map((speed) => (max > 0 ? Math.round((speed / max) * 1000) / 10 : 0));
}

export type ZoneRange = { min: number; max: number };
export type ZoneTime = { zone: number; timeSec: number; pct: number; range: string };

/** Zonas usadas quando o Strava não devolve as do atleta (mesmas do restante do site), em m/s. */
export const DEFAULT_PACE_ZONES: ZoneRange[] = [
  { min: -1, max: 1000 / 344 },
  { min: 1000 / 344, max: 1000 / 272 },
  { min: 1000 / 272, max: 1000 / 243 },
  { min: 1000 / 243, max: 1000 / 229 },
  { min: 1000 / 229, max: 1000 / 205 },
  { min: 1000 / 205, max: -1 },
];

function clock(secPerKm: number) {
  const rounded = Math.round(secPerKm);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

function zoneRangeLabel({ min, max }: ZoneRange) {
  const slow = min > 0 ? clock(1000 / min) : null;
  const fast = max > 0 ? clock(1000 / max) : null;
  if (slow && fast) return `${fast}–${slow}`;
  if (fast) return `acima de ${fast}`;
  return slow ? `abaixo de ${slow}` : "";
}

/** Tempo em cada zona de pace, da Z1 à mais rápida. Tempo parado fica de fora. */
export function computePaceZones(time: number[], velocity: number[], ranges: ZoneRange[]): ZoneTime[] {
  const totals = ranges.map(() => 0);
  const n = Math.min(time.length, velocity.length);
  for (let i = 1; i < n; i += 1) {
    const dt = time[i] - time[i - 1];
    const speed = velocity[i];
    if (dt <= 0 || speed <= 0) continue;
    const zone = ranges.findIndex(
      ({ min, max }) => (min <= 0 || speed >= min) && (max <= 0 || speed < max),
    );
    if (zone >= 0) totals[zone] += dt;
  }
  const sum = totals.reduce((acc, value) => acc + value, 0);
  if (sum === 0) return [];
  return ranges.map((range, index) => ({
    zone: index + 1,
    timeSec: Math.round(totals[index]),
    pct: Math.round((totals[index] / sum) * 100),
    range: zoneRangeLabel(range),
  }));
}
