import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_MODS_TEXTS } from "../deploy/js/assets/arrozal_mods_texts.js";
import {
  auraCapacityBonus,
  createModState,
  dissolveDuplicateMods,
  equipMod,
  grantModDrop,
  installReactor,
  MOD_CATALOG,
  MOD_LIMITS,
  MOD_ORDER,
  modBonuses,
  modCapacity,
  modDrain,
  modUpgradeCost,
  polarizeModSlot,
  previewModDelta,
  sanitizeModState,
  slotModCost,
  spareModCopies,
  switchModConfig,
  transmuteMods,
  upgradeMod,
} from "../deploy/js/utils/arrozal/mods.js";
import { ofertaEdificio } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, EXTRACTORES } from "../deploy/js/utils/arrozal/expediciones.js";
import { cierraFisura, esperaFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  avanza,
  cobraExtractores,
  golpeaVisita,
  partidaNueva,
  plantaEn,
  ponForma,
  premioPedido,
  premioVisita,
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
  e.puntos = 5;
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
    .flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) && k !== "configs" ? collectKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
    .sort();
}

test("capacity, drain, polarity match/mismatch, aura bonus, and reactor doubling arithmetic", () => {
  assert.equal(modDrain("intensify", 0), 6);
  assert.equal(modDrain("intensify", 5), 11);
  assert.equal(slotModCost("intensify", 0, null), 6);
  assert.equal(slotModCost("intensify", 1, "madurai"), Math.ceil(7 / 2));
  assert.equal(slotModCost("intensify", 1, "vazarin"), Math.round(7 * 1.25));

  assert.equal(auraCapacityBonus(null, 0, null), 0);
  assert.equal(auraCapacityBonus("energy_siphon", 0, null), 2);
  assert.equal(auraCapacityBonus("energy_siphon", 2, "naramon"), 8);
  assert.equal(auraCapacityBonus("energy_siphon", 2, "madurai"), Math.floor(4 * 0.8));

  const e = readySave(T0);
  e.terrenos = { casa: 4, lua: 4 };
  assert.deepEqual(modCapacity(e), { used: 0, max: 24, free: 24 });

  e.mods.owned.energy_siphon = 1;
  e.mods.ranks.energy_siphon = 2;
  e.mods.owned.intensify = 1;
  e.mods.ranks.intensify = 1;
  assert.equal(equipMod(e, -1, "energy_siphon"), true);
  assert.equal(modCapacity(e).max, 28);

  assert.equal(installReactor(e), true);
  assert.equal(e.puntos, 4);
  assert.equal(installReactor(e), false);
  assert.equal(modCapacity(e).max, 52);

  assert.equal(polarizeModSlot(e, -1, "naramon"), true);
  assert.equal(e.puntos, 3);
  assert.equal(polarizeModSlot(e, -1, "naramon"), false);
  assert.equal(modCapacity(e).max, 56);

  assert.equal(equipMod(e, 0, "intensify"), true);
  assert.equal(modCapacity(e).used, 7);
  assert.equal(polarizeModSlot(e, 0, "madurai"), true);
  assert.equal(modCapacity(e).used, 4);
  assert.equal(polarizeModSlot(e, 0, "vazarin"), true);
  assert.equal(modCapacity(e).used, 9);
});

test("equip/unequip validation, duplicates, overflow rejection, preview, configs, and upgrade", () => {
  const e = readySave(T0);
  e.mods.owned = { intensify: 2, continuity: 1, energy_siphon: 1, blind_rage: 1, narrow_minded: 1, overextended: 1, fleeting_expertise: 1, vitality: 1 };
  e.mods.ranks = { intensify: 4, continuity: 4, blind_rage: 4 };
  e.mods.endo = 1000;

  assert.equal(equipMod(e, -1, "intensify"), false);
  assert.equal(equipMod(e, 0, "energy_siphon"), false);
  assert.equal(equipMod(e, 0, "redirection"), false);

  const prev = previewModDelta(e, 0, "intensify");
  assert.equal(prev.fits, true);
  assert.ok(Math.abs(prev.delta.fissureBonus - 0.3) < 1e-9);
  assert.equal(e.mods.configs[0].slots[0], null);

  assert.equal(equipMod(e, 0, "intensify"), true);
  assert.equal(equipMod(e, 1, "intensify"), false);
  assert.equal(equipMod(e, 1, "blind_rage"), true);
  assert.equal(equipMod(e, 2, "continuity"), false);

  const overPreview = previewModDelta(e, 2, "continuity");
  assert.equal(overPreview.fits, false);

  assert.equal(equipMod(e, -1, "energy_siphon"), true);
  assert.equal(equipMod(e, 2, "narrow_minded"), false);
  assert.equal(modCapacity(e).used, 20);
  assert.equal(modCapacity(e).max, 24);

  assert.equal(equipMod(e, 2, "vitality"), true);
  assert.equal(modCapacity(e).free, 0);
  assert.equal(upgradeMod(e, "intensify"), false);
  assert.equal(switchModConfig(e, 1), true);
  assert.equal(upgradeMod(e, "intensify"), false);
  assert.equal(switchModConfig(e, 0), true);
  assert.equal(equipMod(e, 2, null), true);
  assert.equal(equipMod(e, 1, null), true);
  assert.equal(modCapacity(e).used, 10);
  assert.equal(modUpgradeCost("intensify", 4), 320);
  assert.equal(upgradeMod(e, "intensify"), true);
  assert.equal(e.mods.ranks.intensify, 5);
  assert.equal(e.mods.endo, 680);
  assert.equal(upgradeMod(e, "intensify"), false);

  assert.equal(switchModConfig(e, 1), true);
  assert.equal(e.mods.configs[1].slots[0], null);
  assert.equal(modCapacity(e).used, 0);
  assert.equal(switchModConfig(e, 99), false);
  assert.equal(switchModConfig(e, 0), true);
  assert.equal(e.mods.configs[0].slots[0], "intensify");

  const polSave = readySave(T0);
  polSave.puntos = 2;
  polSave.mods.owned = { intensify: 1, blind_rage: 1 };
  polSave.mods.ranks = { intensify: 4, blind_rage: 4 };
  assert.equal(equipMod(polSave, 0, "intensify"), true);
  assert.equal(equipMod(polSave, 1, "blind_rage"), true);
  assert.equal(polarizeModSlot(polSave, 0, "vazarin"), false);
  assert.equal(polSave.puntos, 2);
  assert.equal(switchModConfig(polSave, 1), true);
  assert.equal(polarizeModSlot(polSave, 0, "vazarin"), false);
  assert.equal(polSave.puntos, 2);

  const overSave = readySave(T0);
  overSave.mods.owned = { intensify: 1, blind_rage: 1, narrow_minded: 1 };
  overSave.mods.ranks = { intensify: 5, blind_rage: 5, narrow_minded: 5 };
  overSave.mods.configs[0].slots = ["intensify", "blind_rage", "narrow_minded", null, null, null];
  assert.ok(modCapacity(overSave).used > modCapacity(overSave).max);
  assert.equal(previewModDelta(overSave, 0, null).fits, true);
  assert.equal(equipMod(overSave, 0, null), true);
  assert.equal(overSave.mods.configs[0].slots[0], null);
});

test("dissolve duplicates, transmute 4->1, and Deimos corrupted drops", () => {
  const e = readySave(T0);
  e.mods.owned = { vitality: 3, intensify: 2, blind_rage: 2 };
  assert.equal(spareModCopies(e), 4);

  const tx = transmuteMods(e, () => 0);
  assert.ok(tx);
  assert.equal(tx.isNew, true);
  assert.equal(tx.bonusEndo, 0);
  assert.equal(spareModCopies(e), 0);
  assert.equal(e.mods.owned.vitality, 1);
  assert.equal(e.mods.owned.intensify, 1);
  assert.equal(e.mods.owned.blind_rage, 1);
  assert.equal(transmuteMods(e, () => 0), null);

  e.mods.owned.vitality = 3;
  e.mods.owned.energy_siphon = 2;
  const diss = dissolveDuplicateMods(e);
  assert.deepEqual(diss, { dissolved: 3, endo: 55 });
  assert.equal(e.mods.endo, 55);
  assert.equal(e.mods.owned.vitality, 1);
  assert.equal(e.mods.owned.energy_siphon, 1);

  for (const id of MOD_ORDER) e.mods.owned[id] = 1;
  e.mods.owned.vitality = 5;
  const dupTx = transmuteMods(e, () => 0);
  assert.equal(dupTx.isNew, false);
  assert.equal(dupTx.bonusEndo, 40);
  assert.equal(e.mods.endo, 95);

  const fresh = readySave(T0);
  const deimosDrop = grantModDrop(fresh, { terrain: "deimos", random: () => 0.1 });
  assert.equal(MOD_CATALOG[deimosDrop.modId].corrupted, true);
  assert.equal(deimosDrop.endo, 25);

  const homeDrop = grantModDrop(fresh, { terrain: "casa", random: () => 0.1 });
  assert.equal(MOD_CATALOG[homeDrop.modId].corrupted, false);
  assert.equal(homeDrop.endo, 15);
});

test("mods persist across ponForma, survive legacy v4 abrePartida, and sanitize malformed payloads", () => {
  const e = readySave(T0);
  e.mods.endo = 120;
  e.mods.reactor = true;
  e.mods.owned = { intensify: 2, energy_siphon: 1 };
  e.mods.ranks = { intensify: 2 };
  equipMod(e, -1, "energy_siphon");
  equipMod(e, 0, "intensify");
  const snapshot = structuredClone(e.mods);

  e.rango = RANGO_MAXIMO;
  assert.equal(ponForma(e, 0), true);
  assert.deepEqual(e.mods, snapshot);

  const legacy = readySave(T0);
  delete legacy.mods;
  const loaded = abrePartida(JSON.stringify(legacy));
  assert.deepEqual(loaded.mods, createModState());

  const broken = sanitizeModState({
    endo: -50,
    reactor: "yes",
    active: 9,
    owned: { intensify: 2, fake: 5, vitality: 0 },
    ranks: { intensify: 99, vitality: 3 },
    polarities: ["madurai", "invalid", null, "vazarin"],
    auraPolarity: "invalid",
    configs: [
      { aura: "intensify", slots: ["intensify", "intensify", "vitality", "energy_siphon", null, null] },
    ],
  });
  assert.equal(broken.endo, 0);
  assert.equal(broken.reactor, false);
  assert.equal(broken.active, 0);
  assert.deepEqual(broken.owned, { intensify: 2 });
  assert.deepEqual(broken.ranks, { intensify: 5 });
  assert.deepEqual(broken.polarities, ["madurai", null, null, "vazarin", null, null]);
  assert.equal(broken.auraPolarity, null);
  assert.equal(broken.configs[0].aura, null);
  assert.deepEqual(broken.configs[0].slots, ["intensify", null, null, null, null, null]);

  const capped = sanitizeModState({ owned: { intensify: 50000 } });
  assert.equal(capped.owned.intensify, 9999);

  loaded.mods = "broken";
  repara(loaded, T0 + 1000);
  assert.deepEqual(loaded.mods, createModState());
});

test("zero drift when empty and additive bonuses across engine modules", () => {
  const base = readySave(T0);
  assert.ok(Object.values(modBonuses(base)).every((v) => v === 0));

  const withLight = structuredClone(base);
  withLight.mods.owned = { redirection: 1 };
  equipMod(withLight, 0, "redirection");
  assert.ok(Math.abs(luzDelLoto(withLight) / luzDelLoto(base) - 1.05) < 1e-9);

  const withPassives = structuredClone(base);
  withPassives.mods.owned = { stretch: 1, overextended: 1 };
  equipMod(withPassives, 0, "stretch");
  equipMod(withPassives, 1, "overextended");
  assert.ok(Math.abs(fuerzaPasivas(withPassives) / fuerzaPasivas(base) - 1.13) < 1e-9);

  const withBld = structuredClone(base);
  withBld.mods.owned = { vitality: 1, growing_power: 1 };
  equipMod(withBld, -1, "growing_power");
  equipMod(withBld, 0, "vitality");
  assert.ok(produccion(withBld) > produccion(base) * 1.05);

  const withCost = structuredClone(base);
  withCost.mods.owned = { corrosive_projection: 1 };
  withCost.mods.ranks = { corrosive_projection: 5 };
  equipMod(withCost, -1, "corrosive_projection");
  assert.ok(Math.abs(ofertaEdificio(withCost, "G", 1).coste / ofertaEdificio(base, "G", 1).coste - 0.94) < 1e-9);
  eligeSindicato(withCost, "perrin", T0);
  withCost.decrees.picked = ["frugal_builder"];
  withCost.vacio.una = 3;
  assert.ok(ofertaEdificio(withCost, "G", 1).coste >= ofertaEdificio(base, "G", 1).coste * (1 - MOD_LIMITS.maxBuildingCostDiscount) - 1e-9);

  const offBase = structuredClone(base);
  const offMod = structuredClone(base);
  offMod.mods.owned = { flow: 1 };
  equipMod(offMod, 0, "flow");
  const rBase = avanza(offBase, T0 + 2 * HORA_ARROZAL);
  const rMod = avanza(offMod, T0 + 2 * HORA_ARROZAL);
  assert.ok(rMod.grano > rBase.grano * 1.04);

  const withOrder = structuredClone(base);
  withOrder.mods.owned = { master_thief: 1 };
  equipMod(withOrder, 0, "master_thief");
  assert.ok(Math.abs(premioPedido(withOrder) / premioPedido(base) - 1.06) < 1e-9);

  const withVisit = structuredClone(base);
  base.visita = { c: "G", paleta: 0, especial: false, semilla: 7, golpes: 1 };
  withVisit.visita = { c: "G", paleta: 0, especial: false, semilla: 7, golpes: 1 };
  withVisit.mods.owned = { blind_rage: 1 };
  equipMod(withVisit, 0, "blind_rage");
  assert.ok(Math.abs(premioVisita(withVisit) / premioVisita(base) - 1.1) < 1e-9);
  const vRes = golpeaVisita(withVisit, { azar: () => 0.1 });
  assert.equal(vRes.vencida, true);
  assert.ok(vRes.modDrop);

  const fisBase = structuredClone(base);
  const fisMod = structuredClone(base);
  fisMod.mods.owned = { intensify: 1, continuity: 1, narrow_minded: 1 };
  equipMod(fisMod, 0, "intensify");
  equipMod(fisMod, 1, "continuity");
  equipMod(fisMod, 2, "narrow_minded");
  fisBase.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 10000 };
  fisMod.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 10000 };
  cierraFisura(fisBase, () => 0);
  cierraFisura(fisMod, () => 0);
  assert.ok(Math.abs(fisMod.fisura.efectos[0].queda / fisBase.fisura.efectos[0].queda - 1.05) < 1e-9);
  assert.ok(produccionAhora(fisMod) > produccionAhora(fisBase));
  assert.ok(Math.abs(esperaFisura(fisMod, () => 0.5) / esperaFisura(fisBase, () => 0.5) - 1.05) < 1e-9);

  const extBase = structuredClone(base);
  const extMod = structuredClone(base);
  extMod.mods.owned = { thiefs_wit: 1 };
  equipMod(extMod, 0, "thiefs_wit");
  despliegaExtractor(extBase, "titan", "casa", T0);
  despliegaExtractor(extMod, "titan", "casa", T0);
  const cBase = cobraExtractores(extBase, T0 + EXTRACTORES.titan.duraMs + 1, { azar: () => 0.99 });
  const cMod = cobraExtractores(extMod, T0 + EXTRACTORES.titan.duraMs + 1, { azar: () => 0.01 });
  assert.ok(Math.abs(cMod.grano / cBase.grano - 1.06) < 1e-9);
  assert.equal(cBase.extractores.modDrops.length, 0);
  assert.equal(cMod.extractores.modDrops.length, 1);

  const voidBase = structuredClone(base);
  const voidMod = structuredClone(base);
  voidMod.mods.owned = { streamline: 1, energy_siphon: 1 };
  equipMod(voidMod, -1, "energy_siphon");
  equipMod(voidMod, 0, "streamline");
  voidBase.vacio.e = 0;
  voidMod.vacio.e = 0;
  pasaVacio(voidBase, T0 + 20 * MINUTO_ARROZAL);
  pasaVacio(voidMod, T0 + 20 * MINUTO_ARROZAL);
  assert.ok(Math.abs(voidMod.vacio.e / voidBase.vacio.e - 1.1) < 1e-9);
});

test("ARROZAL_MODS_TEXTS has exact ES/EN key parity and covers all 16 mods", () => {
  assert.deepEqual(collectKeys(ARROZAL_MODS_TEXTS.es), collectKeys(ARROZAL_MODS_TEXTS.en));
  assert.deepEqual(Object.keys(ARROZAL_MODS_TEXTS.es.mods).sort(), [...MOD_ORDER].sort());
  assert.equal(ARROZAL_MODS_TEXTS.es.configs.length, MOD_LIMITS.configs);
  assert.equal(ARROZAL_MODS_TEXTS.en.configs.length, MOD_LIMITS.configs);
});
