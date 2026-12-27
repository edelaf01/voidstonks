export const DECREE_LIMITS = Object.freeze({
  maxPerRun: 6,
  choices: 3,
  rerollsPerRun: 2,
  maxCostDiscount: 0.25,
});

export const DECREE_MILESTONES = Object.freeze([
  Object.freeze({ id: "plots_8", kind: "plots", target: 8 }),
  Object.freeze({ id: "bld_25", kind: "buildings", target: 25 }),
  Object.freeze({ id: "orders_3", kind: "orders", target: 3 }),
  Object.freeze({ id: "plots_12", kind: "plots", target: 12 }),
  Object.freeze({ id: "bld_100", kind: "buildings", target: 100 }),
  Object.freeze({ id: "plots_16", kind: "plots", target: 16 }),
  Object.freeze({ id: "bld_250", kind: "buildings", target: 250 }),
]);

export const DECREE_CATALOG = Object.freeze({
  void_calm: Object.freeze({ id: "void_calm", kind: "idle", effects: Object.freeze({ offlineBonus: 0.25 }) }),
  steady_light: Object.freeze({ id: "steady_light", kind: "idle", effects: Object.freeze({ lightBonus: 0.25 }) }),
  harvester_drift: Object.freeze({ id: "harvester_drift", kind: "idle", effects: Object.freeze({ extractorBonus: 0.30 }) }),
  frugal_builder: Object.freeze({ id: "frugal_builder", kind: "idle", effects: Object.freeze({ buildingCost: -0.08 }) }),
  sister_plots: Object.freeze({ id: "sister_plots", kind: "board", effects: Object.freeze({ passiveBonus: 0.25 }) }),
  polarized_soil: Object.freeze({ id: "polarized_soil", kind: "board", effects: Object.freeze({ polarityBonus: 0.30 }) }),
  fertile_rows: Object.freeze({ id: "fertile_rows", kind: "board", effects: Object.freeze({ fieldBonus: 0.20 }) }),
  quiet_granary: Object.freeze({ id: "quiet_granary", kind: "board", effects: Object.freeze({ buildingProd: 0.22 }) }),
  order_surge: Object.freeze({ id: "order_surge", kind: "active", effects: Object.freeze({ orderBonus: 0.35 }) }),
  fissure_echo: Object.freeze({ id: "fissure_echo", kind: "active", effects: Object.freeze({ fissureBonus: 0.30 }) }),
  fissure_linger: Object.freeze({ id: "fissure_linger", kind: "active", effects: Object.freeze({ fissureDuration: 0.25 }) }),
  void_flow: Object.freeze({ id: "void_flow", kind: "active", effects: Object.freeze({ voidRecharge: 0.30 }) }),
});

export const DECREE_ORDER = Object.freeze(Object.keys(DECREE_CATALOG));

const MILESTONE_IDS = new Set(DECREE_MILESTONES.map((m) => m.id));

const emptyBonuses = () => ({
  offlineBonus: 0,
  lightBonus: 0,
  extractorBonus: 0,
  buildingCost: 0,
  passiveBonus: 0,
  polarityBonus: 0,
  fieldBonus: 0,
  buildingProd: 0,
  orderBonus: 0,
  fissureBonus: 0,
  fissureDuration: 0,
  voidRecharge: 0,
});

const isValidDecree = (id) => typeof id === "string" && Object.hasOwn(DECREE_CATALOG, id);

const uniqueValid = (list, check, max = Infinity) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (out.length >= max) break;
    if (!check(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
};

const randomIndex = (length, random) => Math.min(length - 1, Math.max(0, Math.floor(random() * length)));

function runProgress(e) {
  const plots = Math.max(
    Array.isArray(e?.parcelas) ? e.parcelas.length : 0,
    ...Object.values(e?.terrenos ?? {}).filter((n) => Number.isFinite(n)),
  );
  let buildings = 0;
  for (const n of Object.values(e?.edificios ?? {})) {
    if (Number.isFinite(n) && n > 0) buildings += Math.floor(n);
  }
  const orders = Number.isFinite(e?.pedidos) && e.pedidos > 0 ? Math.floor(e.pedidos) : 0;
  return { plots, buildings, orders };
}

export function createDecreeState() {
  return {
    picked: [],
    pending: 0,
    offer: [],
    rerolls: DECREE_LIMITS.rerollsPerRun,
    hits: [],
  };
}

export function sanitizeDecreeState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createDecreeState();
  const picked = uniqueValid(raw.picked, isValidDecree, DECREE_LIMITS.maxPerRun);
  const pickedSet = new Set(picked);
  const maxPending = DECREE_LIMITS.maxPerRun - picked.length;
  const pending = Number.isInteger(raw.pending) ? Math.min(maxPending, Math.max(0, raw.pending)) : 0;
  const candidateOffer = pending > 0
    ? uniqueValid(raw.offer, (id) => isValidDecree(id) && !pickedSet.has(id), DECREE_LIMITS.choices)
    : [];
  const offer = candidateOffer.length === DECREE_LIMITS.choices ? candidateOffer : [];
  const rerolls = Number.isInteger(raw.rerolls)
    ? Math.min(DECREE_LIMITS.rerollsPerRun, Math.max(0, raw.rerolls))
    : DECREE_LIMITS.rerollsPerRun;
  const hits = uniqueValid(raw.hits, (id) => typeof id === "string" && MILESTONE_IDS.has(id));
  return { picked, pending, offer, rerolls, hits };
}

export function resetDecreesOnForma() {
  return createDecreeState();
}

export function syncDecreeMilestones(e) {
  if (!e || typeof e !== "object") return 0;
  if (!e.decrees || typeof e.decrees !== "object") e.decrees = createDecreeState();
  const d = e.decrees;
  const progress = runProgress(e);
  let earned = 0;
  for (const m of DECREE_MILESTONES) {
    if (d.hits.includes(m.id) || progress[m.kind] < m.target) continue;
    d.hits.push(m.id);
    if (d.picked.length + d.pending < DECREE_LIMITS.maxPerRun) {
      d.pending++;
      earned++;
    }
  }
  return earned;
}

export function nextDecreeMilestone(e) {
  const d = e?.decrees;
  const pickedCount = d?.picked?.length ?? 0;
  const pendingCount = d?.pending ?? 0;
  if (pickedCount + pendingCount >= DECREE_LIMITS.maxPerRun) return null;
  const hits = new Set(d?.hits ?? []);
  return DECREE_MILESTONES.find((m) => !hits.has(m.id)) ?? null;
}

const hasIdle = (ids) => ids.some((id) => DECREE_CATALOG[id]?.kind === "idle");
const hasNonIdle = (ids) => ids.some((id) => DECREE_CATALOG[id] && DECREE_CATALOG[id].kind !== "idle");

export function rollDecreeOffer(e, random = Math.random) {
  if (!e || typeof e !== "object") return [];
  if (!e.decrees || typeof e.decrees !== "object") e.decrees = createDecreeState();
  const pickedSet = new Set(e.decrees.picked);
  const pool = DECREE_ORDER.filter((id) => !pickedSet.has(id));
  const count = Math.min(DECREE_LIMITS.choices, pool.length);
  if (!count) {
    e.decrees.offer = [];
    return [];
  }
  const idlePool = pool.filter((id) => DECREE_CATALOG[id].kind === "idle");
  const otherPool = pool.filter((id) => DECREE_CATALOG[id].kind !== "idle");
  const chosen = [];
  if (idlePool.length && chosen.length < count) {
    chosen.push(idlePool[randomIndex(idlePool.length, random)]);
  }
  if (otherPool.length && chosen.length < count) {
    chosen.push(otherPool[randomIndex(otherPool.length, random)]);
  }
  const remaining = pool.filter((id) => !chosen.includes(id));
  while (chosen.length < count && remaining.length) {
    const idx = randomIndex(remaining.length, random);
    chosen.push(remaining.splice(idx, 1)[0]);
  }
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random);
    [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
  }
  e.decrees.offer = chosen;
  return chosen;
}

export function ensureDecreeOffer(e, random = Math.random) {
  if (!e?.decrees) return [];
  if (e.decrees.pending > 0 && e.decrees.offer.length === 0) {
    return rollDecreeOffer(e, random);
  }
  return e.decrees.offer;
}

export function pickDecree(e, id, random = Math.random) {
  const d = e?.decrees;
  if (!d || d.pending <= 0 || d.picked.length >= DECREE_LIMITS.maxPerRun) return false;
  if (!isValidDecree(id) || d.picked.includes(id) || !d.offer.includes(id)) return false;
  d.picked.push(id);
  d.pending--;
  d.offer = [];
  if (d.pending > 0) rollDecreeOffer(e, random);
  return true;
}

export function rerollDecreeOffer(e, random = Math.random) {
  const d = e?.decrees;
  if (!d || d.pending <= 0 || d.rerolls <= 0 || !d.offer.length) return null;
  const prevKey = [...d.offer].sort().join(",");
  const pickedSet = new Set(d.picked);
  const pool = DECREE_ORDER.filter((id) => !pickedSet.has(id));
  const needIdle = hasIdle(pool);
  const needOther = hasNonIdle(pool);
  d.rerolls--;
  let offer = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    offer = rollDecreeOffer(e, random);
    if (!prevKey || [...offer].sort().join(",") !== prevKey) return offer;
  }
  if (prevKey && pool.length > offer.length) {
    for (const alt of pool) {
      if (offer.includes(alt)) continue;
      for (let i = 0; i < offer.length; i++) {
        const candidate = offer.with(i, alt);
        if ((!needIdle || hasIdle(candidate)) && (!needOther || hasNonIdle(candidate))) {
          d.offer = candidate;
          return candidate;
        }
      }
    }
  }
  return offer;
}

export function decreeBonuses(e) {
  const out = emptyBonuses();
  const picked = e?.decrees?.picked;
  if (!Array.isArray(picked) || !picked.length) return out;
  for (const id of picked) {
    const entry = Object.hasOwn(DECREE_CATALOG, id) ? DECREE_CATALOG[id] : null;
    if (!entry) continue;
    for (const [k, v] of Object.entries(entry.effects)) {
      out[k] += v;
    }
  }
  if (out.buildingCost < -DECREE_LIMITS.maxCostDiscount) {
    out.buildingCost = -DECREE_LIMITS.maxCostDiscount;
  }
  return out;
}
