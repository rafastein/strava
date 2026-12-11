import test from "node:test";
import assert from "node:assert/strict";

import {
  buildProjection,
  buildWeeklyVolume,
  getMondayKey,
  getVolumeWeekKey,
  projectVolume,
} from "../app/lib/weekly-volume";

const run = (date: string, km: number, type = "Run") => ({
  type,
  distance: km * 1000,
  start_date_local: `${date}T07:30:00Z`,
});

// Corridas reais de 9/11 a 10/12/2026 (Strava).
const ACTIVITIES = [
  run("2026-11-10", 9.504), run("2026-11-12", 8.444), run("2026-11-15", 21.2314),
  run("2026-11-17", 8.506), run("2026-11-19", 10.328), run("2026-11-21", 7.0386), run("2026-11-22", 21.377),
  run("2026-11-24", 10.0054), run("2026-11-26", 10.0097), run("2026-11-28", 14.009), run("2026-11-29", 5.1438),
  run("2026-12-01", 9.6045), run("2026-12-02", 6.1819), run("2026-12-03", 9.5048), run("2026-12-05", 7.9508),
  run("2026-12-07", 15.005), run("2026-12-08", 9.2262), run("2026-12-10", 10.406),
  run("2026-12-09", 12, "Ride"),
];

test("segunda-feira da semana, inclusive no domingo e na virada do ano", () => {
  assert.equal(getMondayKey("2026-12-13"), "2026-12-07");
  assert.equal(getMondayKey("2026-12-07"), "2026-12-07");
  assert.equal(getMondayKey("2027-01-01"), "2026-12-28");
});

test("dia marcado conta na semana anterior", () => {
  assert.equal(getVolumeWeekKey("2026-12-07", ["2026-12-07"]), "2026-11-30");
  assert.equal(getVolumeWeekKey("2026-12-08", ["2026-12-07"]), "2026-12-07");
});

test("volume semanal e média de 4 semanas batem com o Strava", () => {
  const weeks = buildWeeklyVolume(ACTIVITIES, "2026-12-11", { historyWeeks: 4, shiftToPreviousWeek: ["2026-12-07"] });
  const km = weeks.map((week) => Number(week.km.toFixed(1)));
  assert.deepEqual(weeks.map((week) => week.startKey), ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"]);
  assert.deepEqual(km, [39.2, 47.2, 39.2, 48.2, 19.6]);
  const lastClosed = weeks[3];
  assert.equal(Number(lastClosed.rollingAvgKm?.toFixed(1)), 43.5);
  assert.equal(weeks[4].isCurrent, true);
  assert.equal(weeks[4].rollingAvgKm, null);
  // Antes de 9/11 não há corridas na lista: a média da primeira semana conta zeros.
  assert.equal(Number(weeks[0].rollingAvgKm?.toFixed(1)), 9.8);
});

test("sem o dia marcado, o treino de segunda fica na semana atual", () => {
  const weeks = buildWeeklyVolume(ACTIVITIES, "2026-12-11", { historyWeeks: 4, shiftToPreviousWeek: [] });
  assert.equal(Number(weeks[3].km.toFixed(1)), 33.2);
  assert.equal(Number(weeks[4].km.toFixed(1)), 34.6);
});

test("projeção sobe a cada semana e alivia na quarta", () => {
  const seven = projectVolume(48.2, 0.07, 6, 4, 0.2).map((km) => Number(km.toFixed(1)));
  assert.deepEqual(seven, [51.6, 55.2, 59.0, 47.2, 63.2, 67.6]);
  const ten = projectVolume(48.2, 0.1, 6, 4, 0.2).map((km) => Number(km.toFixed(1)));
  assert.deepEqual(ten, [53.0, 58.3, 64.2, 51.3, 70.6, 77.6]);
});

test("semanas projetadas começam na semana atual e marcam a leve", () => {
  const projection = buildProjection(48.2, "2026-12-07", { rates: [0.07, 0.1], weeks: 5, deloadEvery: 4, deloadCut: 0.2 });
  assert.deepEqual(projection.map((week) => week.startKey), ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"]);
  assert.deepEqual(projection.map((week) => week.isDeload), [false, false, false, true, false]);
  assert.equal(projection[0].kmByRate.length, 2);
});
