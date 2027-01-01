import assert from "node:assert/strict";
import test from "node:test";

import { keepSavedDetail } from "../app/lib/coros-sync";
import { parseCorosCourseDescription } from "../app/lib/coros-workout-details";
import { amountLabel, describeGrade, gradeIntervals, paceMarkerPosition, parsePaceRange, type GradeLap } from "../app/lib/interval-grade";
import { normalizeStructuredWorkout } from "../app/lib/planned-workout";

const Z1 = "Intensidade Z1 - Leve (Pace: 05:44 a 07:22 min/km | Velocidade: 8,14 a 10,47 km/h)";
const Z2 = "Intensidade Z2 - Leve/Moderada (Pace: 04:32 a 05:44 min/km | Velocidade: 10,47 a 13,23 km/h)";
const Z3 = "Intensidade Z3 - Moderada (Pace: 04:03 a 04:32 min/km | Velocidade: 13,23 a 14,83 km/h)";
const Z4 = "Intensidade Z4 - Moderada/Forte (Pace: 03:49 a 04:03 min/km | Velocidade: 14,83 a 15,70 km/h)";

const steps = (text: string) => parseCorosCourseDescription(text).steps;
const laps = (rows: Array<[number, number]>): GradeLap[] =>
  rows.map(([distance, time]) => ({ distance, moving_time: time, elapsed_time: time, average_heartrate: 150 }));

// Treino e voltas reais de 06/10/2026.
const EXTENSIVO = steps(
  `1. Aquecer por 5min - ${Z1}\n\n2. Aquecer por 5min - ${Z2}\n\n3.  Repetir 6x\n- Correr por 3min - ${Z3}\n- Correr por 2min - ${Z1} - Recuperação\n\n4. Desaquecer por 5min - ${Z1}`,
);
const EXTENSIVO_LAPS: Array<[number, number]> = [
  [806.6, 300], [971.6, 300], [693.5, 180], [338.2, 120], [691.3, 180], [313.3, 120], [691.8, 180], [303.4, 120],
  [692.9, 180], [334.5, 120], [691.7, 180], [325.2, 120], [693.7, 180], [317.7, 120], [837, 300],
];

test("6x3min de 06/10: os seis tiros e as seis recuperações na faixa", () => {
  const grade = gradeIntervals(EXTENSIVO, laps(EXTENSIVO_LAPS));
  assert.ok(grade);
  assert.deepEqual(grade.work, { inRange: 6, fast: 0, slow: 0, total: 6 });
  assert.deepEqual(grade.recovery, { inRange: 6, fast: 0, slow: 0, total: 6 });
  assert.equal(grade.groups.length, 1);
  assert.equal(grade.groups[0].title, "6× 3 min");
  assert.equal(Math.floor(grade.groups[0].reps[0].paceSec as number), 259); // 4:19
  assert.equal(describeGrade(grade), "Todos dentro da faixa pedida.");
});

test("10x(400 + 200 + 1min) de 08/10: dois grupos, mesmo sem o desaquecimento", () => {
  const plan = steps(
    `1. Aquecer por 1km - ${Z1}\n\n2. Aquecer por 1,5km - ${Z2}\n\n3.  Repetir 10x\n- Correr por 400m - ${Z3}\n- Correr por 200m - ${Z2}\n- Descansar por 1min - Caminhada\n\n4. Desaquecer por 1km - ${Z1}`,
  );
  const rows: Array<[number, number]> = [[1000, 358], [1500, 465]];
  for (const [fast, easy] of [[103, 62], [103, 62], [103, 64], [103, 63], [103, 63], [103, 62], [104, 63], [102, 62], [102, 63], [102, 63]]) {
    rows.push([400, fast], [200, easy], [100, 60]);
  }
  rows.push([4, 5]);
  const grade = gradeIntervals(plan, laps(rows));
  assert.ok(grade);
  assert.deepEqual(grade.groups.map((group) => [group.title, group.reps.length]), [["10× 400 m", 10], ["10× 200 m", 10]]);
  assert.deepEqual(grade.work, { inRange: 20, fast: 0, slow: 0, total: 20 });
  assert.equal(grade.recovery, null); // a caminhada não tem faixa
});

test("tiros fora da faixa: diz para que lado e quanto", () => {
  const plan = steps(`1.  Repetir 4x\n- Correr por 300m - ${Z4}\n- Correr por 300m - ${Z1}`);
  // 3:33 (rápido), 3:50, 4:13 (lento), 3:47: 68 s, no limite do arredondamento do relógio.
  const grade = gradeIntervals(plan, laps([[300, 64], [300, 120], [300, 69], [300, 90], [300, 76], [300, 120], [300, 68.3], [300, 120]]));
  assert.ok(grade);
  assert.deepEqual(grade.groups[0].reps.map((rep) => [rep.status, rep.offSec]), [["rapido", 16], ["dentro", 0], ["lento", 10], ["dentro", 0]]);
  assert.deepEqual(grade.recovery, { inRange: 3, fast: 1, slow: 0, total: 4 });
  assert.equal(describeGrade(grade), "Fora da faixa: 1 mais rápido que o pedido, 1 mais lento.");
});

test("treino interrompido: o tiro que faltou conta como sem volta", () => {
  const grade = gradeIntervals(EXTENSIVO, laps(EXTENSIVO_LAPS.slice(0, 11)));
  assert.ok(grade);
  assert.equal(grade.work.inRange, 5);
  assert.equal(grade.groups[0].reps.at(-1)?.status, "sem-volta");
  assert.equal(describeGrade(grade), "Fora da faixa: 1 sem volta no relógio.");
});

test("voltas que não seguem o treino não recebem nota", () => {
  assert.equal(gradeIntervals(EXTENSIVO, laps(Array.from({ length: 9 }, () => [1000, 330] as [number, number]))), null);
  assert.equal(gradeIntervals(EXTENSIVO, []), null);
  assert.equal(gradeIntervals(steps(`1. Correr por 8km - ${Z2}`), laps([[8000, 2600]])), null);
  assert.equal(gradeIntervals([], laps(EXTENSIVO_LAPS)), null);
});

test("tiro em subida não é julgado pelo pace", () => {
  const plan = steps(
    `1.  Repetir 2x\n- Correr por 150m - ${Z4} - Subida\n- Correr por 150m - ${Z1} - Descida. Recuperacao\n- Caminhar por 1min - Recuperacao ativa`,
  );
  const stored = normalizeStructuredWorkout({ date: "2027-01-21", title: "x", source: "coros", steps: plan }).steps;
  const grade = gradeIntervals(stored, laps([[150, 42], [150, 60], [70, 60], [150, 43], [150, 60], [70, 60]]));
  assert.ok(grade);
  assert.equal(grade.work.total, 0);
  assert.equal(grade.groups[0].uphill, true);
  assert.deepEqual(grade.groups[0].reps.map((rep) => rep.status), ["subida", "subida"]);
  assert.match(describeGrade(grade), /^Tiros em subida/);
});

test("pirâmide com 'Pace (05:30 a 05:45 min/km)': cada bloco com a sua faixa", () => {
  const plan = steps(
    "1. Aquecer por 1,5km - Intensidade Z1 - Leve (05:44 a 07:22 min/km)\n\n2.  Repetir 1x\n- Correr por 3km - Pace  (05:30 a 05:45 min/km)\n- Correr por 3km - Pace  (05:15 a 05:25 min/km)\n- Correr por 2km - Pace  (05:00 a 05:10 min/km)",
  );
  assert.equal(plan[0].target, "05:44–07:22/km");
  assert.equal(plan[1].children?.[0].label, "Correr por 3km");
  assert.equal(plan[1].children?.[0].target, "05:30–05:45/km");

  const grade = gradeIntervals(plan, laps([[1500, 570], [3000, 1010], [3000, 930], [2000, 610]]));
  assert.ok(grade);
  assert.equal(grade.groups.length, 1);
  assert.equal(grade.groups[0].range, null);
  assert.deepEqual(grade.groups[0].reps.map((rep) => [rep.label, rep.status]), [["3 km", "dentro"], ["3 km", "rapido"], ["2 km", "dentro"]]);
});

test("27 s contra 27 s: o segundo de tolerância não embaralha tiro e recuperação", () => {
  const plan = steps(`1.  Repetir 3x\n- Correr por 27seg - ${Z4}\n- Correr por 27seg - ${Z1}`);
  const grade = gradeIntervals(plan, laps([[115, 27], [70, 27], [116, 27], [71, 27], [114, 27], [70, 27]]));
  assert.deepEqual(grade?.work, { inRange: 3, fast: 0, slow: 0, total: 3 });
});

test("faixa, rótulo e posição na régua", () => {
  const range = parsePaceRange("04:03–04:32/km");
  assert.deepEqual(range, { fastSec: 243, slowSec: 272 });
  assert.equal(parsePaceRange(null), null);
  assert.equal(amountLabel({ label: "x", durationMin: 0.45 }), "27 s");
  assert.equal(amountLabel({ label: "x", distanceKm: 1.5 }), "1,5 km");
  assert.ok(range);
  assert.equal(paceMarkerPosition(272, range), 33.3);
  assert.equal(paceMarkerPosition(243, range), 66.7);
  assert.equal(paceMarkerPosition(600, range), 2);
});

test("sincronização não perde a prescrição quando o treino é concluído", () => {
  const base = normalizeStructuredWorkout({ date: "2026-12-29", title: "29/12 Ter - Intervalado", source: "coros", distanceKm: 10 });
  const description = `1.  Repetir 2x\n- Correr por 100m - ${Z4}\n- Correr por 400m - ${Z2}`;
  const previous = { ...base, steps: [], raw: { corosCourse: { name: base.title, description } } };

  const kept = keepSavedDetail({ ...base, loadTl: 90 }, previous);
  assert.equal(kept.steps[0].children?.length, 2);
  assert.equal(kept.loadTl, 90);
  // A próxima sincronização precisa encontrar a prescrição de novo.
  assert.equal(keepSavedDetail(base, kept).steps.length, 1);

  assert.equal(keepSavedDetail(base, { ...previous, title: "outro treino" }).steps.length, 0);
  assert.equal(keepSavedDetail(base, null).steps.length, 0);
});
