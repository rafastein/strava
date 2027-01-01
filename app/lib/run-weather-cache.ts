import { getRedisClient } from "./redis-client";
import { HOURLY_VARIABLES, summarizeRunWeather, type HourlyWeather, type RunWeather } from "./run-weather";

// Clima de cada corrida no Open-Meteo (sem chave). O passado não muda: busca uma vez e guarda no Redis.
const KEY_PREFIX = "run-weather:v1:";
const DAY = 86_400;
/** O histórico consolidado sai com alguns dias de atraso; até lá vale o modelo de previsão. */
const ARCHIVE_DELAY_DAYS = 7;
const RECENT_TTL_SECONDS = 2 * DAY;
const TIMEOUT_MS = 4000;

const toDateKey = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

/** Coordenada com 2 casas (cerca de 1 km): basta para o clima e não entrega o ponto de partida. */
export function buildWeatherUrl(latlng: [number, number], startSec: number, durationSec: number, nowSec: number) {
  const isOld = nowSec - startSec > ARCHIVE_DELAY_DAYS * DAY;
  const base = isOld ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast";
  const params = new URLSearchParams({
    latitude: latlng[0].toFixed(2),
    longitude: latlng[1].toFixed(2),
    start_date: toDateKey(startSec),
    // Uma hora a mais, para ter a hora cheia depois da chegada.
    end_date: toDateKey(startSec + durationSec + 3600),
    hourly: HOURLY_VARIABLES.join(","),
    timeformat: "unixtime",
    timezone: "GMT",
  });
  return { url: `${base}?${params}`, isOld };
}

export async function getRunWeather(run: {
  id: number;
  latlng: readonly number[] | null | undefined;
  startDate: string;
  durationSec: number;
}): Promise<RunWeather | null> {
  // Esteira não tem ponto de partida: sem clima.
  if (run.latlng?.length !== 2) return null;
  const startSec = Date.parse(run.startDate) / 1000;
  if (!Number.isFinite(startSec)) return null;

  const key = `${KEY_PREFIX}${run.id}`;
  const redis = await getRedisClient().catch(() => null);
  const cached = await redis?.get<RunWeather>(key).catch(() => null);
  if (cached) return cached;

  try {
    const { url, isOld } = buildWeatherUrl([run.latlng[0], run.latlng[1]], startSec, run.durationSec, Date.now() / 1000);
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`Clima: o Open-Meteo respondeu ${res.status}.`);
      return null;
    }
    const body = (await res.json()) as { hourly?: HourlyWeather };
    const weather = body.hourly?.time ? summarizeRunWeather(body.hourly, startSec, run.durationSec) : null;
    if (weather) await redis?.set(key, weather, isOld ? undefined : { ex: RECENT_TTL_SECONDS }).catch(() => null);
    return weather;
  } catch (error) {
    console.warn("Clima: não consegui buscar.", error);
    return null;
  }
}
