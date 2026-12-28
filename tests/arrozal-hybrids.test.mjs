import assert from "node:assert/strict";
import { test } from "node:test";
import { ARROZAL_HYBRIDS_TEXTS } from "../deploy/js/assets/arrozal_hybrids_texts.js";
import { general } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, recogeExtractores } from "../deploy/js/utils/arrozal/expediciones.js";
import { cierraFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { liveStatSummary } from "../deploy/js/utils/arrozal/help.js";
import {
  adjacentBoardPairs,
  compatibleHybridRecipes,
  createHybridState,
  harvestHybridSlot,
  HYBRID_CATALOG,
  HYBRID_LIMITS,
  HYBRID_ORDER,
  hybridBonuses,
  hybridCodexLight,
  hybridGrowthSpeed,
  hybridSlotsFor,
  readyHybrids,
  sanitizeHybridState,
  startHybridIncubation,
  toggleEquippedHybrid,
} from "../deploy/js/utils/arrozal/hybrids.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  avanza,
  harvestHybridInGame,
  partidaNueva,
  ponForma,
  premioPedido,
  premioVisita,
  produccion,
  repara,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { pasaVacio } from "../deploy/js/utils/arrozal/vacio.js";

const EMOJI_RE = /\p{Extended_Pictographic}/u;
const T0 = 1_700_000_000_000;

function collectKeys(obj, prefix = "") {
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) keys.push(...collectKeys(v, path));
    else keys.push(path);
  }
  return keys.sort();
}

function collectStrings(obj) {
  const out = [];
  for (const v of Object.values(obj)) {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object") out.push(...collectStrings(v));
  }
  return out;
}

function seededSave(now = T0) {
  const e = partidaNueva(now);
  e.edificios.G = 5;
  e.maximos.G = 5;
  e.parcelas[0] = { c: "G", viva: true, ini: now, lista: now, polo: false, oro: false };
  e.parcelas[1] = { c: "I", viva: true, ini: now, lista: now, polo: false, oro: false };
  e.parcelas[2] = { c: "C", viva: true, ini: now, lista: now, polo: false, oro: false };
  e.parcelas[3] = { c: "O", viva: false, ini: now, lista: now, polo: false, oro: false };
  return e;
}

test("adjacentBoardPairs detects orthogonal live neighbors only", () => {
  const e = seededSave(T0);
  const pairs = adjacentBoardPairs(e.parcelas);
  assert.equal(pairs.has("G:I"), true);
  assert.equal(pairs.has("C:G"), true);
  assert.equal(pairs.has("C:I"), false);
  assert.equal(pairs.has("G:O"), false);
  assert.deepEqual(compatibleHybridRecipes(e), ["kuva_spore", "proxy_bloom"]);
});

test("incubation supports Suda speed, slot cap, clock-rewind immunity, and zero withering", () => {
  const e = seededSave(T0);
  e.maxT = T0;
  assert.equal(hybridSlotsFor(e), 1);
  assert.equal(startHybridIncubation(e, "mycelial_link", T0).ok, false);

  e.sindicato = { id: "suda", cargas: 3, t: T0 };
  assert.equal(hybridGrowthSpeed(e), 1.35);

  const started = startHybridIncubation(e, "kuva_spore", T0);
  assert.equal(started.ok, true);
  assert.equal(started.durationMs, Math.round((2 * HORA_ARROZAL) / 1.35));

  assert.equal(startHybridIncubation(e, "proxy_bloom", T0).reason, "full");
  assert.equal(readyHybrids(e, T0 - 5000).length, 0);
  assert.equal(readyHybrids(e, started.endAt - 1).length, 0);
  assert.equal(readyHybrids(e, started.endAt + 48 * HORA_ARROZAL).length, 1);

  e.terrenos.lua = 4;
  assert.equal(hybridSlotsFor(e), 2);
  assert.equal(startHybridIncubation(e, "kuva_spore", T0).reason, "active");
  assert.equal(startHybridIncubation(e, "proxy_bloom", T0).ok, true);
});

test("harvestHybridInGame grants grain, populates codex, auto-equips spotlight, and survives ponForma", () => {
  const e = seededSave(T0);
  e.rango = RANGO_MAXIMO;
  const started = startHybridIncubation(e, "kuva_spore", T0);
  assert.equal(started.ok, true);

  assert.equal(harvestHybridInGame(e, 0, started.endAt - 10), null);
  const harvested = harvestHybridInGame(e, 0, started.endAt + 100);
  assert.ok(harvested);
  assert.equal(harvested.hybrid.id, "kuva_spore");
  assert.equal(harvested.hybrid.isNew, true);
  assert.ok(harvested.grano > 0);
  assert.deepEqual(e.hybrids.codex, ["kuva_spore"]);
  assert.deepEqual(e.hybrids.equipped, ["kuva_spore"]);

  assert.equal(ponForma(e, 0), true);
  assert.deepEqual(e.hybrids.codex, ["kuva_spore"]);
  assert.deepEqual(e.hybrids.equipped, ["kuva_spore"]);

  assert.equal(toggleEquippedHybrid(e, "proxy_bloom").reason, "locked");
  assert.equal(toggleEquippedHybrid(e, "kuva_spore").equipped, false);
  assert.deepEqual(e.hybrids.equipped, []);

  e.hybrids.codex.push("proxy_bloom", "mycelial_link");
  assert.equal(toggleEquippedHybrid(e, "kuva_spore").equipped, true);
  assert.equal(toggleEquippedHybrid(e, "proxy_bloom").equipped, true);
  assert.equal(toggleEquippedHybrid(e, "mycelial_link").reason, "full");
  assert.equal(harvestHybridSlot(e, 0, started.endAt).reason, "empty");
});

test("zero-drift when empty and bonuses wire across every subsystem", () => {
  const base = seededSave(T0);
  base.visita = { c: "G", paleta: 0, especial: false, golpes: 1 };
  base.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 10000 };
  base.fisura.efectos = [{ id: "sobrecarga", c: null, queda: 30000 }];
  base.pedidos = 2;

  const empty = hybridBonuses(base);
  assert.ok(Object.values(empty).every((v) => v === 0));
  assert.equal(hybridCodexLight(base), 0);

  const boosted = structuredClone(base);
  boosted.hybrids.codex = [...HYBRID_ORDER];
  boosted.hybrids.equipped = ["hex_orchid", "tau_reed"];

  assert.ok(general(boosted) > general(base));
  assert.ok(luzDelLoto(boosted) > luzDelLoto(base));
  assert.ok(fuerzaPasivas(boosted) > fuerzaPasivas(base));
  assert.ok(produccion(boosted) > produccion(base));
  assert.ok(produccionAhora(boosted) > produccionAhora(base));
  assert.ok(premioPedido(boosted) > premioPedido(base));
  assert.ok(premioVisita(boosted) > premioVisita(base));
  assert.ok(liveStatSummary(boosted).offlineBonus > liveStatSummary(base).offlineBonus);

  const bCopy = structuredClone(base);
  const hCopy = structuredClone(boosted);
  bCopy.vacio.e = 0;
  hCopy.vacio.e = 0;
  bCopy.vacio.t = T0;
  hCopy.vacio.t = T0;
  pasaVacio(bCopy, T0 + 600_000);
  pasaVacio(hCopy, T0 + 600_000);
  assert.ok(hCopy.vacio.e > bCopy.vacio.e);

  const bOff = seededSave(T0);
  const hOff = seededSave(T0);
  hOff.hybrids.codex = ["corrupted_tendril", "tech_spore"];
  const rBase = avanza(bOff, T0 + 2 * HORA_ARROZAL, () => 0.5);
  const rHyb = avanza(hOff, T0 + 2 * HORA_ARROZAL, () => 0.5);
  assert.ok(rHyb.grano > rBase.grano);

  const bExt = seededSave(T0);
  const hExt = seededSave(T0);
  hExt.hybrids.codex = ["calyx_strain"];
  assert.equal(despliegaExtractor(bExt, "titan", "casa", T0), true);
  assert.equal(despliegaExtractor(hExt, "titan", "casa", T0), true);
  const exB = recogeExtractores(bExt, T0 + 5 * HORA_ARROZAL, { prod: 10, azar: () => 0.99 });
  const exH = recogeExtractores(hExt, T0 + 5 * HORA_ARROZAL, { prod: 10, azar: () => 0.99 });
  assert.ok(exH.grano > exB.grano);

  const fRes = cierraFisura(boosted, () => 0.1);
  assert.ok(fRes);
});

test("legacy v4 compat, sanitization, compact JSON size, and ES/EN text parity", () => {
  const legacy = partidaNueva(T0);
  delete legacy.hybrids;
  const loaded = abrePartida(JSON.stringify(legacy));
  assert.deepEqual(loaded.hybrids, createHybridState());

  repara(loaded, T0);
  assert.deepEqual(loaded.hybrids, createHybridState());

  const bad = sanitizeHybridState({
    codex: ["kuva_spore", "kuva_spore", "nope", 12],
    equipped: ["kuva_spore", "proxy_bloom", "kuva_spore"],
    active: [
      { id: "bad", startAt: 0, endAt: 100 },
      { id: "kuva_spore", startAt: 1000, endAt: 999999999999 },
      { id: "kuva_spore", startAt: 0, endAt: 500 },
      { id: "proxy_bloom", startAt: 10, endAt: 500 },
      { id: "tau_reed", startAt: 10, endAt: 500 },
    ],
  });
  assert.deepEqual(bad.codex, ["kuva_spore"]);
  assert.deepEqual(bad.equipped, ["kuva_spore"]);
  assert.equal(bad.active.length, 2);
  assert.equal(bad.active[0].endAt, 1000 + HYBRID_CATALOG.kuva_spore.hours * HORA_ARROZAL);

  const maxed = {
    codex: [...HYBRID_ORDER],
    equipped: ["kuva_spore", "proxy_bloom"],
    active: [
      { id: "tau_reed", startAt: T0, endAt: T0 + 1000 },
      { id: "hex_orchid", startAt: T0, endAt: T0 + 2000 },
    ],
  };
  assert.ok(JSON.stringify(maxed).length <= 520);

  assert.equal(HYBRID_ORDER.length, 18);
  assert.equal(HYBRID_LIMITS.maxEquipped, 2);
  assert.deepEqual(collectKeys(ARROZAL_HYBRIDS_TEXTS.es), collectKeys(ARROZAL_HYBRIDS_TEXTS.en));
  for (const lang of ["es", "en"]) {
    const t = ARROZAL_HYBRIDS_TEXTS[lang];
    for (const id of HYBRID_ORDER) {
      assert.equal(typeof t.strains[id], "string", `missing ${lang}.strains.${id}`);
    }
    for (const str of collectStrings(t)) {
      assert.equal(EMOJI_RE.test(str), false, `emoji in ${lang}: ${str}`);
    }
  }
});
