import { test } from "node:test";
import assert from "node:assert/strict";

const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
};
globalThis.window = { dispatchEvent() {} };

const { state } = await import("../deploy/js/state.js");
const { planDesdePrefs } = await import("../deploy/js/services/farms/plan_reliquias.service.js");

const AHORA = Date.UTC(2026, 11, 9, 12, 0, 0);
const enMin = (m) => AHORA + m * 60000;

function resetEnv() {
  storage.clear();
  globalThis._serverTimeOffset = 0;
  globalThis.MEMORY_CACHE = new Map([
    ["akarius_prime_receiver", "60"],
    ["akarius_prime_set", "150"],
    ["baruuk_prime_blueprint", "15"],
    ["braton_prime_stock", "3"],
  ]);
  state.squadSize = 4;
  state.primeInventory = {};
  state.inventory = [
    { name: "Lith A1 Relic", count: 2 },
    { name: "Meso B1 Relic", count: 2 },
  ];
  state.setsDatabase = {
    "Akarius Prime": ["Akarius Prime Blueprint", "Akarius Prime Receiver"],
    "Baruuk Prime": ["Baruuk Prime Blueprint", "Baruuk Prime Systems"],
  };
  state.relicsDatabase = {
    "Lith A1": [
      { name: "Akarius Prime Receiver", chance: 2 },
      { name: "Braton Prime Stock", chance: 25.33 },
    ],
    "Meso B1": [
      { name: "Baruuk Prime Blueprint", chance: 2 },
      { name: "Braton Prime Stock", chance: 25.33 },
    ],
  };
  state.itemsDatabase = {
    "Akarius Prime Receiver": [{ ducats: 100 }],
    "Baruuk Prime Blueprint": [{ ducats: 100 }],
    "Braton Prime Stock": [{ ducats: 15 }],
  };
  state.ducatsDatabase = {};
}

const FISURAS = [
  { node: "Hepit (Void)", type: "Capture", tier: "Lith", expiry: enMin(60), isSP: false, isStorm: false },
  { node: "Ukko (Void)", type: "Capture", tier: "Meso", expiry: enMin(60), isSP: false, isStorm: false },
];

test("planDesdePrefs usa el inventario, sets y precios de MEMORY_CACHE", () => {
  resetEnv();
  const plan = planDesdePrefs({ fisuras: FISURAS, ahora: AHORA });

  assert.ok(plan.pasos.length > 0);
  assert.equal(plan.pasos[0].fisura.node, "Hepit (Void)");
  assert.equal(plan.pasos[0].reliquias[0].id, "Lith A1");
  assert.ok(plan.totales.valor > 0);
});

test("planDesdePrefs respeta las preferencias guardadas de modo, era y límite de tiempo", () => {
  resetEnv();
  storage.set("vs_relic_picks_v2", JSON.stringify({
    modo: "ducados",
    era: "Meso",
    limiteMin: 5,
    escuadra: 2,
  }));

  const plan = planDesdePrefs({ fisuras: FISURAS, ahora: AHORA });

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].fisura.tier, "Meso");
  assert.equal(plan.pasos[0].porQue.modo, "ducados");
  assert.ok(plan.totales.min <= 5);
});

test("planDesdePrefs permite sobreescribir o limpiar la era guardada por parámetro", () => {
  resetEnv();
  storage.set("vs_relic_picks_v2", JSON.stringify({ era: "Meso" }));

  const forzadaLith = planDesdePrefs({ fisuras: FISURAS, era: "Lith", ahora: AHORA });
  assert.equal(forzadaLith.pasos.length, 1);
  assert.equal(forzadaLith.pasos[0].fisura.tier, "Lith");

  const todas = planDesdePrefs({ fisuras: FISURAS, era: null, ahora: AHORA });
  const eras = new Set(todas.pasos.map((p) => p.fisura.tier));
  assert.ok(eras.has("Lith") && eras.has("Meso"));
});

test("planDesdePrefs mezcla precios parciales con los defaults y descarta fisuras expiradas según ahora", () => {
  resetEnv();
  const plan = planDesdePrefs({
    fisuras: [
      { node: "Hepit (Void)", type: "Capture", tier: "Lith", expiry: enMin(-5), isSP: false, isStorm: false },
      { node: "Ukko (Void)", type: "Capture", tier: "Meso", expiry: enMin(60), isSP: false, isStorm: false },
    ],
    ahora: AHORA,
    precios: { valor: (n) => (n === "Baruuk Prime Blueprint" ? 90 : 0) },
  });

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].fisura.node, "Ukko (Void)");
  assert.equal(plan.pasos[0].reliquias[0].refino, "Rad");
});
