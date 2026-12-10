import assert from "node:assert/strict";
import test from "node:test";
import { buildGearRecommendationSummaries, isGearInRotation } from "../app/lib/equipment-strava-summary";
import type { StravaActivitySummary, StravaGear } from "../app/lib/strava-client";

const shoes: StravaGear[] = [
  { id: "g32852031", name: "ASICS Superblast 3" },
  { id: "g22897245", name: "361 Flame RS", retired: true },
];

test("tênis aposentado no Strava sai do rodízio", () => {
  assert.equal(isGearInRotation("g32852031", shoes, true), true);
  assert.equal(isGearInRotation("g22897245", shoes, true), false);
  // Some da lista de shoes do atleta (o Strava pode omitir os aposentados): também sai.
  assert.equal(isGearInRotation("g24261597", shoes, true), false);
});

test("sem a lista do Strava, mantém quem tem atividade", () => {
  assert.equal(isGearInRotation("g22897245", [], true), true);
  assert.equal(isGearInRotation("g22897245", [], false), false);
});

test("recomendação não sugere tênis aposentado", () => {
  const activities = [
    { id: 1, type: "Run", sport_type: "Run", distance: 10000, moving_time: 3000, start_date: "2026-06-17T10:00:00Z", start_date_local: "2026-06-17T07:00:00Z", gear_id: "g22897245" },
    { id: 2, type: "Run", sport_type: "Run", distance: 12000, moving_time: 3600, start_date: "2026-12-08T10:00:00Z", start_date_local: "2026-12-08T07:00:00Z", gear_id: "g32852031" },
  ] as unknown as StravaActivitySummary[];
  const ids = buildGearRecommendationSummaries(activities, shoes).map((gear) => gear.gearId);
  assert.deepEqual(ids, ["g32852031"]);
});
