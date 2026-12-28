export const MOD_POLARITIES = Object.freeze(["madurai", "vazarin", "naramon", "zenurik"]);

export const MOD_LIMITS = Object.freeze({
  slots: 6,
  configs: 3,
  baseCapacity: 20,
  capacityPerTerrain: 2,
  maxRank: 5,
  transmuteCount: 4,
  reactorFormaCost: 1,
  polarizeFormaCost: 1,
  maxBuildingCostDiscount: 0.25,
  minVoidRecharge: 0.4,
});

export const MOD_CATALOG = Object.freeze({
  energy_siphon: Object.freeze({ id: "energy_siphon", polarity: "naramon", isAura: true, corrupted: false, baseDrain: 2, maxRank: 5, rarity: "uncommon", effects: Object.freeze({ voidRecharge: 0.05 }) }),
  growing_power: Object.freeze({ id: "growing_power", polarity: "madurai", isAura: true, corrupted: false, baseDrain: 2, maxRank: 5, rarity: "uncommon", effects: Object.freeze({ fieldBonus: 0.04 }) }),
  corrosive_projection: Object.freeze({ id: "corrosive_projection", polarity: "naramon", isAura: true, corrupted: false, baseDrain: 2, maxRank: 5, rarity: "uncommon", effects: Object.freeze({ buildingCost: -0.01 }) }),
  intensify: Object.freeze({ id: "intensify", polarity: "madurai", isAura: false, corrupted: false, baseDrain: 6, maxRank: 5, rarity: "rare", effects: Object.freeze({ fissureBonus: 0.06 }) }),
  continuity: Object.freeze({ id: "continuity", polarity: "madurai", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "rare", effects: Object.freeze({ fissureDuration: 0.05 }) }),
  streamline: Object.freeze({ id: "streamline", polarity: "naramon", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "rare", effects: Object.freeze({ voidRecharge: 0.05 }) }),
  stretch: Object.freeze({ id: "stretch", polarity: "naramon", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "uncommon", effects: Object.freeze({ passiveBonus: 0.05 }) }),
  flow: Object.freeze({ id: "flow", polarity: "naramon", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "rare", effects: Object.freeze({ offlineBonus: 0.05 }) }),
  vitality: Object.freeze({ id: "vitality", polarity: "vazarin", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "common", effects: Object.freeze({ buildingProd: 0.05 }) }),
  redirection: Object.freeze({ id: "redirection", polarity: "vazarin", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "common", effects: Object.freeze({ lightBonus: 0.05 }) }),
  thiefs_wit: Object.freeze({ id: "thiefs_wit", polarity: "naramon", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "common", effects: Object.freeze({ extractorBonus: 0.06 }) }),
  master_thief: Object.freeze({ id: "master_thief", polarity: "naramon", isAura: false, corrupted: false, baseDrain: 4, maxRank: 5, rarity: "rare", effects: Object.freeze({ orderBonus: 0.06 }) }),
  blind_rage: Object.freeze({ id: "blind_rage", polarity: "madurai", isAura: false, corrupted: true, baseDrain: 6, maxRank: 5, rarity: "rare", effects: Object.freeze({ fissureBonus: 0.1, visitaMult: 0.1, voidRecharge: -0.04 }) }),
  narrow_minded: Object.freeze({ id: "narrow_minded", polarity: "vazarin", isAura: false, corrupted: true, baseDrain: 6, maxRank: 5, rarity: "rare", effects: Object.freeze({ offlineBonus: 0.09, buildingProd: 0.05, fissureRate: 0.05 }) }),
  overextended: Object.freeze({ id: "overextended", polarity: "vazarin", isAura: false, corrupted: true, baseDrain: 6, maxRank: 5, rarity: "rare", effects: Object.freeze({ passiveBonus: 0.08, polarityBonus: 0.06, buildingProd: -0.03 }) }),
  fleeting_expertise: Object.freeze({ id: "fleeting_expertise", polarity: "naramon", isAura: false, corrupted: true, baseDrain: 6, maxRank: 5, rarity: "rare", effects: Object.freeze({ voidRecharge: 0.08, fissureDuration: -0.05 }) }),
});

export const MOD_ORDER = Object.freeze(Object.keys(MOD_CATALOG));

const REGULAR_POOL = Object.freeze(MOD_ORDER.filter((id) => !MOD_CATALOG[id].corrupted));
const CORRUPTED_POOL = Object.freeze(MOD_ORDER.filter((id) => MOD_CATALOG[id].corrupted));
const MAX_OWNED_COPIES = 9999;

const isModId = (id) => typeof id === "string" && Object.hasOwn(MOD_CATALOG, id);
const isPolarity = (p) => typeof p === "string" && MOD_POLARITIES.includes(p);
const isSlotIndex = (idx) => idx === -1 || (Number.isInteger(idx) && idx >= 0 && idx < MOD_LIMITS.slots);
const randomIndex = (len, random) => Math.min(len - 1, Math.max(0, Math.floor(random() * len)));
const clampRank = (modId, rank) => (Number.isInteger(rank) ? Math.min(MOD_CATALOG[modId].maxRank, Math.max(0, rank)) : 0);

const emptyConfig = () => ({
  aura: null,
  slots: Array(MOD_LIMITS.slots).fill(null),
});

const emptyBonuses = () => ({
  fieldBonus: 0,
  buildingProd: 0,
  buildingCost: 0,
  offlineBonus: 0,
  lightBonus: 0,
  passiveBonus: 0,
  polarityBonus: 0,
  fissureBonus: 0,
  fissureDuration: 0,
  fissureRate: 0,
  visitaMult: 0,
  orderBonus: 0,
  extractorBonus: 0,
  voidRecharge: 0,
});

function ensureModState(e) {
  if (!e.mods || typeof e.mods !== "object" || Array.isArray(e.mods)) {
    e.mods = createModState();
  }
  return e.mods;
}

export function createModState() {
  return {
    endo: 0,
    reactor: false,
    active: 0,
    owned: {},
    ranks: {},
    polarities: Array(MOD_LIMITS.slots).fill(null),
    auraPolarity: null,
    configs: Array.from({ length: MOD_LIMITS.configs }, emptyConfig),
  };
}

export function sanitizeModState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createModState();
  const endo = Number.isFinite(raw.endo) && raw.endo >= 0 ? Math.floor(raw.endo) : 0;
  const reactor = raw.reactor === true;
  const active = Number.isInteger(raw.active) && raw.active >= 0 && raw.active < MOD_LIMITS.configs ? raw.active : 0;
  const owned = {};
  const ranks = {};
  if (raw.owned && typeof raw.owned === "object" && !Array.isArray(raw.owned)) {
    for (const id of MOD_ORDER) {
      const count = raw.owned[id];
      if (!Number.isInteger(count) || count < 1) continue;
      owned[id] = Math.min(MAX_OWNED_COPIES, count);
      const r = clampRank(id, raw.ranks?.[id]);
      if (r > 0) ranks[id] = r;
    }
  }
  const polarities = Array.from({ length: MOD_LIMITS.slots }, (_, i) => {
    const p = Array.isArray(raw.polarities) ? raw.polarities[i] : null;
    return isPolarity(p) ? p : null;
  });
  const auraPolarity = isPolarity(raw.auraPolarity) ? raw.auraPolarity : null;
  const configs = Array.from({ length: MOD_LIMITS.configs }, (_, i) => {
    const src = Array.isArray(raw.configs) ? raw.configs[i] : null;
    if (!src || typeof src !== "object" || Array.isArray(src)) return emptyConfig();
    const aura = isModId(src.aura) && owned[src.aura] && MOD_CATALOG[src.aura].isAura ? src.aura : null;
    const used = new Set();
    const slots = Array.from({ length: MOD_LIMITS.slots }, (__, s) => {
      const id = Array.isArray(src.slots) ? src.slots[s] : null;
      if (!isModId(id) || !owned[id] || MOD_CATALOG[id].isAura || used.has(id)) return null;
      used.add(id);
      return id;
    });
    return { aura, slots };
  });
  return { endo, reactor, active, owned, ranks, polarities, auraPolarity, configs };
}

export function modDrain(modId, rank = 0) {
  if (!isModId(modId)) return 0;
  return MOD_CATALOG[modId].baseDrain + clampRank(modId, rank);
}

export function slotModCost(modId, rank, slotPolarity) {
  if (!isModId(modId)) return 0;
  const drain = modDrain(modId, rank);
  if (!slotPolarity) return drain;
  return slotPolarity === MOD_CATALOG[modId].polarity ? Math.ceil(drain / 2) : Math.round(drain * 1.25);
}

export function auraCapacityBonus(modId, rank, auraPolarity) {
  if (!isModId(modId) || !MOD_CATALOG[modId].isAura) return 0;
  const drain = modDrain(modId, rank);
  if (!auraPolarity) return drain;
  return auraPolarity === MOD_CATALOG[modId].polarity ? drain * 2 : Math.floor(drain * 0.8);
}

function capacityFor(e, m, cfg) {
  const terrains = Math.max(1, Object.keys(e?.terrenos || { casa: 4 }).length);
  const base = (MOD_LIMITS.baseCapacity + MOD_LIMITS.capacityPerTerrain * terrains) * (m.reactor ? 2 : 1);
  const auraRank = cfg.aura ? clampRank(cfg.aura, m.ranks[cfg.aura] ?? 0) : 0;
  const max = base + auraCapacityBonus(cfg.aura, auraRank, m.auraPolarity);
  let used = 0;
  for (let i = 0; i < MOD_LIMITS.slots; i++) {
    const id = cfg.slots[i];
    if (!id || !isModId(id)) continue;
    used += slotModCost(id, clampRank(id, m.ranks[id] ?? 0), m.polarities[i]);
  }
  return { used, max, free: max - used };
}

export function modCapacity(e, configIndex = e?.mods?.active ?? 0) {
  const m = e?.mods;
  if (!m || !Array.isArray(m.configs)) return capacityFor(e, createModState(), emptyConfig());
  const idx = Number.isInteger(configIndex) && configIndex >= 0 && configIndex < MOD_LIMITS.configs ? configIndex : m.active;
  return capacityFor(e, m, m.configs[idx] ?? emptyConfig());
}

export function modUpgradeCost(modId, currentRank) {
  if (!isModId(modId)) return 0;
  if (!Number.isInteger(currentRank) || currentRank < 0 || currentRank >= MOD_CATALOG[modId].maxRank) return 0;
  return 20 * 2 ** currentRank;
}

export function modDissolveEndo(modId) {
  if (!isModId(modId)) return 0;
  const mod = MOD_CATALOG[modId];
  return mod.isAura || mod.corrupted ? 25 : 15;
}

export function spareModCopies(e, modId = null) {
  const owned = e?.mods?.owned;
  if (!owned) return 0;
  if (modId !== null) {
    if (!isModId(modId)) return 0;
    return Math.max(0, (owned[modId] ?? 0) - 1);
  }
  let total = 0;
  for (const id of MOD_ORDER) total += Math.max(0, (owned[id] ?? 0) - 1);
  return total;
}

function canPlaceInConfig(m, cfg, slotIndex, modId) {
  if (!isSlotIndex(slotIndex)) return false;
  if (modId === null) return true;
  if (!isModId(modId) || (m.owned[modId] ?? 0) < 1) return false;
  const mod = MOD_CATALOG[modId];
  if (slotIndex === -1) return mod.isAura;
  if (mod.isAura) return false;
  return !cfg.slots.some((id, idx) => idx !== slotIndex && id === modId);
}

function withSlotChange(cfg, slotIndex, modId) {
  if (slotIndex === -1) return { aura: modId, slots: [...cfg.slots] };
  return { aura: cfg.aura, slots: cfg.slots.with(slotIndex, modId) };
}

function fitsAllConfigs(e, nextMods) {
  for (let i = 0; i < MOD_LIMITS.configs; i++) {
    const cfg = nextMods.configs[i];
    if (!cfg) continue;
    const cap = capacityFor(e, nextMods, cfg);
    if (cap.used > cap.max) return false;
  }
  return true;
}

export function equipMod(e, slotIndex, modId) {
  if (!e || typeof e !== "object") return false;
  const m = ensureModState(e);
  const cfg = m.configs[m.active];
  if (!cfg || !canPlaceInConfig(m, cfg, slotIndex, modId)) return false;
  const nextCfg = withSlotChange(cfg, slotIndex, modId);
  if (!(modId === null && slotIndex !== -1)) {
    const cap = capacityFor(e, m, nextCfg);
    if (cap.used > cap.max) return false;
  }
  m.configs[m.active] = nextCfg;
  return true;
}

export function switchModConfig(e, index) {
  if (!e || typeof e !== "object") return false;
  const m = ensureModState(e);
  if (!Number.isInteger(index) || index < 0 || index >= MOD_LIMITS.configs) return false;
  m.active = index;
  return true;
}

export function upgradeMod(e, modId) {
  if (!e || typeof e !== "object" || !isModId(modId)) return false;
  const m = ensureModState(e);
  if ((m.owned[modId] ?? 0) < 1) return false;
  const rank = clampRank(modId, m.ranks[modId] ?? 0);
  const cost = modUpgradeCost(modId, rank);
  if (!cost || m.endo < cost) return false;
  const nextState = { ...m, ranks: { ...m.ranks, [modId]: rank + 1 } };
  if (!fitsAllConfigs(e, nextState)) return false;
  m.endo -= cost;
  m.ranks[modId] = rank + 1;
  return true;
}

export function installReactor(e) {
  if (!e || typeof e !== "object") return false;
  const m = ensureModState(e);
  if (m.reactor || (e.puntos ?? 0) < MOD_LIMITS.reactorFormaCost) return false;
  e.puntos -= MOD_LIMITS.reactorFormaCost;
  m.reactor = true;
  return true;
}

export function polarizeModSlot(e, slotIndex, polarity) {
  if (!e || typeof e !== "object" || !isSlotIndex(slotIndex) || !isPolarity(polarity)) return false;
  const m = ensureModState(e);
  if ((e.puntos ?? 0) < MOD_LIMITS.polarizeFormaCost) return false;
  const current = slotIndex === -1 ? m.auraPolarity : m.polarities[slotIndex];
  if (current === polarity) return false;
  const nextMods =
    slotIndex === -1
      ? { ...m, auraPolarity: polarity }
      : { ...m, polarities: m.polarities.with(slotIndex, polarity) };
  if (!fitsAllConfigs(e, nextMods)) return false;
  e.puntos -= MOD_LIMITS.polarizeFormaCost;
  if (slotIndex === -1) m.auraPolarity = polarity;
  else m.polarities[slotIndex] = polarity;
  return true;
}

export function dissolveDuplicateMods(e, modId = null) {
  if (!e || typeof e !== "object") return { dissolved: 0, endo: 0 };
  const m = ensureModState(e);
  const targets = modId !== null ? (isModId(modId) ? [modId] : []) : MOD_ORDER;
  let dissolved = 0;
  let endo = 0;
  for (const id of targets) {
    const spare = Math.max(0, (m.owned[id] ?? 0) - 1);
    if (!spare) continue;
    m.owned[id] = 1;
    dissolved += spare;
    endo += spare * modDissolveEndo(id);
  }
  m.endo += endo;
  return { dissolved, endo };
}

export function transmuteMods(e, random = Math.random) {
  if (!e || typeof e !== "object") return null;
  const m = ensureModState(e);
  if (spareModCopies(e) < MOD_LIMITS.transmuteCount) return null;
  let needed = MOD_LIMITS.transmuteCount;
  const donors = MOD_ORDER.filter((id) => (m.owned[id] ?? 0) > 1);
  while (needed > 0) {
    donors.sort((a, b) => (m.owned[b] ?? 0) - (m.owned[a] ?? 0));
    const donor = donors[0];
    if (!donor || (m.owned[donor] ?? 0) <= 1) break;
    m.owned[donor] -= 1;
    needed -= 1;
  }
  const unowned = MOD_ORDER.filter((id) => (m.owned[id] ?? 0) < 1);
  const isNew = unowned.length > 0;
  const pool = isNew ? unowned : MOD_ORDER;
  const modId = pool[randomIndex(pool.length, random)];
  m.owned[modId] = (m.owned[modId] ?? 0) + 1;
  const bonusEndo = isNew ? 0 : 40;
  m.endo += bonusEndo;
  return { modId, isNew, bonusEndo };
}

export function grantModDrop(e, { terrain = "casa", random = Math.random } = {}) {
  const m = ensureModState(e);
  const pool = terrain === "deimos" && random() < 0.55 ? CORRUPTED_POOL : REGULAR_POOL;
  const modId = pool[randomIndex(pool.length, random)];
  const isNew = (m.owned[modId] ?? 0) < 1;
  m.owned[modId] = (m.owned[modId] ?? 0) + 1;
  const endo = MOD_CATALOG[modId].corrupted ? 25 : 15;
  m.endo += endo;
  return { modId, isNew, endo };
}

function bonusesFor(m, cfg) {
  const out = emptyBonuses();
  if (!m || !cfg) return out;
  const equipped = cfg.aura ? [cfg.aura, ...cfg.slots] : cfg.slots;
  for (const id of equipped) {
    if (!id || !isModId(id)) continue;
    const scale = clampRank(id, m.ranks[id] ?? 0) + 1;
    for (const [key, val] of Object.entries(MOD_CATALOG[id].effects)) {
      out[key] += val * scale;
    }
  }
  return out;
}

export function modBonuses(e) {
  const m = e?.mods;
  if (!m || !Array.isArray(m.configs)) return emptyBonuses();
  return bonusesFor(m, m.configs[m.active]);
}

export function previewModDelta(e, slotIndex, modId) {
  const m = e?.mods && Array.isArray(e.mods.configs) ? e.mods : createModState();
  const cfg = m.configs[m.active] ?? emptyConfig();
  const before = bonusesFor(m, cfg);
  const validPlacement = canPlaceInConfig(m, cfg, slotIndex, modId);
  const nextCfg = validPlacement ? withSlotChange(cfg, slotIndex, modId) : cfg;
  const capacityAfter = capacityFor(e, m, nextCfg);
  const fits = validPlacement && ((modId === null && slotIndex !== -1) || capacityAfter.used <= capacityAfter.max);
  const after = bonusesFor(m, nextCfg);
  const delta = {};
  for (const key of Object.keys(before)) {
    delta[key] = after[key] - before[key];
  }
  return { before, after, delta, fits, capacityAfter };
}
