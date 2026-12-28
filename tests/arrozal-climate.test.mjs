import test from "node:test";
import assert from "node:assert/strict";
import { ARROZAL_CLIMATE_TEXTS } from "../deploy/js/assets/arrozal_climate_texts.js";
import {
  fetchOrbitalWorldState,
  getCachedOrbitalWorldState,
  resetOrbitalWorldStateCache,
} from "../deploy/js/services/arrozal_climate.service.js";
import {
  CLIMATE_CYCLES,
  CLIMATE_LIMITS,
  climateBonuses,
  climateFactionMultiplier,
  consumeEchoCharge,
  createClimateState,
  dominantBoardFaction,
  getDailyFissure,
  getTerrainClimate,
  missionEchoStatus,
  sanitizeClimateState,
  setOrbitalWorldState,
  toggleClimateAttunement,
} from "../deploy/js/utils/arrozal/climate.js";
import { porEdificio } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor } from "../deploy/js/utils/arrozal/expediciones.js";
import { abreReliquia, cierraFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { fuerzaPasivas, luzDelLoto } from "../deploy/js/utils/arrozal/mejoras.js";
import {
  avanza,
  claimOrbitalEcho,
  cobraExtractores,
  eligePedido,
  partidaNueva,
  plantaEn,
  premioPedido,
  premioVisita,
  produccion,
} from "../deploy/js/utils/arrozal/motor.js";
import { abrePartida } from "../deploy/js/utils/arrozal/partida.js";
import { HORA_ARROZAL, MINUTO_ARROZAL, ORDEN_CULTIVOS, ORDEN_TERRENOS } from "../deploy/js/utils/arrozal/reglas.js";
import { getLiveBaroState } from "../deploy/js/utils/arrozal/relic_market.js";
import { pasaVacio } from "../deploy/js/utils/arrozal/vacio.js";

const DAY_MS = 24 * HORA_ARROZAL;
const T0 = Date.UTC(2026, 5, 1, 0, 0, 0);

function collectKeys(obj, prefix = "") {
  return Object.entries(obj)
    .flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? collectKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
    .sort();
}

function collectStrings(obj) {
  return Object.values(obj).flatMap((v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? collectStrings(v) : []));
}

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

function findPhaseTime(terrain, targetPhase, base = T0) {
  const cycle = CLIMATE_CYCLES[terrain];
  let cursor = base - (base % cycle.totalMs);
  for (const phase of cycle.phases) {
    if (phase.id === targetPhase) return cursor + Math.floor(phase.durationMs / 2);
    cursor += phase.durationMs;
  }
  throw new Error(`phase not found: ${terrain}.${targetPhase}`);
}

test("all 5 terrains compute deterministic UTC cycles, transitions, wrap-around, and positive-only bonuses", () => {
  const expectedTotals = {
    casa: 150 * MINUTO_ARROZAL,
    orbe: 1_600_000,
    deimos: 150 * MINUTO_ARROZAL,
    hollvania: 28 * DAY_MS,
    lua: 10 * HORA_ARROZAL,
  };
  for (const terrain of ORDEN_TERRENOS) {
    const cycle = CLIMATE_CYCLES[terrain];
    assert.equal(cycle.totalMs, expectedTotals[terrain]);
    let offset = 0;
    for (const phase of cycle.phases) {
      const start = getTerrainClimate(terrain, offset);
      assert.equal(start.terrain, terrain);
      assert.equal(start.phase, phase.id);
      assert.equal(start.remainingMs, phase.durationMs);
      assert.equal(start.source, "utc");
      const wrapped = getTerrainClimate(terrain, offset + cycle.totalMs * 3);
      assert.equal(wrapped.phase, phase.id);
      assert.equal(wrapped.remainingMs, phase.durationMs);
      for (const value of Object.values(phase.effects)) {
        assert.ok(value > 0, `${terrain}.${phase.id} must have positive bonuses`);
      }
      offset += phase.durationMs;
    }
  }
  assert.equal(getTerrainClimate("unknown", 0).terrain, "casa");
  assert.equal(getTerrainClimate("casa", NaN).phase, "day");
  assert.equal(getTerrainClimate("casa", -1).phase, "night");
  assert.equal(getTerrainClimate("casa", -1).remainingMs, 1);

  const liveValid = { casa: { phase: "night", expiryMs: T0 + 12345 } };
  const live = getTerrainClimate("casa", T0, liveValid);
  assert.equal(live.phase, "night");
  assert.equal(live.remainingMs, 12345);
  assert.equal(live.source, "live");

  const expiredFallback = getTerrainClimate("casa", T0, { casa: { phase: "night", expiryMs: T0 } });
  assert.equal(expiredFallback.source, "utc");

  const invalidPhaseFallback = getTerrainClimate("casa", T0, { casa: { phase: "bogus", expiryMs: T0 + 99999 } });
  assert.equal(invalidPhaseFallback.source, "utc");
});

test("getDailyFissure rotates deterministically across all 9 factions in 9 days", () => {
  const seen = new Set();
  for (let d = 0; d < ORDEN_CULTIVOS.length; d++) {
    const info = getDailyFissure(T0 + d * DAY_MS);
    seen.add(info.faction);
    assert.equal(info.bonus, CLIMATE_LIMITS.fissureOfDayBonus);
    assert.equal(info.remainingMs, DAY_MS);
  }
  assert.equal(seen.size, ORDEN_CULTIVOS.length);
  const beforeReset = getDailyFissure(T0 + DAY_MS - 1);
  const afterReset = getDailyFissure(T0 + DAY_MS);
  assert.notEqual(beforeReset.dayIndex, afterReset.dayIndex);
  assert.equal(beforeReset.remainingMs, 1);
  assert.equal(getDailyFissure(T0, { dailyFaction: "S" }).faction, "S");
  assert.equal(getDailyFissure(T0, { dailyFaction: "INVALID" }).faction, getDailyFissure(T0).faction);
});

test("unattuned state produces exact zero-drift across production, passives, void, fissures, and extractors", () => {
  const e = readySave(findPhaseTime("casa", "day"));
  assert.equal(e.climate.attuned, false);
  const bonuses = climateBonuses(e);
  for (const [k, v] of Object.entries(bonuses)) {
    assert.equal(v, k === "dailyFaction" ? null : 0);
  }
  assert.equal(climateFactionMultiplier(e, "G"), 1);

  const without = structuredClone(e);
  delete without.climate;

  assert.equal(produccion(e), produccion(without));
  assert.deepEqual(porEdificio(e), porEdificio(without));
  assert.equal(luzDelLoto(e), luzDelLoto(without));
  assert.equal(fuerzaPasivas(e), fuerzaPasivas(without));
  assert.equal(premioPedido(e), premioPedido(without));

  e.visita = { c: "G", paleta: 1, especial: false, semilla: 42, golpes: 2 };
  without.visita = structuredClone(e.visita);
  assert.equal(premioVisita(e), premioVisita(without));

  e.vacio.e = 10;
  without.vacio.e = 10;
  pasaVacio(e, e.t + 5 * MINUTO_ARROZAL);
  pasaVacio(without, without.t + 5 * MINUTO_ARROZAL);
  assert.equal(e.vacio.e, without.vacio.e);

  assert.ok(despliegaExtractor(e, "titan", "casa", e.t));
  assert.ok(despliegaExtractor(without, "titan", "casa", without.t));
  const c1 = cobraExtractores(e, e.t + 5 * HORA_ARROZAL, { azar: () => 0.99 });
  const c2 = cobraExtractores(without, without.t + 5 * HORA_ARROZAL, { azar: () => 0.99 });
  assert.equal(c1.grano, c2.grano);

  e.t = findPhaseTime("casa", "day") + 10 * MINUTO_ARROZAL;
  without.t = e.t;
  const a1 = avanza(e, e.t + 10 * MINUTO_ARROZAL, { azar: () => 0.99 });
  const a2 = avanza(without, without.t + 10 * MINUTO_ARROZAL, { azar: () => 0.99 });
  assert.equal(a1.grano, a2.grano);
});

test("attuned climate bonuses boost every hooked subsystem positively", () => {
  const dayT = findPhaseTime("casa", "day");
  const nightT = findPhaseTime("casa", "night");

  const eDay = readySave(dayT);
  const baseProdDay = produccion(eDay);
  const baseOrderDay = premioPedido(eDay);
  const baseByBldDay = porEdificio(eDay);
  const dailyFaction = getDailyFissure(dayT).faction;
  eDay.edificios[dailyFaction] = 5;
  const withDailyBase = porEdificio(eDay)[dailyFaction];
  toggleClimateAttunement(eDay, true);
  assert.ok(produccion(eDay) > baseProdDay);
  assert.ok(premioPedido(eDay, baseProdDay) > baseOrderDay);
  assert.equal(porEdificio(eDay)[dailyFaction], withDailyBase * (1 + CLIMATE_LIMITS.fissureOfDayBonus));
  assert.ok(baseByBldDay.G > 0);

  const eNight = readySave(nightT);
  eNight.vacio.e = 20;
  const eNightRef = structuredClone(eNight);
  toggleClimateAttunement(eNight, true);
  pasaVacio(eNight, nightT + 5 * MINUTO_ARROZAL);
  pasaVacio(eNightRef, nightT + 5 * MINUTO_ARROZAL);
  assert.ok(eNight.vacio.e > eNightRef.vacio.e);

  eNight.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 5000 };
  eNight.fisura.cerradas = 1;
  eNightRef.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 5000 };
  eNightRef.fisura.cerradas = 1;
  const rAtt = cierraFisura(eNight, () => 0.5);
  const rRef = cierraFisura(eNightRef, () => 0.5);
  assert.ok(rAtt.fisura && rRef.fisura);
  assert.ok(produccionAhora(eNight) / produccion(eNight) > produccionAhora(eNightRef) / produccion(eNightRef));

  const eLoot = readySave(nightT);
  eLoot.fisura.reliquias = 1;
  const eLootRef = structuredClone(eLoot);
  toggleClimateAttunement(eLoot, true);
  const lAtt = abreReliquia(eLoot, () => 0.01);
  const lRef = abreReliquia(eLootRef, () => 0.01);
  assert.equal(lAtt.fisura.id, "botin");
  assert.equal(lRef.fisura.id, "botin");
  assert.ok(lAtt.grano > lRef.grano);

  const eCold = readySave(findPhaseTime("orbe", "cold"));
  eCold.donde = "orbe";
  eCold.guardados.casa = eCold.parcelas;
  eCold.terrenos.orbe = 4;
  const eColdRef = structuredClone(eCold);
  toggleClimateAttunement(eCold, true);
  assert.ok(fuerzaPasivas(eCold) > fuerzaPasivas(eColdRef));
  const offAtt = avanza(eCold, eCold.t + 10 * MINUTO_ARROZAL, { azar: () => 0.99 });
  const offRef = avanza(eColdRef, eColdRef.t + 10 * MINUTO_ARROZAL, { azar: () => 0.99 });
  assert.ok(offAtt.grano / produccion(eCold) > offRef.grano / produccion(eColdRef));

  const eWarm = readySave(findPhaseTime("orbe", "warm"));
  eWarm.donde = "orbe";
  eWarm.guardados.casa = eWarm.parcelas;
  eWarm.terrenos.orbe = 4;
  eWarm.visita = { c: "G", paleta: 0, especial: false, semilla: 1, golpes: 1 };
  const eWarmRef = structuredClone(eWarm);
  toggleClimateAttunement(eWarm, true);
  assert.ok(premioVisita(eWarm) / produccion(eWarm) > premioVisita(eWarmRef) / produccion(eWarmRef));
  assert.ok(despliegaExtractor(eWarm, "titan", "orbe", eWarm.t));
  assert.ok(despliegaExtractor(eWarmRef, "titan", "orbe", eWarmRef.t));
  const collectAt = eWarm.t + 12 * CLIMATE_CYCLES.orbe.totalMs;
  const exAtt = cobraExtractores(eWarm, collectAt, { azar: () => 0.99 });
  const exRef = cobraExtractores(eWarmRef, collectAt, { azar: () => 0.99 });
  assert.ok(exAtt.grano / produccion(eWarm) > exRef.grano / produccion(eWarmRef));

  const eVome = readySave(findPhaseTime("deimos", "vome"));
  eVome.donde = "deimos";
  eVome.guardados.casa = eVome.parcelas;
  eVome.terrenos.deimos = 4;
  const eVomeRef = structuredClone(eVome);
  toggleClimateAttunement(eVome, true);
  assert.ok(luzDelLoto(eVome) > luzDelLoto(eVomeRef));

  const eSpring = readySave(findPhaseTime("hollvania", "spring"));
  eSpring.donde = "hollvania";
  eSpring.guardados.casa = eSpring.parcelas;
  eSpring.terrenos.hollvania = 4;
  const eSpringRef = structuredClone(eSpring);
  toggleClimateAttunement(eSpring, true);
  assert.ok(produccion(eSpring) > produccion(eSpringRef));

  const eFear = readySave(findPhaseTime("lua", "fear"));
  eFear.donde = "lua";
  eFear.guardados.casa = eFear.parcelas;
  eFear.terrenos.lua = 4;
  eFear.fisura.cerradas = 1;
  eFear.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: 5000 };
  const eFearRef = structuredClone(eFear);
  toggleClimateAttunement(eFear, true);
  cierraFisura(eFear, () => 0.5);
  cierraFisura(eFearRef, () => 0.5);
  assert.ok(eFear.fisura.efectos[0].queda > eFearRef.fisura.efectos[0].queda);
});

test("claimOrbitalEcho enforces lock, energy clamp, 3/h shared cap, web cooldown, recovery, and order automation", () => {
  const fresh = partidaNueva(T0);
  const locked = claimOrbitalEcho(fresh, T0);
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, "locked");

  const e = readySave(T0);
  e.vacio.e = 90;
  const first = claimOrbitalEcho(e, T0, { source: "web" });
  assert.equal(first.ok, true);
  assert.equal(first.gained, 10);
  assert.equal(first.energy, 100);
  assert.equal(first.remaining, 2);

  e.vacio.e = 10;
  const tooSoon = claimOrbitalEcho(e, T0 + 5 * MINUTO_ARROZAL, { source: "web" });
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.reason, "cooldown");

  const scan = claimOrbitalEcho(e, T0 + 5 * MINUTO_ARROZAL, { source: "scanner" });
  assert.equal(scan.ok, true);
  assert.equal(scan.gained, CLIMATE_LIMITS.echoEnergy);
  assert.equal(scan.remaining, 1);

  const order = claimOrbitalEcho(e, T0 + 6 * MINUTO_ARROZAL, { source: "order" });
  assert.equal(order.ok, true);
  assert.equal(order.remaining, 0);

  e.vacio.e = 10;
  e.vacio.t = T0 + 30 * MINUTO_ARROZAL;
  const capped = claimOrbitalEcho(e, T0 + 30 * MINUTO_ARROZAL, { source: "scanner" });
  assert.equal(capped.ok, false);
  assert.equal(capped.reason, "cap");

  const statusBefore = missionEchoStatus(e, T0 + 30 * MINUTO_ARROZAL);
  assert.equal(statusBefore.used, 3);
  assert.equal(statusBefore.remaining, 0);
  assert.equal(statusBefore.nextSlotMs, 30 * MINUTO_ARROZAL);
  assert.equal(statusBefore.webReady, false);

  e.vacio.e = 10;
  e.vacio.t = T0 + HORA_ARROZAL;
  const recovered = claimOrbitalEcho(e, T0 + HORA_ARROZAL, { source: "web" });
  assert.equal(recovered.ok, true);

  const eUnatt = readySave(T0);
  eUnatt.vacio.e = 20;
  eUnatt.pedido = { lados: ["G", "C"], elegido: null, lleva: 0, meta: 1 };
  eligePedido(eUnatt, "G");
  avanza(eUnatt, T0 + 2 * MINUTO_ARROZAL, { azar: () => 0.99 });
  assert.equal(eUnatt.climate.echoes.length, 0);

  const eAtt = readySave(T0);
  toggleClimateAttunement(eAtt, true);
  eAtt.vacio.e = 20;
  eAtt.pedido = { lados: ["G", "C"], elegido: null, lleva: 0, meta: 1 };
  eligePedido(eAtt, "G");
  avanza(eAtt, T0 + 2 * MINUTO_ARROZAL, { azar: () => 0.99 });
  assert.equal(eAtt.climate.echoes.length, 1);
  assert.ok(eAtt.vacio.e >= 35);
});

test("consumeEchoCharge and dominantBoardFaction handle thresholds and tie-breaks", () => {
  const e = readySave(T0);
  assert.equal(dominantBoardFaction(e)?.faction, "G");
  assert.equal(dominantBoardFaction(e)?.count, 2);
  assert.equal(dominantBoardFaction(e)?.total, 4);

  const singlePlot = { parcelas: [{ c: "G", viva: true }, { c: "C", viva: false }] };
  assert.equal(dominantBoardFaction(singlePlot), null);

  const splitBoard = {
    parcelas: [
      { c: "G", viva: true },
      { c: "C", viva: true },
      { c: "I", viva: true },
    ],
  };
  assert.equal(dominantBoardFaction(splitBoard), null);

  assert.equal(consumeEchoCharge(e, T0, { source: "web" }).ok, true);
  assert.equal(consumeEchoCharge(e, T0 + 1, { source: "web" }).reason, "cooldown");
  assert.equal(consumeEchoCharge(e, T0 + 20 * MINUTO_ARROZAL, { source: "web" }).ok, true);
});

test("legacy v4 save compatibility, corruption sanitization, and compact JSON payload", () => {
  const legacy = readySave(T0);
  delete legacy.climate;
  const loaded = abrePartida(JSON.stringify(legacy));
  assert.deepEqual(loaded.climate, createClimateState());

  const corrupt = readySave(T0);
  corrupt.climate = { attuned: "yes", echoes: [T0 + 500_000, -5, NaN, T0 - 2 * HORA_ARROZAL, T0 - 1000, T0 - 500, T0 - 100, T0] };
  const cleaned = abrePartida(JSON.stringify(corrupt));
  assert.equal(cleaned.climate.attuned, false);
  assert.deepEqual(cleaned.climate.echoes, [T0 - 500, T0 - 100, T0]);

  assert.deepEqual(sanitizeClimateState(null), createClimateState());
  assert.deepEqual(sanitizeClimateState([]), createClimateState());

  assert.ok(JSON.stringify(createClimateState()).length <= 60);
  assert.ok(JSON.stringify({ attuned: true, echoes: [T0, T0 + 1, T0 + 2] }).length <= 80);
});

test("fetchOrbitalWorldState parses valid payload, caches within TTL, and falls back silently on errors", async () => {
  resetOrbitalWorldStateCache();
  let calls = 0;
  const expiry = new Date(T0 + 120_000).toISOString();
  const mockFetch = async () => {
    calls++;
    return {
      ok: true,
      async json() {
        return {
          cetusCycle: { isDay: false, expiry },
          vallisCycle: { isWarm: true, expiry },
          cambionCycle: { active: "vome", expiry },
          duviriCycle: { state: "sorrow", expiry },
        };
      },
    };
  };

  const [a, b] = await Promise.all([
    fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 }),
    fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 }),
  ]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.equal(a.casa.phase, "night");
  assert.equal(a.orbe.phase, "warm");
  assert.equal(a.deimos.phase, "vome");
  assert.equal(a.lua.phase, "sorrow");
  assert.equal(getCachedOrbitalWorldState().casa.phase, "night");

  const cachedHit = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 60_000 });
  assert.equal(calls, 1);
  assert.equal(cachedHit.casa.phase, "night");

  resetOrbitalWorldStateCache();
  let errCalls = 0;
  const fail500 = async () => {
    errCalls++;
    return { ok: false, status: 500 };
  };
  assert.equal(await fetchOrbitalWorldState({ fetchImpl: fail500, nowMs: T0 }), null);
  assert.equal(await fetchOrbitalWorldState({ fetchImpl: fail500, nowMs: T0 + 10_000 }), null);
  assert.equal(errCalls, 1);

  const rejectFetch = async () => {
    errCalls++;
    throw new TypeError("offline");
  };
  assert.equal(await fetchOrbitalWorldState({ fetchImpl: rejectFetch, nowMs: T0 + 70_000 }), null);
  assert.equal(errCalls, 2);
  resetOrbitalWorldStateCache();
});

test("setOrbitalWorldState syncs live phases into engine, explicit null forces UTC, and reset clears it", () => {
  const dayT = findPhaseTime("casa", "day");
  const e = readySave(dayT);
  toggleClimateAttunement(e, true);
  assert.equal(getTerrainClimate("casa", dayT).phase, "day");
  assert.equal(climateBonuses(e).buildingProd, 0.15);
  assert.equal(climateBonuses(e).voidRecharge, 0);
  const utcByBld = porEdificio(e);

  setOrbitalWorldState({ casa: { phase: "night", expiryMs: dayT + 60_000 }, dailyFaction: "S" });
  e.edificios.S = 4;
  assert.equal(getTerrainClimate("casa", dayT).phase, "night");
  assert.equal(climateBonuses(e).voidRecharge, 0.2);
  assert.equal(climateBonuses(e).buildingProd, 0);
  assert.equal(climateBonuses(e).dailyFaction, "S");
  const liveByBld = porEdificio(e);
  const forcedUtcDaily = getDailyFissure(dayT, null).faction;
  assert.equal(getTerrainClimate("casa", dayT, null).phase, "day");
  assert.equal(climateBonuses(e, dayT, null).buildingProd, 0.15);
  assert.equal(climateBonuses(e, dayT, null).dailyFaction, forcedUtcDaily);
  assert.notEqual(liveByBld.S, utcByBld.S);

  resetOrbitalWorldStateCache();
  assert.equal(getTerrainClimate("casa", dayT).phase, "day");
  assert.equal(climateBonuses(e).buildingProd, 0.15);
});

test("claimOrbitalEcho refuses full energy without consuming charges and resists clock rewind", () => {
  const e = readySave(T0);
  e.vacio.e = 100;
  e.vacio.t = T0;
  const full = claimOrbitalEcho(e, T0, { source: "web" });
  assert.equal(full.ok, false);
  assert.equal(full.reason, "full");
  assert.equal(full.energyAdded, 0);
  assert.equal(full.remaining, 3);
  assert.deepEqual(e.climate.echoes, []);
  assert.equal(missionEchoStatus(e, T0).webCooldownMs, 0);

  e.vacio.e = 10;
  e.maxT = T0 + 10 * MINUTO_ARROZAL;
  assert.equal(claimOrbitalEcho(e, e.maxT, { source: "scanner" }).ok, true);
  assert.equal(claimOrbitalEcho(e, e.maxT, { source: "scanner" }).ok, true);
  assert.equal(claimOrbitalEcho(e, e.maxT, { source: "scanner" }).ok, true);
  assert.equal(e.climate.echoes.length, 3);

  const rewound = claimOrbitalEcho(e, T0 - 2 * HORA_ARROZAL, { source: "scanner" });
  assert.equal(rewound.ok, false);
  assert.equal(rewound.reason, "cap");
  assert.equal(e.climate.echoes.length, 3);
});

test("fetchOrbitalWorldState refetches immediately when a cached entry expires before TTL", async () => {
  resetOrbitalWorldStateCache();
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    const isFirst = calls === 1;
    const expiry = new Date(T0 + (isFirst ? 30_000 : 300_000)).toISOString();
    return {
      ok: true,
      async json() {
        return {
          cetusCycle: { isDay: !isFirst, expiry },
        };
      },
    };
  };

  const first = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 });
  assert.equal(first.casa.phase, "night");
  assert.equal(calls, 1);

  const freshHit = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 10_000 });
  assert.equal(freshHit.casa.phase, "night");
  assert.equal(calls, 1);

  const refetched = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 30_000 });
  assert.equal(refetched.casa.phase, "day");
  assert.equal(calls, 2);
  resetOrbitalWorldStateCache();
});

test("fetchOrbitalWorldState parses voidTrader active and away, syncs live Baro, expires cache at deadline, and clears on reset", async () => {
  resetOrbitalWorldStateCache();
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    if (calls === 1) {
      return {
        ok: true,
        async json() {
          return {
            voidTrader: {
              active: true,
              activation: new Date(T0 - 60_000).toISOString(),
              expiry: new Date(T0 + 30_000).toISOString(),
              location: "  Strata Relay  ",
            },
          };
        },
      };
    }
    if (calls === 2) {
      return {
        ok: true,
        async json() {
          return {
            voidTrader: {
              active: false,
              activation: new Date(T0 + 120_000).toISOString(),
              expiry: new Date(T0 + 240_000).toISOString(),
              location: "Orcus Relay",
            },
          };
        },
      };
    }
    return {
      ok: true,
      async json() {
        return {
          voidTrader: {
            active: true,
            activation: new Date(T0 + 120_000).toISOString(),
            expiry: new Date(T0 + 240_000).toISOString(),
            location: "Orcus Relay",
          },
        };
      },
    };
  };

  try {
    const first = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 });
    assert.deepEqual(first.baro, {
      active: true,
      activationMs: null,
      expiryMs: T0 + 30_000,
      location: "Strata Relay",
    });
    assert.deepEqual(getLiveBaroState(), first.baro);

    const hit = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 10_000 });
    assert.equal(calls, 1);
    assert.equal(hit.baro.active, true);

    const second = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 30_000 });
    assert.equal(calls, 2);
    assert.deepEqual(second.baro, {
      active: false,
      activationMs: T0 + 120_000,
      expiryMs: T0 + 240_000,
      location: "Orcus Relay",
    });
    assert.deepEqual(getLiveBaroState(), second.baro);

    const third = await fetchOrbitalWorldState({ fetchImpl: mockFetch, nowMs: T0 + 120_000 });
    assert.equal(calls, 3);
    assert.equal(third.baro.active, true);
    assert.equal(third.baro.expiryMs, T0 + 240_000);
    assert.deepEqual(getLiveBaroState(), third.baro);

    resetOrbitalWorldStateCache();
    assert.equal(getLiveBaroState(), null);
  } finally {
    resetOrbitalWorldStateCache();
  }
});

test("ARROZAL_CLIMATE_TEXTS maintains ES/EN key parity, all terrains/phases, all 9 faction moods, and zero emojis", () => {
  assert.deepEqual(collectKeys(ARROZAL_CLIMATE_TEXTS.es), collectKeys(ARROZAL_CLIMATE_TEXTS.en));
  for (const lang of ["es", "en"]) {
    const t = ARROZAL_CLIMATE_TEXTS[lang];
    for (const terrain of ORDEN_TERRENOS) {
      assert.ok(t.phases[terrain], `${lang}.phases.${terrain}`);
      for (const phase of CLIMATE_CYCLES[terrain].phases) {
        assert.ok(t.phases[terrain][phase.id], `${lang}.phases.${terrain}.${phase.id}`);
      }
    }
    assert.ok(t.moods.neutral);
    for (const faction of ORDEN_CULTIVOS) {
      assert.ok(t.moods[faction], `${lang}.moods.${faction}`);
    }
    const emojiRe = /\p{Extended_Pictographic}/u;
    for (const str of collectStrings(t)) {
      assert.equal(emojiRe.test(str), false, `unexpected emoji in ${lang}: ${str}`);
    }
  }
});
