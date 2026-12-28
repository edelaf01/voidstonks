export const STEEL_PATH_LIMITS = Object.freeze({
  minFormas: 12,
  minTerrains: 5,
  shardSlots: 5,
  shardForgeCost: 15,
  tauChance: 0.2,
  tauFuseCount: 3,
  codaCooldownMs: 180_000,
  codaBaseProgress: 35,
  codaMaxMastery: 20,
  codaMasteryPerKill: 0.05,
  codaEssenceReward: 15,
  codaDucatsReward: 100,
  archimedeaTiers: Object.freeze([0, 0.25, 0.45, 0.6, 0.75]),
  archimedeaCostMult: 1.2,
  archimedeaStartWindow: 5,
  highTierBuildings: Object.freeze(["M", "R", "L"]),
});

export const ARCHON_SHARDS = Object.freeze({
  crimson: Object.freeze({ id: "crimson", coalescent: false, effects: Object.freeze({ buildingProd: 0.15, fissureBonus: 0.1 }) }),
  amber: Object.freeze({ id: "amber", coalescent: false, effects: Object.freeze({ voidRecharge: 0.15, orderBonus: 0.15 }) }),
  azure: Object.freeze({ id: "azure", coalescent: false, effects: Object.freeze({ offlineBonus: 0.15, fieldBonus: 0.1 }) }),
  emerald: Object.freeze({ id: "emerald", coalescent: true, recipe: Object.freeze(["amber", "azure"]), effects: Object.freeze({ extractorBonus: 0.25, offlineBonus: 0.2 }) }),
  topaz: Object.freeze({ id: "topaz", coalescent: true, recipe: Object.freeze(["crimson", "amber"]), effects: Object.freeze({ fissureBonus: 0.25, visitaMult: 0.25 }) }),
  violet: Object.freeze({ id: "violet", coalescent: true, recipe: Object.freeze(["crimson", "azure"]), effects: Object.freeze({ lightBonus: 0.25, passiveBonus: 0.2 }) }),
});

export const ARCHON_SHARD_ORDER = Object.freeze(Object.keys(ARCHON_SHARDS));
const BASE_SHARD_COLORS = Object.freeze(["crimson", "amber", "azure"]);
export const ARCHIMEDEA_MODS = Object.freeze(["no_fissures", "cost_hike", "no_high_tiers", "no_void_skills"]);

export const CODA_ANTIVIRUS = Object.freeze([
  "byte_rythm",
  "drive_duster",
  "keep_clean",
  "soft_safe",
  "trojan_tracker",
  "anti_v",
  "computer_cop",
  "worm_wipe",
]);

export const CODA_POTENCY = Object.freeze({
  live_heartcell: Object.freeze({ id: "live_heartcell", progress: 20 }),
  quick_correct: Object.freeze({ id: "quick_correct", progress: 25 }),
  turbo_protect: Object.freeze({ id: "turbo_protect", progress: 15, ducats: 25 }),
  immuno_shield: Object.freeze({ id: "immuno_shield", progress: 15, essence: 5 }),
});

export const CODA_POTENCY_ORDER = Object.freeze(Object.keys(CODA_POTENCY));

const BONUS_KEYS = [
  "buildingProd",
  "fieldBonus",
  "passiveBonus",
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
  lightBonus: 0,
  offlineBonus: 0,
  fissureBonus: 0,
  orderBonus: 0,
  visitaMult: 0,
  voidRecharge: 0,
  extractorBonus: 0,
});

const safeInt = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => (Number.isInteger(v) && v >= min && v <= max ? v : min);
const isShardColor = (c) => typeof c === "string" && Object.hasOwn(ARCHON_SHARDS, c);
const isParazonMod = (id) => typeof id === "string" && (CODA_ANTIVIRUS.includes(id) || Object.hasOwn(CODA_POTENCY, id));

function ensureSteelPath(e) {
  if (!e.steelPath || typeof e.steelPath !== "object" || Array.isArray(e.steelPath)) {
    e.steelPath = createSteelPathState();
  }
  return e.steelPath;
}

export function createSteelPathState() {
  return {
    cycles: 0,
    essence: 0,
    shards: {},
    tauShards: {},
    equipped: Array(STEEL_PATH_LIMITS.shardSlots).fill(null),
    auto: { buyBuildings: false, applyTemplate: false, renewExtractors: false },
    archimedea: { active: [], bestCount: 0, completed: 0, claimed: false },
    coda: {
      target: 0,
      tested: [],
      matched: false,
      progress: 0,
      parazon: [null, null, null],
      defeated: 0,
      lastStrikeAt: 0,
    },
  };
}

function sanitizeShardBag(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const color of ARCHON_SHARD_ORDER) {
    const n = raw[color];
    if (Number.isInteger(n) && n > 0) out[color] = Math.min(999, n);
  }
  return out;
}

export function sanitizeSteelPathState(raw) {
  const base = createSteelPathState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const shards = sanitizeShardBag(raw.shards);
  const tauShards = sanitizeShardBag(raw.tauShards);
  const equipped = Array(STEEL_PATH_LIMITS.shardSlots).fill(null);
  const usedNormal = {};
  const usedTau = {};
  if (Array.isArray(raw.equipped)) {
    for (let i = 0; i < STEEL_PATH_LIMITS.shardSlots; i++) {
      const slot = raw.equipped[i];
      if (!slot || typeof slot !== "object" || !isShardColor(slot.color)) continue;
      const tau = slot.tau === true;
      const pool = tau ? tauShards : shards;
      const used = tau ? usedTau : usedNormal;
      if ((used[slot.color] ?? 0) >= (pool[slot.color] ?? 0)) continue;
      used[slot.color] = (used[slot.color] ?? 0) + 1;
      equipped[i] = { color: slot.color, tau };
    }
  }
  const activeSet = new Set();
  const active = [];
  if (Array.isArray(raw.archimedea?.active)) {
    for (const id of raw.archimedea.active) {
      if (typeof id !== "string" || !ARCHIMEDEA_MODS.includes(id) || activeSet.has(id)) continue;
      activeSet.add(id);
      active.push(id);
    }
  }
  const rawCoda = raw.coda;
  const testedSet = new Set();
  const tested = [];
  if (Array.isArray(rawCoda?.tested)) {
    for (const idx of rawCoda.tested) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= CODA_ANTIVIRUS.length || testedSet.has(idx)) continue;
      testedSet.add(idx);
      tested.push(idx);
    }
  }
  const parazon = [null, null, null];
  const pUsed = new Set();
  if (Array.isArray(rawCoda?.parazon)) {
    for (let i = 0; i < 3; i++) {
      const id = rawCoda.parazon[i];
      if (!isParazonMod(id) || pUsed.has(id)) continue;
      pUsed.add(id);
      parazon[i] = id;
    }
  }
  return {
    cycles: safeInt(raw.cycles, 0, 9999),
    essence: safeInt(raw.essence, 0, 9_999_999),
    shards,
    tauShards,
    equipped,
    auto: {
      buyBuildings: raw.auto?.buyBuildings === true,
      applyTemplate: raw.auto?.applyTemplate === true,
      renewExtractors: raw.auto?.renewExtractors === true,
    },
    archimedea: {
      active,
      bestCount: safeInt(raw.archimedea?.bestCount, 0, ARCHIMEDEA_MODS.length),
      completed: safeInt(raw.archimedea?.completed, 0, 9999),
      claimed: raw.archimedea?.claimed === true,
    },
    coda: {
      target: safeInt(rawCoda?.target, 0, CODA_ANTIVIRUS.length - 1),
      tested,
      matched: rawCoda?.matched === true,
      progress: safeInt(rawCoda?.progress, 0, 100),
      parazon,
      defeated: safeInt(rawCoda?.defeated, 0, 9999),
      lastStrikeAt: Number.isFinite(rawCoda?.lastStrikeAt) && rawCoda.lastStrikeAt >= 0 ? Math.floor(rawCoda.lastStrikeAt) : 0,
    },
  };
}

export function steelSoftcap(val, threshold = 100, exp = 0.5) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return val > threshold ? threshold * (val / threshold) ** exp : val;
}

export function canEnterSteelPath(e) {
  const terrains = Object.keys(e?.terrenos ?? {}).length;
  return (e?.formas ?? 0) >= STEEL_PATH_LIMITS.minFormas && terrains >= STEEL_PATH_LIMITS.minTerrains;
}

export function steelEssenceGain(e) {
  const formas = Math.max(0, e?.formas ?? 0);
  const terrains = Object.keys(e?.terrenos ?? {}).length;
  const activeArch = e?.steelPath?.archimedea?.active?.length ?? 0;
  const base = Math.max(1, Math.floor((formas - 10) * 5 + terrains * 2));
  return Math.round(base * (1 + 0.5 * activeArch));
}

export function steelEssenceBonus(e) {
  const essence = e?.steelPath?.essence ?? 0;
  if (!(essence > 0)) return 0;
  return steelSoftcap((1 + 0.08 * essence) ** 1.35 - 1, 100, 0.5);
}

export function automationMilestones(e) {
  const cycles = e?.steelPath?.cycles ?? 0;
  return {
    buyBuildings: cycles >= 1,
    applyTemplate: cycles >= 2,
    renewExtractors: cycles >= 3,
  };
}

export function toggleSteelAutomation(e, key) {
  if (!e || !["buyBuildings", "applyTemplate", "renewExtractors"].includes(key)) return false;
  const unlocked = automationMilestones(e);
  if (!unlocked[key]) return false;
  const sp = ensureSteelPath(e);
  sp.auto[key] = !sp.auto[key];
  return true;
}

function addShard(sp, color, tau) {
  const bag = tau ? sp.tauShards : sp.shards;
  bag[color] = (bag[color] ?? 0) + 1;
}

export function forgeArchonShard(e, color, random = Math.random) {
  if (!e || !BASE_SHARD_COLORS.includes(color)) return { ok: false, reason: "invalid" };
  const sp = ensureSteelPath(e);
  if (sp.essence < STEEL_PATH_LIMITS.shardForgeCost) return { ok: false, reason: "essence" };
  sp.essence -= STEEL_PATH_LIMITS.shardForgeCost;
  const tau = random() < STEEL_PATH_LIMITS.tauChance;
  addShard(sp, color, tau);
  return { ok: true, color, tau };
}

function equippedCount(sp, color, tau) {
  let n = 0;
  for (const s of sp.equipped) {
    if (s && s.color === color && s.tau === tau) n++;
  }
  return n;
}

export function availableShardCount(e, color, tau = false) {
  const sp = e?.steelPath;
  if (!sp || !isShardColor(color)) return 0;
  const owned = tau ? (sp.tauShards[color] ?? 0) : (sp.shards[color] ?? 0);
  return Math.max(0, owned - equippedCount(sp, color, tau));
}

export function fuseTauArchonShard(e, color) {
  if (!e || !isShardColor(color)) return { ok: false, reason: "invalid" };
  const sp = ensureSteelPath(e);
  if (availableShardCount(e, color, false) < STEEL_PATH_LIMITS.tauFuseCount) {
    return { ok: false, reason: "count" };
  }
  sp.shards[color] -= STEEL_PATH_LIMITS.tauFuseCount;
  if (sp.shards[color] <= 0) delete sp.shards[color];
  addShard(sp, color, true);
  return { ok: true, color, tau: true };
}

export function fuseCoalescentShard(e, color, tau = false) {
  if (!e || !isShardColor(color) || !ARCHON_SHARDS[color].coalescent) {
    return { ok: false, reason: "invalid" };
  }
  const sp = ensureSteelPath(e);
  const [c1, c2] = ARCHON_SHARDS[color].recipe;
  if (availableShardCount(e, c1, tau) < 1 || availableShardCount(e, c2, tau) < 1) {
    return { ok: false, reason: "missing" };
  }
  const bag = tau ? sp.tauShards : sp.shards;
  for (const c of [c1, c2]) {
    bag[c]--;
    if (bag[c] <= 0) delete bag[c];
  }
  addShard(sp, color, tau);
  return { ok: true, color, tau };
}

export function equipArchonShard(e, slotIndex, color, tau = false) {
  if (!e || !Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= STEEL_PATH_LIMITS.shardSlots) {
    return { ok: false, reason: "slot" };
  }
  const sp = ensureSteelPath(e);
  if (color === null) {
    sp.equipped[slotIndex] = null;
    return { ok: true, color: null, tau: false };
  }
  if (!isShardColor(color)) return { ok: false, reason: "color" };
  const cur = sp.equipped[slotIndex];
  const alreadyHere = cur && cur.color === color && cur.tau === tau;
  if (!alreadyHere && availableShardCount(e, color, tau) < 1) {
    return { ok: false, reason: "owned" };
  }
  sp.equipped[slotIndex] = { color, tau };
  return { ok: true, color, tau };
}

export function archimedeaEnableMaxRank(e) {
  const recuerdo = Math.min(3, Math.max(0, Math.floor(e?.mejoras?.recuerdo ?? 0)));
  return Math.min(20, recuerdo * 5 + STEEL_PATH_LIMITS.archimedeaStartWindow);
}

export function canEnableArchimedeaMod(e) {
  return (e?.rango ?? 0) <= archimedeaEnableMaxRank(e);
}

export function toggleArchimedeaMod(e, modId) {
  if (!e || !ARCHIMEDEA_MODS.includes(modId)) return false;
  const sp = ensureSteelPath(e);
  const idx = sp.archimedea.active.indexOf(modId);
  if (idx >= 0) {
    sp.archimedea.active.splice(idx, 1);
    return true;
  }
  if (!canEnableArchimedeaMod(e)) return false;
  sp.archimedea.active.push(modId);
  return true;
}

export function abandonArchimedea(e) {
  if (!e?.steelPath) return false;
  e.steelPath.archimedea.active = [];
  return true;
}

export function resetArchimedeaRun(e) {
  if (!e?.steelPath?.archimedea) return;
  e.steelPath.archimedea.claimed = false;
}

export function claimArchimedeaRun(e) {
  if (!e) return { ok: false, reason: "invalid" };
  const sp = ensureSteelPath(e);
  if (sp.archimedea.claimed === true) return { ok: false, reason: "claimed" };
  const count = sp.archimedea.active.length;
  if (count === 0) return { ok: false, reason: "none" };
  if ((e.rango ?? 0) < 30) return { ok: false, reason: "rank" };
  const essenceAdded = count * 5;
  sp.archimedea.bestCount = Math.max(sp.archimedea.bestCount, count);
  sp.archimedea.completed++;
  sp.archimedea.active = [];
  sp.archimedea.claimed = true;
  sp.essence += essenceAdded;
  return { ok: true, count, essenceAdded };
}

export function steelPathModifiers(e) {
  const active = e?.steelPath?.archimedea?.active;
  if (!Array.isArray(active) || !active.length) {
    return { noFissures: false, buildingCostMult: 1, noHighTiers: false, noVoidSkills: false };
  }
  return {
    noFissures: active.includes("no_fissures"),
    buildingCostMult: active.includes("cost_hike") ? STEEL_PATH_LIMITS.archimedeaCostMult : 1,
    noHighTiers: active.includes("no_high_tiers"),
    noVoidSkills: active.includes("no_void_skills"),
  };
}

export function isCodaUnlocked(e) {
  return Object.hasOwn(e?.terrenos ?? {}, "hollvania") || (e?.steelPath?.cycles ?? 0) >= 1;
}

export function setParazonSlot(e, slotIdx, modId) {
  if (!e || !Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx > 2) return false;
  const sp = ensureSteelPath(e);
  if (modId === null || modId === "") {
    sp.coda.parazon[slotIdx] = null;
    return true;
  }
  if (!isParazonMod(modId)) return false;
  if (sp.coda.parazon.some((id, idx) => idx !== slotIdx && id === modId)) return false;
  sp.coda.parazon[slotIdx] = modId;
  return true;
}

export function strikeCodaHunt(e, nowMs = Date.now(), random = Math.random) {
  if (!e || !isCodaUnlocked(e)) return { ok: false, reason: "locked" };
  const sp = ensureSteelPath(e);
  const safeNow = Math.max(Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0, Number.isFinite(e.maxT) ? e.maxT : 0);
  if (sp.coda.lastStrikeAt > 0 && safeNow - sp.coda.lastStrikeAt < STEEL_PATH_LIMITS.codaCooldownMs) {
    return { ok: false, reason: "cooldown" };
  }
  const equipped = sp.coda.parazon.filter(Boolean);
  if (!equipped.length) return { ok: false, reason: "empty" };
  const targetId = CODA_ANTIVIRUS[sp.coda.target];
  const hasTarget = equipped.includes(targetId);
  let newlyMatched = false;
  const eliminated = [];
  if (!sp.coda.matched) {
    for (const id of equipped) {
      const idx = CODA_ANTIVIRUS.indexOf(id);
      if (idx < 0) continue;
      if (idx === sp.coda.target) {
        sp.coda.matched = true;
        newlyMatched = true;
      } else if (!sp.coda.tested.includes(idx)) {
        sp.coda.tested.push(idx);
        eliminated.push(idx);
      }
    }
  }
  let progressAdded = 0;
  let ducatsAdded = 0;
  let essenceAdded = 0;
  if (sp.coda.matched && hasTarget) {
    progressAdded = STEEL_PATH_LIMITS.codaBaseProgress;
    for (const id of equipped) {
      const pot = CODA_POTENCY[id];
      if (!pot) continue;
      progressAdded += pot.progress;
      ducatsAdded += pot.ducats ?? 0;
      essenceAdded += pot.essence ?? 0;
    }
    sp.coda.progress = Math.min(100, sp.coda.progress + progressAdded);
  }
  sp.coda.lastStrikeAt = Math.floor(safeNow);
  sp.essence += essenceAdded;
  if (ducatsAdded > 0 && e.relicMarket) {
    e.relicMarket.ducats = Math.min(999_999, (e.relicMarket.ducats ?? 0) + ducatsAdded);
  }
  let defeated = false;
  let shardDrop = null;
  if (sp.coda.progress >= 100) {
    defeated = true;
    sp.coda.defeated++;
    sp.essence += STEEL_PATH_LIMITS.codaEssenceReward;
    essenceAdded += STEEL_PATH_LIMITS.codaEssenceReward;
    if (e.relicMarket) {
      e.relicMarket.ducats = Math.min(999_999, (e.relicMarket.ducats ?? 0) + STEEL_PATH_LIMITS.codaDucatsReward);
      ducatsAdded += STEEL_PATH_LIMITS.codaDucatsReward;
    }
    const dropColor = BASE_SHARD_COLORS[Math.min(BASE_SHARD_COLORS.length - 1, Math.floor(random() * BASE_SHARD_COLORS.length))];
    const dropTau = random() < STEEL_PATH_LIMITS.tauChance;
    addShard(sp, dropColor, dropTau);
    shardDrop = { color: dropColor, tau: dropTau };
    sp.coda.target = Math.min(CODA_ANTIVIRUS.length - 1, Math.floor(random() * CODA_ANTIVIRUS.length));
    sp.coda.tested = [];
    sp.coda.matched = false;
    sp.coda.progress = 0;
  }
  return {
    ok: true,
    matched: sp.coda.matched,
    newlyMatched,
    eliminated,
    progressAdded,
    progress: sp.coda.progress,
    defeated,
    essenceAdded,
    ducatsAdded,
    shardDrop,
  };
}

export function steelPathBonuses(e) {
  const out = emptyBonuses();
  const sp = e?.steelPath;
  if (!sp) return out;
  const hasAny = sp.cycles > 0 || sp.essence > 0 || sp.archimedea.bestCount > 0 || sp.coda.defeated > 0 || sp.equipped.some(Boolean);
  if (!hasAny) return out;
  const essenceB = steelEssenceBonus(e);
  const archB = STEEL_PATH_LIMITS.archimedeaTiers[Math.min(STEEL_PATH_LIMITS.archimedeaTiers.length - 1, sp.archimedea.bestCount)] ?? 0;
  const codaB = Math.min(STEEL_PATH_LIMITS.codaMaxMastery, sp.coda.defeated) * STEEL_PATH_LIMITS.codaMasteryPerKill;
  out.buildingProd += essenceB + archB + codaB;
  out.fieldBonus += archB * 0.5;
  for (const slot of sp.equipped) {
    if (!slot || !isShardColor(slot.color)) continue;
    const mult = slot.tau ? 1.5 : 1;
    const fx = ARCHON_SHARDS[slot.color].effects;
    for (const key of BONUS_KEYS) {
      if (fx[key]) out[key] += fx[key] * mult;
    }
  }
  return out;
}
