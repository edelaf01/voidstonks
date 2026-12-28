import test from "node:test";
import assert from "node:assert/strict";
import {
  validateRankedArcanes,
  cloneRankedArcanes,
  sameRankedArcanes,
  flattenRankedArcanes,
  unflattenRankedArcanes,
  mergeRankedArcanesThreeWay,
  mergeRankedArcanesPage,
  countRankedArcanes,
  summarizeRankedArcanes,
} from "../deploy/js/utils/inventory/ranked_arcanes.js";
import {
  VERSION_SYNC,
  validaArchivoSync,
  creaDocumentoSync,
  deduceCambios,
  mezclaDocumentos,
  aplicacionDeDocumento,
  mezclaPrimeraConexion,
} from "../deploy/js/utils/inventory/sync_inventario.js";
import { preparaVentaArcano } from "../deploy/js/ui.components/market/ui_orders_arcanos.js";

test("validateRankedArcanes accepts valid maps and rejects invalid keys or counts", () => {
  assert.deepEqual(
    validateRankedArcanes({ arcane_energize: { 5: 2, 3: 1 }, empty_slug: {} }),
    { arcane_energize: { 3: 1, 5: 2 } },
  );
  assert.equal(validateRankedArcanes(null), null);
  assert.equal(validateRankedArcanes([]), null);
  assert.equal(validateRankedArcanes(JSON.parse('{"__proto__":{"5":1}}')), null);
  assert.equal(validateRankedArcanes({ constructor: { 5: 1 } }), null);
  assert.equal(validateRankedArcanes({ prototype: { 5: 1 } }), null);
  assert.equal(validateRankedArcanes({ "Bad-Slug": { 5: 1 } }), null);
  assert.equal(validateRankedArcanes({ arcane_energize: { 0: 1 } }), null);
  assert.equal(validateRankedArcanes({ arcane_energize: { 6: 1 } }), null);
  assert.equal(validateRankedArcanes({ arcane_energize: { 5: 0 } }), null);
  assert.equal(validateRankedArcanes({ arcane_energize: { 5: 1.5 } }), null);
});

test("flatten and unflatten round-trip and ignore invalid entries", () => {
  const nested = { arcane_energize: { 5: 2, 2: 1 }, molt_augmented: { 3: 4 } };
  const flat = flattenRankedArcanes(nested);
  assert.deepEqual(flat, { "arcane_energize@2": 1, "arcane_energize@5": 2, "molt_augmented@3": 4 });
  assert.deepEqual(unflattenRankedArcanes(flat), nested);
  assert.deepEqual(
    unflattenRankedArcanes({
      "arcane_energize@5": 2,
      "arcane_energize@0": 1,
      "BAD@5": 1,
      "arcane_grace@3": 0,
      "__proto__@5": 1,
    }),
    { arcane_energize: { 5: 2 } },
  );
  assert.equal(sameRankedArcanes(nested, cloneRankedArcanes(nested)), true);
  assert.equal(sameRankedArcanes(nested, { arcane_energize: { 5: 2 } }), false);
});

test("mergeRankedArcanesThreeWay merges independent edits and deletions", () => {
  const base = { arcane_energize: { 5: 1 }, arcane_aegis: { 3: 1 } };
  const local = { arcane_energize: { 5: 2 }, arcane_fury: { 5: 1 } };
  const remote = { arcane_energize: { 5: 1 }, arcane_aegis: { 3: 2 }, molt_augmented: { 4: 1 } };
  assert.deepEqual(mergeRankedArcanesThreeWay(base, local, remote), {
    arcane_energize: { 5: 2 },
    arcane_fury: { 5: 1 },
    molt_augmented: { 4: 1 },
  });
});

test("mergeRankedArcanesPage sums duplicates, stacks qty, ignores R0/null, and never shrinks", () => {
  const page1 = [
    { slug: "melee_duplicate", rank: 5, qty: 1 },
    { slug: "melee_duplicate", rank: 5, qty: 1 },
    { slug: "arcane_energize", rank: 5, qty: 2 },
    { slug: "arcane_aegis", rank: 0, qty: 4 },
    { slug: "arcane_fury", rank: null, qty: 3 },
    { slug: "arcane_grace", qty: 5 },
  ];
  const r1 = mergeRankedArcanesPage({}, page1);
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.ranked, { melee_duplicate: { 5: 2 }, arcane_energize: { 5: 2 } });
  assert.equal(countRankedArcanes(r1.ranked), 4);

  const page2 = [
    { slug: "melee_duplicate", rank: 5, qty: 1 },
    { slug: "molt_augmented", rank: 3, qty: 1 },
  ];
  const r2 = mergeRankedArcanesPage(r1.ranked, page2);
  assert.equal(r2.changed, true);
  assert.deepEqual(r2.ranked, { melee_duplicate: { 5: 2 }, arcane_energize: { 5: 2 }, molt_augmented: { 3: 1 } });

  const r3 = mergeRankedArcanesPage(r2.ranked, [{ slug: "melee_duplicate", rank: 5, qty: 1 }]);
  assert.equal(r3.changed, false);
  assert.deepEqual(r3.ranked, r2.ranked);

  const r4 = mergeRankedArcanesPage({}, [
    { slug: "arcane_energize", rank: 5, qty: 0 },
    { slug: "arcane_aegis", rank: 5, qty: -2 },
    { slug: "arcane_fury", rank: 5 },
  ]);
  assert.equal(r4.changed, true);
  assert.deepEqual(r4.ranked, { arcane_fury: { 5: 1 } });
});

test("summarizeRankedArcanes computes totals and sorts by totalPlat, rank, name", () => {
  const ranked = {
    arcane_energize: { 5: 2, 3: 1 },
    arcane_grace: { 3: 1 },
    arcane_fury: { 3: 1 },
  };
  const meta = {
    arcane_energize: { en: "Arcane Energize", es: "Energía Arcana", maxRank: 5 },
    arcane_grace: { en: "Arcane Grace", maxRank: 3 },
    arcane_fury: { en: "Arcane Fury", maxRank: 5 },
  };
  const verdicts = {
    arcane_energize: { sell: 20, sellR5: 400 },
    arcane_grace: { sell: 15, sellR5: 150 },
    arcane_fury: { sell: 10, sellR5: 100 },
  };
  const res = summarizeRankedArcanes(ranked, meta, { verdictOf: (s) => verdicts[s], lang: "en" });
  assert.equal(res.totalCopies, 5);
  assert.equal(res.totalPlat, 950);
  assert.deepEqual(
    res.rows.map((r) => [r.slug, r.rank, r.isMax, r.unitPlat, r.totalPlat]),
    [
      ["arcane_energize", 5, true, 400, 800],
      ["arcane_grace", 3, true, 150, 150],
      ["arcane_energize", 3, false, 0, 0],
      ["arcane_fury", 3, false, 0, 0],
    ],
  );
});

test("sync_inventario round-trips arcanosRango and keeps legacy v1 documents valid", () => {
  const now = 1_700_000_000_000;
  const legacy = JSON.stringify({ v: VERSION_SYNC, dispositivo: "legacy-dev", reliquias: {}, piezas: {} });
  const parsedLegacy = validaArchivoSync(legacy, now);
  assert.equal(parsedLegacy.ok, true);
  assert.deepEqual(parsedLegacy.datos.arcanosRango, {});

  const invalid = JSON.stringify({
    v: VERSION_SYNC,
    dispositivo: "bad-dev",
    reliquias: {},
    piezas: {},
    arcanosRango: { "arcane_energize@0": [1, now] },
  });
  assert.equal(validaArchivoSync(invalid, now).ok, false);

  const docA = creaDocumentoSync("dev-a", [], {}, now, { arcane_aegis: 2 }, { arcane_energize: { 5: 2 } });
  const validated = validaArchivoSync(JSON.stringify(docA), now);
  assert.equal(validated.ok, true);
  assert.deepEqual(validated.datos.arcanosRango, { "arcane_energize@5": [2, now] });

  const diff = deduceCambios(docA, [], {}, now + 1000, { arcane_aegis: 2 }, { arcane_energize: { 5: 1 }, molt_augmented: { 3: 1 } });
  assert.equal(diff.cambio, true);
  assert.deepEqual(diff.arcanosRango, { "arcane_energize@5": [1, now + 1000], "molt_augmented@3": [1, now + 1000] });

  const docB = { dispositivo: "dev-b", reliquias: {}, piezas: {}, arcanos: {}, arcanosRango: diff.arcanosRango };
  const merged = mezclaDocumentos([docA, docB]);
  const applied = aplicacionDeDocumento(merged, [], {}, {}, { arcane_energize: { 5: 2 } });
  assert.deepEqual(applied.rankedArcanes, { arcane_energize: { 5: 1 }, molt_augmented: { 3: 1 } });

  const first = mezclaPrimeraConexion(
    [validated.datos],
    [],
    {},
    now,
    {},
    { arcane_energize: { 5: 1 }, arcane_fury: { 5: 1 } },
  );
  assert.equal(first.huboDiferencias, true);
  assert.deepEqual(first.rankedArcanes, { arcane_energize: { 5: 2 }, arcane_fury: { 5: 1 } });
  assert.deepEqual(
    unflattenRankedArcanes(first.revierteRankedArcanes(flattenRankedArcanes(first.rankedArcanes))),
    { arcane_energize: { 5: 1 }, arcane_fury: { 5: 1 } },
  );
});

test("preparaVentaArcano omits R0 when qty is 0 and rangosMax >= 1", async () => {
  const opened = [];
  await preparaVentaArcano(
    { slug: "arcane_energize", name: "Arcane Energize", maxRank: 5, qty: 0, rangosMax: 2, accion: "sell_max", precioMax: 400 },
    {
      t: { rankUnranked: "unranked", rankMax: "max", errPublish: "err", errExpired: "exp", sellNoSessionHint: "hint" },
      link: {
        resolveIds: async () => ({ arcane_energize: { id: "id1", thumb: "t.png" } }),
        yaPublicado: async () => ({ ok: true, publicado: false }),
      },
      fetchMarketBatch: async () => ({ arcane_energize: { reciente: { 0: { mediana: 20 }, 5: { mediana: 420 } } } }),
      esCaducada: () => false,
      sesionCaducada: () => {},
      openSessionWarning: () => {},
      avisoPublicar: () => "warn",
      openSellModal: (payload) => opened.push(payload),
    },
  );
  assert.equal(opened.length, 1);
  assert.equal(opened[0].rank, 5);
  assert.equal(opened[0].defaultQty, 2);
  assert.deepEqual(opened[0].rankOptions.map((o) => o.rank), [5]);
});

test("modifyRankedArcane ignores __proto__", async () => {
  const prevDoc = globalThis.document;
  const prevStorage = globalThis.localStorage;
  let writes = 0;
  globalThis.document = { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} };
  globalThis.localStorage = { getItem: () => null, setItem: () => { writes++; }, removeItem: () => {} };
  try {
    const { state } = await import("../deploy/js/state.js");
    const { modifyRankedArcane } = await import("../deploy/js/ui.components/inventory/ui_arcane_inventory.js");
    state.rankedArcanes = { arcane_energize: { 5: 1 } };
    modifyRankedArcane("__proto__", 5, 1);
    assert.deepEqual(state.rankedArcanes, { arcane_energize: { 5: 1 } });
    assert.equal(Object.hasOwn(state.rankedArcanes, "__proto__"), false);
    assert.equal(writes, 0);
  } finally {
    globalThis.document = prevDoc;
    globalThis.localStorage = prevStorage;
  }
});
