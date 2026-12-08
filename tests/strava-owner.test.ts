import assert from "node:assert/strict";
import test from "node:test";

import { isAllowedAthlete, isInvalidTokenStatus, parseOwnerAthleteId } from "../app/lib/strava-owner";

test("ID do dono: só números", () => {
  assert.equal(parseOwnerAthleteId(undefined), null);
  assert.equal(parseOwnerAthleteId(""), null);
  assert.equal(parseOwnerAthleteId("abc"), null);
  assert.equal(parseOwnerAthleteId("https://www.strava.com/athletes/37676036"), null);
  assert.equal(parseOwnerAthleteId(" 37676036 "), "37676036");
});

test("callback aceita só a conta dona do painel quando configurada", () => {
  assert.equal(isAllowedAthlete(37676036, "37676036"), true);
  assert.equal(isAllowedAthlete("37676036", "37676036"), true);
  assert.equal(isAllowedAthlete(555, "37676036"), false);
  assert.equal(isAllowedAthlete(undefined, "37676036"), false);
  assert.equal(isAllowedAthlete(555, null), true, "sem dono configurado mantém o comportamento antigo");
});

test("token inválido x falha passageira", () => {
  assert.equal(isInvalidTokenStatus(400), true);
  assert.equal(isInvalidTokenStatus(401), true);
  assert.equal(isInvalidTokenStatus(429), false);
  assert.equal(isInvalidTokenStatus(500), false);
  assert.equal(isInvalidTokenStatus(undefined), false);
});
