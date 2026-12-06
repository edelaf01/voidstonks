import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ML_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../deploy/assets/ml");

let failComparables = false;
let rivenMarketStatus = 403;
let rivenMarketCalls = 0;

globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("type=riven")) {
    rivenMarketCalls++;
    return { ok: rivenMarketStatus >= 200 && rivenMarketStatus < 300, status: rivenMarketStatus, json: async () => ({}) };
  }
  const base = path.basename(u.split("?")[0]);
  if (base === "comparables.json" && failComparables) {
    return { ok: false, status: 404, json: async () => ({}) };
  }
  const f = path.join(ML_ROOT, base);
  if (!fs.existsSync(f)) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, json: async () => JSON.parse(fs.readFileSync(f, "utf8")) };
};

const STATS = [
  { name: "Critical Chance", value: 120, isPositive: true, minIdeal: 50, maxIdeal: 150 },
  { name: "Critical Damage", value: 120, isPositive: true, minIdeal: 50, maxIdeal: 150 },
  { name: "Zoom", value: 30, isPositive: false, minIdeal: 20, maxIdeal: 60 },
];

test("comparablesRiven cambia p50 o meanD segun los rerolls", async () => {
  failComparables = false;
  const { comparablesRiven, loadComparables } = await import("../deploy/js/utils/rivens/riven_ml.js?t=1");
  const compData = await loadComparables();
  const weaponName = Object.entries(compData.armas).sort((a, b) => (b[1].filas?.length || 0) - (a[1].filas?.length || 0))[0][0];
  const r0 = await comparablesRiven(weaponName, STATS, { t: "Rifle" }, 0);
  const r200 = await comparablesRiven(weaponName, STATS, { t: "Rifle" }, 200);
  assert.ok(r0 && r200);
  assert.ok(r0.p50 !== r200.p50 || r0.meanD !== r200.meanD);
});

test("tasarRiven sigue tasando si comparables.json devuelve 404", async () => {
  failComparables = true;
  const { tasarRiven } = await import("../deploy/js/utils/rivens/riven_ml.js?t=2");
  const res = await tasarRiven({ name: "Acceltra", t: "Rifle" }, STATS, { t: "Rifle" }, 0);
  assert.equal(res.comparables, false);
  assert.ok(Array.isArray(res.horquilla) && res.horquilla.length === 2);
  const [lo, hi] = res.horquilla;
  assert.ok(lo <= res.precio && res.precio <= hi);
});

test("fetchSimilarRivens devuelve error en 403 y no cachea la respuesta fallida", async () => {
  const { fetchSimilarRivens } = await import("../deploy/js/services/rivens/riven_market.service.js");
  rivenMarketStatus = 403;
  rivenMarketCalls = 0;
  const first = await fetchSimilarRivens("Acceltra", ["Critical Chance", "Critical Damage"], "Zoom", true);
  assert.equal(first.error, 403);
  assert.deepEqual(first.auctions, []);
  const second = await fetchSimilarRivens("Acceltra", ["Critical Chance", "Critical Damage"], "Zoom", true);
  assert.equal(second.error, 403);
  assert.deepEqual(second.auctions, []);
  assert.equal(rivenMarketCalls, 2);
});
