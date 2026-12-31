import assert from "node:assert/strict";
import test from "node:test";
import { buildLoadProjection, calibrateLoadScale, type PlannedLoadDay } from "../app/lib/load-projection";
import { addDaysToDateKey, calcTrainingLoad, type DayLoad } from "../app/lib/training-load";

const TODAY = "2026-12-31";
const day = (date: string, load: number, ctl = 40, atl = 40): DayLoad => ({ date, load, ctl, atl, tsb: 0, ratio: 1, status: "productive" });
const plan = (date: string, distanceKm: number | null, loadTl: number | null, isKey = false): PlannedLoadDay => ({ date, title: "Treino", distanceKm, loadTl, isKey });

/** 30 dias de histórico; treino de 10 km, 100 TL previstos e 60 medidos a cada 2 dias. */
const history = Array.from({ length: 30 }, (_, i) => day(addDaysToDateKey(TODAY, i - 29), i % 2 ? 60 : 0));
const kmByDate = Object.fromEntries(history.filter((item) => item.load > 0).map((item) => [item.date, 10]));
const pastPlan = history.filter((item) => item.load > 0).map((item) => plan(item.date, 10, 100));

test("calibra a carga do COROS pelos dias com a distância cumprida", () => {
  assert.deepEqual(calibrateLoadScale(pastPlan, history, kmByDate), { scale: 0.6, days: 15 });
  // Treino pela metade não serve para calibrar; poucos dias caem no padrão.
  const half = Object.fromEntries(Object.keys(kmByDate).map((date) => [date, 5]));
  assert.deepEqual(calibrateLoadScale(pastPlan, history, half), { scale: 0.63, days: 0 });
});

test("projeção continua a mesma conta da série medida", () => {
  const options = { thresholdPaceSecPerKm: 260, hrMax: 184, hrRest: 54, lthr: 165, warmupDays: 0 };
  const run = (id: number, date: string) => ({ id, type: "Run", start_date_local: `${date}T07:00:00Z`, moving_time: 3600, distance: 11000, average_heartrate: 150 });
  const runs = Array.from({ length: 20 }, (_, i) => run(i, addDaysToDateKey(TODAY, i - 19)));
  const measured = calcTrainingLoad(runs, { ...options, displayDays: 20, today: TODAY });
  const load = measured[19].load;
  const later = calcTrainingLoad([...runs, run(99, "2027-01-01")], { ...options, displayDays: 21, today: "2027-01-01" });
  const projection = buildLoadProjection({ history: measured, plan: [plan("2027-01-01", 11, load / 0.63)], races: [], kmByDate: {} });
  assert.ok(projection);
  assert.ok(Math.abs(projection.days[0].ctl - later[20].ctl) < 0.15);
  assert.ok(Math.abs(projection.days[0].tsb - later[20].tsb) < 0.15);
});

test("para no último treino publicado e separa a prova que fica além", () => {
  const projection = buildLoadProjection({
    history,
    plan: [...pastPlan, plan("2027-01-02", 17, 170), plan("2027-01-05", 3, null, true), plan("2027-01-09", 15, 142)],
    races: [{ name: "Prova no plano", dateKey: "2027-01-09" }, { name: "Recife", dateKey: "2027-03-07" }],
    kmByDate,
  });
  assert.ok(projection);
  assert.equal(projection.days[0].date, "2027-01-01");
  assert.equal(projection.endKey, "2027-01-09");
  assert.equal(projection.days.length, 9);
  assert.equal(projection.days[1].load, 102);
  assert.equal(projection.days[4].load, 18); // sem carga do COROS: 3 km × 6 por km
  assert.equal(projection.estimatedWorkouts, 1);
  assert.deepEqual(projection.keyDays.map((item) => item.name), ["Treino", "Prova no plano"]);
  assert.equal(projection.raceBeyondPlan?.name, "Recife");
  assert.deepEqual(projection.weeks.map((week) => [week.startKey, week.endKey]), [["2027-01-01", "2027-01-03"], ["2027-01-04", "2027-01-09"]]);
  assert.equal(projection.adherencePct, 100);
  assert.equal(projection.ctlAtAdherence, null);
});

test("treino de hoje: pendente entra na projeção, já feito não conta duas vezes", () => {
  const pending = [...history.slice(0, -1), day(TODAY, 0)];
  const future = [plan(TODAY, 10, 100), plan("2027-01-02", 10, 100)];
  assert.equal(buildLoadProjection({ history: pending, plan: future, races: [], kmByDate: {} })?.days[0].date, TODAY);
  assert.equal(buildLoadProjection({ history, plan: future, races: [], kmByDate: {} })?.days[0].date, "2027-01-01");
  assert.equal(buildLoadProjection({ history, plan: pastPlan, races: [], kmByDate }), null);
});

test("aderência baixa vira um segundo cenário, com forma menor", () => {
  const projection = buildLoadProjection({
    history,
    plan: [...pastPlan, ...pastPlan.map((item) => ({ ...item, distanceKm: 20 })), plan("2027-01-10", 15, 200)],
    races: [],
    kmByDate,
  });
  assert.ok(projection?.adherencePct && projection.adherencePct < 50);
  assert.ok(projection.ctlAtAdherence !== null && projection.ctlAtAdherence < projection.days.at(-1)!.ctl);
});
