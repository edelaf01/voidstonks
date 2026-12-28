import { HORA_ARROZAL, RANGO_MAXIMO } from "./reglas.js";

export const RELIC_TIERS = Object.freeze(["lith", "meso", "neo", "axi"]);

export const RELIC_REFINEMENTS = Object.freeze({
  intact: Object.freeze({ cost: 0, weights: Object.freeze([0.76, 0.22, 0.02]) }),
  exceptional: Object.freeze({ cost: 25, weights: Object.freeze([0.7, 0.26, 0.04]) }),
  flawless: Object.freeze({ cost: 50, weights: Object.freeze([0.6, 0.34, 0.06]) }),
  radiant: Object.freeze({ cost: 100, weights: Object.freeze([0.5, 0.4, 0.1]) }),
});

export const RELIC_MARKET_LIMITS = Object.freeze({
  traceBase: 100,
  tracePerRank: 50,
  maxRelicsPerTier: 999,
  maxDucats: 999_999,
  squadRolls: 4,
  ducatsByRarity: Object.freeze({ common: 15, uncommon: 45, rare: 100 }),
  invasionRounds: 3,
  invasionHits: Object.freeze([3, 4, 5]),
  invasionTraces: 45,
  invasionGrainMinutes: 15,
  baroVisitMs: 72 * HORA_ARROZAL,
  weekMs: 7 * 24 * HORA_ARROZAL,
  archiveWeeks: 3,
  collectionRelicProd: 0.03,
  collectionBaroProd: 0.05,
});

export const SCANNER_RESONANCE_LIMITS = Object.freeze({
  maxPerHour: 3,
  windowMs: HORA_ARROZAL,
  cooldownMs: 90_000,
  maxFreeRadiant: 2,
  rewards: Object.freeze({
    common: Object.freeze({ traces: 12, ducats: 5, relic: false, freeRadiant: 0 }),
    uncommon: Object.freeze({ traces: 20, ducats: 10, relic: true, freeRadiant: 0 }),
    rare: Object.freeze({ traces: 35, ducats: 25, relic: true, freeRadiant: 1 }),
  }),
});

export const RELIC_REWARDS = Object.freeze({
  braton_prime: Object.freeze({ id: "braton_prime", tier: "lith", rarity: "common", effects: Object.freeze({ buildingProd: 0.06 }) }),
  paris_prime: Object.freeze({ id: "paris_prime", tier: "lith", rarity: "uncommon", effects: Object.freeze({ orderBonus: 0.08 }) }),
  lex_prime: Object.freeze({ id: "lex_prime", tier: "lith", rarity: "rare", effects: Object.freeze({ fissureBonus: 0.12 }) }),
  orthos_prime: Object.freeze({ id: "orthos_prime", tier: "meso", rarity: "common", effects: Object.freeze({ fieldBonus: 0.06 }) }),
  burston_prime: Object.freeze({ id: "burston_prime", tier: "meso", rarity: "uncommon", effects: Object.freeze({ passiveBonus: 0.08 }) }),
  fang_prime: Object.freeze({ id: "fang_prime", tier: "meso", rarity: "rare", effects: Object.freeze({ visitaMult: 0.14 }) }),
  soma_prime: Object.freeze({ id: "soma_prime", tier: "neo", rarity: "common", effects: Object.freeze({ offlineBonus: 0.08 }) }),
  galatine_prime: Object.freeze({ id: "galatine_prime", tier: "neo", rarity: "uncommon", effects: Object.freeze({ extractorBonus: 0.1 }) }),
  tigris_prime: Object.freeze({ id: "tigris_prime", tier: "neo", rarity: "rare", effects: Object.freeze({ voidRecharge: 0.12 }) }),
  rubico_prime: Object.freeze({ id: "rubico_prime", tier: "axi", rarity: "common", effects: Object.freeze({ lightBonus: 0.08 }) }),
  nikana_prime: Object.freeze({ id: "nikana_prime", tier: "axi", rarity: "uncommon", effects: Object.freeze({ fissureDuration: 0.1 }) }),
  glaive_prime: Object.freeze({ id: "glaive_prime", tier: "axi", rarity: "rare", effects: Object.freeze({ buildingProd: 0.15, fieldBonus: 0.1 }) }),
});

export const RELIC_REWARD_ORDER = Object.freeze(Object.keys(RELIC_REWARDS));

export const BARO_CATALOG = Object.freeze({
  primed_continuity: Object.freeze({ id: "primed_continuity", rotation: 0, cost: 250, effects: Object.freeze({ fissureDuration: 0.2 }) }),
  prisma_skana: Object.freeze({ id: "prisma_skana", rotation: 0, cost: 150, effects: Object.freeze({ fieldBonus: 0.12 }) }),
  baro_energize: Object.freeze({ id: "baro_energize", rotation: 0, cost: 350, effects: Object.freeze({ voidRecharge: 0.2 }) }),
  primed_flow: Object.freeze({ id: "primed_flow", rotation: 1, cost: 250, effects: Object.freeze({ offlineBonus: 0.2 }) }),
  prisma_grakata: Object.freeze({ id: "prisma_grakata", rotation: 1, cost: 150, effects: Object.freeze({ buildingProd: 0.15 }) }),
  baro_grace: Object.freeze({ id: "baro_grace", rotation: 1, cost: 350, effects: Object.freeze({ lightBonus: 0.2 }) }),
  primed_reach: Object.freeze({ id: "primed_reach", rotation: 2, cost: 250, effects: Object.freeze({ passiveBonus: 0.2 }) }),
  prisma_shade: Object.freeze({ id: "prisma_shade", rotation: 2, cost: 180, effects: Object.freeze({ extractorBonus: 0.22 }) }),
  baro_avenger: Object.freeze({ id: "baro_avenger", rotation: 2, cost: 350, effects: Object.freeze({ fissureBonus: 0.22 }) }),
  primed_pressure: Object.freeze({ id: "primed_pressure", rotation: 3, cost: 250, effects: Object.freeze({ visitaMult: 0.25 }) }),
  prisma_arrows: Object.freeze({ id: "prisma_arrows", rotation: 3, cost: 180, effects: Object.freeze({ orderBonus: 0.22 }) }),
  baro_aegis: Object.freeze({ id: "baro_aegis", rotation: 3, cost: 350, effects: Object.freeze({ buildingCost: -0.05, buildingProd: 0.12 }) }),
});

export const BARO_ORDER = Object.freeze(Object.keys(BARO_CATALOG));

export const INVASION_MATCHUPS = Object.freeze([
  Object.freeze(["G", "C"]),
  Object.freeze(["I", "C"]),
  Object.freeze(["G", "I"]),
  Object.freeze(["O", "S"]),
  Object.freeze(["N", "M"]),
  Object.freeze(["R", "L"]),
]);

const RARITIES = ["common", "uncommon", "rare"];
const PRIME_RANK = Object.freeze({ common: 1, uncommon: 2, rare: 3 });
const BARO_ROTATIONS = 4;
const BONUS_KEYS = [
  "buildingProd",
  "fieldBonus",
  "buildingCost",
  "offlineBonus",
  "lightBonus",
  "passiveBonus",
  "fissureBonus",
  "fissureDuration",
  "visitaMult",
  "orderBonus",
  "extractorBonus",
  "voidRecharge",
];

const TIER_BY_RARITY = Object.freeze(
  Object.fromEntries(
    RELIC_TIERS.map((tier) => [
      tier,
      Object.freeze(
        Object.fromEntries(
          RARITIES.map((rarity) => [
            rarity,
            RELIC_REWARD_ORDER.find((id) => RELIC_REWARDS[id].tier === tier && RELIC_REWARDS[id].rarity === rarity),
          ]),
        ),
      ),
    ]),
  ),
);

const TERRAIN_DROP_TABLE = Object.freeze({
  casa: Object.freeze({ pair: Object.freeze(["lith", "meso"]), lowWeight: 0.7 }),
  lua: Object.freeze({ pair: Object.freeze(["meso", "neo"]), lowWeight: 0.6 }),
  orbe: Object.freeze({ pair: Object.freeze(["meso", "neo"]), lowWeight: 0.55 }),
  deimos: Object.freeze({ pair: Object.freeze(["neo", "axi"]), lowWeight: 0.5 }),
  hollvania: Object.freeze({ pair: Object.freeze(["neo", "axi"]), lowWeight: 0.4 }),
});

const emptyBonuses = () => ({
  buildingProd: 0,
  fieldBonus: 0,
  buildingCost: 0,
  offlineBonus: 0,
  lightBonus: 0,
  passiveBonus: 0,
  fissureBonus: 0,
  fissureDuration: 0,
  visitaMult: 0,
  orderBonus: 0,
  extractorBonus: 0,
  voidRecharge: 0,
});

const safeInt = (value, min, max) => (Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : min);
const safeNowMs = (nowMs) => (Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0);
const effectiveNow = (e, nowMs) => Math.max(safeNowMs(nowMs), Number.isFinite(e?.maxT) ? e.maxT : 0);

function scanClockRef(e, nowMs) {
  const base = effectiveNow(e, nowMs);
  const raw = e?.relicMarket?.scanLog;
  if (!Array.isArray(raw) || !raw.length) return base;
  let latest = base;
  for (const ts of raw) {
    if (Number.isFinite(ts) && ts >= 0 && ts > latest) latest = ts;
  }
  return latest;
}

const weekIndexOf = (nowMs) => Math.floor(safeNowMs(nowMs) / RELIC_MARKET_LIMITS.weekMs);

const createRelicsBag = () => ({ lith: 0, meso: 0, neo: 0, axi: 0 });
const createInvasionState = () => ({ week: -1, claimed: false, side: null, round: 0, hitsLeft: 0 });

let activeLiveBaro = null;

export function setLiveBaroState(baro) {
  if (!baro || typeof baro !== "object" || typeof baro.active !== "boolean") {
    activeLiveBaro = null;
    return;
  }
  activeLiveBaro = {
    active: baro.active,
    activationMs: Number.isFinite(baro.activationMs) ? baro.activationMs : null,
    expiryMs: Number.isFinite(baro.expiryMs) ? baro.expiryMs : null,
    location: typeof baro.location === "string" && baro.location.trim() ? baro.location.trim() : null,
  };
}

export function getLiveBaroState() {
  return activeLiveBaro;
}

export function createRelicMarketState() {
  return {
    traces: 0,
    ducats: 0,
    relics: createRelicsBag(),
    owned: [],
    baro: [],
    pending: null,
    invasion: createInvasionState(),
    freeRadiant: 0,
    scanLog: [],
  };
}

function sanitizeScanLog(raw, ref = null) {
  if (!Array.isArray(raw)) return [];
  const list = raw
    .filter((ts) => typeof ts === "number" && Number.isFinite(ts) && ts >= 0)
    .sort((a, b) => a - b);
  const windowed = ref === null
    ? list
    : list.filter((ts) => ts <= ref + 60_000 && ref - ts < SCANNER_RESONANCE_LIMITS.windowMs);
  return windowed.slice(-SCANNER_RESONANCE_LIMITS.maxPerHour);
}

export function traceCapFor(e) {
  const effectiveRank = (e?.formas ?? 0) > 0 ? RANGO_MAXIMO : Math.max(0, Math.floor(Number.isFinite(e?.rango) ? e.rango : 0));
  return RELIC_MARKET_LIMITS.traceBase + RELIC_MARKET_LIMITS.tracePerRank * effectiveRank;
}

function sanitizeUniqueIds(raw, catalog) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    if (typeof id !== "string" || !Object.hasOwn(catalog, id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function sanitizePending(raw, owned = []) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!RELIC_TIERS.includes(raw.tier) || !Object.hasOwn(RELIC_REFINEMENTS, raw.refinement)) return null;
  if (!Array.isArray(raw.choices) || raw.choices.length !== RELIC_MARKET_LIMITS.squadRolls) return null;
  const choices = [];
  for (const item of raw.choices) {
    if (!item || typeof item !== "object" || !Object.hasOwn(RELIC_REWARDS, item.rewardId)) return null;
    const reward = RELIC_REWARDS[item.rewardId];
    if (item.rarity !== reward.rarity || reward.tier !== raw.tier) return null;
    choices.push({
      rewardId: item.rewardId,
      rarity: reward.rarity,
      isNew: !owned.includes(item.rewardId),
      ducats: RELIC_MARKET_LIMITS.ducatsByRarity[reward.rarity],
    });
  }
  return { tier: raw.tier, refinement: raw.refinement, choices };
}

function sanitizeInvasion(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createInvasionState();
  const week = Number.isInteger(raw.week) && raw.week >= -1 ? raw.week : -1;
  const claimed = raw.claimed === true;
  if (claimed || week < 0) return { week, claimed, side: null, round: 0, hitsLeft: 0 };
  const round = safeInt(raw.round, 0, RELIC_MARKET_LIMITS.invasionRounds);
  if (round === 0) return { week, claimed: false, side: null, round: 0, hitsLeft: 0 };
  const matchup = INVASION_MATCHUPS[((week % INVASION_MATCHUPS.length) + INVASION_MATCHUPS.length) % INVASION_MATCHUPS.length];
  const side = typeof raw.side === "string" && matchup.includes(raw.side) ? raw.side : null;
  const maxHits = RELIC_MARKET_LIMITS.invasionHits[round - 1];
  const hitsLeft = safeInt(raw.hitsLeft, 0, maxHits);
  if (!side || hitsLeft <= 0) return { week, claimed: false, side: null, round: 0, hitsLeft: 0 };
  return { week, claimed: false, side, round, hitsLeft };
}

export function sanitizeRelicMarketState(raw, e = null, nowMs = null) {
  const base = createRelicMarketState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const cap = e ? traceCapFor(e) : 1600;
  const relics = createRelicsBag();
  for (const tier of RELIC_TIERS) {
    relics[tier] = safeInt(raw.relics?.[tier], 0, RELIC_MARKET_LIMITS.maxRelicsPerTier);
  }
  const owned = sanitizeUniqueIds(raw.owned, RELIC_REWARDS);
  const ref = nowMs != null && Number.isFinite(nowMs) ? effectiveNow(e, nowMs) : null;
  return {
    traces: safeInt(raw.traces, 0, cap),
    ducats: safeInt(raw.ducats, 0, RELIC_MARKET_LIMITS.maxDucats),
    relics,
    owned,
    baro: sanitizeUniqueIds(raw.baro, BARO_CATALOG),
    pending: sanitizePending(raw.pending, owned),
    invasion: sanitizeInvasion(raw.invasion),
    freeRadiant: safeInt(raw.freeRadiant, 0, SCANNER_RESONANCE_LIMITS.maxFreeRadiant),
    scanLog: sanitizeScanLog(raw.scanLog, ref),
  };
}

function ensureRelicMarket(e) {
  if (!e.relicMarket || typeof e.relicMarket !== "object") e.relicMarket = createRelicMarketState();
  return e.relicMarket;
}

export function addVoidTraces(e, amount) {
  if (!e) return { added: 0, total: 0, cap: 0 };
  const m = ensureRelicMarket(e);
  const cap = traceCapFor(e);
  const current = Number.isFinite(m.traces) ? Math.max(0, Math.floor(m.traces)) : 0;
  const gain = Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
  const next = current > cap ? current : Math.min(cap, current + gain);
  m.traces = next;
  return { added: next - current, total: next, cap };
}

export function grantRelicDrop(e, { terrain = "casa", tier = null, random = Math.random } = {}) {
  if (!e) return { tier: "lith", total: 0, added: 0 };
  const m = ensureRelicMarket(e);
  let picked = tier && RELIC_TIERS.includes(tier) ? tier : null;
  if (!picked) {
    const entry = Object.hasOwn(TERRAIN_DROP_TABLE, terrain) ? TERRAIN_DROP_TABLE[terrain] : TERRAIN_DROP_TABLE.casa;
    picked = random() < entry.lowWeight ? entry.pair[0] : entry.pair[1];
  }
  const current = safeInt(m.relics?.[picked], 0, RELIC_MARKET_LIMITS.maxRelicsPerTier);
  const total = Math.min(RELIC_MARKET_LIMITS.maxRelicsPerTier, current + 1);
  m.relics[picked] = total;
  return { tier: picked, total, added: total - current };
}

function rollRarity(refinement, random) {
  const weights = RELIC_REFINEMENTS[refinement].weights;
  let roll = random();
  for (let i = 0; i < RARITIES.length; i++) {
    roll -= weights[i];
    if (roll < 0) return RARITIES[i];
  }
  return RARITIES[RARITIES.length - 1];
}

export function openSquadRelic(e, tier, refinement = "intact", random = Math.random) {
  if (!e || !RELIC_TIERS.includes(tier) || !Object.hasOwn(RELIC_REFINEMENTS, refinement)) {
    return { ok: false, reason: "invalid" };
  }
  const m = ensureRelicMarket(e);
  if (m.pending !== null) return { ok: false, reason: "pending" };
  const available = safeInt(m.relics?.[tier], 0, RELIC_MARKET_LIMITS.maxRelicsPerTier);
  if (available < 1) return { ok: false, reason: "noRelic" };
  const freeCharges = safeInt(m.freeRadiant, 0, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);
  const usedFreeRadiant = refinement === "radiant" && freeCharges > 0;
  const cost = usedFreeRadiant ? 0 : RELIC_REFINEMENTS[refinement].cost;
  if (!usedFreeRadiant && !(Number.isFinite(m.traces) && m.traces >= cost)) return { ok: false, reason: "noTraces" };
  m.relics[tier] = available - 1;
  if (usedFreeRadiant) {
    m.freeRadiant = freeCharges - 1;
  } else {
    const currentTraces = safeInt(m.traces, 0, Math.max(traceCapFor(e), Math.floor(m.traces)));
    m.traces = currentTraces - cost;
  }
  const allyRefinement = (e.formas ?? 0) >= 5 ? "exceptional" : "intact";
  const choices = Array.from({ length: RELIC_MARKET_LIMITS.squadRolls }, (_, idx) => {
    const slotRef = idx === 0 ? refinement : allyRefinement;
    const rarity = rollRarity(slotRef, random);
    const rewardId = TIER_BY_RARITY[tier][rarity];
    return {
      rewardId,
      rarity,
      isNew: !m.owned.includes(rewardId),
      ducats: RELIC_MARKET_LIMITS.ducatsByRarity[rarity],
    };
  });
  m.pending = { tier, refinement, choices };
  const result = { ok: true, tier, refinement, choices, pending: m.pending };
  if (usedFreeRadiant) result.usedFreeRadiant = true;
  return result;
}

export function chooseSquadRelicReward(e, index) {
  if (!e) return { ok: false, reason: "invalid" };
  const m = ensureRelicMarket(e);
  if (!m.pending || !Array.isArray(m.pending.choices)) return { ok: false, reason: "noPending" };
  if (!Number.isInteger(index) || index < 0 || index >= m.pending.choices.length) return { ok: false, reason: "invalidIndex" };
  const picked = m.pending.choices[index];
  m.pending = null;
  let unlocked = false;
  let ducatsAdded = 0;
  if (!m.owned.includes(picked.rewardId)) {
    m.owned.push(picked.rewardId);
    unlocked = true;
  } else {
    const currentDucats = safeInt(m.ducats, 0, RELIC_MARKET_LIMITS.maxDucats);
    const nextDucats = Math.min(RELIC_MARKET_LIMITS.maxDucats, currentDucats + picked.ducats);
    ducatsAdded = nextDucats - currentDucats;
    m.ducats = nextDucats;
  }
  return { ok: true, rewardId: picked.rewardId, rarity: picked.rarity, unlocked, ducatsAdded };
}

export function getBaroSchedule(nowMs, liveBaro = activeLiveBaro) {
  const safeNow = safeNowMs(nowMs);
  const weekIndex = weekIndexOf(safeNow);
  const weekOffset = safeNow - weekIndex * RELIC_MARKET_LIMITS.weekMs;
  const rotation = ((weekIndex % BARO_ROTATIONS) + BARO_ROTATIONS) % BARO_ROTATIONS;
  const featured = BARO_ORDER.filter((id) => BARO_CATALOG[id].rotation === rotation);
  const archiveSet = new Set();
  for (let offset = 1; offset <= RELIC_MARKET_LIMITS.archiveWeeks; offset++) {
    archiveSet.add((((rotation - offset) % BARO_ROTATIONS) + BARO_ROTATIONS) % BARO_ROTATIONS);
  }
  const archive = BARO_ORDER.filter((id) => archiveSet.has(BARO_CATALOG[id].rotation));
  if (liveBaro && typeof liveBaro === "object" && typeof liveBaro.active === "boolean") {
    if (liveBaro.active === true && Number.isFinite(liveBaro.expiryMs) && liveBaro.expiryMs > safeNow) {
      return {
        weekIndex,
        rotation,
        isVisiting: true,
        remainingMs: liveBaro.expiryMs - safeNow,
        featured,
        archive,
        source: "live",
        location: liveBaro.location || null,
      };
    }
    if (liveBaro.active === false && Number.isFinite(liveBaro.activationMs) && liveBaro.activationMs > safeNow) {
      return {
        weekIndex,
        rotation,
        isVisiting: false,
        remainingMs: liveBaro.activationMs - safeNow,
        featured,
        archive,
        source: "live",
        location: liveBaro.location || null,
      };
    }
  }
  const isVisiting = weekOffset < RELIC_MARKET_LIMITS.baroVisitMs;
  const remainingMs = isVisiting
    ? RELIC_MARKET_LIMITS.baroVisitMs - weekOffset
    : RELIC_MARKET_LIMITS.weekMs - weekOffset;
  return { weekIndex, rotation, isVisiting, remainingMs, featured, archive, source: "utc", location: null };
}

export function buyBaroItem(e, itemId, nowMs, liveBaro = activeLiveBaro) {
  if (!e || typeof itemId !== "string" || !Object.hasOwn(BARO_CATALOG, itemId)) {
    return { ok: false, reason: "invalid" };
  }
  const m = ensureRelicMarket(e);
  if (m.baro.includes(itemId)) return { ok: false, reason: "owned" };
  const schedule = getBaroSchedule(effectiveNow(e, nowMs), liveBaro);
  const allowed = (schedule.isVisiting && schedule.featured.includes(itemId)) || schedule.archive.includes(itemId);
  if (!allowed) return { ok: false, reason: "unavailable" };
  const item = BARO_CATALOG[itemId];
  if (!(Number.isFinite(m.ducats) && m.ducats >= item.cost)) return { ok: false, reason: "noDucats" };
  const currentDucats = safeInt(m.ducats, 0, RELIC_MARKET_LIMITS.maxDucats);
  if (currentDucats < item.cost) return { ok: false, reason: "noDucats" };
  m.ducats = currentDucats - item.cost;
  m.baro.push(itemId);
  return { ok: true, itemId, cost: item.cost, ducatsLeft: m.ducats };
}

export function getWeeklyInvasion(nowMs) {
  const safeNow = safeNowMs(nowMs);
  const weekIndex = weekIndexOf(safeNow);
  const weekOffset = safeNow - weekIndex * RELIC_MARKET_LIMITS.weekMs;
  const idx = ((weekIndex % INVASION_MATCHUPS.length) + INVASION_MATCHUPS.length) % INVASION_MATCHUPS.length;
  return {
    weekIndex,
    sides: INVASION_MATCHUPS[idx],
    remainingMs: RELIC_MARKET_LIMITS.weekMs - weekOffset,
  };
}

function syncInvasionWeek(e, m, nowMs) {
  const { weekIndex, sides } = getWeeklyInvasion(effectiveNow(e, nowMs));
  if (!m.invasion || !Number.isInteger(m.invasion.week) || weekIndex > m.invasion.week) {
    m.invasion = { week: weekIndex, claimed: false, side: null, round: 0, hitsLeft: 0 };
  }
  return { weekIndex, sides, inv: m.invasion };
}

export function startWeeklyInvasion(e, side, nowMs) {
  if (!e) return { ok: false, reason: "invalid" };
  const m = ensureRelicMarket(e);
  const { weekIndex, sides, inv } = syncInvasionWeek(e, m, nowMs);
  if (weekIndex < inv.week) return { ok: false, reason: "invalid" };
  if (inv.claimed) return { ok: false, reason: "claimed" };
  if (!sides.includes(side)) return { ok: false, reason: "invalidSide" };
  if (inv.round > 0) return { ok: false, reason: "active" };
  inv.side = side;
  inv.round = 1;
  inv.hitsLeft = RELIC_MARKET_LIMITS.invasionHits[0];
  return { ok: true, invasion: { ...inv } };
}

export function abandonWeeklyInvasion(e, nowMs) {
  if (!e) return { ok: false, reason: "invalid" };
  const m = ensureRelicMarket(e);
  const { weekIndex, inv } = syncInvasionWeek(e, m, nowMs);
  if (weekIndex < inv.week) return { ok: false, reason: "invalid" };
  inv.side = null;
  inv.round = 0;
  inv.hitsLeft = 0;
  return { ok: true, invasion: { ...inv } };
}

export function strikeInvasionRound(e, nowMs, { critical = false, random = Math.random } = {}) {
  if (!e) return { ok: false, reason: "invalid" };
  const m = ensureRelicMarket(e);
  const { weekIndex, inv } = syncInvasionWeek(e, m, nowMs);
  if (weekIndex < inv.week) return { ok: false, reason: "invalid" };
  if (inv.claimed) return { ok: false, reason: "claimed" };
  if (inv.round <= 0 || !inv.side) return { ok: false, reason: "inactive" };
  const damage = critical ? 2 : 1;
  inv.hitsLeft = Math.max(0, inv.hitsLeft - damage);
  if (inv.hitsLeft > 0) {
    return { ok: true, completed: false, roundCleared: false, critical: Boolean(critical), invasion: { ...inv } };
  }
  if (inv.round < RELIC_MARKET_LIMITS.invasionRounds) {
    inv.round += 1;
    inv.hitsLeft = RELIC_MARKET_LIMITS.invasionHits[inv.round - 1];
    return { ok: true, completed: false, roundCleared: true, critical: Boolean(critical), invasion: { ...inv } };
  }
  inv.claimed = true;
  inv.side = null;
  inv.round = 0;
  inv.hitsLeft = 0;
  const tracesAdded = addVoidTraces(e, RELIC_MARKET_LIMITS.invasionTraces).added;
  const highTier = Object.keys(e.terrenos ?? {}).length >= 3 ? "axi" : "neo";
  const relicsAdded = [
    grantRelicDrop(e, { tier: "meso", random }),
    grantRelicDrop(e, { tier: highTier, random }),
  ];
  return {
    ok: true,
    completed: true,
    roundCleared: true,
    critical: Boolean(critical),
    tracesAdded,
    relicsAdded,
    grainMinutes: RELIC_MARKET_LIMITS.invasionGrainMinutes,
    invasion: { ...inv },
  };
}

export function relicMarketBonuses(e) {
  const out = emptyBonuses();
  const m = e?.relicMarket;
  if (!m || (!m.owned?.length && !m.baro?.length)) return out;
  for (const id of m.owned ?? []) {
    const item = RELIC_REWARDS[id];
    if (!item) continue;
    for (const key of BONUS_KEYS) {
      if (item.effects[key]) out[key] += item.effects[key];
    }
  }
  for (const id of m.baro ?? []) {
    const item = BARO_CATALOG[id];
    if (!item) continue;
    for (const key of BONUS_KEYS) {
      if (item.effects[key]) out[key] += item.effects[key];
    }
  }
  out.buildingProd += (m.owned?.length ?? 0) * RELIC_MARKET_LIMITS.collectionRelicProd;
  out.buildingProd += (m.baro?.length ?? 0) * RELIC_MARKET_LIMITS.collectionBaroProd;
  return out;
}

export function classifyScannedPrimeReward(items, gastada = null, getDucats = () => 0) {
  if (!Array.isArray(items)) return null;
  let best = null;
  for (const item of items) {
    if (!item || item.reliquia || item.arcano || typeof item.name !== "string" || item.name.trim().length === 0) continue;
    const ducats = Number(getDucats(item.name)) || 0;
    const rarity = ducats >= 100
      ? "rare"
      : ducats >= 45
        ? "uncommon"
        : ducats >= 15 || /\bPrime\b/i.test(item.name)
          ? "common"
          : null;
    if (!rarity) continue;
    if (!best || PRIME_RANK[rarity] > PRIME_RANK[best.rarity]) {
      best = { rarity, partName: item.name };
    }
  }
  if (!best) return null;
  const match = typeof gastada === "string" ? /^(lith|meso|neo|axi)\b/i.exec(gastada) : null;
  return { rarity: best.rarity, tier: match ? match[1].toLowerCase() : null, partName: best.partName };
}

export function scannerResonanceStatus(e, nowMs = Date.now()) {
  const safeNow = scanClockRef(e, nowMs);
  const log = sanitizeScanLog(e?.relicMarket?.scanLog, safeNow);
  const used = log.length;
  const remaining = Math.max(0, SCANNER_RESONANCE_LIMITS.maxPerHour - used);
  const nextSlotMs = remaining === 0 ? Math.max(0, log[0] + SCANNER_RESONANCE_LIMITS.windowMs - safeNow) : 0;
  const cooldownMs = used > 0 ? Math.max(0, log.at(-1) + SCANNER_RESONANCE_LIMITS.cooldownMs - safeNow) : 0;
  return {
    used,
    remaining,
    maxPerHour: SCANNER_RESONANCE_LIMITS.maxPerHour,
    freeRadiant: safeInt(e?.relicMarket?.freeRadiant, 0, SCANNER_RESONANCE_LIMITS.maxFreeRadiant),
    nextSlotMs,
    cooldownMs,
  };
}

export function applyScannerRelicReward(e, { rarity, tier = null, nowMs = Date.now(), random = Math.random } = {}) {
  if (!e || typeof rarity !== "string" || !Object.hasOwn(SCANNER_RESONANCE_LIMITS.rewards, rarity)) {
    return { ok: false, reason: "invalid" };
  }
  const safeNow = scanClockRef(e, nowMs);
  const m = ensureRelicMarket(e);
  m.scanLog = sanitizeScanLog(m.scanLog, safeNow);
  if (m.scanLog.length >= SCANNER_RESONANCE_LIMITS.maxPerHour) {
    return { ok: false, reason: "cap", remaining: 0 };
  }
  if (m.scanLog.length > 0 && safeNow - m.scanLog.at(-1) < SCANNER_RESONANCE_LIMITS.cooldownMs) {
    return { ok: false, reason: "cooldown", remaining: SCANNER_RESONANCE_LIMITS.maxPerHour - m.scanLog.length };
  }
  const cfg = SCANNER_RESONANCE_LIMITS.rewards[rarity];
  const tracesAdded = addVoidTraces(e, cfg.traces).added;
  const currentDucats = safeInt(m.ducats, 0, RELIC_MARKET_LIMITS.maxDucats);
  const nextDucats = Math.min(RELIC_MARKET_LIMITS.maxDucats, currentDucats + cfg.ducats);
  const ducatsAdded = nextDucats - currentDucats;
  m.ducats = nextDucats;
  const relicDrop = cfg.relic ? grantRelicDrop(e, { terrain: e.donde ?? "casa", tier, random }) : null;
  const currentFree = safeInt(m.freeRadiant, 0, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);
  const nextFree = Math.min(SCANNER_RESONANCE_LIMITS.maxFreeRadiant, currentFree + cfg.freeRadiant);
  const freeRadiantAdded = nextFree - currentFree;
  m.freeRadiant = nextFree;
  m.scanLog.push(safeNow);
  return {
    ok: true,
    rarity,
    tracesAdded,
    ducatsAdded,
    relicDrop,
    freeRadiantAdded,
    freeRadiant: m.freeRadiant,
    remaining: SCANNER_RESONANCE_LIMITS.maxPerHour - m.scanLog.length,
  };
}

export function upgradeScannerRelicReward(e, { fromRarity = "common", toRarity, tier = null, nowMs = Date.now(), random = Math.random } = {}) {
  if (!e || !Object.hasOwn(SCANNER_RESONANCE_LIMITS.rewards, fromRarity) || !Object.hasOwn(SCANNER_RESONANCE_LIMITS.rewards, toRarity)) {
    return { ok: false, reason: "invalid" };
  }
  if (PRIME_RANK[toRarity] <= PRIME_RANK[fromRarity]) {
    return { ok: false, reason: "notHigher" };
  }
  const safeNow = scanClockRef(e, nowMs);
  const m = ensureRelicMarket(e);
  m.scanLog = sanitizeScanLog(m.scanLog, safeNow);
  if (!m.scanLog.length || safeNow - m.scanLog.at(-1) > 180_000) {
    return { ok: false, reason: "expired" };
  }
  const fromCfg = SCANNER_RESONANCE_LIMITS.rewards[fromRarity];
  const toCfg = SCANNER_RESONANCE_LIMITS.rewards[toRarity];
  const tracesAdded = addVoidTraces(e, Math.max(0, toCfg.traces - fromCfg.traces)).added;
  const ducatDelta = Math.max(0, toCfg.ducats - fromCfg.ducats);
  const currentDucats = safeInt(m.ducats, 0, RELIC_MARKET_LIMITS.maxDucats);
  const nextDucats = Math.min(RELIC_MARKET_LIMITS.maxDucats, currentDucats + ducatDelta);
  const ducatsAdded = nextDucats - currentDucats;
  m.ducats = nextDucats;
  const relicDrop = !fromCfg.relic && toCfg.relic ? grantRelicDrop(e, { terrain: e.donde ?? "casa", tier, random }) : null;
  const freeDelta = Math.max(0, toCfg.freeRadiant - fromCfg.freeRadiant);
  const currentFree = safeInt(m.freeRadiant, 0, SCANNER_RESONANCE_LIMITS.maxFreeRadiant);
  const nextFree = Math.min(SCANNER_RESONANCE_LIMITS.maxFreeRadiant, currentFree + freeDelta);
  const freeRadiantAdded = nextFree - currentFree;
  m.freeRadiant = nextFree;
  return {
    ok: true,
    rarity: toRarity,
    tracesAdded,
    ducatsAdded,
    relicDrop,
    freeRadiantAdded,
    freeRadiant: m.freeRadiant,
    upgraded: true,
  };
}
