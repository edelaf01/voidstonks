import { test } from "node:test";
import assert from "node:assert/strict";

let respuestas = {};
globalThis.fetch = async (url) => {
  const r = Object.entries(respuestas).find(([k]) => String(url).includes(k))?.[1];
  if (r instanceof Error) throw r;
  return r ?? { ok: false, json: async () => null };
};

const { fetchTradersData, loadTraderNames } = await import("../deploy/js/services/farms/traders.service.js");

test("fetchTradersData devuelve null si la respuesta no es ok", async () => {
  respuestas = {};
  assert.equal(await fetchTradersData(true), null);
});

test("loadTraderNames devuelve vacío si falla y reintenta después", async () => {
  respuestas = { eventos_prime: new Error("red") };
  assert.deepEqual(await loadTraderNames(), {});
  respuestas = { eventos_prime: { ok: true, json: async () => ({ _nombres: { a: "A" } }) } };
  assert.deepEqual(await loadTraderNames(), { a: "A" });
});
