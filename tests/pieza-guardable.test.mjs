import { test } from "node:test";
import assert from "node:assert/strict";
import { esPiezaGuardable, esReliquia, separaReliquias } from "../deploy/js/utils/inventory/pieza_guardable.js";

test("reconoce reliquias con y sin refinamiento", () => {
  for (const n of ["Lith A1", "Axi A17 Relic", "Neo N5 Radiant", "Requiem IV"]) assert.equal(esReliquia(n), true, n);
  for (const n of ["Lith", "Ash Prime Systems", null]) assert.equal(esReliquia(n), false, String(n));
});

test("solo se guardan piezas, no reliquias, recursos ni ayatans", () => {
  assert.equal(esPiezaGuardable("Ash Prime Systems"), true);
  for (const n of ["Lith A1", "Kuva", "100 Endo", "Ayatan Amber Star", "  ", null]) assert.equal(esPiezaGuardable(n), false, String(n));
});

test("separa las reliquias de las piezas y suma sus refinamientos", () => {
  const r = separaReliquias({ "Ash Prime Systems": 2, "Lith A1 Intact": 1, "Lith A1 Radiant": 3, "Kuva": 5 });
  assert.deepEqual(r, { piezas: { "Ash Prime Systems": 2 }, reliquias: [{ name: "Lith A1", count: 4 }], ignoradas: 1 });
});

test("una reliquia que ya estaba guardada no se duplica", () => {
  const guardadas = [{ name: "Lith A1", count: 7 }];
  assert.deepEqual(separaReliquias({ "Lith A1 Relic": 2 }, guardadas).reliquias, guardadas);
});
