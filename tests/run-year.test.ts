import assert from "node:assert/strict";
import test from "node:test";

import { buildRunYear, kmLevel, parseYear } from "../app/lib/run-year";
import type { StravaActivitySummary } from "../app/lib/strava-client";
import { isRaceLikeActivity } from "../app/lib/strava-races";

const run = (date: string, km: number, over: Partial<StravaActivitySummary> = {}) =>
  ({ id: 1, name: "Corrida", type: "Run", distance: km * 1000, moving_time: km * 330, start_date_local: `${date}T06:00:00Z`, start_date: `${date}T09:00:00Z`, ...over }) as StravaActivitySummary;

test("ano inteiro: dias, semana começando na segunda e ano bissexto", () => {
  const y2027 = buildRunYear([], 2027);
  assert.equal(y2027.months.length, 12);
  assert.equal(y2027.months[0].offset, 4); // 01/01/2027 é sexta
  assert.equal(y2027.months[1].days.length, 28);
  assert.equal(buildRunYear([], 2028).months[1].days.length, 29);
  assert.equal(y2027.longestStreak, 0);
});

test("soma o dia, separa o ano pela data local e conta a maior sequência", () => {
  const year = buildRunYear(
    [
      run("2026-01-31", 5), run("2026-02-01", 6), run("2026-02-01", 4, { id: 2 }), run("2026-02-02", 20), run("2026-02-10", 3),
      run("2025-12-31", 50), run("2027-01-01", 50),
    ],
    2026,
  );
  assert.equal(year.km, 38);
  assert.equal(year.runs, 5);
  assert.equal(year.activeDays, 4);
  assert.equal(year.longestStreak, 3);
  assert.deepEqual([year.months[1].days[0].km, year.months[1].days[0].level, year.months[1].days[0].runs.length], [10, 2, 2]);
});

test("prova: pelo nome, pela marca do Strava ou pelo calendário", () => {
  const year = buildRunYear(
    [run("2026-03-01", 5, { name: "Prova: 5k" }), run("2026-03-02", 10, { workout_type: 1 }), run("2026-03-03", 21, { name: "Meia" }), run("2026-03-04", 8)],
    2026,
    (activity) => isRaceLikeActivity(activity, [{ dateKey: "2026-03-03", distanceKm: 21.1 }]),
  );
  assert.deepEqual(year.months[2].days.slice(0, 4).map((day) => day.race), [true, true, true, false]);
  assert.equal(year.races, 3);
});

test("corrida privada conta no total, sem nome nem link", () => {
  const [hidden] = buildRunYear([run("2026-03-01", 5, { name: "Prova: segredo", private: true })], 2026, () => true).months[2].days[0].runs;
  assert.deepEqual([hidden.id, hidden.name, hidden.race], [null, "Corrida privada", false]);
});

test("tons e ano da URL", () => {
  assert.deepEqual([0, 3, 7, 12, 17.9, 18, 42].map(kmLevel), [0, 1, 2, 3, 3, 4, 4]);
  assert.equal(parseYear("2025", 2023, 2027), 2025);
  for (const bad of ["2022", "2028", "abc", undefined, ["2025"]]) assert.equal(parseYear(bad, 2023, 2027), null);
});
