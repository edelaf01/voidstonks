import { climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { cuentaEdificios } from "./edificios.js";
import { slotsExtractores } from "./expediciones.js";
import { hayFisuras, produccionAhora } from "./fisuras.js";
import { compatibleHybridRecipes, HYBRID_LIMITS, HYBRID_ORDER, hybridBonuses } from "./hybrids.js";
import { entradasAlbum, fuerzaPasivas, luzDelLoto, topeAusencia } from "./mejoras.js";
import { MOD_LIMITS, modBonuses, modCapacity } from "./mods.js";
import { produccion } from "./motor.js";
import { NUMEROS } from "./numeros.js";
import { HORA_ARROZAL } from "./reglas.js";
import { relicMarketBonuses, traceCapFor } from "./relic_market.js";
import { canEnterSteelPath, isCodaUnlocked, STEEL_PATH_LIMITS, steelEssenceBonus, steelPathBonuses } from "./steel_path.js";
import { bonosSindicato, descuentoSindicato, hayVacio } from "./vacio.js";

export const HELP_STORAGE_KEY = "vs_arrozal_help";
const FULL_MASK = (1 << 12) - 1;

export const HELP_STAT_META = Object.freeze({
  buildingProd: Object.freeze({ group: "production", badge: "mult" }),
  fieldBonus: Object.freeze({ group: "production", badge: "field" }),
  passiveBonus: Object.freeze({ group: "production", badge: "field" }),
  polarityBonus: Object.freeze({ group: "production", badge: "field" }),
  lightBonus: Object.freeze({ group: "production", badge: "mult" }),
  buildingCost: Object.freeze({ group: "production", badge: "cap" }),
  arranque: Object.freeze({ group: "production", badge: "base" }),
  fissureRate: Object.freeze({ group: "fissures_void", badge: "inv" }),
  fissurePower: Object.freeze({ group: "fissures_void", badge: "cap" }),
  fissureDuration: Object.freeze({ group: "fissures_void", badge: "mult" }),
  voidRecharge: Object.freeze({ group: "fissures_void", badge: "cap" }),
  offlineBonus: Object.freeze({ group: "orders_idle", badge: "mult" }),
  siloCap: Object.freeze({ group: "orders_idle", badge: "cap" }),
  pedidoVel: Object.freeze({ group: "orders_idle", badge: "mult" }),
  orderBonus: Object.freeze({ group: "orders_idle", badge: "mult" }),
  visitaMult: Object.freeze({ group: "orders_idle", badge: "mult" }),
  extractorBonus: Object.freeze({ group: "orders_idle", badge: "mult" }),
  grain: Object.freeze({ group: "currencies", badge: "currency" }),
  sigils: Object.freeze({ group: "currencies", badge: "currency" }),
  formaPoints: Object.freeze({ group: "currencies", badge: "currency" }),
  endo: Object.freeze({ group: "currencies", badge: "currency" }),
  modCapacity: Object.freeze({ group: "currencies", badge: "base" }),
  modPolarity: Object.freeze({ group: "currencies", badge: "base" }),
  voidTraces: Object.freeze({ group: "currencies", badge: "currency" }),
  ducats: Object.freeze({ group: "currencies", badge: "currency" }),
  hybridsCodex: Object.freeze({ group: "currencies", badge: "base" }),
  steelEssence: Object.freeze({ group: "currencies", badge: "currency" }),
  archonShards: Object.freeze({ group: "currencies", badge: "base" }),
});

export const HELP_STAT_ORDER = Object.freeze(Object.keys(HELP_STAT_META));

const openTerrainsCount = (e) => Math.max(1, Object.keys(e?.terrenos ?? { casa: 4 }).length);

const MILESTONE_CHECKS = Object.freeze({
  board_base: {
    unlocked: (e) => (e?.vida ?? 0) >= 0,
    done: (e) => cuentaEdificios(e) >= 1 && (e?.cosechas?.G ?? 0) >= 1,
  },
  orders_visitors: {
    unlocked: (e) => (e?.vida ?? 0) >= 10 || Boolean(e?.visita) || Boolean(e?.pedido),
    done: (e) => (e?.pedidos ?? 0) >= 1,
  },
  terrains_light: {
    unlocked: (e) => openTerrainsCount(e) > 1 || (e?.logros?.length ?? 0) >= 1,
    done: (e) => openTerrainsCount(e) > 1 && entradasAlbum(e) >= 1,
  },
  fissures: {
    unlocked: (e) => hayFisuras(e),
    done: (e) => (e?.fisura?.cerradas ?? 0) >= 1,
  },
  void_syndicates: {
    unlocked: (e) => hayVacio(e),
    done: (e) => Boolean(e?.sindicato?.id),
  },
  extractors: {
    unlocked: (e) => slotsExtractores(e) >= 1 && hayVacio(e),
    done: (e) => (e?.extractores?.length ?? 0) >= 1 || (e?.ultimoExtractor?.length ?? 0) >= 1,
  },
  duviri_decrees: {
    unlocked: (e) => (e?.decrees?.pending ?? 0) > 0 || (e?.decrees?.picked?.length ?? 0) > 0,
    done: (e) => (e?.decrees?.picked?.length ?? 0) >= 1,
  },
  forma_prestige: {
    unlocked: (e) => (e?.rango ?? 0) >= 15 || (e?.formas ?? 0) >= 1,
    done: (e) => (e?.formas ?? 0) >= 1,
  },
  mods_arsenal: {
    unlocked: (e) => Object.keys(e?.mods?.owned ?? {}).length > 0,
    done: (e) => {
      const cfg = e?.mods?.configs?.[e?.mods?.active ?? 0];
      return Boolean(cfg?.aura || cfg?.slots?.some(Boolean));
    },
  },
  climate_relics_baro: {
    unlocked: (e) => {
      const m = e?.relicMarket;
      const hasRelic = Object.values(m?.relics ?? {}).some((n) => n > 0);
      return (m?.traces ?? 0) > 0 || hasRelic || Boolean(e?.climate?.attuned);
    },
    done: (e) => (e?.relicMarket?.ducats ?? 0) > 0 || (e?.relicMarket?.owned?.length ?? 0) > 0 || (e?.relicMarket?.baro?.length ?? 0) > 0,
  },
  hybrids_greenhouse: {
    unlocked: (e) => compatibleHybridRecipes(e).length > 0 || (e?.hybrids?.codex?.length ?? 0) > 0 || (e?.hybrids?.active?.length ?? 0) > 0,
    done: (e) => (e?.hybrids?.codex?.length ?? 0) >= 1 || (e?.hybrids?.active?.length ?? 0) >= 1,
  },
  steel_path: {
    unlocked: (e) => canEnterSteelPath(e) || isCodaUnlocked(e) || (e?.steelPath?.cycles ?? 0) > 0,
    done: (e) => (e?.steelPath?.cycles ?? 0) >= 1 || (e?.steelPath?.coda?.defeated ?? 0) >= 1 || (e?.steelPath?.essence ?? 0) > 0,
  },
});

export const HELP_MILESTONES = Object.freeze([
  Object.freeze({ id: "board_base", bit: 0, guideTab: "scaling" }),
  Object.freeze({ id: "orders_visitors", bit: 1, guideTab: "flow" }),
  Object.freeze({ id: "terrains_light", bit: 2, guideTab: "scaling" }),
  Object.freeze({ id: "fissures", bit: 3, guideTab: "glossary" }),
  Object.freeze({ id: "void_syndicates", bit: 4, guideTab: "glossary" }),
  Object.freeze({ id: "extractors", bit: 5, guideTab: "flow" }),
  Object.freeze({ id: "duviri_decrees", bit: 6, guideTab: "scaling" }),
  Object.freeze({ id: "forma_prestige", bit: 7, guideTab: "forma" }),
  Object.freeze({ id: "mods_arsenal", bit: 8, guideTab: "glossary" }),
  Object.freeze({ id: "climate_relics_baro", bit: 9, guideTab: "flow" }),
  Object.freeze({ id: "hybrids_greenhouse", bit: 10, guideTab: "flow" }),
  Object.freeze({ id: "steel_path", bit: 11, guideTab: "forma" }),
]);

const clampMask = (v) => (Number.isInteger(v) && v >= 0 && v <= FULL_MASK ? v : 0);
const safeTs = (t) => (Number.isFinite(t) && t >= 0 ? Math.floor(t) : 0);

export function createHelpState(nowMs = 0) {
  return { v: 1, s: 0, d: 0, m: 0, t: safeTs(nowMs) };
}

export function sanitizeHelpState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.v !== 1) return createHelpState(0);
  return {
    v: 1,
    s: clampMask(raw.s),
    d: clampMask(raw.d),
    m: raw.m === 1 ? 1 : 0,
    t: safeTs(raw.t),
  };
}

export function migrateHelpState(raw, e, nowMs = 0) {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && raw.v === 1) {
    return sanitizeHelpState(raw);
  }
  let mask = 0;
  if (e && typeof e === "object") {
    for (const ms of HELP_MILESTONES) {
      if (MILESTONE_CHECKS[ms.id]?.done(e)) mask |= 1 << ms.bit;
    }
  }
  const veteran = Boolean(
    e && ((e.formas ?? 0) >= 1 || ((e.rango ?? 0) >= 15 && openTerrainsCount(e) > 1)),
  );
  return { v: 1, s: mask, d: mask, m: veteran ? 1 : 0, t: safeTs(nowMs) };
}

export function nextHelpHint(e, helpState) {
  if (!e || !helpState || helpState.m === 1) return { hint: null, completedMask: 0 };
  const hiddenMask = (helpState.s | helpState.d) & FULL_MASK;
  let completedMask = 0;
  let first = null;
  for (const ms of HELP_MILESTONES) {
    const bitFlag = 1 << ms.bit;
    if (hiddenMask & bitFlag) continue;
    const check = MILESTONE_CHECKS[ms.id];
    if (!check) continue;
    if (check.done(e)) {
      completedMask |= bitFlag;
      continue;
    }
    if (!first && check.unlocked(e)) {
      first = ms;
    }
  }
  return { hint: first, completedMask };
}

export function dismissHelpHint(helpState, bit, nowMs = Date.now()) {
  const st = sanitizeHelpState(helpState);
  const flag = Number.isInteger(bit) && bit >= 0 && bit < HELP_MILESTONES.length ? 1 << bit : 0;
  return { ...st, s: st.s | flag, d: st.d | flag, t: safeTs(nowMs) };
}

export function muteHelpHints(helpState, muted, nowMs = Date.now()) {
  const st = sanitizeHelpState(helpState);
  return { ...st, m: muted ? 1 : 0, t: safeTs(nowMs) };
}

export function resetHelpHints(nowMs = Date.now()) {
  return createHelpState(nowMs);
}

export function liveStatSummary(e) {
  const syn = bonosSindicato(e);
  const dec = decreeBonuses(e);
  const mod = modBonuses(e);
  const cli = climateBonuses(e);
  const rel = relicMarketBonuses(e);
  const hyb = hybridBonuses(e);
  const sp = steelPathBonuses(e);
  const baseProd = produccion(e);
  const activeProd = produccionAhora(e);
  const cap = modCapacity(e);
  const rawCost = descuentoSindicato(e) - 1;
  const rawVoid = 1 + syn.recargaVacio + dec.voidRecharge + mod.voidRecharge + hyb.voidRecharge + sp.voidRecharge + cli.voidRecharge + rel.voidRecharge;
  return {
    baseProd,
    activeProd,
    buildingProd: syn.edifProd + dec.buildingProd + mod.buildingProd + hyb.buildingProd + sp.buildingProd + cli.buildingProd + rel.buildingProd,
    fieldBonus: dec.fieldBonus + mod.fieldBonus + hyb.fieldBonus + sp.fieldBonus + cli.fieldBonus + rel.fieldBonus,
    passiveBonus: fuerzaPasivas(e) - 1,
    polarityBonus: syn.polaridad + dec.polarityBonus + mod.polarityBonus + hyb.polarityBonus,
    lightBonus: luzDelLoto(e),
    buildingCost: Math.max(-MOD_LIMITS.maxBuildingCostDiscount, rawCost),
    arranque: syn.arranque * Math.max(0, 1 - (e.rango ?? 0) / NUMEROS.rango.tope),
    fissureRate: syn.fisuraPrisa + mod.fissureRate,
    fissurePower: syn.fisuraMult + dec.fissureBonus + mod.fissureBonus + hyb.fissureBonus + sp.fissureBonus + cli.fissureBonus + rel.fissureBonus,
    fissureDuration: syn.fisuraDura + dec.fissureDuration + mod.fissureDuration + cli.fissureDuration + rel.fissureDuration,
    voidRecharge: Math.max(MOD_LIMITS.minVoidRecharge, rawVoid) - 1,
    offlineBonus: Math.max(0, syn.offline + dec.offlineBonus + mod.offlineBonus + hyb.offlineBonus + sp.offlineBonus + cli.offlineBonus + rel.offlineBonus),
    siloHours: Math.round(topeAusencia(e) / HORA_ARROZAL),
    pedidoVel: Math.max(0.5, 1 + syn.pedidoVel) - 1,
    orderBonus: dec.orderBonus + mod.orderBonus + hyb.orderBonus + sp.orderBonus + cli.orderBonus + rel.orderBonus,
    visitaMult: syn.visitaMult + mod.visitaMult + hyb.visitaMult + sp.visitaMult + cli.visitaMult + rel.visitaMult,
    extractorBonus: dec.extractorBonus + mod.extractorBonus + hyb.extractorBonus + sp.extractorBonus + cli.extractorBonus + rel.extractorBonus,
    grain: e.grano ?? 0,
    sigils: e.sellos ?? 0,
    formaPoints: e.puntos ?? 0,
    endo: e.mods?.endo ?? 0,
    modUsed: cap.used,
    modMax: cap.max,
    modPolarity: e.mods?.polarities?.filter(Boolean).length ?? 0,
    voidTraces: e.relicMarket?.traces ?? 0,
    voidTracesCap: traceCapFor(e),
    ducats: e.relicMarket?.ducats ?? 0,
    hybridsCodex: e.hybrids?.codex?.length ?? 0,
    hybridsEquipped: e.hybrids?.equipped?.length ?? 0,
    steelEssence: e.steelPath?.essence ?? 0,
    steelEssenceBonus: steelEssenceBonus(e),
    archonShardsEquipped: (e.steelPath?.equipped ?? []).filter(Boolean).length,
    archonShardsOwned: Object.values(e.steelPath?.shards ?? {}).reduce((a, n) => a + n, 0) + Object.values(e.steelPath?.tauShards ?? {}).reduce((a, n) => a + n, 0),
  };
}

const pctSigned = (val, fmtNum) => {
  const pct = Math.round(val * 100);
  if (pct === 0) return "0%";
  return `${pct < 0 ? "−" : "+"}${fmtNum(Math.abs(pct))}%`;
};

export function formatLiveStatValue(e, key, { fmtNum = String, fmtGrain = String } = {}) {
  if (!e) return "";
  const s = liveStatSummary(e);
  switch (key) {
    case "buildingProd":
    case "fieldBonus":
    case "passiveBonus":
    case "polarityBonus":
    case "lightBonus":
    case "buildingCost":
    case "arranque":
    case "fissureRate":
    case "fissurePower":
    case "fissureDuration":
    case "voidRecharge":
    case "pedidoVel":
    case "orderBonus":
    case "visitaMult":
    case "extractorBonus":
      return pctSigned(s[key], fmtNum);
    case "offlineBonus":
      return `${fmtNum(Math.round((1 + s.offlineBonus) * 100))}% (${fmtNum(s.siloHours)} h)`;
    case "siloCap":
      return `${fmtNum(s.siloHours)} h`;
    case "grain":
      return `${fmtGrain(s.grain)} (${fmtGrain(s.baseProd)}/min)`;
    case "sigils":
      return fmtNum(s.sigils);
    case "formaPoints":
      return fmtNum(s.formaPoints);
    case "endo":
      return fmtNum(s.endo);
    case "modCapacity":
      return `${fmtNum(s.modUsed)}/${fmtNum(s.modMax)}`;
    case "modPolarity":
      return `${fmtNum(s.modPolarity)}/${fmtNum(MOD_LIMITS.slots)}`;
    case "voidTraces":
      return `${fmtNum(s.voidTraces)}/${fmtNum(s.voidTracesCap)}`;
    case "ducats":
      return fmtNum(s.ducats);
    case "hybridsCodex":
      return `${fmtNum(s.hybridsCodex)}/${fmtNum(HYBRID_ORDER.length)} (${fmtNum(s.hybridsEquipped)}/${fmtNum(HYBRID_LIMITS.maxEquipped)})`;
    case "steelEssence":
      return s.steelEssence > 0 ? `${fmtNum(s.steelEssence)} (${pctSigned(s.steelEssenceBonus, fmtNum)})` : fmtNum(0);
    case "archonShards":
      return `${fmtNum(s.archonShardsEquipped)}/${fmtNum(STEEL_PATH_LIMITS.shardSlots)} (${fmtNum(s.archonShardsOwned)})`;
    default:
      return "";
  }
}
