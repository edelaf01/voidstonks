import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_DECREES_TEXTS } from "../deploy/js/assets/arrozal_decrees_texts.js";
import {
  createDecreeState,
  DECREE_CATALOG,
  DECREE_LIMITS,
  DECREE_ORDER,
  decreeBonuses,
  ensureDecreeOffer,
  nextDecreeMilestone,
  pickDecree,
  rerollDecreeOffer,
  rollDecreeOffer,
  sanitizeDecreeState,
  syncDecreeMilestones,
} from "../deploy/js/utils/arrozal/decrees.js";
import { ofertaEdificio } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, EXTRACTORES } from "../deploy/js/utils/arrozal/expediciones.js";
import { cierraFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  avanza,
  cobraExtractores,
  compra,
  partidaNueva,
  plantaEn,
  ponForma,
  premioPedido,
  produccion,
  repara,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, MINUTO_ARROZAL, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { eligeSindicato, pasaVacio } from "../deploy/js/utils/arrozal/vacio.js";

const T0 = 1_800_000_000_000;

function readySave(now = T0) {
  const e = partidaNueva(now);
  e.vida = 1e15;
  e.grano = 1e15;
  e.formas = 3;
  e.mejoras = { resiembra: 1, voidy: 3, lindes: 1 };
  e.edificios.G = 10;
  e.edificios.C = 5;
  e.maximos.G = 10;
  e.maximos.C = 5;
  e.logros = ["grano1"];
  e.album = { G: [1, 0, 0, 0] };
  plantaEn(e, [[0, "G"], [1, "C"], [2, "G"], [3, "C"]]);
  return e;
}

function collectKeys(obj, prefix = "") {
  return Object.entries(obj)
    .flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? collectKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
    .sort();
}

test("decree milestones unlock monotonically via purchases and cap at maxPerRun = 6", () => {
  const e = partidaNueva(T0);
  e.vida = 1e18;
  e.grano = 1e18;
  assert.equal(e.decrees.pending, 0);
  assert.equal(nextDecreeMilestone(e)?.id, "plots_8");

  assert.equal(compra(e, "parcela", 4), 4);
  assert.equal(e.decrees.pending, 1);
  assert.deepEqual(e.decrees.hits, ["plots_8"]);
  assert.equal(nextDecreeMilestone(e)?.id, "bld_25");

  assert.equal(compra(e, "G", 25), 25);
  assert.equal(e.decrees.pending, 2);
  assert.ok(e.decrees.hits.includes("bld_25"));

  e.pedidos = 3;
  assert.equal(compra(e, "parcela", 8), 8);
  assert.equal(compra(e, "G", 230), 230);
  assert.equal(e.decrees.pending, DECREE_LIMITS.maxPerRun);
  assert.equal(syncDecreeMilestones(e), 0);
  assert.equal(nextDecreeMilestone(e), null);
});

test("rollDecreeOffer guarantees >= 1 idle and >= 1 active/board card without duplicates or picked decrees", () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = seed * 7919;
    const rng = () => {
      s = (s * 48271) % 2147483647;
      return (s - 1) / 2147483646;
    };
    const e = partidaNueva(T0);
    e.decrees.pending = DECREE_LIMITS.maxPerRun;
    for (let step = 0; step < DECREE_LIMITS.maxPerRun; step++) {
      const offer = rollDecreeOffer(e, rng);
      assert.equal(offer.length, DECREE_LIMITS.choices);
      assert.equal(new Set(offer).size, DECREE_LIMITS.choices);
      assert.ok(offer.every((id) => !e.decrees.picked.includes(id)));
      const unpicked = DECREE_ORDER.filter((id) => !e.decrees.picked.includes(id));
      if (unpicked.some((id) => DECREE_CATALOG[id].kind === "idle")) {
        assert.ok(offer.some((id) => DECREE_CATALOG[id].kind === "idle"));
      }
      if (unpicked.some((id) => DECREE_CATALOG[id].kind !== "idle")) {
        assert.ok(offer.some((id) => DECREE_CATALOG[id].kind !== "idle"));
      }
      assert.equal(pickDecree(e, offer[0], rng), true);
    }
  }
});

test("pickDecree, rerollDecreeOffer, and ponForma reset decrees cleanly", () => {
  const e = readySave(T0);
  e.decrees.pending = 2;
  assert.equal(rerollDecreeOffer(e, () => 0), null);
  assert.equal(e.decrees.rerolls, DECREE_LIMITS.rerollsPerRun);
  const first = ensureDecreeOffer(e, () => 0);
  assert.equal(first.length, 3);
  assert.equal(pickDecree(e, "not_in_offer", () => 0), false);

  const rerolled = rerollDecreeOffer(e, () => 0);
  assert.ok(rerolled);
  assert.equal(e.decrees.rerolls, 1);
  assert.notEqual([...rerolled].sort().join(","), [...first].sort().join(","));

  assert.ok(rerollDecreeOffer(e, () => 0.5));
  assert.equal(e.decrees.rerolls, 0);
  assert.equal(rerollDecreeOffer(e, () => 0.2), null);

  const chosen = e.decrees.offer[0];
  assert.equal(pickDecree(e, chosen, () => 0.3), true);
  assert.deepEqual(e.decrees.picked, [chosen]);
  assert.equal(e.decrees.pending, 1);
  assert.equal(e.decrees.offer.length, 3);
  assert.equal(e.decrees.offer.includes(chosen), false);

  const second = e.decrees.offer[0];
  assert.equal(pickDecree(e, second, () => 0.3), true);
  assert.equal(e.decrees.pending, 0);
  assert.deepEqual(e.decrees.offer, []);

  e.rango = RANGO_MAXIMO;
  assert.equal(ponForma(e, 0), true);
  assert.deepEqual(e.decrees, createDecreeState());

  assert.equal(compra(e, "parcela", 4), 4);
  const freshOffer = ensureDecreeOffer(e, () => 0);
  assert.equal(pickDecree(e, freshOffer[0], () => 0), true);
  assert.equal(e.decrees.picked.length, 1);
  e.rango = RANGO_MAXIMO;
  assert.equal(ponForma(e, 1), true);
  assert.deepEqual(e.decrees.picked, []);
  assert.equal(e.decrees.pending, 1);
  assert.deepEqual(e.decrees.hits, ["plots_8"]);
});

test("sanitizeDecreeState and abrePartida support legacy v4 saves and clamp malformed payloads", () => {
  const legacy = readySave(T0);
  delete legacy.decrees;
  const loaded = abrePartida(JSON.stringify(legacy));
  assert.deepEqual(loaded.decrees, createDecreeState());

  const advanced = readySave(T0);
  advanced.vida = 1e18;
  advanced.grano = 1e18;
  assert.equal(compra(advanced, "parcela", 12), 12);
  advanced.edificios.G = 250;
  advanced.pedidos = 3;
  delete advanced.decrees;
  const loadedAdv = abrePartida(JSON.stringify(advanced));
  assert.equal(loadedAdv.decrees.pending, DECREE_LIMITS.maxPerRun);
  assert.equal(loadedAdv.decrees.hits.length, 7);
  assert.deepEqual(loadedAdv.decrees.picked, []);

  const broken = sanitizeDecreeState({
    picked: ["void_calm", "void_calm", "fake_id", "steady_light", "sister_plots", "order_surge", "void_flow", "fertile_rows", "quiet_granary"],
    pending: 99,
    offer: ["void_calm", "harvester_drift"],
    rerolls: -4,
    hits: ["plots_8", "plots_8", "unknown_hit"],
  });
  assert.equal(broken.picked.length, DECREE_LIMITS.maxPerRun);
  assert.equal(broken.pending, 0);
  assert.deepEqual(broken.offer, []);
  assert.equal(broken.rerolls, 0);
  assert.deepEqual(broken.hits, ["plots_8"]);

  const partialOffer = sanitizeDecreeState({
    picked: ["void_calm"],
    pending: 2,
    offer: ["void_calm", "sister_plots", "order_surge"],
    rerolls: 99,
    hits: ["plots_8", "bld_25"],
  });
  assert.equal(partialOffer.pending, 2);
  assert.deepEqual(partialOffer.offer, []);
  assert.equal(partialOffer.rerolls, DECREE_LIMITS.rerollsPerRun);

  loaded.decrees = "corrupted";
  repara(loaded, T0 + 1000);
  assert.deepEqual(loaded.decrees, createDecreeState());
});

test("decreeBonuses produces zero drift when empty and applies all 12 decree effects when picked", () => {
  const base = readySave(T0);
  assert.ok(Object.values(decreeBonuses(base)).every((v) => v === 0));

  const withLight = structuredClone(base);
  withLight.decrees.picked = ["steady_light"];
  assert.ok(Math.abs(luzDelLoto(withLight) / luzDelLoto(base) - 1.25) < 1e-9);

  const withPassives = structuredClone(base);
  withPassives.decrees.picked = ["sister_plots"];
  assert.ok(Math.abs(fuerzaPasivas(withPassives) / fuerzaPasivas(base) - 1.25) < 1e-9);

  const withBoard = structuredClone(base);
  withBoard.decrees.picked = ["polarized_soil", "fertile_rows", "quiet_granary"];
  assert.ok(produccion(withBoard) > produccion(base) * 1.25);

  const withCost = structuredClone(base);
  withCost.decrees.picked = ["frugal_builder"];
  assert.ok(Math.abs(ofertaEdificio(withCost, "G", 1).coste / ofertaEdificio(base, "G", 1).coste - 0.92) < 1e-9);
  eligeSindicato(withCost, "perrin", T0);
  withCost.vacio.una = 3;
  assert.ok(ofertaEdificio(withCost, "G", 1).coste >= ofertaEdificio(base, "G", 1).coste * 0.75 - 1e-9);

  const offBase = structuredClone(base);
  const offDecree = structuredClone(base);
  offDecree.decrees.picked = ["void_calm"];
  const rBase = avanza(offBase, T0 + 2 * HORA_ARROZAL);
  const rDecree = avanza(offDecree, T0 + 2 * HORA_ARROZAL);
  assert.ok(rDecree.grano > rBase.grano * 1.2);

  const withOrder = structuredClone(base);
  withOrder.decrees.picked = ["order_surge"];
  assert.ok(Math.abs(premioPedido(withOrder) / premioPedido(base) - 1.35) < 1e-9);

  const fisBase = structuredClone(base);
  const fisDecree = structuredClone(base);
  fisDecree.decrees.picked = ["fissure_echo", "fissure_linger"];
  fisBase.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 10000 };
  fisDecree.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 10000 };
  cierraFisura(fisBase, () => 0);
  cierraFisura(fisDecree, () => 0);
  assert.ok(Math.abs(fisDecree.fisura.efectos[0].queda / fisBase.fisura.efectos[0].queda - 1.25) < 1e-9);
  assert.ok(produccionAhora(fisDecree) > produccionAhora(fisBase));

  const extBase = structuredClone(base);
  const extDecree = structuredClone(base);
  extDecree.decrees.picked = ["harvester_drift"];
  despliegaExtractor(extBase, "titan", "casa", T0);
  despliegaExtractor(extDecree, "titan", "casa", T0);
  const cBase = cobraExtractores(extBase, T0 + EXTRACTORES.titan.duraMs + 1, { azar: () => 0.99 });
  const cDecree = cobraExtractores(extDecree, T0 + EXTRACTORES.titan.duraMs + 1, { azar: () => 0.99 });
  assert.ok(Math.abs(cDecree.grano / cBase.grano - 1.3) < 1e-9);

  const voidBase = structuredClone(base);
  const voidDecree = structuredClone(base);
  voidDecree.decrees.picked = ["void_flow"];
  voidBase.vacio.e = 0;
  voidDecree.vacio.e = 0;
  pasaVacio(voidBase, T0 + 20 * MINUTO_ARROZAL);
  pasaVacio(voidDecree, T0 + 20 * MINUTO_ARROZAL);
  assert.ok(Math.abs(voidDecree.vacio.e / voidBase.vacio.e - 1.3) < 1e-9);
});

test("ARROZAL_DECREES_TEXTS has exact ES/EN key parity and covers all 12 decrees", () => {
  assert.deepEqual(collectKeys(ARROZAL_DECREES_TEXTS.es), collectKeys(ARROZAL_DECREES_TEXTS.en));
  assert.deepEqual(Object.keys(ARROZAL_DECREES_TEXTS.es.decrees).sort(), [...DECREE_ORDER].sort());
  assert.deepEqual(Object.keys(ARROZAL_DECREES_TEXTS.es.kinds).sort(), ["active", "board", "idle"]);
});
