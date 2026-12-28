import { DECREE_LIMITS, DECREE_ORDER, pickDecree, syncDecreeMilestones } from "../deploy/js/utils/arrozal/decrees.js";
import { asomaEdificio, ofertaEdificio, unicas } from "../deploy/js/utils/arrozal/edificios.js";
import { despliegaExtractor, slotsExtractores } from "../deploy/js/utils/arrozal/expediciones.js";
import { cierraFisura, produccionAhora } from "../deploy/js/utils/arrozal/fisuras.js";
import { HYBRID_ORDER } from "../deploy/js/utils/arrozal/hybrids.js";
import { asoma, monedaDe, oferta } from "../deploy/js/utils/arrozal/mejoras.js";
import { equipMod, installReactor, MOD_LIMITS, MOD_ORDER, upgradeMod } from "../deploy/js/utils/arrozal/mods.js";
import {
  abreTerreno,
  admiteForma,
  avanza,
  cobraExtractores,
  compra,
  desbloqueados,
  eligePedido,
  mezcla,
  partidaNueva,
  plantaEn,
  ponForma,
  produccion,
  terrenosDe,
  toca,
  usaHabilidad,
} from "../deploy/js/utils/arrozal/motor.js";
import { NUMEROS } from "../deploy/js/utils/arrozal/numeros.js";
import { HORA_ARROZAL, MINUTO_ARROZAL, ORDEN_CULTIVOS, ORDEN_MEJORAS, ORDEN_TERRENOS, RANGO_MAXIMO } from "../deploy/js/utils/arrozal/reglas.js";
import { BARO_ORDER, RELIC_REWARD_ORDER } from "../deploy/js/utils/arrozal/relic_market.js";
import { ARCHON_SHARD_ORDER, STEEL_PATH_LIMITS } from "../deploy/js/utils/arrozal/steel_path.js";
import { eligeEscuela, eligeSindicato } from "../deploy/js/utils/arrozal/vacio.js";

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function log10Safe(n) {
  if (!Number.isFinite(n)) return Number.isNaN(n) ? NaN : Infinity;
  return n > 0 ? Math.log10(n) : -Infinity;
}

function buyGreedy(e) {
  let boughtAnything = false;
  let lastProgress = false;

  const terr = terrenosDe(e);
  if (terr.siguiente?.puede && abreTerreno(e, terr.siguiente.id)) {
    boughtAnything = true;
    lastProgress = true;
  }

  for (const id of ORDEN_MEJORAS) {
    if (id === "forma" || !asoma(e, id)) continue;
    const cur = monedaDe(id);
    if (cur === "grano" && id === "rango") {
      const offer = oferta(e, "rango", 1);
      if (offer.veces > 0 && e.grano >= offer.coste) {
        if (compra(e, "rango", 1) > 0) {
          boughtAnything = true;
          lastProgress = true;
        }
      }
      continue;
    }
    if (cur !== "grano") {
      const offer = oferta(e, id, 1);
      if (offer.veces > 0 && e[cur] >= offer.coste && compra(e, id, 1) > 0) {
        boughtAnything = true;
      }
    }
  }

  const uniques = unicas(e);
  for (const u of uniques) {
    if (e.grano >= u.coste && compra(e, u.id, 1) > 0) {
      boughtAnything = true;
    }
  }

  let tries = 0;
  while (tries++ < 25) {
    const baseProd = produccion(e);
    let best = null;

    for (const c of NUMEROS.orden) {
      if (!asomaEdificio(e, c)) continue;
      const offer = ofertaEdificio(e, c, 1);
      if (offer.veces <= 0 || e.grano < offer.coste || offer.coste <= 0) continue;
      const hadZero = (e.edificios[c] ?? 0) === 0;
      const snap = { ...e.edificios };
      e.edificios[c] = (e.edificios[c] ?? 0) + 1;
      const gain = Math.max(1e-9, produccion(e) - baseProd);
      e.edificios = snap;
      const score = (gain / offer.coste) * (hadZero ? 1.5 : 1);
      if (!best || score > best.score) best = { kind: "bld", id: c, score, hadZero };
    }

    for (const id of ORDEN_MEJORAS) {
      if (id === "forma" || id === "rango" || monedaDe(id) !== "grano" || !asoma(e, id)) continue;
      const offer = oferta(e, id, 1);
      if (offer.veces <= 0 || e.grano < offer.coste || offer.coste <= 0) continue;
      const score = id === "parcela" ? (baseProd + 1) / offer.coste : (baseProd * 0.12 + 0.2) / offer.coste;
      if (!best || score > best.score) best = { kind: "upg", id, score, hadZero: id === "parcela" };
    }

    if (!best) break;
    const prevCount = best.kind === "bld" ? (e.edificios[best.id] ?? 0) : 0;
    const res = compra(e, best.id, 1);
    if (!res) break;
    boughtAnything = true;
    if (best.kind === "bld" && prevCount === 0) lastProgress = true;
  }

  return { boughtAnything, lastProgress };
}

function handleDecrees(e, rng) {
  syncDecreeMilestones(e);
  while ((e.decrees?.pending ?? 0) > 0) {
    const pool = DECREE_ORDER.filter((id) => !e.decrees.picked.includes(id));
    if (!pool.length) break;
    if (!e.decrees.offer?.length) {
      const choice = pool[Math.floor(rng() * pool.length)];
      if (!e.decrees.picked.includes(choice) && e.decrees.picked.length < DECREE_LIMITS.maxPerRun) {
        e.decrees.picked.push(choice);
        e.decrees.pending = Math.max(0, e.decrees.pending - 1);
      } else {
        break;
      }
    } else if (!pickDecree(e, e.decrees.offer[0], rng)) {
      break;
    }
  }
}

function run100HourBot() {
  const rng = seededRng(101);
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const e = partidaNueva(start);
  eligeSindicato(e, "loka", start);
  eligeEscuela(e, "zenurik");

  const stepMs = 5 * MINUTO_ARROZAL;
  const totalSteps = (100 * HORA_ARROZAL) / stepMs;
  let now = start;
  let firstFormaHours = null;
  let steelPathUnlockedAtHours = null;
  let lastUnlockHour = 0;
  let maxStallHours = 0;
  let lastTerrains = terrenosDe(e).abiertos.length;
  let lastUnlockedCount = desbloqueados(e).length;
  let lastRank = e.rango;

  for (let i = 1; i <= totalSteps; i++) {
    now += stepMs;
    const hour = (now - start) / HORA_ARROZAL;
    avanza(e, now, { azar: rng });
    for (let pIdx = 0; pIdx < e.parcelas.length; pIdx++) {
      if (e.parcelas[pIdx]?.lista <= now || !e.parcelas[pIdx]?.viva) toca(e, pIdx);
    }

    const curUnlocked = desbloqueados(e).length;
    if (curUnlocked !== lastUnlockedCount || i % 12 === 1) {
      plantaEn(e, mezcla(e));
      lastUnlockedCount = curUnlocked;
    }

    if (e.pedido && !e.pedido.elegido && e.pedido.lados?.length) {
      eligePedido(e, e.pedido.lados[0]);
    }

    cobraExtractores(e, now, { azar: rng });
    const slots = slotsExtractores(e);
    const openTerrs = terrenosDe(e).abiertos;
    while ((e.extractores?.length ?? 0) < slots) {
      const target = openTerrs[(e.extractores?.length ?? 0) % openTerrs.length];
      if (!despliegaExtractor(e, "destilador", target, now)) break;
    }

    const { lastProgress } = buyGreedy(e);
    handleDecrees(e, rng);

    let progressed = lastProgress || e.rango > lastRank;
    lastRank = e.rango;

    if (e.rango >= RANGO_MAXIMO) {
      const targetPlot = e.parcelas.findIndex((_, idx) => admiteForma(e, idx));
      if (targetPlot >= 0 && ponForma(e, targetPlot)) {
        if (firstFormaHours === null) firstFormaHours = hour;
        progressed = true;
        lastRank = e.rango;
      }
    }

    const curTerrs = terrenosDe(e).abiertos.length;
    if (curTerrs > lastTerrains) {
      lastTerrains = curTerrs;
      progressed = true;
    }

    if (steelPathUnlockedAtHours === null && e.formas >= STEEL_PATH_LIMITS.minFormas && curTerrs >= STEEL_PATH_LIMITS.minTerrains) {
      steelPathUnlockedAtHours = hour;
    }

    if (progressed) {
      maxStallHours = Math.max(maxStallHours, hour - lastUnlockHour);
      lastUnlockHour = hour;
    }
  }
  maxStallHours = Math.max(maxStallHours, 100 - lastUnlockHour);

  return {
    firstFormaHours: firstFormaHours === null ? null : Number(firstFormaHours.toFixed(2)),
    totalFormas100h: e.formas,
    terrainsOpened: terrenosDe(e).abiertos.length,
    rank: e.rango,
    maxStallHours: Number(maxStallHours.toFixed(2)),
    steelPathUnlockedAtHours: steelPathUnlockedAtHours === null ? null : Number(steelPathUnlockedAtHours.toFixed(2)),
    prodPerMin: produccion(e),
    log10ProdPerMin: Number(log10Safe(produccion(e)).toFixed(2)),
    log10Bank: Number(log10Safe(e.grano).toFixed(2)),
    jsonBytes: JSON.stringify(e).length,
  };
}

function buildMidgameSave(start, syndicate, school) {
  const e = partidaNueva(start);
  e.rango = 20;
  e.formas = 5;
  e.puntos = 5;
  e.grano = 1e9;
  e.sellos = 200;
  e.edificios = { G: 40, C: 30, I: 20, O: 15, S: 10, N: 6, M: 3, R: 1, L: 1 };
  e.terrenos = { casa: 12, venus: 8, deimos: 8 };
  e.guardados = {
    venus: Array.from({ length: 8 }, (_, i) => ({ c: ORDEN_CULTIVOS[i % 5], desde: start, lista: start, polo: false, viva: true })),
    deimos: Array.from({ length: 8 }, (_, i) => ({ c: ORDEN_CULTIVOS[i % 5], desde: start, lista: start, polo: false, viva: true })),
  };
  e.parcelas = Array.from({ length: 12 }, (_, i) => ({ c: ORDEN_CULTIVOS[i % 5], desde: start, lista: start, polo: i < 5, viva: true }));
  e.mejoras.silo = 1;
  e.mejoras.voidy = 2;
  e.mejoras.riego = 5;
  e.mejoras.ofrenda = 3;
  e.vacio.e = 100;
  e.vacio.t = start;
  e.sindicato = { id: syndicate, cargas: 3, t: start };
  eligeEscuela(e, school);
  installReactor(e);
  e.mods.owned = { narrow_minded: 1, blind_rage: 1, flow: 1, streamline: 1, energy_siphon: 1 };
  e.mods.ranks = { narrow_minded: 3, blind_rage: 3, flow: 3, streamline: 3, energy_siphon: 3 };
  if (syndicate === "loka") {
    equipMod(e, -1, "energy_siphon");
    equipMod(e, 0, "narrow_minded");
    equipMod(e, 1, "flow");
  } else {
    equipMod(e, -1, "energy_siphon");
    equipMod(e, 0, "blind_rage");
    equipMod(e, 1, "streamline");
  }
  return e;
}

function runDailyParity() {
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const idleRng = seededRng(202);
  const activeRng = seededRng(202);

  const idle = buildMidgameSave(start, "loka", "zenurik");
  const idleStartGrain = idle.grano;
  let now = start;
  for (let session = 0; session < 2; session++) {
    despliegaExtractor(idle, "destilador", "casa", now);
    despliegaExtractor(idle, "destilador", "deimos", now);
    usaHabilidad(idle, "siega", now, { azar: idleRng });
    now += 12 * HORA_ARROZAL;
    avanza(idle, now, { azar: idleRng });
    cobraExtractores(idle, now, { azar: idleRng });
  }
  const idleGain = idle.grano - idleStartGrain;

  const active = buildMidgameSave(start, "velo", "madurai");
  const activeStartGrain = active.grano;
  now = start;
  despliegaExtractor(active, "titan", "casa", now);
  despliegaExtractor(active, "titan", "venus", now);
  for (let s = 0; s < 360; s++) {
    now += 10_000;
    avanza(active, now, { azar: activeRng });
    if (s % 6 === 0) toca(active, s % active.parcelas.length);
    if (s % 60 === 0) {
      cierraFisura(active, activeRng);
      if (active.vacio.e >= 55) usaHabilidad(active, "desgarro", now, { azar: activeRng });
    }
    if (s % 120 === 30 && active.vacio.e >= 40) usaHabilidad(active, "siega", now, { azar: activeRng });
    if (active.vacio.e >= 30 && active.fisura.efectos.length > 0) usaHabilidad(active, "estasis", now, { azar: activeRng });
  }
  const activeHourGain = active.grano - activeStartGrain;
  now += 3 * HORA_ARROZAL;
  avanza(active, now, { azar: activeRng });
  cobraExtractores(active, now, { azar: activeRng });
  despliegaExtractor(active, "titan", "casa", now);
  despliegaExtractor(active, "titan", "venus", now);
  now += 20 * HORA_ARROZAL;
  avanza(active, now, { azar: activeRng });
  cobraExtractores(active, now, { azar: activeRng });

  const activeGain = active.grano - activeStartGrain;
  const activeSwap = buildMidgameSave(start, "velo", "madurai");
  const activeSwapStart = activeSwap.grano;
  const swapRng = seededRng(202);
  let swapNow = start;
  despliegaExtractor(activeSwap, "titan", "casa", swapNow);
  despliegaExtractor(activeSwap, "titan", "venus", swapNow);
  for (let s = 0; s < 360; s++) {
    swapNow += 10_000;
    avanza(activeSwap, swapNow, { azar: swapRng });
    if (s % 6 === 0) toca(activeSwap, s % activeSwap.parcelas.length);
    if (s % 60 === 0) {
      cierraFisura(activeSwap, swapRng);
      if (activeSwap.vacio.e >= 55) usaHabilidad(activeSwap, "desgarro", swapNow, { azar: swapRng });
    }
    if (s % 120 === 30 && activeSwap.vacio.e >= 40) usaHabilidad(activeSwap, "siega", swapNow, { azar: swapRng });
    if (activeSwap.vacio.e >= 30 && activeSwap.fisura.efectos.length > 0) usaHabilidad(activeSwap, "estasis", swapNow, { azar: swapRng });
  }
  equipMod(activeSwap, 0, "narrow_minded");
  equipMod(activeSwap, 1, "flow");
  swapNow += 3 * HORA_ARROZAL;
  avanza(activeSwap, swapNow, { azar: swapRng });
  cobraExtractores(activeSwap, swapNow, { azar: swapRng });
  despliegaExtractor(activeSwap, "titan", "casa", swapNow);
  despliegaExtractor(activeSwap, "titan", "venus", swapNow);
  swapNow += 20 * HORA_ARROZAL;
  avanza(activeSwap, swapNow, { azar: swapRng });
  cobraExtractores(activeSwap, swapNow, { azar: swapRng });
  const activeSwapGain = activeSwap.grano - activeSwapStart;

  const grainRatio = idleGain > 0 ? activeGain / idleGain : Infinity;
  const formaRatio = Number.isFinite(grainRatio) && grainRatio > 0 ? grainRatio ** (1 / 3) : Infinity;
  const swapGrainRatio = idleGain > 0 ? activeSwapGain / idleGain : Infinity;
  const swapFormaRatio = Number.isFinite(swapGrainRatio) && swapGrainRatio > 0 ? swapGrainRatio ** (1 / 3) : Infinity;

  return {
    idleGrain24h: Number(idleGain.toExponential(3)),
    active1hHourOnly: Number(activeHourGain.toExponential(3)),
    activeNoSwapGrain24h: Number(activeGain.toExponential(3)),
    noSwapGrainRatio: Number(grainRatio.toFixed(3)),
    noSwapFormaRatio: Number(formaRatio.toFixed(3)),
    activeWithModSwapGrain24h: Number(activeSwapGain.toExponential(3)),
    swapGrainRatio: Number(swapGrainRatio.toFixed(3)),
    swapFormaRatio: Number(swapFormaRatio.toFixed(3)),
  };
}

function run52WeekCeiling() {
  const rng = seededRng(303);
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const e = partidaNueva(start);
  e.rango = RANGO_MAXIMO;
  e.formas = 120;
  e.puntos = 80;
  e.sellos = 50000;
  e.grano = 1e18;
  e.edificios = { G: 400, C: 380, I: 360, O: 340, S: 320, N: 300, M: 280, R: 260, L: 260 };
  e.terrenos = Object.fromEntries(ORDEN_TERRENOS.map((id) => [id, 16]));
  e.guardados = Object.fromEntries(
    ORDEN_TERRENOS.slice(1).map((id) => [
      id,
      Array.from({ length: 16 }, (_, i) => ({ c: ORDEN_CULTIVOS[i % ORDEN_CULTIVOS.length], desde: start, lista: start, polo: true, viva: true })),
    ]),
  );
  e.parcelas = Array.from({ length: 16 }, (_, i) => ({ c: ORDEN_CULTIVOS[i % ORDEN_CULTIVOS.length], desde: start, lista: start, polo: true, viva: true }));
  e.mejoras = { silo: 2, voidy: 5, riego: 20, ofrenda: 15, trato: 10, recuerdo: 5, abono: 10, polaridad: 10, lindes: 10, alianza: 10, ahorro: 10 };
  e.logros = Array.from({ length: 30 }, (_, i) => `l${i}`);
  for (const c of ORDEN_CULTIVOS) e.album[c] = [5, 5, 5];
  eligeSindicato(e, "loka", start);
  eligeEscuela(e, "zenurik");
  installReactor(e);
  for (const id of MOD_ORDER) {
    e.mods.owned[id] = 1;
    e.mods.ranks[id] = MOD_LIMITS.maxRank;
    upgradeMod(e, id);
  }
  e.mods.polarities = ["madurai", "madurai", "vazarin", "vazarin", "naramon", "naramon"];
  e.mods.configs[0].aura = "growing_power";
  e.mods.configs[0].slots = ["narrow_minded", "blind_rage", "overextended", "vitality", "redirection", "flow"];
  e.decrees.picked = DECREE_ORDER.slice(0, DECREE_LIMITS.maxPerRun);
  e.climate.attuned = true;
  e.relicMarket.owned = [...RELIC_REWARD_ORDER];
  e.relicMarket.baro = [...BARO_ORDER];
  e.hybrids.codex = [...HYBRID_ORDER];
  e.hybrids.equipped = ["hex_orchid", "scaldra_thorn"];
  e.steelPath.cycles = 12;
  e.steelPath.essence = 2500;
  e.steelPath.archimedea.bestCount = 4;
  e.steelPath.coda.defeated = 20;
  e.steelPath.equipped = ARCHON_SHARD_ORDER.slice(0, STEEL_PATH_LIMITS.shardSlots).map((color) => ({ color, tau: true }));
  e.steelPath.tauShards = Object.fromEntries(ARCHON_SHARD_ORDER.map((c) => [c, 1]));

  let now = start;
  const maxWeekStep = 24 * HORA_ARROZAL;
  for (let day = 0; day < 364; day++) {
    now += maxWeekStep;
    avanza(e, now, { azar: rng });
    e.maxT = now;
    e.t = now;
  }

  const baseProd = produccion(e);
  const activeProd = produccionAhora(e);
  const jsonBytes = JSON.stringify(e).length;

  return {
    finiteProd: Number.isFinite(baseProd),
    finiteActiveProd: Number.isFinite(activeProd),
    finiteBank: Number.isFinite(e.grano),
    log10ProdPerMin: Number(log10Safe(baseProd).toFixed(2)),
    log10ActiveProdPerMin: Number(log10Safe(activeProd).toFixed(2)),
    log10Bank: Number(log10Safe(e.grano).toFixed(2)),
    headroomTo1e308: Number((308 - log10Safe(e.grano)).toFixed(2)),
    jsonBytes,
  };
}

const report = {
  bot100h: run100HourBot(),
  dailyParity24h: runDailyParity(),
  endgame52w: run52WeekCeiling(),
};

console.log(JSON.stringify(report, null, 2));
