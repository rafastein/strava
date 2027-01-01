import assert from "node:assert/strict";
import test from "node:test";

import { computeHeatImpact, coolDayPace, skyLabel, summarizeRunWeather, type HourlyWeather } from "../app/lib/run-weather";
import { buildWeatherUrl } from "../app/lib/run-weather-cache";

const T0 = Date.parse("2026-12-29T08:00:00Z") / 1000;
const hourly = (over: Partial<HourlyWeather> = {}): HourlyWeather => ({
  time: [0, 1, 2, 3, 4].map((h) => T0 + h * 3600),
  temperature_2m: [26, 27, 28, 29, 30],
  apparent_temperature: [29, 30, 31, 32, 33],
  relative_humidity_2m: [90, 85, 80, 75, 70],
  dew_point_2m: [24, 24, 24, 24, 24],
  precipitation: [5, 0, 0.3, 0.4, 7],
  weather_code: [0, 1, 2, 3, 61],
  wind_speed_10m: [10, 10, 10, 10, 10],
  ...over,
});

test("média durante a corrida, com largada e chegada entre as horas cheias", () => {
  const weather = summarizeRunWeather(hourly(), T0 + 1.5 * 3600, 3600);
  assert.ok(weather);
  assert.equal(weather.startTempC, 27.5);
  assert.equal(weather.endTempC, 28.5);
  assert.equal(weather.tempC, 28);
  assert.equal(weather.sky, "parcialmente nublado");
  // A chuva de cada hora é a soma da hora anterior: entram só as horas 2 e 3.
  assert.equal(weather.rainMm, 0.7);
});

test("sem dado na janela da corrida, não inventa clima", () => {
  assert.equal(summarizeRunWeather(hourly({ temperature_2m: [26, 27, null, 29, 30] }), T0 + 1.5 * 3600, 3600), null);
  assert.equal(summarizeRunWeather(hourly(), T0 + 30 * 3600, 3600), null);
  assert.equal(summarizeRunWeather(hourly({ dew_point_2m: [null, null, null, null, null] }), T0, 3600)?.dewPointC, null);
});

test("efeito do calor: temperatura + ponto de orvalho em °F", () => {
  assert.deepEqual(computeHeatImpact({ tempC: 10, dewPointC: 8 }), { minPct: 0, maxPct: 0, extreme: false });
  // 27,8 °C e 24 °C: 82 + 75 = 157.
  assert.deepEqual(computeHeatImpact({ tempC: 27.8, dewPointC: 24 }), { minPct: 4.5, maxPct: 6, extreme: false });
  assert.equal(computeHeatImpact({ tempC: 42, dewPointC: 28 })?.extreme, true);
  assert.equal(computeHeatImpact({ tempC: 27, dewPointC: null }), null);

  const cool = coolDayPace(327, { minPct: 4.5, maxPct: 6, extreme: false });
  assert.equal(Math.round(cool.fastSec), 308);
  assert.equal(Math.round(cool.slowSec), 313);
});

test("consulta: coordenada arredondada, histórico para o que é antigo, dois dias ao virar a meia-noite", () => {
  const recent = buildWeatherUrl([-7.123456, -34.876543], T0, 3600, T0 + 86_400);
  const recentUrl = new URL(recent.url);
  assert.equal(recentUrl.host, "api.open-meteo.com");
  assert.equal(recentUrl.searchParams.get("latitude"), "-7.12");
  assert.equal(recentUrl.searchParams.get("longitude"), "-34.88");

  const late = Date.parse("2026-10-08T22:30:00Z") / 1000;
  const old = buildWeatherUrl([-15.8, -47.9], late, 3600, T0);
  assert.equal(old.isOld, true);
  const oldUrl = new URL(old.url);
  assert.equal(oldUrl.host, "archive-api.open-meteo.com");
  assert.equal(oldUrl.searchParams.get("start_date"), "2026-10-08");
  assert.equal(oldUrl.searchParams.get("end_date"), "2026-10-09");
});

test("códigos do céu", () => {
  assert.equal(skyLabel(0), "céu limpo");
  assert.equal(skyLabel(53), "garoa");
  assert.equal(skyLabel(81), "chuva");
  assert.equal(skyLabel(null), null);
});
