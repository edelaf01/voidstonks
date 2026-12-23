import { test } from "node:test";
import assert from "node:assert/strict";
import { cargaJson, sueltaJson } from "../deploy/js/repositories/json.repository.js";

console.warn = () => {};

test("cargaJson pide cada ruta una sola vez y entrega el mismo dato", async () => {
  let llamadas = 0;
  globalThis.fetch = async () => { llamadas++; return { ok: true, json: async () => ({ a: 1 }) }; };
  const [uno, dos] = await Promise.all([cargaJson("uno.json"), cargaJson("uno.json")]);
  assert.equal(uno, dos);
  assert.equal(llamadas, 1);
});

test("cargaJson suelta la carga fallida y permite reintentar", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 500 });
  await assert.rejects(cargaJson("dos.json"));
  globalThis.fetch = () => { throw new Error("sin red"); };
  await assert.rejects(cargaJson("dos.json"));
  globalThis.fetch = async () => ({ ok: true, json: async () => 2 });
  assert.equal(await cargaJson("dos.json"), 2);
});

test("sueltaJson obliga a pedir de nuevo", async () => {
  globalThis.fetch = async () => ({ ok: true, json: async () => "viejo" });
  await cargaJson("tres.json");
  globalThis.fetch = async () => ({ ok: true, json: async () => "nuevo" });
  sueltaJson("tres.json");
  assert.equal(await cargaJson("tres.json"), "nuevo");
});
