import { computeHrDrift, type HrDrift } from "./hr-drift";
import { getRedisClient } from "./redis-client";
import { getStravaActivityStreams } from "./strava-client";

// A deriva de uma corrida não muda: calcula uma vez e guarda no Redis.
// Trocar a versão quando a fórmula mudar.
const KEY_PREFIX = "hr-drift:v1:";
/** Corridas novas calculadas por visita, para não gastar a cota do Strava de uma vez. */
const MAX_NEW_PER_VISIT = 12;

type Stored = { drift: HrDrift | null };

export const DRIFT_STREAM_KEYS = ["time", "distance", "heartrate", "altitude"];

async function readCached(ids: number[]): Promise<Map<number, HrDrift | null>> {
  const found = new Map<number, HrDrift | null>();
  try {
    const redis = await getRedisClient();
    if (!redis || ids.length === 0) return found;
    const values = await redis.mget<(Stored | null)[]>(...ids.map((id) => `${KEY_PREFIX}${id}`));
    values.forEach((value, index) => {
      if (value) found.set(ids[index], value.drift);
    });
  } catch (error) {
    console.warn("Deriva de FC: cache indisponível.", error);
  }
  return found;
}

async function computeAndStore(id: number, accessToken: string): Promise<HrDrift | null> {
  const streams = await getStravaActivityStreams(id, DRIFT_STREAM_KEYS, accessToken, "high");
  // Falha do Strava não é "sem deriva": não guarda, para tentar de novo na próxima visita.
  if (!streams?.time?.data) return null;
  const drift = computeHrDrift({
    time: streams.time.data,
    distance: streams.distance?.data ?? [],
    heartrate: streams.heartrate?.data ?? [],
    altitude: streams.altitude?.data,
  });
  try {
    const redis = await getRedisClient();
    await redis?.set(`${KEY_PREFIX}${id}`, { drift } satisfies Stored);
  } catch (error) {
    console.warn("Deriva de FC: não consegui guardar.", error);
  }
  return drift;
}

export async function getHrDrifts(ids: number[], accessToken: string): Promise<Map<number, HrDrift | null>> {
  const result = await readCached(ids);
  const missing = ids.filter((id) => !result.has(id)).slice(0, MAX_NEW_PER_VISIT);
  for (let i = 0; i < missing.length; i += 4) {
    const batch = missing.slice(i, i + 4);
    const drifts = await Promise.all(batch.map((id) => computeAndStore(id, accessToken)));
    batch.forEach((id, index) => result.set(id, drifts[index]));
  }
  return result;
}
