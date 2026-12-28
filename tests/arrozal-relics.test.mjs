import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_RELICS_TEXTS } from "../deploy/js/assets/arrozal_relics_texts.js";
import { general } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, recogeExtractores } from "../deploy/js/utils/arrozal/expediciones.js";
import { cierraFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  avanza,
  hitWeeklyInvasion,
  partidaNueva,
  plantaEn,
  ponForma,
  premioPedido,
  premioVisita,
  produccion,
  repara,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import {
  abandonWeeklyInvasion,
  addVoidTraces,
  applyScannerRelicReward,
  BARO_CATALOG,
  BARO_ORDER,
  buyBaroItem,
  chooseSquadRelicReward,
  classifyScannedPrimeReward,
  createRelicMarketState,
  getBaroSchedule,
  getLiveBaroState,
  getWeeklyInvasion,
  grantRelicDrop,
  openSquadRelic,
  upgradeScannerRelicReward,
  RELIC_MARKET_LIMITS,
  RELIC_REWARD_ORDER,
  RELIC_REWARDS,
  relicMarketBonuses,
  sanitizeRelicMarketState,
  SCANNER_RESONANCE_LIMITS,
  scannerResonanceStatus,
  setLiveBaroState,
  startWeeklyInvasion,
  traceCapFor,
} from "../deploy/js/utils/arrozal/relic_market.js";
import { EFECTOS_FISURA, HORA_ARROZAL, MINUTO_ARROZAL, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { descuentoSindicato, pasaVacio } from "../deploy/js/utils/arrozal/vacio.js";

const T0 = 1_800_000_000_000;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

function readySave(now = T0) {
  const e = partidaNueva(now);
  e.vida = 1e15;
  e.grano = 1e15;
  e.rango = 4;
  e.formas = 2;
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

function collectStrings(obj) {
  return Object.values(obj).flatMap((v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? collectStrings(v) : []));
}

test("traceCapFor, addVoidTraces, and grantRelicDrop weighting", () => {
  const e = readySave();
  e.formas = 0;
  assert.equal(traceCapFor(e), 300);
  e.rango = 0;
  assert.equal(traceCapFor(e), 100);
  assert.deepEqual(addVoidTraces(e, 45), { added: 45, total: 45, cap: 100 });
  assert.deepEqual(addVoidTraces(e, 90), { added: 55, total: 100, cap: 100 });
  assert.deepEqual(addVoidTraces(e, -10), { added: 0, total: 100, cap: 100 });
  e.formas = 1;
  assert.equal(traceCapFor(e), 1600);

  assert.deepEqual(grantRelicDrop(e, { terrain: "casa", random: () => 0.1 }), { tier: "lith", total: 1, added: 1 });
  assert.deepEqual(grantRelicDrop(e, { terrain: "casa", random: () => 0.9 }), { tier: "meso", total: 1, added: 1 });
  assert.deepEqual(grantRelicDrop(e, { terrain: "lua", random: () => 0.9 }), { tier: "neo", total: 1, added: 1 });
  assert.deepEqual(grantRelicDrop(e, { terrain: "deimos", random: () => 0.9 }), { tier: "axi", total: 1, added: 1 });
  assert.deepEqual(grantRelicDrop(e, { tier: "axi" }), { tier: "axi", total: 2, added: 1 });
});

test("openSquadRelic and chooseSquadRelicReward enforce pending guard, formas, and ducats", () => {
  const e = readySave();
  e.rango = 10;
  addVoidTraces(e, 200);
  assert.equal(openSquadRelic(e, "lith", "radiant").ok, false);
  grantRelicDrop(e, { tier: "lith" });
  grantRelicDrop(e, { tier: "lith" });

  const opened = openSquadRelic(e, "lith", "radiant", () => 0.95);
  assert.equal(opened.ok, true);
  assert.equal(e.relicMarket.relics.lith, 1);
  assert.equal(e.relicMarket.traces, 100);
  assert.equal(e.relicMarket.pending.choices.length, 4);
  assert.equal(opened.choices[0].rarity, "rare");
  assert.equal(opened.choices[0].rewardId, "lex_prime");
  assert.equal(opened.choices[1].rarity, "uncommon");

  assert.equal(openSquadRelic(e, "lith", "intact").ok, false);

  const pickNew = chooseSquadRelicReward(e, 0);
  assert.deepEqual(pickNew, { ok: true, rewardId: "lex_prime", rarity: "rare", unlocked: true, ducatsAdded: 0 });
  assert.equal(e.relicMarket.pending, null);
  assert.deepEqual(e.relicMarket.owned, ["lex_prime"]);

  e.formas = 5;
  const allyCheck = openSquadRelic(e, "lith", "intact", () => 0.97);
  assert.equal(allyCheck.ok, true);
  assert.equal(allyCheck.choices[0].rarity, "uncommon");
  assert.equal(allyCheck.choices[1].rarity, "rare");

  const dupPick = chooseSquadRelicReward(e, 1);
  assert.deepEqual(dupPick, { ok: true, rewardId: "lex_prime", rarity: "rare", unlocked: false, ducatsAdded: 100 });
  assert.equal(e.relicMarket.ducats, 100);
  assert.equal(chooseSquadRelicReward(e, 0).ok, false);
});

test("Baro schedule supports anti-FOMO archive while away and rejects duplicates", () => {
  const week0Start = 0;
  const visiting = getBaroSchedule(week0Start + HORA_ARROZAL);
  assert.equal(visiting.isVisiting, true);
  assert.equal(visiting.rotation, 0);
  assert.equal(visiting.featured.length, 3);
  assert.equal(visiting.archive.length, 9);

  const away = getBaroSchedule(week0Start + 4 * 24 * HORA_ARROZAL);
  assert.equal(away.isVisiting, false);
  assert.equal(away.rotation, 0);

  const e = readySave(week0Start);
  e.relicMarket.ducats = 1000;
  assert.equal(buyBaroItem(e, visiting.featured[0], week0Start + 4 * 24 * HORA_ARROZAL).ok, false);
  const archBuy = buyBaroItem(e, away.archive[0], week0Start + 4 * 24 * HORA_ARROZAL);
  assert.equal(archBuy.ok, true);
  assert.equal(buyBaroItem(e, away.archive[0], week0Start + 4 * 24 * HORA_ARROZAL).ok, false);

  const featBuy = buyBaroItem(e, visiting.featured[0], week0Start + HORA_ARROZAL);
  assert.equal(featBuy.ok, true);
  assert.equal(e.relicMarket.baro.length, 2);
});

test("weekly invasion supports abandon, crit x2, 3 rounds, rewards, and once-per-week cap", () => {
  const now = T0;
  const weekly = getWeeklyInvasion(now);
  const e = readySave(now);
  e.terrenos = { casa: 4, lua: 4, orbe: 4 };
  const prod = produccion(e);

  assert.equal(startWeeklyInvasion(e, "ZZ", now).ok, false);
  assert.equal(startWeeklyInvasion(e, weekly.sides[0], now).ok, true);
  assert.equal(startWeeklyInvasion(e, weekly.sides[1], now).ok, false);
  assert.equal(abandonWeeklyInvasion(e, now).ok, true);
  assert.equal(e.relicMarket.invasion.round, 0);
  assert.equal(startWeeklyInvasion(e, weekly.sides[1], now).ok, true);

  const h1 = hitWeeklyInvasion(e, now, { critical: true });
  assert.equal(h1.ok, true);
  assert.equal(h1.invasion.hitsLeft, 1);
  const h2 = hitWeeklyInvasion(e, now, { critical: false });
  assert.equal(h2.roundCleared, true);
  assert.equal(h2.invasion.round, 2);
  assert.equal(h2.invasion.hitsLeft, 4);

  hitWeeklyInvasion(e, now, { critical: true });
  const r2Done = hitWeeklyInvasion(e, now, { critical: true });
  assert.equal(r2Done.roundCleared, true);
  assert.equal(r2Done.invasion.round, 3);
  assert.equal(r2Done.invasion.hitsLeft, 5);

  hitWeeklyInvasion(e, now, { critical: true });
  hitWeeklyInvasion(e, now, { critical: true });
  const done = hitWeeklyInvasion(e, now, { critical: false });
  assert.equal(done.completed, true);
  assert.equal(done.tracesAdded, RELIC_MARKET_LIMITS.invasionTraces);
  assert.equal(e.relicMarket.relics.meso, 1);
  assert.equal(e.relicMarket.relics.axi, 1);
  assert.ok(Math.abs(done.grano - prod * RELIC_MARKET_LIMITS.invasionGrainMinutes) < 1e-6);
  assert.equal(startWeeklyInvasion(e, weekly.sides[0], now).ok, false);

  const nextWeek = now + RELIC_MARKET_LIMITS.weekMs;
  assert.equal(startWeeklyInvasion(e, getWeeklyInvasion(nextWeek).sides[0], nextWeek).ok, true);
});

test("zero-drift invariant, full subsystem bonuses, and buildingCost discount cap at 0.25", () => {
  const base = readySave(T0);
  const empty = relicMarketBonuses(base);
  assert.ok(Object.values(empty).every((v) => v === 0));

  const legacy = structuredClone(base);
  delete legacy.relicMarket;
  assert.equal(produccion(legacy), produccion(base));

  const full = readySave(T0);
  full.relicMarket.owned = [...RELIC_REWARD_ORDER];
  full.relicMarket.baro = [...BARO_ORDER];
  const bonuses = relicMarketBonuses(full);
  assert.ok(bonuses.buildingProd > 0);
  assert.ok(bonuses.fieldBonus > 0);
  assert.ok(bonuses.buildingCost < 0);
  assert.ok(bonuses.offlineBonus > 0);
  assert.ok(bonuses.lightBonus > 0);
  assert.ok(bonuses.passiveBonus > 0);
  assert.ok(bonuses.fissureBonus > 0);
  assert.ok(bonuses.fissureDuration > 0);
  assert.ok(bonuses.visitaMult > 0);
  assert.ok(bonuses.orderBonus > 0);
  assert.ok(bonuses.extractorBonus > 0);
  assert.ok(bonuses.voidRecharge > 0);

  assert.ok(general(full) > general(base));
  assert.ok(luzDelLoto(full) > luzDelLoto(base));
  assert.ok(fuerzaPasivas(full) > fuerzaPasivas(base));
  assert.ok(premioPedido(full) > premioPedido(base));
  full.visita = { c: "G", paleta: 0, especial: false, semilla: 1, golpes: 1 };
  base.visita = { c: "G", paleta: 0, especial: false, semilla: 1, golpes: 1 };
  assert.ok(premioVisita(full) > premioVisita(base));

  base.fisura.efectos = [{ id: "sobrecarga", c: null, queda: EFECTOS_FISURA.sobrecarga.dura }];
  full.fisura.efectos = [{ id: "sobrecarga", c: null, queda: EFECTOS_FISURA.sobrecarga.dura }];
  assert.ok(produccionAhora(full) > produccionAhora(base));

  base.vacio.e = 0;
  full.vacio.e = 0;
  pasaVacio(base, T0 + 5 * MINUTO_ARROZAL);
  pasaVacio(full, T0 + 5 * MINUTO_ARROZAL);
  assert.ok(full.vacio.e > base.vacio.e);

  const offBase = readySave(T0);
  const offFull = readySave(T0);
  offFull.relicMarket.owned = ["soma_prime"];
  const rOffBase = avanza(offBase, T0 + 10 * MINUTO_ARROZAL);
  const rOffFull = avanza(offFull, T0 + 10 * MINUTO_ARROZAL);
  assert.ok(rOffFull.grano > rOffBase.grano);

  full.sindicato.id = "perrin";
  full.mods.owned.corrosive_projection = 1;
  full.mods.ranks.corrosive_projection = 5;
  full.mods.configs[0].aura = "corrosive_projection";
  full.decrees.active = ["building_cost_discount"];
  assert.ok(descuentoSindicato(full) >= 0.75);
});

test("fissure and extractor drops append after existing RNG rolls", () => {
  const e = readySave(T0);
  e.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 5000 };
  const close = cierraFisura(e, () => 0.1);
  assert.equal(close.fisura.id, "sobrecarga");
  assert.ok(close.tracesAdded >= 12);
  assert.equal(close.relicDrop.tier, "lith");

  const ext = readySave(T0);
  assert.equal(despliegaExtractor(ext, "titan", "casa", T0), true);
  const out = recogeExtractores(ext, T0 + 5 * HORA_ARROZAL, { prod: 100, azar: () => 0.1 });
  assert.equal(out.tracesAdded, 18);
  assert.equal(out.relicDrops.length, 1);
  assert.equal(out.relicDrops[0].tier, "lith");
});

test("legacy v4 compat, corruption sanitize, compact JSON size, and ES/EN text parity", () => {
  const emptyJson = JSON.stringify(createRelicMarketState());
  assert.ok(emptyJson.length <= 450, `Expected <= 450 bytes, got ${emptyJson.length}`);

  const legacy = readySave(T0);
  delete legacy.relicMarket;
  const loaded = abrePartida(JSON.stringify(legacy));
  assert.deepEqual(loaded.relicMarket, createRelicMarketState());

  const corrupt = sanitizeRelicMarketState({
    traces: 99999,
    ducats: -50,
    relics: { lith: 5000, meso: -3, bad: 10 },
    owned: ["braton_prime", "braton_prime", "invalid"],
    baro: ["primed_flow", "primed_flow", "nope"],
    pending: { tier: "lith", refinement: "intact", choices: [{ rewardId: "braton_prime", rarity: "rare" }] },
    invasion: { week: 10, claimed: false, side: "N", round: 9, hitsLeft: 99 },
  }, loaded);
  assert.equal(corrupt.traces, traceCapFor(loaded));
  assert.equal(corrupt.ducats, 0);
  assert.equal(corrupt.relics.lith, RELIC_MARKET_LIMITS.maxRelicsPerTier);
  assert.equal(corrupt.relics.meso, 0);
  assert.deepEqual(corrupt.owned, ["braton_prime"]);
  assert.deepEqual(corrupt.baro, ["primed_flow"]);
  assert.equal(corrupt.pending, null);
  assert.deepEqual(corrupt.invasion, { week: 10, claimed: false, side: "N", round: 3, hitsLeft: 5 });

  repara(loaded, T0 + 1000);
  assert.deepEqual(loaded.relicMarket, createRelicMarketState());

  assert.deepEqual(collectKeys(ARROZAL_RELICS_TEXTS.es), collectKeys(ARROZAL_RELICS_TEXTS.en));
  for (const s of [...collectStrings(ARROZAL_RELICS_TEXTS.es), ...collectStrings(ARROZAL_RELICS_TEXTS.en)]) {
    assert.equal(EMOJI_RE.test(s), false, `Unexpected emoji in text: ${s}`);
  }
  assert.equal(RELIC_REWARD_ORDER.length, 12);
  assert.equal(BARO_ORDER.length, 12);
  assert.equal(Object.keys(RELIC_REWARDS).length, 12);
  assert.equal(Object.keys(BARO_CATALOG).length, 12);
});

test("hitWeeklyInvasion returns full procesa-compatible summary on round 1 and round 3 completion", () => {
  const now = T0;
  const weekly = getWeeklyInvasion(now);
  const e = readySave(now);
  assert.equal(startWeeklyInvasion(e, weekly.sides[0], now).ok, true);

  const r1 = hitWeeklyInvasion(e, now, { critical: false });
  assert.equal(r1.ok, true);
  assert.equal(r1.ms, 0);
  assert.deepEqual(r1.cortes, []);
  assert.deepEqual(r1.pedidos, []);
  assert.deepEqual(r1.ropa, []);

  hitWeeklyInvasion(e, now, { critical: true });
  hitWeeklyInvasion(e, now, { critical: true });
  hitWeeklyInvasion(e, now, { critical: true });
  hitWeeklyInvasion(e, now, { critical: true });
  hitWeeklyInvasion(e, now, { critical: true });
  const r3 = hitWeeklyInvasion(e, now, { critical: false });
  assert.equal(r3.ok, true);
  assert.equal(r3.completed, true);
  assert.equal(r3.ms, 0);
  assert.deepEqual(r3.cortes, []);
  assert.deepEqual(r3.pedidos, []);
  assert.deepEqual(r3.ropa, []);
});

test("clock rewind cannot reset claimed invasion or buy off-schedule Baro featured item", () => {
  const week10Away = 10 * RELIC_MARKET_LIMITS.weekMs + 4 * 24 * HORA_ARROZAL;
  const week10Visiting = 10 * RELIC_MARKET_LIMITS.weekMs + HORA_ARROZAL;
  const week9 = 9 * RELIC_MARKET_LIMITS.weekMs + HORA_ARROZAL;
  const e = readySave(week10Away);
  e.maxT = week10Away;
  e.relicMarket.ducats = 1000;
  const featured = getBaroSchedule(week10Away).featured[0];
  assert.equal(buyBaroItem(e, featured, week10Visiting).ok, false);

  const weekly = getWeeklyInvasion(week10Away);
  assert.equal(startWeeklyInvasion(e, weekly.sides[0], week10Away).ok, true);
  e.relicMarket.invasion.claimed = true;
  e.relicMarket.invasion.round = 0;
  e.relicMarket.invasion.hitsLeft = 0;
  assert.equal(startWeeklyInvasion(e, weekly.sides[0], week9).ok, false);
  assert.equal(e.relicMarket.invasion.claimed, true);

  const noMax = readySave(week9);
  noMax.maxT = 0;
  noMax.relicMarket.invasion = { week: 10, claimed: true, side: null, round: 0, hitsLeft: 0 };
  assert.equal(startWeeklyInvasion(noMax, getWeeklyInvasion(week9).sides[0], week9).ok, false);
  assert.equal(abandonWeeklyInvasion(noMax, week9).ok, false);
  assert.equal(hitWeeklyInvasion(noMax, week9).ok, false);
  assert.equal(noMax.relicMarket.invasion.claimed, true);
});

test("ponForma preserves 1600 void traces across abrePartida and subsequent addVoidTraces", () => {
  const e = readySave(T0);
  e.formas = 0;
  e.rango = RANGO_MAXIMO;
  assert.equal(traceCapFor(e), 1600);
  assert.deepEqual(addVoidTraces(e, 1600), { added: 1600, total: 1600, cap: 1600 });

  assert.equal(ponForma(e, 0), true);
  assert.equal(e.rango < RANGO_MAXIMO, true);
  assert.equal(traceCapFor(e), 1600);

  const loaded = abrePartida(JSON.stringify(e));
  assert.equal(loaded.relicMarket.traces, 1600);
  assert.deepEqual(addVoidTraces(loaded, 50), { added: 0, total: 1600, cap: 1600 });
  assert.equal(loaded.relicMarket.traces, 1600);

  const overCap = readySave(T0);
  overCap.formas = 0;
  overCap.rango = 0;
  overCap.relicMarket.traces = 500;
  assert.deepEqual(addVoidTraces(overCap, 25), { added: 0, total: 500, cap: 100 });
});

test("sanitizePending rejects tier mismatch and recomputes isNew; sanitizeInvasion rejects wrong matchup side", () => {
  const e = readySave(T0);
  const badTier = sanitizeRelicMarketState({
    owned: ["braton_prime"],
    pending: {
      tier: "lith",
      refinement: "intact",
      choices: [
        { rewardId: "braton_prime", rarity: "common", isNew: true },
        { rewardId: "orthos_prime", rarity: "common", isNew: true },
        { rewardId: "paris_prime", rarity: "uncommon", isNew: true },
        { rewardId: "lex_prime", rarity: "rare", isNew: true },
      ],
    },
  }, e);
  assert.equal(badTier.pending, null);

  const recomputed = sanitizeRelicMarketState({
    owned: ["braton_prime", "lex_prime"],
    pending: {
      tier: "lith",
      refinement: "intact",
      choices: [
        { rewardId: "braton_prime", rarity: "common", isNew: true },
        { rewardId: "braton_prime", rarity: "common", isNew: true },
        { rewardId: "paris_prime", rarity: "uncommon", isNew: false },
        { rewardId: "lex_prime", rarity: "rare", isNew: true },
      ],
    },
  }, e);
  assert.deepEqual(recomputed.pending.choices.map((c) => c.isNew), [false, false, true, false]);

  const badSide = sanitizeRelicMarketState({
    invasion: { week: 10, claimed: false, side: "G", round: 2, hitsLeft: 3 },
  }, e);
  assert.deepEqual(badSide.invasion, { week: 10, claimed: false, side: null, round: 0, hitsLeft: 0 });
});

test("classifyScannedPrimeReward filters non-prime items, picks highest rarity, and parses relic tier", () => {
  const ducatsMap = {
    "Braton Prime Blueprint": 15,
    "Paris Prime Upper Limb": 45,
    "Glaive Prime Blueprint": 100,
    "Forma Blueprint": 0,
  };
  const getDucats = (name) => ducatsMap[name] ?? 0;

  assert.equal(classifyScannedPrimeReward(null, "Lith A1", getDucats), null);
  assert.equal(classifyScannedPrimeReward([
    { name: "Glaive Prime Blueprint", reliquia: true },
    { name: "Glaive Prime Blueprint", arcano: true },
    { name: "Forma Blueprint" },
    { name: "   " },
  ], "Axi G1", getDucats), null);

  assert.deepEqual(
    classifyScannedPrimeReward([
      { name: "Braton Prime Blueprint" },
      { name: "Paris Prime Upper Limb" },
      { name: "Glaive Prime Blueprint" },
    ], "AXI G1", getDucats),
    { rarity: "rare", tier: "axi", partName: "Glaive Prime Blueprint" },
  );

  assert.deepEqual(
    classifyScannedPrimeReward([
      { name: "Braton Prime Blueprint" },
      { name: "Paris Prime Upper Limb" },
    ], "Unknown", getDucats),
    { rarity: "uncommon", tier: null, partName: "Paris Prime Upper Limb" },
  );

  assert.deepEqual(
    classifyScannedPrimeReward([{ name: "Unknown Prime Barrel" }], "Neo K1", () => 0),
    { rarity: "common", tier: "neo", partName: "Unknown Prime Barrel" },
  );
});

test("upgradeScannerRelicReward pays rarity delta without consuming a second scan slot", () => {
  const e = readySave(T0);
  e.maxT = T0;
  const base = applyScannerRelicReward(e, { rarity: "common", tier: "lith", nowMs: T0 });
  assert.equal(base.ok, true);
  assert.equal(e.relicMarket.scanLog.length, 1);

  assert.equal(upgradeScannerRelicReward(e, { fromRarity: "common", toRarity: "common", nowMs: T0 + 10_000 }).ok, false);
  assert.equal(upgradeScannerRelicReward(e, { fromRarity: "common", toRarity: "rare", nowMs: T0 + 200_000 }).ok, false);

  const up = upgradeScannerRelicReward(e, { fromRarity: "common", toRarity: "rare", tier: "axi", nowMs: T0 + 20_000 });
  assert.equal(up.ok, true);
  assert.equal(up.upgraded, true);
  assert.equal(up.tracesAdded, 23);
  assert.equal(up.ducatsAdded, 20);
  assert.equal(up.relicDrop.tier, "axi");
  assert.equal(up.freeRadiantAdded, 1);
  assert.equal(e.relicMarket.scanLog.length, 1);
  assert.equal(e.relicMarket.traces, 35);
  assert.equal(e.relicMarket.ducats, 25);
});

test("scanner resonance enforces payouts, 3/h cap, 90s cooldown, clock-rewind immunity, and freeRadiant cap", () => {
  const e = readySave(T0);
  e.maxT = T0;

  assert.equal(applyScannerRelicReward(e, { rarity: "legendary", nowMs: T0 }).ok, false);

  const r1 = applyScannerRelicReward(e, { rarity: "common", nowMs: T0 });
  assert.deepEqual(r1, {
    ok: true,
    rarity: "common",
    tracesAdded: 12,
    ducatsAdded: 5,
    relicDrop: null,
    freeRadiantAdded: 0,
    freeRadiant: 0,
    remaining: 2,
  });

  assert.deepEqual(
    applyScannerRelicReward(e, { rarity: "uncommon", tier: "meso", nowMs: T0 + 89_000 }),
    { ok: false, reason: "cooldown", remaining: 2 },
  );

  const statusBefore = scannerResonanceStatus(e, T0 + 30_000);
  assert.deepEqual(statusBefore, {
    used: 1,
    remaining: 2,
    maxPerHour: 3,
    freeRadiant: 0,
    nextSlotMs: 0,
    cooldownMs: 60_000,
  });

  const r2 = applyScannerRelicReward(e, { rarity: "uncommon", tier: "meso", nowMs: T0 + 90_000 });
  assert.equal(r2.ok, true);
  assert.equal(r2.tracesAdded, 20);
  assert.equal(r2.ducatsAdded, 10);
  assert.equal(r2.relicDrop.tier, "meso");
  assert.equal(r2.freeRadiant, 0);
  assert.equal(r2.remaining, 1);

  const r3 = applyScannerRelicReward(e, { rarity: "rare", tier: "axi", nowMs: T0 + 180_000 });
  assert.equal(r3.ok, true);
  assert.equal(r3.tracesAdded, 35);
  assert.equal(r3.ducatsAdded, 25);
  assert.equal(r3.relicDrop.tier, "axi");
  assert.equal(r3.freeRadiantAdded, 1);
  assert.equal(r3.freeRadiant, 1);
  assert.equal(r3.remaining, 0);

  assert.deepEqual(
    applyScannerRelicReward(e, { rarity: "rare", tier: "axi", nowMs: T0 + 500_000 }),
    { ok: false, reason: "cap", remaining: 0 },
  );
  assert.deepEqual(
    applyScannerRelicReward(e, { rarity: "rare", tier: "axi", nowMs: T0 - HORA_ARROZAL }),
    { ok: false, reason: "cap", remaining: 0 },
  );
  assert.equal(scannerResonanceStatus(e, T0 + 180_000).nextSlotMs, HORA_ARROZAL - 180_000);

  const tNext = T0 + HORA_ARROZAL;
  const r4 = applyScannerRelicReward(e, { rarity: "rare", tier: "neo", nowMs: tNext });
  assert.equal(r4.ok, true);
  assert.equal(r4.freeRadiantAdded, 1);
  assert.equal(r4.freeRadiant, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);

  const r5 = applyScannerRelicReward(e, { rarity: "rare", tier: "lith", nowMs: tNext + 90_000 });
  assert.equal(r5.ok, true);
  assert.equal(r5.freeRadiantAdded, 0);
  assert.equal(r5.freeRadiant, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);
});

test("openSquadRelic consumes freeRadiant at 0 traces while keeping pending clean", () => {
  const e = readySave(T0);
  e.relicMarket.traces = 0;
  e.relicMarket.freeRadiant = 1;
  grantRelicDrop(e, { tier: "lith" });
  grantRelicDrop(e, { tier: "lith" });

  const opened = openSquadRelic(e, "lith", "radiant", () => 0.95);
  assert.equal(opened.ok, true);
  assert.equal(opened.usedFreeRadiant, true);
  assert.equal(e.relicMarket.traces, 0);
  assert.equal(e.relicMarket.freeRadiant, 0);
  assert.deepEqual(Object.keys(e.relicMarket.pending).sort(), ["choices", "refinement", "tier"]);

  assert.equal(chooseSquadRelicReward(e, 0).ok, true);
  assert.deepEqual(openSquadRelic(e, "lith", "radiant", () => 0.95), { ok: false, reason: "noTraces" });

  e.relicMarket.traces = 120;
  const paid = openSquadRelic(e, "lith", "radiant", () => 0.95);
  assert.equal(paid.ok, true);
  assert.equal(paid.usedFreeRadiant, undefined);
  assert.equal(e.relicMarket.traces, 20);
});

test("scanner resonance save sanitization, JSON size <= 500 B, and ES/EN keys", () => {
  const emptyJson = JSON.stringify(createRelicMarketState());
  assert.ok(emptyJson.length <= 500, `Expected <= 500 bytes, got ${emptyJson.length}`);

  const e = readySave(T0);
  e.maxT = T0;
  e.relicMarket.freeRadiant = 9;
  e.relicMarket.scanLog = [T0 - HORA_ARROZAL - 1, T0 - 500, T0 - 400, T0 - 300, T0 - 200, T0 + 120_000, -5, NaN];
  const loaded = abrePartida(JSON.stringify(e));
  assert.equal(loaded.relicMarket.freeRadiant, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);
  assert.deepEqual(loaded.relicMarket.scanLog, [T0 - 400, T0 - 300, T0 - 200]);

  const legacy = readySave(T0);
  delete legacy.relicMarket;
  const migrated = abrePartida(JSON.stringify(legacy));
  assert.equal(migrated.relicMarket.freeRadiant, 0);
  assert.deepEqual(migrated.relicMarket.scanLog, []);

  assert.deepEqual(collectKeys(ARROZAL_RELICS_TEXTS.es), collectKeys(ARROZAL_RELICS_TEXTS.en));
  for (const key of [
    "scannerTitle",
    "scannerCharges",
    "scannerHint",
    "freeRadiantBadge",
    "freeRadiantHint",
    "scannerToastCommon",
    "scannerToastUncommon",
    "scannerToastRare",
  ]) {
    assert.ok(typeof ARROZAL_RELICS_TEXTS.es[key] === "string" && ARROZAL_RELICS_TEXTS.es[key].length > 0);
    assert.ok(typeof ARROZAL_RELICS_TEXTS.en[key] === "string" && ARROZAL_RELICS_TEXTS.en[key].length > 0);
  }
});

test("setLiveBaroState syncs live Baro schedule, falls back to UTC on expiry or null, and unlocks featured purchases", () => {
  const utcAway = 4 * 24 * HORA_ARROZAL;
  try {
    setLiveBaroState({
      active: true,
      activationMs: utcAway - HORA_ARROZAL,
      expiryMs: utcAway + 2 * HORA_ARROZAL,
      location: "  Kronia Relay  ",
    });
    assert.deepEqual(getLiveBaroState(), {
      active: true,
      activationMs: utcAway - HORA_ARROZAL,
      expiryMs: utcAway + 2 * HORA_ARROZAL,
      location: "Kronia Relay",
    });

    const visiting = getBaroSchedule(utcAway);
    assert.equal(visiting.isVisiting, true);
    assert.equal(visiting.source, "live");
    assert.equal(visiting.location, "Kronia Relay");
    assert.equal(visiting.remainingMs, 2 * HORA_ARROZAL);

    const forcedUtc = getBaroSchedule(utcAway, null);
    assert.equal(forcedUtc.isVisiting, false);
    assert.equal(forcedUtc.source, "utc");
    assert.equal(forcedUtc.location, null);

    const expired = getBaroSchedule(utcAway + 2 * HORA_ARROZAL);
    assert.equal(expired.isVisiting, false);
    assert.equal(expired.source, "utc");
    assert.equal(expired.location, null);

    const e = readySave(utcAway);
    e.relicMarket.ducats = 1000;
    assert.equal(buyBaroItem(e, visiting.featured[0], utcAway).ok, true);
    assert.equal(buyBaroItem(e, visiting.archive[0], utcAway).ok, true);

    setLiveBaroState({
      active: false,
      activationMs: 3 * HORA_ARROZAL,
      expiryMs: null,
      location: "Larunda Relay",
    });
    const away = getBaroSchedule(HORA_ARROZAL);
    assert.equal(away.isVisiting, false);
    assert.equal(away.source, "live");
    assert.equal(away.location, "Larunda Relay");
    assert.equal(away.remainingMs, 2 * HORA_ARROZAL);

    const eAway = readySave(HORA_ARROZAL);
    eAway.relicMarket.ducats = 1000;
    assert.equal(buyBaroItem(eAway, away.featured[0], HORA_ARROZAL).ok, false);
    assert.equal(buyBaroItem(eAway, away.archive[0], HORA_ARROZAL).ok, true);

    setLiveBaroState(null);
    assert.equal(getLiveBaroState(), null);
  } finally {
    setLiveBaroState(null);
  }
});
