import assert from "node:assert/strict";
import { test } from "node:test";
import { ARROZAL_STEEL_PATH_TEXTS } from "../deploy/js/assets/arrozal_steel_path_texts.js";
import { asomaEdificio, general, ofertaEdificio } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, recogeExtractores } from "../deploy/js/utils/arrozal/expediciones.js";
import { hayFisuras, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { liveStatSummary } from "../deploy/js/utils/arrozal/help.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  ascendSteelPath,
  partidaNueva,
  ponForma,
  premioPedido,
  premioVisita,
  produccion,
  repara,
  runSteelPathAutomation,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import {
  abandonArchimedea,
  archimedeaEnableMaxRank,
  ARCHIMEDEA_MODS,
  ARCHON_SHARD_ORDER,
  automationMilestones,
  availableShardCount,
  canEnableArchimedeaMod,
  canEnterSteelPath,
  claimArchimedeaRun,
  CODA_ANTIVIRUS,
  createSteelPathState,
  equipArchonShard,
  forgeArchonShard,
  fuseCoalescentShard,
  fuseTauArchonShard,
  isCodaUnlocked,
  sanitizeSteelPathState,
  setParazonSlot,
  STEEL_PATH_LIMITS,
  steelEssenceBonus,
  steelEssenceGain,
  steelPathBonuses,
  steelPathModifiers,
  steelSoftcap,
  strikeCodaHunt,
  toggleArchimedeaMod,
  toggleSteelAutomation,
} from "../deploy/js/utils/arrozal/steel_path.js";
import { pasaVacio, puedeLanzarAhora } from "../deploy/js/utils/arrozal/vacio.js";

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
    else if (Array.isArray(v)) out.push(...v.filter((x) => typeof x === "string"));
    else if (v && typeof v === "object") out.push(...collectStrings(v));
  }
  return out;
}

function readyEndgameSave(now = T0) {
  const e = partidaNueva(now);
  e.formas = 12;
  e.rango = RANGO_MAXIMO;
  e.grano = 5000;
  e.vida = 5000;
  e.edificios.G = 5;
  e.maximos.G = 5;
  e.terrenos = { casa: 4, lua: 4, orbe: 4, deimos: 4, hollvania: 4 };
  e.mejoras.resiembra = 1;
  e.mejoras.voidy = 1;
  e.logros = ["a", "b"];
  e.album = { G: [1, 0, 0, 0] };
  e.mods.owned = { vitality: 1 };
  e.relicMarket.ducats = 40;
  e.hybrids.codex = ["kuva_spore"];
  return e;
}

test("Steel Path ascension resets run state and preserves collection with bounded essence bonus", () => {
  const e = readyEndgameSave(T0);
  assert.equal(canEnterSteelPath(e), true);
  assert.equal(canEnterSteelPath({ ...e, formas: 11 }), false);
  const gain = steelEssenceGain(e);
  assert.ok(gain >= 20);

  const res = ascendSteelPath(e, T0 + 1000);
  assert.equal(res.ok, true);
  assert.equal(res.cycles, 1);
  assert.equal(res.essenceAdded, gain);
  assert.equal(e.formas, 0);
  assert.equal(e.rango, 0);
  assert.equal(e.edificios.G, 0);
  assert.deepEqual(e.terrenos, { casa: 4 });
  assert.deepEqual(e.logros, ["a", "b"]);
  assert.deepEqual(e.album, { G: [1, 0, 0, 0] });
  assert.deepEqual(e.mods.owned, { vitality: 1 });
  assert.equal(e.relicMarket.ducats, 40);
  assert.deepEqual(e.hybrids.codex, ["kuva_spore"]);

  assert.equal(steelSoftcap(50, 100, 0.5), 50);
  assert.equal(steelSoftcap(400, 100, 0.5), 200);
  assert.ok(steelEssenceBonus(e) > 0);
});

test("Archon shards forge, fuse Tau and coalescent, equip with 1.5x Tau scaling", () => {
  const e = readyEndgameSave(T0);
  e.steelPath.essence = 100;
  assert.equal(forgeArchonShard(e, "emerald").ok, false);
  assert.deepEqual(forgeArchonShard(e, "crimson", () => 0.1), { ok: true, color: "crimson", tau: true });
  assert.deepEqual(forgeArchonShard(e, "crimson", () => 0.9), { ok: true, color: "crimson", tau: false });
  assert.deepEqual(forgeArchonShard(e, "amber", () => 0.9), { ok: true, color: "amber", tau: false });
  assert.equal(forgeArchonShard(e, "azure", () => 0.9).ok, true);

  assert.equal(equipArchonShard(e, 0, "crimson", true).ok, true);
  assert.equal(availableShardCount(e, "crimson", true), 0);
  assert.equal(equipArchonShard(e, 1, "crimson", true).reason, "owned");

  assert.equal(fuseCoalescentShard(e, "topaz", false).ok, true);
  assert.equal(e.steelPath.shards.topaz, 1);

  e.steelPath.shards.azure = 3;
  assert.equal(fuseTauArchonShard(e, "azure").ok, true);
  assert.equal(e.steelPath.tauShards.azure, 1);
  assert.equal(equipArchonShard(e, 1, "azure", true).ok, true);

  const b = steelPathBonuses(e);
  assert.ok(Math.abs(b.fissureBonus - 0.15) < 1e-9);
  assert.ok(Math.abs(b.offlineBonus - 0.225) < 1e-9);
});

test("Automation milestones unlock by cycle, auto-buy, auto-renew, and auto-apply template on Forma", () => {
  const e = readyEndgameSave(T0);
  assert.deepEqual(automationMilestones(e), { buyBuildings: false, applyTemplate: false, renewExtractors: false });
  assert.equal(toggleSteelAutomation(e, "buyBuildings"), false);

  e.steelPath.cycles = 3;
  assert.equal(toggleSteelAutomation(e, "buyBuildings"), true);
  assert.equal(toggleSteelAutomation(e, "applyTemplate"), true);
  assert.equal(toggleSteelAutomation(e, "renewExtractors"), true);

  e.grano = 500;
  assert.equal(despliegaExtractor(e, "titan", "casa", T0), true);
  const changed = runSteelPathAutomation(e, T0 + 5 * HORA_ARROZAL);
  assert.equal(changed, true);
  assert.ok(e.edificios.G > 5);
  assert.equal(e.extractores.length, 1);

  e.plantillas[0] = ["C", "G", "I", "O"];
  e.maximos.C = 1;
  assert.equal(ponForma(e, 0), true);
  assert.equal(e.parcelas[0].c, "C");
});

test("Archimedea modifiers apply, abandon cleanly, and claim front-loaded bonus at rank 30", () => {
  const e = readyEndgameSave(T0);
  e.rango = 0;
  assert.equal(archimedeaEnableMaxRank(e), 5);
  assert.equal(canEnableArchimedeaMod(e), true);
  for (const mod of ARCHIMEDEA_MODS) assert.equal(toggleArchimedeaMod(e, mod), true);
  e.rango = 6;
  assert.equal(canEnableArchimedeaMod(e), false);
  const mods = steelPathModifiers(e);
  assert.deepEqual(mods, { noFissures: true, buildingCostMult: 1.2, noHighTiers: true, noVoidSkills: true });
  assert.equal(hayFisuras(e), false);
  assert.equal(asomaEdificio(e, "M"), false);
  assert.equal(puedeLanzarAhora(e, "siega"), false);
  assert.equal(toggleArchimedeaMod(e, "no_fissures"), true);
  assert.equal(toggleArchimedeaMod(e, "no_fissures"), false);
  const hiked = ofertaEdificio(e, "G", 1).coste;
  assert.equal(abandonArchimedea(e), true);
  assert.ok(hiked > ofertaEdificio(e, "G", 1).coste);

  e.rango = 0;
  toggleArchimedeaMod(e, "no_fissures");
  toggleArchimedeaMod(e, "cost_hike");
  assert.equal(claimArchimedeaRun(e).reason, "rank");
  e.rango = 30;
  const claimed = claimArchimedeaRun(e);
  assert.deepEqual(claimed, { ok: true, count: 2, essenceAdded: 10 });
  assert.equal(e.steelPath.archimedea.bestCount, 2);
  assert.equal(e.steelPath.archimedea.claimed, true);
  assert.ok(steelPathBonuses(e).buildingProd >= STEEL_PATH_LIMITS.archimedeaTiers[2]);

  e.rango = 0;
  toggleArchimedeaMod(e, "no_fissures");
  e.rango = 30;
  assert.equal(claimArchimedeaRun(e).reason, "claimed");

  assert.equal(ponForma(e, 0), true);
  assert.equal(e.steelPath.archimedea.claimed, false);
  assert.equal(e.rango, 0);
  const essenceBeforeForma = e.steelPath.essence;
  toggleArchimedeaMod(e, "cost_hike");
  toggleArchimedeaMod(e, "no_void_skills");
  e.rango = 30;
  assert.equal(ponForma(e, 1), true);
  assert.equal(e.steelPath.essence, essenceBeforeForma + 15);
  assert.equal(e.steelPath.archimedea.bestCount, 3);
  assert.equal(e.steelPath.archimedea.claimed, false);

  e.mejoras.recuerdo = 3;
  assert.equal(archimedeaEnableMaxRank(e), 20);
  e.rango = 20;
  assert.equal(toggleArchimedeaMod(e, "no_fissures"), true);
  assert.equal(toggleArchimedeaMod(e, "cost_hike"), true);
  e.rango = 21;
  assert.equal(toggleArchimedeaMod(e, "no_void_skills"), false);
  e.rango = 30;
  e.formas = STEEL_PATH_LIMITS.minFormas;
  const essenceBeforeAsc = e.steelPath.essence;
  const ascRes = ascendSteelPath(e, T0);
  assert.equal(ascRes.ok, true);
  assert.equal(e.steelPath.essence, essenceBeforeAsc + ascRes.essenceAdded);
  assert.equal(e.steelPath.archimedea.claimed, false);
});

test("Coda Hunt deduces antivirus, advances with potency, rewards defeat, and resets", () => {
  const e = readyEndgameSave(T0);
  assert.equal(isCodaUnlocked(e), true);
  e.steelPath.coda.target = 2;
  assert.equal(setParazonSlot(e, 0, CODA_ANTIVIRUS[0]), true);
  assert.equal(setParazonSlot(e, 1, CODA_ANTIVIRUS[0]), false);
  assert.equal(setParazonSlot(e, 1, CODA_ANTIVIRUS[1]), true);
  assert.equal(setParazonSlot(e, 2, "live_heartcell"), true);

  const miss = strikeCodaHunt(e, T0);
  assert.equal(miss.ok, true);
  assert.equal(miss.matched, false);
  assert.deepEqual(miss.eliminated, [0, 1]);
  assert.equal(strikeCodaHunt(e, T0 + 1000).reason, "cooldown");

  setParazonSlot(e, 0, CODA_ANTIVIRUS[2]);
  setParazonSlot(e, 1, "quick_correct");
  const hit1 = strikeCodaHunt(e, T0 + STEEL_PATH_LIMITS.codaCooldownMs);
  assert.equal(hit1.newlyMatched, true);
  assert.equal(hit1.progress, 80);

  const kill = strikeCodaHunt(e, T0 + 2 * STEEL_PATH_LIMITS.codaCooldownMs, () => 0.1);
  assert.equal(kill.defeated, true);
  assert.equal(e.steelPath.coda.defeated, 1);
  assert.equal(kill.shardDrop.tau, true);
  assert.ok(kill.essenceAdded >= STEEL_PATH_LIMITS.codaEssenceReward);
  assert.ok(kill.ducatsAdded >= STEEL_PATH_LIMITS.codaDucatsReward);
  assert.equal(e.steelPath.coda.progress, 0);
  assert.equal(e.steelPath.coda.matched, false);
});

test("zero-drift, full subsystem wiring, legacy v4 compat, sanitize, JSON size, and ES/EN parity", () => {
  const base = readyEndgameSave(T0);
  base.visita = { c: "G", paleta: 0, especial: false, golpes: 1 };
  base.fisura.efectos = [{ id: "sobrecarga", c: null, queda: 30000 }];
  base.pedidos = 2;
  assert.ok(Object.values(steelPathBonuses(base)).every((v) => v === 0));

  const boosted = structuredClone(base);
  boosted.steelPath.cycles = 2;
  boosted.steelPath.essence = 50;
  boosted.steelPath.shards = { crimson: 1, violet: 1 };
  boosted.steelPath.tauShards = { azure: 1 };
  boosted.steelPath.equipped = [{ color: "crimson", tau: false }, { color: "violet", tau: false }, { color: "azure", tau: true }, null, null];
  boosted.steelPath.archimedea.bestCount = 2;

  assert.ok(general(boosted) > general(base));
  assert.ok(luzDelLoto(boosted) > luzDelLoto(base));
  assert.ok(fuerzaPasivas(boosted) > fuerzaPasivas(base));
  assert.ok(produccion(boosted) > produccion(base));
  assert.ok(produccionAhora(boosted) > produccionAhora(base));
  assert.ok(premioPedido(boosted) > premioPedido(base));
  assert.ok(premioVisita(boosted) > premioVisita(base));
  assert.ok(liveStatSummary(boosted).offlineBonus > liveStatSummary(base).offlineBonus);

  const bV = structuredClone(base);
  const sV = structuredClone(boosted);
  bV.vacio.e = 0;
  sV.vacio.e = 0;
  sV.steelPath.tauShards.amber = 1;
  sV.steelPath.equipped[3] = { color: "amber", tau: true };
  pasaVacio(bV, T0 + 600_000);
  pasaVacio(sV, T0 + 600_000);
  assert.ok(sV.vacio.e > bV.vacio.e);

  const bEx = readyEndgameSave(T0);
  const sEx = readyEndgameSave(T0);
  sEx.steelPath.shards.emerald = 1;
  sEx.steelPath.equipped[0] = { color: "emerald", tau: false };
  despliegaExtractor(bEx, "titan", "casa", T0);
  despliegaExtractor(sEx, "titan", "casa", T0);
  assert.ok(recogeExtractores(sEx, T0 + 5 * HORA_ARROZAL, { prod: 10, azar: () => 0.99 }).grano > recogeExtractores(bEx, T0 + 5 * HORA_ARROZAL, { prod: 10, azar: () => 0.99 }).grano);

  const legacy = partidaNueva(T0);
  delete legacy.steelPath;
  assert.deepEqual(abrePartida(JSON.stringify(legacy)).steelPath, createSteelPathState());
  repara(legacy, T0);
  assert.deepEqual(legacy.steelPath, createSteelPathState());

  const clean = sanitizeSteelPathState({
    cycles: -5,
    essence: NaN,
    shards: { crimson: 1, fake: 9 },
    equipped: [{ color: "crimson", tau: false }, { color: "crimson", tau: false }, null, null, null],
    coda: { target: 99, tested: [0, 0, 12], parazon: ["byte_rythm", "byte_rythm", "nope"], progress: 500 },
  });
  assert.equal(clean.cycles, 0);
  assert.equal(clean.essence, 0);
  assert.equal(clean.equipped[1], null);
  assert.deepEqual(clean.coda.tested, [0]);
  assert.deepEqual(clean.coda.parazon, ["byte_rythm", null, null]);
  assert.ok(JSON.stringify(createSteelPathState()).length <= 360);

  assert.equal(ARCHON_SHARD_ORDER.length, 6);
  assert.deepEqual(collectKeys(ARROZAL_STEEL_PATH_TEXTS.es), collectKeys(ARROZAL_STEEL_PATH_TEXTS.en));
  for (const lang of ["es", "en"]) {
    for (const str of collectStrings(ARROZAL_STEEL_PATH_TEXTS[lang])) {
      assert.equal(EMOJI_RE.test(str), false, `emoji in ${lang}: ${str}`);
    }
  }
});
