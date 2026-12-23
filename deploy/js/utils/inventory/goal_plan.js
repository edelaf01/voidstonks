import { state } from "../../state.js";
import { missionMinutes, bestFissure, tiersOpenedBy, normalizeTier } from "./relic_route.js";
import { getRelicCounts } from "./relic_counts.js";
import { getRequiredCount, catulastInfo } from "../ui_utils.js";
import { rarityFromChance, normalizeRarity } from "./relic_drop_odds.utils.js";

const ERA_ORDER = ["Lith", "Meso", "Neo", "Axi", "Requiem"];
const STATUS_RANK = { ready: 0, owned: 1, none: 2 };
const AVAIL_RANK = { active: 0, varzia: 1, catulast: 2, vaulted: 3 };

function bareRelic(name) {
  return String(name || "").replace(/\s+Relic$/i, "").trim();
}

function normalizeChance(raw) {
  const c = Number(raw);
  if (!Number.isFinite(c) || c <= 0) return 0;
  return c <= 1 ? c * 100 : c;
}

function indexFissures(fissures) {
  const byTier = new Map();
  for (const f of fissures || []) {
    for (const tier of tiersOpenedBy(f)) {
      if (!byTier.has(tier)) byTier.set(tier, []);
      byTier.get(tier).push(f);
    }
  }
  return byTier;
}

function sortedSources(rawSources) {
  if (!Array.isArray(rawSources) || rawSources.length === 0) return [];
  return rawSources
    .map((s) => ({ ...s, minutes: missionMinutes(s?.mission) }))
    .sort((a, b) => (a.minutes - b.minutes) || ((Number(b.chance) || 0) - (Number(a.chance) || 0)));
}

function relicAvailability(relic, sources, relicStatusDB, resurgence) {
  if (resurgence?.has(relic.toUpperCase())) return "varzia";
  const st = relicStatusDB?.[relic] || relicStatusDB?.[`${relic} Relic`];
  if (st === "aya") return "varzia";
  if (st !== "vaulted" && (sources.length > 0 || st === "active")) return "active";
  return catulastInfo(relic) ? "catulast" : "vaulted";
}

function relicStatus(owned, fissure) {
  if (owned > 0 && fissure) return "ready";
  if (owned > 0) return "owned";
  return "none";
}

function orderEras(eras) {
  return [...eras].sort((a, b) => {
    const ia = ERA_ORDER.indexOf(a);
    const ib = ERA_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
}

export function buildGoalPlan(setName, deps = {}) {
  const setsDatabase = deps.setsDatabase ?? state.setsDatabase ?? {};
  const primeInventory = deps.primeInventory ?? state.primeInventory ?? {};
  const itemsDatabase = deps.itemsDatabase ?? state.itemsDatabase ?? {};
  const relicCounts = deps.relicCounts ?? getRelicCounts();
  const relicSources = deps.relicSources ?? state.relicSourcesDatabase ?? {};
  const relicStatusDB = deps.relicStatusDB ?? state.relicStatusDB ?? {};
  const resurgence = deps.resurgence ?? state.activeResurgenceList;
  const fissures = deps.fissures ?? [];
  const reqFn = deps.getRequiredCount ?? getRequiredCount;

  const parts = setsDatabase[setName];
  if (!Array.isArray(parts) || parts.length === 0) return null;

  let ownedSets = Infinity;
  const partCounts = parts.map((part) => {
    const required = Math.max(1, Number(reqFn(setName, part)) || 1);
    const owned = Math.max(0, Number(primeInventory[part]) || 0);
    ownedSets = Math.min(ownedSets, Math.floor(owned / required));
    return { part, required, owned };
  });

  let ownedParts = 0;
  let totalParts = 0;
  const missingRaw = [];
  for (const { part, required, owned } of partCounts) {
    totalParts += required;
    ownedParts += Math.min(owned - required * ownedSets, required);
    const target = required * (ownedSets + 1);
    const needed = target - owned;
    if (needed > 0) missingRaw.push({ part, required, owned, needed });
  }

  const fissuresByTier = deps._fissuresByTier ?? indexFissures(fissures);
  const readyRelics = new Set();
  const goalEras = new Set();

  const missing = missingRaw.map(({ part, required, owned, needed }) => {
    const byName = new Map();
    for (const src of itemsDatabase[part] || []) {
      const relic = bareRelic(src?.relic);
      if (!relic) continue;
      const chance = normalizeChance(src?.chance);
      const prev = byName.get(relic);
      if (prev && prev.chance >= chance) continue;
      const era = normalizeTier(src?.tier || relic.split(" ")[0]);
      if (era) goalEras.add(era);
      const rarity = rarityFromChance(src?.chance) ?? normalizeRarity(src?.rarity) ?? "common";
      const ownedRelics = Math.max(0, Number(relicCounts[relic] ?? relicCounts[`${relic} Relic`] ?? 0) || 0);
      const sources = sortedSources(relicSources[relic] || relicSources[`${relic} Relic`] || []);
      const availability = relicAvailability(relic, sources, relicStatusDB, resurgence);
      const fissure = bestFissure(fissuresByTier.get(era) || []);
      const status = relicStatus(ownedRelics, fissure);
      byName.set(relic, {
        relic,
        era,
        rarity,
        chance,
        owned: ownedRelics,
        status,
        availability,
        vaulted: availability !== "active" && availability !== "catulast",
        sources,
        fissure,
      });
    }

    const relics = [...byName.values()].sort((a, b) =>
      (STATUS_RANK[a.status] - STATUS_RANK[b.status])
      || (AVAIL_RANK[a.availability] - AVAIL_RANK[b.availability])
      || (b.owned - a.owned)
      || (b.chance - a.chance)
      || a.relic.localeCompare(b.relic));

    for (const r of relics) {
      if (r.status === "ready") readyRelics.add(r.relic);
    }

    const partStatus = relics.some((r) => r.status === "ready")
      ? "ready"
      : relics.some((r) => r.status === "owned") ? "owned" : "none";

    return { part, required, owned, needed, status: partStatus, relics };
  }).sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);

  const fissuresByEra = {};
  for (const era of orderEras(goalEras)) {
    fissuresByEra[era] = (fissuresByTier.get(era) || []).length;
  }

  const status = readyRelics.size > 0
    ? "ready"
    : missing.some((m) => m.status === "owned") ? "owned" : "none";

  return {
    setName,
    complete: false,
    ownedSets,
    ownedParts,
    totalParts,
    status,
    readyRelicCount: readyRelics.size,
    fissuresByEra,
    missing,
  };
}

export function buildGoalsPlans(goals = [], deps = {}) {
  const _fissuresByTier = indexFissures(deps.fissures ?? []);
  const relicCounts = deps.relicCounts ?? getRelicCounts();
  const shared = { ...deps, _fissuresByTier, relicCounts };
  const out = [];
  for (const g of goals) {
    const setName = typeof g === "string" ? g : g?.set;
    if (!setName) continue;
    const plan = buildGoalPlan(setName, shared);
    if (plan) out.push(plan);
  }
  return out;
}
