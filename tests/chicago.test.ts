import assert from "node:assert/strict";
import test from "node:test";
import {
  CHICAGO_GOAL_PACE_SEC_PER_KM,
  CHICAGO_GOAL_TIME_SEC,
  CHICAGO_PACE_GOALS,
  paceForGoal,
  buildChicagoPacePlan,
  buildChicagoPacePlanMiles,
  paceSecPerMile,
  compareWithChicagoGoal,
  formatGap,
  formatRaceClock,
  getChicagoCycleStatus,
  getChicagoRoad,
} from "../app/lib/chicago";
import { formatPace } from "../app/lib/format";
import {
  DEFAULT_MANAGED_RACES,
  getUpcomingBrazilManagedRaces,
  isBrazilManagedRace,
} from "../app/lib/race-calendar";

test("Chicago: fase de base antes do ciclo específico", () => {
  const status = getChicagoCycleStatus("2026-12-08");
  assert.ok(status);
  assert.equal(status.phase, "base");
  assert.equal(status.daysToRace, 306);
  assert.equal(status.weeksToRace, 44);
  assert.equal(status.daysToCycleStart, 181);
  assert.equal(status.cycleWeek, null);
  assert.equal(status.cycleProgress, 0);
});

test("Chicago: semanas do ciclo específico, polimento e dia da prova", () => {
  assert.equal(getChicagoCycleStatus("2027-06-07")?.phase, "specific");
  assert.equal(getChicagoCycleStatus("2027-06-07")?.cycleWeek, 1);
  assert.equal(getChicagoCycleStatus("2027-06-13")?.cycleWeek, 1);
  assert.equal(getChicagoCycleStatus("2027-06-14")?.cycleWeek, 2);
  assert.equal(getChicagoCycleStatus("2027-09-20")?.phase, "taper");
  assert.equal(getChicagoCycleStatus("2027-09-20")?.cycleWeek, 16);
  const raceDay = getChicagoCycleStatus("2027-10-10");
  assert.equal(raceDay?.phase, "race-day");
  assert.equal(raceDay?.cycleWeek, 18);
  assert.equal(raceDay?.cycleProgress, 1);
  assert.equal(getChicagoCycleStatus("2027-10-11")?.phase, "done");
  assert.equal(getChicagoCycleStatus("data ruim"), null);
});

test("Chicago: passagens a 4:58/km fecham abaixo de 3:30", () => {
  const plan = buildChicagoPacePlan();
  assert.deepEqual(plan.map((checkpoint) => checkpoint.label), [
    "5 km", "10 km", "15 km", "20 km", "Meia", "25 km", "30 km", "35 km", "40 km", "Chegada",
  ]);
  assert.equal(formatRaceClock(plan[0].elapsedSec), "24:50");
  assert.equal(formatRaceClock(plan[4].elapsedSec), "1:44:47");
  const finish = plan[plan.length - 1];
  assert.equal(formatRaceClock(finish.elapsedSec), "3:29:34");
  assert.ok(finish.elapsedSec < CHICAGO_GOAL_TIME_SEC);
});

test("Chicago: projeção comparada com a meta", () => {
  const behind = compareWithChicagoGoal(305);
  assert.ok(behind);
  assert.equal(behind.onTarget, false);
  assert.equal(behind.projectedSec, 12869);
  assert.equal(behind.gapSec, 269);
  assert.equal(formatGap(behind.gapSec), "4 min 29 s");

  const ahead = compareWithChicagoGoal(295);
  assert.equal(ahead?.onTarget, true);
  assert.ok((ahead?.gapSec ?? 0) < 0);

  assert.equal(compareWithChicagoGoal(null), null);
  assert.equal(compareWithChicagoGoal(0), null);
});

test("Chicago entra no calendário como prova-alvo fora do Brasil", () => {
  const chicago = DEFAULT_MANAGED_RACES.find((race) => race.id === "2027-10-10-chicago");
  assert.ok(chicago);
  assert.equal(chicago.isGoal, true);
  assert.equal(chicago.href, "/chicago");
  assert.equal(isBrazilManagedRace(chicago), false);
  assert.ok(!getUpcomingBrazilManagedRaces(DEFAULT_MANAGED_RACES, "2026-12-08").some((race) => race.name === "Chicago"));
});

test("Chicago: passagens por milha a 8:00/mi", () => {
  assert.equal(paceSecPerMile(), 480);
  const plan = buildChicagoPacePlanMiles();
  assert.equal(plan.length, 28);
  assert.equal(plan[0].label, "Milha 1");
  assert.equal(formatRaceClock(plan[0].elapsedSec), "8:00");
  assert.equal(plan[13].label, "Meia");
  assert.equal(formatRaceClock(plan[13].elapsedSec), "1:44:47");
  assert.equal(formatRaceClock(plan[26].elapsedSec), "3:27:49");
  assert.equal(plan[27].label, "Chegada");
  assert.equal(formatRaceClock(plan[27].elapsedSec), "3:29:34");
});

test("Chicago: metas do quadro fecham abaixo do tempo-alvo", () => {
  const expected: Record<string, [string, string]> = {
    sub300: ["4:15/km", "2:59:20"],
    sub310: ["4:30/km", "3:09:53"],
    sub320: ["4:44/km", "3:19:43"],
    sub330: ["4:58/km", "3:29:34"],
  };
  for (const goal of CHICAGO_PACE_GOALS) {
    const pace = paceForGoal(goal.goalTimeSec);
    const plan = buildChicagoPacePlan(pace);
    const finish = plan[plan.length - 1].elapsedSec;
    assert.ok(finish < goal.goalTimeSec, goal.label);
    assert.ok(goal.goalTimeSec - finish < 60, `${goal.label} não deve sobrar folga demais`);
    assert.deepEqual([formatPace(pace), formatRaceClock(finish)], expected[goal.key]);
  }
  assert.equal(paceForGoal(CHICAGO_GOAL_TIME_SEC), CHICAGO_GOAL_PACE_SEC_PER_KM);
});

test("caminho até Chicago: começa no dia do sorteio e termina na prova", () => {
  const start = getChicagoRoad("2026-12-08");
  assert.ok(start);
  assert.equal(start.progress, 0);
  assert.deepEqual(start.segments.map((segment) => segment.id), ["base", "specific", "taper"]);
  assert.ok(Math.abs(start.segments.reduce((sum, segment) => sum + segment.share, 0) - 1) < 1e-9);

  // No primeiro dia do ciclo, o marcador está no fim do trecho de base.
  const cycle = getChicagoRoad("2027-06-07");
  assert.ok(Math.abs((cycle?.progress ?? 0) - start.segments[0].share) < 1e-9);
  assert.equal(getChicagoRoad("2027-10-10")?.progress, 1);
  assert.equal(getChicagoRoad("2026-12-01")?.progress, 0);
  assert.equal(getChicagoRoad("2027-01-01")?.progress, 24 / 306);
  assert.equal(getChicagoRoad("2028-01-01")?.progress, 1);
});
