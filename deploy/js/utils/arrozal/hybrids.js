import { HORA_ARROZAL, POSICIONES } from "./reglas.js";

export const HYBRID_LIMITS = Object.freeze({
  maxSlots: 2,
  maxEquipped: 2,
  spotlightMultiplier: 0.5,
  codexLightPerStrain: 0.01,
  harvestGrainMinutes: 20,
  sudaSpeedBonus: 0.35,
});

export const HYBRID_CATALOG = Object.freeze({
  kuva_spore: Object.freeze({ id: "kuva_spore", pair: Object.freeze(["G", "I"]), hours: 2, effects: Object.freeze({ fieldBonus: 0.06 }) }),
  proxy_bloom: Object.freeze({ id: "proxy_bloom", pair: Object.freeze(["G", "C"]), hours: 2, effects: Object.freeze({ buildingProd: 0.06 }) }),
  mycelial_link: Object.freeze({ id: "mycelial_link", pair: Object.freeze(["C", "I"]), hours: 2, effects: Object.freeze({ passiveBonus: 0.08 }) }),
  gilded_husk: Object.freeze({ id: "gilded_husk", pair: Object.freeze(["G", "O"]), hours: 2, effects: Object.freeze({ polarityBonus: 0.08 }) }),
  void_graft: Object.freeze({ id: "void_graft", pair: Object.freeze(["C", "O"]), hours: 2, effects: Object.freeze({ lightBonus: 0.08 }) }),
  corrupted_tendril: Object.freeze({ id: "corrupted_tendril", pair: Object.freeze(["I", "O"]), hours: 2, effects: Object.freeze({ offlineBonus: 0.08 }) }),
  amalgam_stalk: Object.freeze({ id: "amalgam_stalk", pair: Object.freeze(["C", "S"]), hours: 4, effects: Object.freeze({ buildingProd: 0.1 }) }),
  tau_reed: Object.freeze({ id: "tau_reed", pair: Object.freeze(["G", "S"]), hours: 4, effects: Object.freeze({ fissureBonus: 0.1 }) }),
  eidolon_lotus: Object.freeze({ id: "eidolon_lotus", pair: Object.freeze(["O", "S"]), hours: 4, effects: Object.freeze({ lightBonus: 0.1 }) }),
  veiled_grain: Object.freeze({ id: "veiled_grain", pair: Object.freeze(["C", "N"]), hours: 4, effects: Object.freeze({ orderBonus: 0.1 }) }),
  archon_sprout: Object.freeze({ id: "archon_sprout", pair: Object.freeze(["S", "N"]), hours: 4, effects: Object.freeze({ visitaMult: 0.1 }) }),
  whisper_root: Object.freeze({ id: "whisper_root", pair: Object.freeze(["I", "M"]), hours: 4, effects: Object.freeze({ passiveBonus: 0.1 }) }),
  entrati_bulb: Object.freeze({ id: "entrati_bulb", pair: Object.freeze(["O", "M"]), hours: 4, effects: Object.freeze({ voidRecharge: 0.1 }) }),
  calyx_strain: Object.freeze({ id: "calyx_strain", pair: Object.freeze(["N", "M"]), hours: 4, effects: Object.freeze({ extractorBonus: 0.1 }) }),
  strain_1999: Object.freeze({ id: "strain_1999", pair: Object.freeze(["M", "R"]), hours: 6, effects: Object.freeze({ fieldBonus: 0.12 }) }),
  scaldra_thorn: Object.freeze({ id: "scaldra_thorn", pair: Object.freeze(["G", "L"]), hours: 6, effects: Object.freeze({ buildingProd: 0.12 }) }),
  tech_spore: Object.freeze({ id: "tech_spore", pair: Object.freeze(["I", "R"]), hours: 6, effects: Object.freeze({ offlineBonus: 0.12 }) }),
  hex_orchid: Object.freeze({ id: "hex_orchid", pair: Object.freeze(["R", "L"]), hours: 6, effects: Object.freeze({ fieldBonus: 0.12, lightBonus: 0.08 }) }),
});

export const HYBRID_ORDER = Object.freeze(Object.keys(HYBRID_CATALOG));

const BONUS_KEYS = [
  "buildingProd",
  "fieldBonus",
  "passiveBonus",
  "polarityBonus",
  "lightBonus",
  "offlineBonus",
  "fissureBonus",
  "orderBonus",
  "visitaMult",
  "voidRecharge",
  "extractorBonus",
];

const emptyBonuses = () => ({
  buildingProd: 0,
  fieldBonus: 0,
  passiveBonus: 0,
  polarityBonus: 0,
  lightBonus: 0,
  offlineBonus: 0,
  fissureBonus: 0,
  orderBonus: 0,
  visitaMult: 0,
  voidRecharge: 0,
  extractorBonus: 0,
});

const safeNowMs = (nowMs) => (Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0);
const effectiveNow = (e, nowMs) => Math.max(safeNowMs(nowMs), Number.isFinite(e?.maxT) ? e.maxT : 0);
const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

function ensureHybridState(e) {
  if (!e.hybrids || typeof e.hybrids !== "object" || Array.isArray(e.hybrids)) {
    e.hybrids = createHybridState();
  }
  return e.hybrids;
}

export function createHybridState() {
  return { codex: [], active: [], equipped: [] };
}

export function sanitizeHybridState(raw) {
  const base = createHybridState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const codexSet = new Set();
  const codex = [];
  if (Array.isArray(raw.codex)) {
    for (const id of raw.codex) {
      if (typeof id !== "string" || !Object.hasOwn(HYBRID_CATALOG, id) || codexSet.has(id)) continue;
      codexSet.add(id);
      codex.push(id);
    }
  }
  const equippedSet = new Set();
  const equipped = [];
  if (Array.isArray(raw.equipped)) {
    for (const id of raw.equipped) {
      if (equipped.length >= HYBRID_LIMITS.maxEquipped) break;
      if (typeof id !== "string" || !codexSet.has(id) || equippedSet.has(id)) continue;
      equippedSet.add(id);
      equipped.push(id);
    }
  }
  const activeSet = new Set();
  const active = [];
  if (Array.isArray(raw.active)) {
    for (const entry of raw.active) {
      if (active.length >= HYBRID_LIMITS.maxSlots) break;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const { id, startAt, endAt } = entry;
      if (typeof id !== "string" || !Object.hasOwn(HYBRID_CATALOG, id) || activeSet.has(id)) continue;
      if (!Number.isFinite(startAt) || startAt < 0 || !Number.isFinite(endAt) || endAt < startAt) continue;
      const maxEnd = startAt + HYBRID_CATALOG[id].hours * HORA_ARROZAL;
      activeSet.add(id);
      active.push({ id, startAt: Math.floor(startAt), endAt: Math.floor(Math.min(endAt, maxEnd)) });
    }
  }
  return { codex, active, equipped };
}

export function hybridSlotsFor(e) {
  const terrains = Object.keys(e?.terrenos ?? { casa: 4 }).length;
  return terrains > 1 || (e?.formas ?? 0) >= 1 ? HYBRID_LIMITS.maxSlots : 1;
}

export function adjacentBoardPairs(parcelas) {
  const pairs = new Set();
  if (!Array.isArray(parcelas) || parcelas.length < 2) return pairs;
  const count = Math.min(parcelas.length, POSICIONES.length);
  for (let i = 0; i < count; i++) {
    const a = parcelas[i];
    if (!a?.viva || !a.c) continue;
    const [ax, ay] = POSICIONES[i];
    for (let j = i + 1; j < count; j++) {
      const b = parcelas[j];
      if (!b?.viva || !b.c || b.c === a.c) continue;
      const [bx, by] = POSICIONES[j];
      if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) {
        pairs.add(pairKey(a.c, b.c));
      }
    }
  }
  return pairs;
}

export function compatibleHybridRecipes(e) {
  const pairs = adjacentBoardPairs(e?.parcelas);
  return HYBRID_ORDER.filter((id) => {
    const [a, b] = HYBRID_CATALOG[id].pair;
    return pairs.has(pairKey(a, b));
  });
}

export function hybridGrowthSpeed(e) {
  const synId = e?.sindicato?.id;
  if (synId === "suda") return 1 + HYBRID_LIMITS.sudaSpeedBonus;
  if (synId === "arbitros") return 1 + HYBRID_LIMITS.sudaSpeedBonus * 0.5;
  return 1;
}

export function startHybridIncubation(e, id, nowMs = Date.now()) {
  if (!e || typeof id !== "string" || !Object.hasOwn(HYBRID_CATALOG, id)) {
    return { ok: false, reason: "invalid" };
  }
  const h = ensureHybridState(e);
  if (h.active.length >= hybridSlotsFor(e)) return { ok: false, reason: "full" };
  if (h.active.some((x) => x.id === id)) return { ok: false, reason: "active" };
  if (!compatibleHybridRecipes(e).includes(id)) return { ok: false, reason: "pair" };
  const safeNow = effectiveNow(e, nowMs);
  const durationMs = Math.round((HYBRID_CATALOG[id].hours * HORA_ARROZAL) / hybridGrowthSpeed(e));
  const endAt = Math.floor(safeNow + durationMs);
  h.active.push({ id, startAt: Math.floor(safeNow), endAt });
  return { ok: true, id, endAt, durationMs };
}

export function readyHybrids(e, nowMs = Date.now()) {
  const active = e?.hybrids?.active;
  if (!Array.isArray(active) || !active.length) return [];
  const safeNow = effectiveNow(e, nowMs);
  const codex = Array.isArray(e?.hybrids?.codex) ? e.hybrids.codex : [];
  const out = [];
  for (let i = 0; i < active.length; i++) {
    const entry = active[i];
    if (entry && entry.endAt <= safeNow) {
      out.push({ index: i, id: entry.id, isNew: !codex.includes(entry.id), endAt: entry.endAt });
    }
  }
  return out;
}

export function harvestHybridSlot(e, slotIndex, nowMs = Date.now()) {
  if (!e) return { ok: false, reason: "invalid" };
  const h = ensureHybridState(e);
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= h.active.length) {
    return { ok: false, reason: "empty" };
  }
  const safeNow = effectiveNow(e, nowMs);
  const entry = h.active[slotIndex];
  if (!entry || entry.endAt > safeNow) return { ok: false, reason: "growing" };
  h.active.splice(slotIndex, 1);
  let isNew = false;
  if (!h.codex.includes(entry.id)) {
    h.codex.push(entry.id);
    isNew = true;
    if (h.equipped.length < HYBRID_LIMITS.maxEquipped && !h.equipped.includes(entry.id)) {
      h.equipped.push(entry.id);
    }
  }
  return { ok: true, id: entry.id, isNew, grainMinutes: HYBRID_LIMITS.harvestGrainMinutes };
}

export function toggleEquippedHybrid(e, id) {
  if (!e || typeof id !== "string" || !Object.hasOwn(HYBRID_CATALOG, id)) {
    return { ok: false, reason: "invalid" };
  }
  const h = ensureHybridState(e);
  if (!h.codex.includes(id)) return { ok: false, reason: "locked" };
  const idx = h.equipped.indexOf(id);
  if (idx >= 0) {
    h.equipped.splice(idx, 1);
    return { ok: true, equipped: false };
  }
  if (h.equipped.length >= HYBRID_LIMITS.maxEquipped) return { ok: false, reason: "full" };
  h.equipped.push(id);
  return { ok: true, equipped: true };
}

export function hybridCodexLight(e) {
  const count = Array.isArray(e?.hybrids?.codex) ? e.hybrids.codex.length : 0;
  return count * HYBRID_LIMITS.codexLightPerStrain;
}

export function hybridBonuses(e) {
  const out = emptyBonuses();
  const h = e?.hybrids;
  if (!h || !Array.isArray(h.codex) || !h.codex.length) return out;
  for (const id of h.codex) {
    const strain = HYBRID_CATALOG[id];
    if (!strain) continue;
    for (const key of BONUS_KEYS) {
      if (strain.effects[key]) out[key] += strain.effects[key];
    }
  }
  if (Array.isArray(h.equipped)) {
    for (const id of h.equipped) {
      const strain = HYBRID_CATALOG[id];
      if (!strain || !h.codex.includes(id)) continue;
      for (const key of BONUS_KEYS) {
        if (strain.effects[key]) out[key] += strain.effects[key] * HYBRID_LIMITS.spotlightMultiplier;
      }
    }
  }
  return out;
}
