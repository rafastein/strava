import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PACE_ZONES,
  ROUTE_HEIGHT,
  ROUTE_WIDTH,
  buildKmSegments,
  buildLapSegments,
  buildRunPoints,
  computePaceZones,
  findExtremes,
  hasIntervals,
  paceBuckets,
  projectRoute,
  segmentBarWidths,
  shiftRoute,
} from "../app/lib/run-detail";

const lap = (distance: number, moving_time: number) => ({ distance, moving_time, average_heartrate: 150.4 });

test("rota cabe no quadro, com o norte para cima", () => {
  const route = projectRoute([[-7.13, -34.82], [-7.11, -34.82], [-7.11, -34.81]]);
  for (const { x, y } of route) {
    assert.ok(x >= 0 && x <= ROUTE_WIDTH);
    assert.ok(y >= 0 && y <= ROUTE_HEIGHT);
  }
  assert.ok(route[1].y < route[0].y, "ir para o norte sobe no desenho");
  assert.ok(route[2].x > route[1].x, "ir para o leste vai para a direita");
  // Sem deslocamento (GPS parado) não quebra.
  assert.deepEqual(projectRoute([[1, 1], [1, 1]]), [{ x: 200, y: 150 }, { x: 200, y: 150 }]);
});

test("ida e volta pela mesma rua ficam em lados opostos", () => {
  const street = [0, 10, 20, 30, 40, 30, 20, 10, 0].map((x) => ({ x, y: 100 }));
  const shifted = shiftRoute(street, 4);
  assert.equal(shifted[1].y, 104);
  assert.equal(shifted[7].y, 96);
  assert.ok(shifted.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)));
});

test("pontos: pace constante e nenhuma coordenada na saída", () => {
  const n = 1201;
  const time = Array.from({ length: n }, (_, i) => i);
  const distance = time.map((t) => t * 4);
  const latlng = time.map((t) => [-7.1 + t * 1e-5, -34.8] as [number, number]);
  const points = buildRunPoints({ time, distance, latlng, heartrate: time.map(() => 160) }, 50);
  assert.equal(points.length, 50);
  assert.ok(points.every((point) => point.paceSec === 250 && point.hr === 160));
  assert.equal(points[49].km, 4.8);
  assert.ok(!JSON.stringify(points).includes("-34.8"));
  assert.deepEqual(buildRunPoints({ time: [], distance: [] }), []);
  assert.equal(buildRunPoints({ time, distance }, 10)[0].x, null);
});

test("parada vira vazio na linha de pace", () => {
  const time = [0, 100, 1000, 1100];
  const distance = [0, 400, 410, 810];
  assert.ok(buildRunPoints({ time, distance }, 9).some((point) => point.paceSec === null));
});

test("faixas de pace: mais rápido recebe a cor mais clara", () => {
  const point = (paceSec: number | null) => ({ km: 0, timeSec: 0, paceSec, hr: null, altitude: null, x: null, y: null });
  assert.deepEqual(paceBuckets([400, 360, 320, 280, 240].map(point)), [0, 1, 2, 3, 4]);
  assert.deepEqual(paceBuckets([point(null)]), [0]);
});

test("km parcial não disputa mais rápido nem mais lento", () => {
  const segments = buildKmSegments([lap(1000, 246), lap(1000, 242), lap(1000, 251), lap(51.6, 11), lap(3, 1)]);
  assert.deepEqual(segments.map((segment) => segment.label), ["1", "2", "3", "52 m"]);
  assert.deepEqual(findExtremes(segments), { fastest: 1, slowest: 2 });
  assert.equal(Math.max(...segmentBarWidths(segments)), 100);
  assert.deepEqual(findExtremes(buildKmSegments([lap(1000, 300)])), { fastest: null, slowest: null });
});

test("voltas automáticas de 1 km somem; tiros aparecem", () => {
  assert.deepEqual(buildLapSegments([lap(1000, 246), lap(1000, 242), lap(51, 14)]), []);
  assert.equal(buildLapSegments([lap(3000, 1000), lap(100, 21), lap(400, 130)]).length, 3);
  assert.deepEqual(buildLapSegments([lap(5000, 1500)]), []);
});

test("zonas de pace somam o tempo em movimento", () => {
  const zones = computePaceZones([0, 10, 20, 30, 40], [0, 2.5, 4.0, 4.0, 0], DEFAULT_PACE_ZONES);
  assert.equal(zones.length, 6);
  assert.equal(zones.reduce((sum, zone) => sum + zone.timeSec, 0), 30);
  assert.equal(zones[0].timeSec, 10);
  assert.equal(zones[2].timeSec, 20);
  assert.equal(zones[2].range, "4:03–4:32");
  assert.deepEqual(computePaceZones([], [], DEFAULT_PACE_ZONES), []);
});

test("intervalado: saltos de pace entre voltas, sem contar aquecimento e volta à calma", () => {
  const strides = [lap(3000, 1140), lap(100, 21), lap(400, 130), lap(100, 21), lap(400, 130), lap(100, 20), lap(2000, 700)];
  assert.equal(hasIntervals(buildLapSegments(strides)), true);
  assert.equal(hasIntervals(buildLapSegments([lap(2000, 780), lap(5000, 1250), lap(2000, 780)])), false);
  assert.equal(hasIntervals([]), false);
});
