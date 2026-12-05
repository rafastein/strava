import assert from "node:assert/strict";
import test from "node:test";

import { buildForwardUrl, parseForwardTarget } from "../app/lib/mr-runners-forward";

test("destino do MR Runners: só HTTPS (ou localhost) e sem parâmetros", () => {
  assert.equal(parseForwardTarget(undefined), null);
  assert.equal(parseForwardTarget("não é url"), null);
  assert.equal(parseForwardTarget("http://mr.example/oauth/callback"), null);
  assert.equal(parseForwardTarget("https://mr.example/oauth/callback?x=1"), null);
  assert.equal(parseForwardTarget("https://mr.example/oauth/callback#x"), null);
  assert.equal(parseForwardTarget("https://mr.example/oauth/callback")?.href, "https://mr.example/oauth/callback");
  assert.equal(parseForwardTarget("http://localhost:8000/oauth/callback")?.href, "http://localhost:8000/oauth/callback");
});

test("repasse leva só code, state, scope e error para o destino fixo", () => {
  const target = parseForwardTarget("https://mr.example/oauth/callback")!;
  const incoming = new URLSearchParams("code=abc&state=xyz&scope=read,activity:read&next=https://evil.example&redirect=//evil");
  const dest = buildForwardUrl(target, incoming);
  assert.equal(dest.origin, "https://mr.example");
  assert.equal(dest.pathname, "/oauth/callback");
  assert.deepEqual([...dest.searchParams.keys()].sort(), ["code", "scope", "state"]);
  assert.equal(dest.searchParams.get("state"), "xyz");
  assert.equal(target.search, "", "o destino original não é alterado");
});

test("autorização negada também é repassada; valores longos são cortados", () => {
  const target = parseForwardTarget("https://mr.example/oauth/callback")!;
  const dest = buildForwardUrl(target, new URLSearchParams("error=access_denied&state=" + "s".repeat(2000)));
  assert.equal(dest.searchParams.get("error"), "access_denied");
  assert.equal(dest.searchParams.get("state")?.length, 512);
});
