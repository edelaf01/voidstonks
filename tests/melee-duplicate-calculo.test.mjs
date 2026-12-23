import { test } from "node:test";
import assert from "node:assert/strict";
import { comboMaxArma, minimoMods, normalizaConfigMD, tasaDuplicado } from "../deploy/js/utils/melee_duplicate.js";
import { guardaConfigMeleeDuplicate, leeConfigMeleeDuplicate } from "../deploy/js/services/melee_duplicate.service.js";

const cerca = (real, esperado) => assert.ok(Math.abs(real - esperado) < 1e-9, `${real} != ${esperado}`);

test("solo duplican los críticos amarillos: sube hasta 100 % y baja hasta 0 en 200 %", () => {
  assert.deepEqual([-5, 80, 100, 130, 200, 250].map(tasaDuplicado), [0, 80, 100, 70, 0, 0]);
});

test("el combo máximo depende del arma", () => {
  assert.deepEqual(["Venka Prime", "Dex Nikana", "Lesion"].map(comboMaxArma), [13, 11, 12]);
});

test("los bonos se aplican como base × (1 + aditivos) + fijos y sobran los mods si ya llega", () => {
  const res = minimoMods(25, "combo", 1, { gyre: true, naramon: true, harrow: true });
  cerca(res.cc, 100);
  cerca(res.dup, 100);
  assert.deepEqual(res.mods, []);
  assert.equal(res.extYaLlega, true);
  assert.equal(res.noSalta, false);
});

test("avisa de que no salta cuando el crítico llega a 200 %", () => {
  const res = minimoMods(15, "combo", 12, { kullervo: 200 });
  cerca(res.cc, 215);
  assert.equal(res.dup, 0);
  assert.equal(res.noSalta, true);
});

test("en ataque pesado el riven y los Steel cuentan doble", () => {
  const riven = minimoMods(50, "heavy", 1, {}, { riven: 50 });
  cerca(riven.cc, 100);
  assert.deepEqual(riven.mods.map((m) => m.id), ["riven"]);

  const steel = minimoMods(30, "heavy", 1, {}, { fijos: { true_steel: 5 } });
  cerca(steel.cc, 102);
  cerca(steel.dup, 98);
  assert.deepEqual(steel.mods.map((m) => [m.id, m.rank, m.pct]), [["true_steel", 5, 240]]);
});

test("sin crítico base no hay cálculo", () => {
  assert.equal(minimoMods(0), null);
  assert.equal(minimoMods(""), null);
});

test("la configuración se acota al normalizarla", () => {
  const c = normalizaConfigMD({
    arma: "Dex Nikana",
    modo: "otro",
    ccManual: 999,
    comboPesado: 13,
    riven: 900,
    reflexCargas: 9,
    bonos: { kullervo: 99, gladiator: 7 },
    fijos: { "Lesion|heavy": { true_steel: 9, riven: 1 }, "Lesion|otro": { true_steel: 1 } },
  });
  assert.equal(c.modo, "combo");
  assert.equal(c.ccManual, 300);
  assert.equal(c.comboPesado, 11);
  assert.equal(c.riven, 600);
  assert.equal(c.reflexCargas, 4);
  assert.equal(c.bonos.kullervo, 0);
  assert.equal(c.bonos.gladiator, 3);
  assert.deepEqual(c.fijos, { "Lesion|heavy": { true_steel: 5 } });
});

test("la configuración guardada se lee igual", () => {
  const almacen = new Map();
  globalThis.localStorage = {
    getItem: (k) => almacen.get(k) ?? null,
    setItem: (k, v) => almacen.set(k, String(v)),
  };
  const config = normalizaConfigMD({ arma: "Venka Prime", modo: "heavy", comboPesado: 13, bonos: { voruna: true } });
  guardaConfigMeleeDuplicate(config);
  assert.ok(almacen.has("vs_melee_duplicate"));
  assert.deepEqual(leeConfigMeleeDuplicate(), config);
});
