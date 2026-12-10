import assert from "node:assert/strict";
import test from "node:test";
import { formatLastUse } from "../app/lib/format";

test("último uso em dias corridos", () => {
  assert.equal(formatLastUse("2026-12-10", "2026-12-10"), "último uso hoje");
  assert.equal(formatLastUse("2026-12-09", "2026-12-10"), "último uso ontem");
  assert.equal(formatLastUse("2026-11-17", "2026-12-10"), "último uso há 23 dias");
  assert.equal(formatLastUse("2026-06-17", "2026-12-10"), "último uso há 176 dias");
  assert.equal(formatLastUse("2025-12-31", "2026-01-01"), "último uso ontem");
  assert.equal(formatLastUse("", "2026-12-10"), "");
});
