import { test } from "node:test";
import assert from "node:assert/strict";
import {
  planRuns,
  ventaCobrable,
  COSTE_CAMBIO_MIN,
  ERAS_OMNIA,
} from "../deploy/js/utils/inventory/relic_run_planner.js";

const AHORA = Date.UTC(2026, 11, 9, 12, 0, 0);
const enMin = (m) => AHORA + m * 60000;

const RELIQUIAS = {
  "Lith A1": [
    { name: "Akarius Prime Receiver", chance: 2 },
    { name: "Bronco Prime Barrel", chance: 11 },
    { name: "Braton Prime Barrel", chance: 11 },
    { name: "Braton Prime Stock", chance: 25.33 },
    { name: "Forma Blueprint", chance: 25.33 },
    { name: "Lex Prime Receiver", chance: 25.33 },
  ],
  "Meso B1": [
    { name: "Baruuk Prime Blueprint", chance: 2 },
    { name: "Burston Prime Barrel", chance: 11 },
    { name: "Burston Prime Stock", chance: 11 },
    { name: "Paris Prime String", chance: 25.33 },
    { name: "Paris Prime Grip", chance: 25.33 },
    { name: "Forma Blueprint", chance: 25.33 },
  ],
};

const SETS = {
  "Akarius Prime": ["Akarius Prime Blueprint", "Akarius Prime Receiver"],
  "Baruuk Prime": ["Baruuk Prime Blueprint", "Baruuk Prime Systems"],
};

const PRECIOS_BASE = {
  "Akarius Prime Receiver": 60,
  "Bronco Prime Barrel": 6,
  "Braton Prime Barrel": 4,
  "Braton Prime Stock": 2,
  "Lex Prime Receiver": 2,
  "Baruuk Prime Blueprint": 12,
  "Burston Prime Barrel": 4,
  "Burston Prime Stock": 3,
  "Paris Prime String": 2,
  "Paris Prime Grip": 2,
};

const DUCADOS_BASE = {
  "Akarius Prime Receiver": 100,
  "Bronco Prime Barrel": 45,
  "Braton Prime Barrel": 45,
  "Braton Prime Stock": 15,
  "Lex Prime Receiver": 15,
  "Baruuk Prime Blueprint": 100,
  "Burston Prime Barrel": 45,
  "Burston Prime Stock": 45,
  "Paris Prime String": 15,
  "Paris Prime Grip": 15,
  "Forma Blueprint": 0,
};

const fisura = (extra = {}) => ({
  node: "Hepit (Void)",
  type: "Capture",
  tier: "Lith",
  expiry: enMin(60),
  isSP: false,
  isStorm: false,
  ...extra,
});

const baseOpts = (extra = {}) => ({
  inventario: {
    piezas: {},
    reliquias: { "Lith A1": 2 },
    sets: SETS,
    setDe: (p) => (p.match(/^(.*? Prime)/) || [])[1] || null,
    requeridas: () => 1,
    ...(extra.inventario || {}),
  },
  reliquias: extra.reliquias || RELIQUIAS,
  fisuras: extra.fisuras || [fisura()],
  prefs: { escuadra: 4, ...(extra.prefs || {}) },
  precios: {
    valor: (n) => PRECIOS_BASE[n] || 0,
    set: () => 0,
    ducados: (n) => DUCADOS_BASE[n] || 0,
    ...(extra.precios || {}),
  },
  minutos: extra.minutos || ((type) => (type === "Capture" ? 2 : 5)),
  ahora: extra.ahora ?? AHORA,
  traces: extra.traces ?? null,
  metas: extra.metas || [],
});

test("ventaCobrable respeta precios sin tendencia, recorta picos contra p7 y penaliza volumen bajo", () => {
  assert.equal(ventaCobrable(30), 30);
  assert.equal(ventaCobrable(-5), 0);
  assert.equal(ventaCobrable(NaN), 0);
  assert.equal(ventaCobrable(40, { p: 40, p7: 20, v: 12 }), 30);
  assert.equal(ventaCobrable(20, { p: 20, p7: 20, v: 5 }), 18);
  assert.equal(ventaCobrable(20, { p: 20, p7: 20, v: 1 }), 15);
});

test("planRuns devuelve vacío sin fisuras válidas o cuando los filtros descartan todo", () => {
  const vacio = { pasos: [], totales: { min: 0, valor: 0, rango: [0, 0], sets: [] } };
  assert.deepEqual(planRuns(baseOpts({ fisuras: [] })), vacio);
  assert.deepEqual(planRuns(baseOpts({ inventario: { reliquias: {} } })), vacio);
  assert.deepEqual(
    planRuns(baseOpts({ fisuras: [fisura({ isSP: true })], prefs: { sp: false } })),
    vacio,
  );
  assert.deepEqual(
    planRuns(baseOpts({ fisuras: [fisura({ isStorm: true })], prefs: { storm: false } })),
    vacio,
  );
  assert.deepEqual(
    planRuns(baseOpts({ fisuras: [fisura({ expiry: enMin(1) })] })),
    vacio,
  );
  assert.deepEqual(
    planRuns(baseOpts({ prefs: { eras: ["Meso"] } })),
    vacio,
  );
});

test("planRuns maximiza valor neto por minuto, agrupa en la misma fisura y respeta limiteMin y stock", () => {
  const plan = planRuns(baseOpts({
    fisuras: [
      fisura({ node: "Hepit (Void)", type: "Capture" }),
      fisura({ node: "Hydron (Sedna)", type: "Defense" }),
    ],
    inventario: { reliquias: { "Lith A1": 3 } },
    prefs: { limiteMin: 6 },
  }));

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].fisura.node, "Hepit (Void)");
  assert.equal(plan.pasos[0].reliquias[0].id, "Lith A1");
  assert.equal(plan.pasos[0].reliquias[0].refino, "Rad");
  assert.equal(plan.pasos[0].reliquias[0].n, 2);
  assert.equal(plan.totales.min, COSTE_CAMBIO_MIN + 2 + 2);
  assert.ok(plan.totales.valor > 0);
  assert.ok(plan.totales.rango[0] <= plan.totales.valor && plan.totales.valor <= plan.totales.rango[1]);
  assert.equal(plan.pasos[0].porQue.elegido, "Rad");
  assert.equal(plan.pasos[0].porQue.piezas[0].nombre, "Akarius Prime Receiver");
});

test("planRuns limita el refino según trazas disponibles y marca aviso sinTrazas", () => {
  const plan = planRuns(baseOpts({
    inventario: { reliquias: { "Lith A1": 1 } },
    traces: 20,
  }));

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].reliquias[0].refino, "Intact");
  assert.ok(plan.pasos[0].avisos.includes("sinTrazas"));
  assert.equal(plan.pasos[0].porQue.refinos.find((r) => r.q === "Rad").sinTrazas, true);
});

test("planRuns admite eras Omnia y añade aviso caduca si la fisura expira en <= 5 min al terminar", () => {
  assert.deepEqual(ERAS_OMNIA, ["Lith", "Meso", "Neo", "Axi"]);
  const plan = planRuns(baseOpts({
    fisuras: [fisura({ node: "Circulus (Lua)", tier: "Omnia", type: "Capture", expiry: enMin(7) })],
    inventario: { reliquias: { "Meso B1": 1 } },
  }));

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].reliquias[0].id, "Meso B1");
  assert.ok(plan.pasos[0].avisos.includes("caduca"));
});

test("planRuns en modo ducados valora por ducados y marca motivo ducados", () => {
  const plan = planRuns(baseOpts({
    inventario: { reliquias: { "Lith A1": 1 } },
    prefs: { modo: "ducados" },
  }));

  assert.equal(plan.pasos.length, 1);
  assert.equal(plan.pasos[0].porQue.modo, "ducados");
  assert.ok(plan.pasos[0].porQue.piezas.every((p) => p.motivo === "ducados"));
  assert.ok(plan.totales.valor > 0);
});

test("planRuns prioriza prima de set y metas y registra setsCompletados al alcanzar lo requerido", () => {
  const conMeta = planRuns(baseOpts({
    fisuras: [
      fisura({ node: "Hepit (Void)", tier: "Lith" }),
      fisura({ node: "Ukko (Void)", tier: "Meso" }),
    ],
    inventario: {
      piezas: { "Baruuk Prime Systems": 1 },
      reliquias: { "Lith A1": 1, "Meso B1": 1 },
    },
    precios: {
      valor: () => 5,
      set: (s) => (s === "Baruuk Prime" ? 120 : 10),
    },
    metas: [{ set: "Baruuk Prime" }],
    prefs: { limiteMin: 4, pesoMetas: 2 },
  }));

  assert.equal(conMeta.pasos.length, 1);
  assert.equal(conMeta.pasos[0].reliquias[0].id, "Meso B1");
  assert.equal(conMeta.pasos[0].porQue.piezas[0].motivo, "set");

  const completaSet = planRuns(baseOpts({
    inventario: {
      piezas: { "Akarius Prime Blueprint": 1, "Akarius Prime Receiver": 0.9 },
      reliquias: { "Lith A1": 2 },
    },
    precios: {
      valor: (n) => PRECIOS_BASE[n] || 0,
      set: (s) => (s === "Akarius Prime" ? 150 : 0),
    },
  }));

  assert.ok(completaSet.totales.sets.includes("Akarius Prime"));
  assert.ok(completaSet.pasos[0].setsCompletados.includes("Akarius Prime"));
});

test("planRuns cuenta las copias que faltan al set con el inventario real", () => {
  const faltan = (tengo) => planRuns(baseOpts({
    inventario: {
      piezas: { "Akarius Prime Blueprint": 1, "Akarius Prime Receiver": tengo },
      reliquias: { "Lith A1": 1 },
      requeridas: (_set, pieza) => (pieza === "Akarius Prime Receiver" ? 2 : 1),
    },
    precios: { set: () => 300 },
  })).pasos[0].porQue.piezas.find((p) => p.nombre === "Akarius Prime Receiver");

  assert.equal(faltan(0).motivo, "set");
  assert.equal(faltan(0).faltan, 2);
  assert.equal(faltan(1).faltan, 1);
});
