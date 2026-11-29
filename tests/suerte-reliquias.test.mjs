import { test } from "node:test";
import assert from "node:assert/strict";
import { resumenSuerte } from "../deploy/js/utils/inventory/suerte_reliquias.js";

test("calcula ratio plat sobre esperado por refinamiento e ignora sesiones no validas", () => {
  const sesiones = [
    { cerrada: true, refinamiento: "radiant", plat: 50, esperado: 25 },
    { cerrada: true, refinamiento: "RADIANT", plat: 100, esperado: 50 },
    { cerrada: false, refinamiento: "radiant", plat: 100, esperado: 20 },
    { cerrada: true, refinamiento: "invalido", plat: 50, esperado: 25 },
    { cerrada: true, refinamiento: null, plat: 50, esperado: 25 },
    { cerrada: true, refinamiento: "radiant", plat: 50, esperado: 0 },
    { cerrada: true, refinamiento: "radiant", plat: 50, esperado: -10 },
    { cerrada: true, refinamiento: "radiant", plat: 50, esperado: null },
    { cerrada: true, refinamiento: "intact", plat: 30, esperado: 15 },
  ];
  const res = resumenSuerte(sesiones);
  assert.equal(res.radiant.n, 2);
  assert.equal(res.radiant.media, 2);
  assert.equal(res.radiant.mediana, 2);
  assert.equal(res.intact.n, 1);
  assert.equal(res.intact.media, 2);
  assert.equal(res.exceptional, undefined);
  assert.equal(res.flawless, undefined);
});

test("p25 y p75 son null con menos de 10 muestras y numericos con 10 o mas", () => {
  const diez = Array.from({ length: 10 }, (_, i) => ({
    cerrada: true,
    refinamiento: "intact",
    plat: (i + 1) * 10,
    esperado: 10,
  }));
  const resNueve = resumenSuerte(diez.slice(0, 9));
  assert.equal(resNueve.intact.p25, null);
  assert.equal(resNueve.intact.p75, null);

  const resDiez = resumenSuerte(diez);
  assert.equal(typeof resDiez.intact.p25, "number");
  assert.equal(typeof resDiez.intact.p75, "number");
  assert.equal(resDiez.intact.p25, 3.25);
  assert.equal(resDiez.intact.p75, 7.75);
});
