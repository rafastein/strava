import assert from "node:assert/strict";
import test from "node:test";
import { computeHrDrift, computeRunDrift, describeDrift } from "../app/lib/hr-drift";

function run(seconds: number, speed: (t: number) => number, hr: (t: number) => number, grade: (t: number) => number = () => 0) {
  const time = [0];
  const distance = [0];
  const heartrate = [hr(0)];
  const altitude = [100];
  for (let t = 1; t <= seconds; t += 1) {
    time.push(t);
    distance.push(distance[t - 1] + speed(t));
    heartrate.push(hr(t));
    altitude.push(altitude[t - 1] + speed(t) * grade(t));
  }
  return { time, distance, heartrate, altitude };
}

test("mesma velocidade com FC 10% maior dá cerca de 9% de deriva", () => {
  const middle = 600 + (6000 - 600) / 2;
  const drift = computeHrDrift(run(6000, () => 3, (t) => (t < middle ? 140 : 154)));
  assert.ok(drift);
  assert.ok(Math.abs(drift.driftPct - 9.1) < 0.4, String(drift.driftPct));
  assert.deepEqual(drift.first, { paceSec: 333, hr: 140 });
  assert.equal(drift.steady, true);
});

test("ritmo e FC constantes não têm deriva, nem com pico no começo", () => {
  assert.equal(computeHrDrift(run(5400, () => 3, (t) => (t < 500 ? 185 : 145)))?.driftPct, 0);
});

test("subida na segunda metade não vira deriva", () => {
  // 3 m/s no plano e, a 3% de subida, a velocidade de mesmo custo energético.
  const cost = (g: number) => 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
  const slow = (3 * cost(0)) / cost(0.03);
  const drift = computeHrDrift(run(6000, (t) => (t < 3300 ? 3 : slow), () => 150, (t) => (t < 3300 ? 0 : 0.03)));
  assert.ok(drift && Math.abs(drift.driftPct) < 0.5, String(drift?.driftPct));
});

test("parada no meio não conta", () => {
  const drift = computeHrDrift(run(6000, (t) => (t > 4000 && t < 4300 ? 0 : 3), (t) => (t > 4000 && t < 4300 ? 100 : 150)));
  assert.ok(drift && Math.abs(drift.driftPct) < 0.3, String(drift?.driftPct));
});

test("tiros longos são marcados como não contínuos", () => {
  assert.equal(computeHrDrift(run(6000, (t) => (Math.floor(t / 500) % 2 ? 4.2 : 2.6), () => 160))?.steady, false);
});

test("sem FC ou com menos de 1 h não calcula", () => {
  assert.equal(computeHrDrift(run(3000, () => 3, () => 150)), null);
  assert.equal(computeHrDrift({ ...run(6000, () => 3, () => 150), heartrate: [] }), null);
});

test("faixas de leitura", () => {
  assert.deepEqual([-1, 4.9, 5, 7.9, 8].map((value) => describeDrift(value).label), ["Baixa", "Baixa", "Moderada", "Moderada", "Alta"]);
});

test("página da corrida: 5K entra como corrida curta, longo segue a conta clássica", () => {
  const short = computeRunDrift(run(1200, () => 4.1, (t) => (t < 720 ? 170 : 180)));
  assert.ok(short?.short);
  assert.equal(short.warmupSec, 240);
  assert.ok(short.driftPct > 4 && short.driftPct < 7, String(short.driftPct));
  const long = run(6000, () => 3, (t) => 140 + t / 500);
  assert.deepEqual(computeRunDrift(long), { ...computeHrDrift(long), short: false, warmupSec: 600 });
  assert.equal(computeRunDrift(run(600, () => 4, () => 170)), null);
  assert.equal(computeRunDrift({ time: [], distance: [], heartrate: [] }), null);
});
