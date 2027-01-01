// Clima durante a corrida e quanto o calor pesa no pace.

export type HourlyWeather = {
  /** Início de cada hora, em segundos UTC. */
  time: number[];
  temperature_2m: (number | null)[];
  apparent_temperature: (number | null)[];
  relative_humidity_2m: (number | null)[];
  dew_point_2m: (number | null)[];
  /** Soma da hora anterior. */
  precipitation: (number | null)[];
  weather_code: (number | null)[];
  wind_speed_10m: (number | null)[];
};

export const HOURLY_VARIABLES = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "dew_point_2m",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
] as const;

export type RunWeather = {
  tempC: number;
  /** Temperatura na largada e na chegada. */
  startTempC: number;
  endTempC: number;
  feelsC: number | null;
  humidityPct: number | null;
  dewPointC: number | null;
  windKmh: number | null;
  rainMm: number;
  sky: string | null;
};

const HOUR = 3600;

/** Valor num instante, entre a hora cheia anterior e a seguinte. */
function valueAt(time: number[], values: (number | null)[] | undefined, at: number): number | null {
  if (!values) return null;
  const index = time.findIndex((hour) => hour <= at && at < hour + HOUR);
  if (index < 0) return null;
  const before = values[index];
  if (before === null || before === undefined) return null;
  const share = (at - time[index]) / HOUR;
  if (share === 0) return before;
  const after = values[index + 1];
  return after === null || after === undefined ? null : before + (after - before) * share;
}

/** Códigos de tempo da OMM, como o Open-Meteo devolve. */
export function skyLabel(code: number | null): string | null {
  if (code === null) return null;
  if (code === 0) return "céu limpo";
  if (code === 1) return "poucas nuvens";
  if (code === 2) return "parcialmente nublado";
  if (code === 3) return "nublado";
  if (code === 45 || code === 48) return "neblina";
  if (code >= 51 && code <= 57) return "garoa";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "chuva";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "neve";
  if (code >= 95) return "trovoada";
  return null;
}

export function summarizeRunWeather(hourly: HourlyWeather, startSec: number, durationSec: number): RunWeather | null {
  const end = startSec + Math.max(0, durationSec);
  const samples = Array.from({ length: 9 }, (_, i) => startSec + ((end - startSec) * i) / 8);
  const mean = (values: (number | null)[] | undefined) => {
    const found = samples.map((at) => valueAt(hourly.time, values, at));
    if (found.some((value) => value === null)) return null;
    return (found as number[]).reduce((sum, value) => sum + value, 0) / found.length;
  };

  const tempC = mean(hourly.temperature_2m);
  const startTempC = valueAt(hourly.time, hourly.temperature_2m, startSec);
  const endTempC = valueAt(hourly.time, hourly.temperature_2m, end);
  if (tempC === null || startTempC === null || endTempC === null) return null;

  const middle = (startSec + end) / 2;
  const nearest = hourly.time.findIndex((hour) => Math.abs(hour - middle) <= HOUR / 2);
  const rainMm = hourly.time.reduce((sum, hour, index) => {
    const overlaps = hour > startSec && hour - HOUR < end;
    return overlaps ? sum + (hourly.precipitation?.[index] ?? 0) : sum;
  }, 0);

  return {
    tempC,
    startTempC,
    endTempC,
    feelsC: mean(hourly.apparent_temperature),
    humidityPct: mean(hourly.relative_humidity_2m),
    dewPointC: mean(hourly.dew_point_2m),
    windKmh: mean(hourly.wind_speed_10m),
    rainMm: Math.round(rainMm * 10) / 10,
    sky: nearest < 0 ? null : skyLabel(hourly.weather_code?.[nearest] ?? null),
  };
}

export type HeatImpact = {
  /** Quanto o pace costuma piorar numa corrida contínua, em %. */
  minPct: number;
  maxPct: number;
  /** Acima da tabela: esforço forte não é recomendado. */
  extreme: boolean;
};

// Regra prática do treinador Mark Hadley: temperatura + ponto de orvalho, em °F.
// Vale para corrida contínua; em tiros ele usa metade.
const HEAT_TABLE: Array<[maxSum: number, minPct: number, maxPct: number]> = [
  [100, 0, 0],
  [110, 0, 0.5],
  [120, 0.5, 1],
  [130, 1, 2],
  [140, 2, 3],
  [150, 3, 4.5],
  [160, 4.5, 6],
  [170, 6, 8],
  [180, 8, 10],
];

const toFahrenheit = (celsius: number) => (celsius * 9) / 5 + 32;

export function computeHeatImpact({ tempC, dewPointC }: Pick<RunWeather, "tempC" | "dewPointC">): HeatImpact | null {
  if (dewPointC === null) return null;
  const sum = Math.round(toFahrenheit(tempC) + toFahrenheit(dewPointC));
  const row = HEAT_TABLE.find(([maxSum]) => sum <= maxSum);
  return row ? { minPct: row[1], maxPct: row[2], extreme: false } : { minPct: 10, maxPct: 10, extreme: true };
}

/** Pace que o mesmo esforço daria num dia fresco. */
export function coolDayPace(paceSec: number, impact: HeatImpact) {
  return { fastSec: paceSec / (1 + impact.maxPct / 100), slowSec: paceSec / (1 + impact.minPct / 100) };
}
