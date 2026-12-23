import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => guardado.get(k) ?? null,
  setItem: (k, v) => guardado.set(k, v),
  removeItem: (k) => guardado.delete(k),
};

const { cargaVendedores, leeVisitados, marcaVisitado, stockDeLaSemana } = await import("../deploy/js/services/farms/vendedores_semanales.service.js");

const LUNES = Date.UTC(2026, 11, 21);
const SEMANA = 7 * 86400000;
const vendedor = {
  id: "acrithis",
  fijos: ["fijo"],
  posible: ["quiza"],
  ciclo: ["a", "b"],
  ancla: { lunes: "2026-12-21", indice: 0, longitud: 2 },
};

beforeEach(() => guardado.clear());

test("la carga se reintenta si falla y se comparte cuando sale bien", async () => {
  const respuestas = [{ ok: false }, { ok: true, json: async () => ({ vendedores: [] }) }];
  let peticiones = 0;
  globalThis.fetch = async () => respuestas[peticiones++];
  assert.equal(await cargaVendedores(), null);
  const datos = await cargaVendedores();
  assert.deepEqual(datos, { vendedores: [] });
  assert.equal(await cargaVendedores(), datos);
  assert.equal(peticiones, 2);
});

test("el objeto exacto avanza cada semana por el ciclo", () => {
  assert.deepEqual(stockDeLaSemana(vendedor, LUNES), { exacto: ["a"], fijos: ["fijo"], posible: ["quiza"], sinConfirmar: false });
  assert.deepEqual(stockDeLaSemana(vendedor, LUNES + SEMANA).exacto, ["b"]);
});

test("con un aviso o un ciclo de otra longitud no se da nada por exacto", () => {
  const casos = [
    stockDeLaSemana(vendedor, LUNES, ["Acrithis: revisar"]),
    stockDeLaSemana({ ...vendedor, ciclo: ["a", "b", "c"] }, LUNES),
  ];
  for (const { exacto, sinConfirmar } of casos) {
    assert.deepEqual(exacto, []);
    assert.equal(sinConfirmar, true);
  }
});

test("sin vendedor el stock sale vacío", () => {
  assert.deepEqual(stockDeLaSemana(null, LUNES), { exacto: [], fijos: [], posible: [], sinConfirmar: false });
});

test("un visitado se marca, se desmarca y caduca al cambiar de semana", () => {
  marcaVisitado("acrithis", true, LUNES);
  marcaVisitado("natah", true, LUNES);
  marcaVisitado("natah", false, LUNES);
  assert.deepEqual(leeVisitados(LUNES + SEMANA - 1), { acrithis: true });
  assert.deepEqual(leeVisitados(LUNES + SEMANA), {});
});

test("un guardado ilegible se lee como vacío", () => {
  guardado.set("vs_farms_weekly_v1", "{");
  assert.deepEqual(leeVisitados(LUNES), {});
});
