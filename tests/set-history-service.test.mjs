import { test } from "node:test";
import assert from "node:assert/strict";

let almacen = {};
globalThis.localStorage = {
  getItem: (k) => (k in almacen ? almacen[k] : null),
  setItem: (k, v) => { almacen[k] = String(v); },
};
let llamadas = 0;
let respuestas = {};
globalThis.fetch = async (url) => {
  llamadas++;
  const r = Object.entries(respuestas).find(([k]) => String(url).includes(k))?.[1];
  return r ?? { ok: false, json: async () => null };
};
const ok = (datos) => ({ ok: true, json: async () => datos });

const { historialSets } = await import("../deploy/js/services/market/set_history.service.js");
const { sueltaJson } = await import("../deploy/js/repositories/json.repository.js");

test("historialSets descarga y guarda en caché con histórico y eventos", async () => {
  respuestas = { historial_sets: ok({ s: 1 }), eventos_prime: ok({ e: 1 }) };
  assert.deepEqual(await historialSets(), { h: { s: 1 }, e: { e: 1 } });
  const antes = llamadas;
  assert.deepEqual(await historialSets(), { h: { s: 1 }, e: { e: 1 } });
  assert.equal(llamadas, antes);
});

test("historialSets ignora la caché caducada", async () => {
  sueltaJson("assets/json/historial_sets.json");
  almacen = { voidstonks_historial_sets_v3: JSON.stringify({ ts: 0, datos: { h: "viejo", e: {} } }) };
  respuestas = { historial_sets: ok({ s: 2 }) };
  assert.deepEqual((await historialSets()).h, { s: 2 });
});
