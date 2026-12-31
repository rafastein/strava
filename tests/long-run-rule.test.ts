import assert from "node:assert/strict";
import test from "node:test";
import { isLongRun, isRaceOnly } from "../app/lib/long-run-rule";
import { getLongRunsFromActivities } from "../app/lib/strava-long-runs";

const MIN = 60;

test("longão pelo nome ou por 70 min, sem as provas", () => {
  assert.equal(isLongRun({ name: "Corrida matinal", moving_time: 84 * MIN }), true);
  assert.equal(isLongRun({ name: "Corrida matinal", moving_time: 69 * MIN }), false);
  assert.equal(isLongRun({ name: "Longão", moving_time: 60 * MIN }), true);
  assert.equal(isLongRun({ name: "Prova: Meia Maratona Monumental", moving_time: 108 * MIN }), false);
  assert.equal(isLongRun({ name: "Prova/Longão: Brooks Run The Bridge", moving_time: 98 * MIN }), true);
  assert.equal(isLongRun({ name: "Prova/Longão - Wings For Life", moving_time: 96 * MIN, workout_type: 1 }), true);
  assert.equal(isLongRun({ name: "Meia sem marcador", moving_time: 100 * MIN, workout_type: 1 }), false);
  assert.equal(isRaceOnly({ name: "Corrida matinal" }), false);
});

test("somas do dia: nem aquecimento + prova, nem manhã + tarde curtas; 16 km em duas partes, sim", async () => {
  const run = (id: number, name: string, day: string, km: number, minutes: number) => ({
    id, name, type: "Run", distance: km * 1000, moving_time: minutes * MIN,
    start_date: `${day}T10:00:0${id}Z`, start_date_local: `${day}T07:00:0${id}Z`, location_city: "Brasília", location_state: "DF",
  });
  const longRuns = await getLongRunsFromActivities([
    run(1, "Corrida matinal", "2026-08-01", 2, 12),
    run(2, "Prova: Meia Maratona Chapada dos Veadeiros", "2026-08-01", 21.1, 104),
    run(3, "Corrida matinal", "2026-10-10", 8, 42),
    run(4, "Corrida matinal", "2026-10-10", 8, 42),
    run(6, "Corrida matinal", "2026-10-24", 10, 52),
    run(7, "Corrida da tarde", "2026-10-24", 4, 33),
    run(5, "Prova/Longão: BSB Half", "2026-07-19", 28, 148),
  ]);
  assert.deepEqual(longRuns.map((item) => item.date.slice(0, 10)), ["2026-10-10", "2026-07-19"]);
});
