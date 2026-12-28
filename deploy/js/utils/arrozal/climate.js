import { HORA_ARROZAL, MINUTO_ARROZAL, ORDEN_CULTIVOS, ORDEN_TERRENOS, TERRENO_INICIO } from "./reglas.js";

const DAY_MS = 24 * HORA_ARROZAL;
const ECHO_FUTURE_SKEW_MS = 60_000;
let activeWorldState = null;

export function setOrbitalWorldState(worldState) {
  activeWorldState = worldState && typeof worldState === "object" ? worldState : null;
}

export function getOrbitalWorldState() {
  return activeWorldState;
}

export const CLIMATE_LIMITS = Object.freeze({
  echoEnergy: 15,
  echoMaxPerHour: 3,
  echoWindowMs: HORA_ARROZAL,
  webEchoCooldownMs: 20 * MINUTO_ARROZAL,
  fissureOfDayBonus: 0.75,
  dominantFactionMinShare: 0.5,
});

const BONUS_KEYS = Object.freeze([
  "buildingProd",
  "orderBonus",
  "voidRecharge",
  "fissureBonus",
  "fissureDuration",
  "passiveBonus",
  "offlineBonus",
  "extractorBonus",
  "visitaMult",
  "lightBonus",
  "fieldBonus",
]);

function freezeCycle(phases) {
  const frozen = Object.freeze(
    phases.map((p) => Object.freeze({ ...p, effects: Object.freeze({ ...p.effects }) })),
  );
  const totalMs = frozen.reduce((sum, p) => sum + p.durationMs, 0);
  return Object.freeze({ totalMs, phases: frozen });
}

export const CLIMATE_CYCLES = Object.freeze({
  casa: freezeCycle([
    { id: "day", durationMs: 100 * MINUTO_ARROZAL, icon: "sun", effects: { buildingProd: 0.15, orderBonus: 0.15 } },
    { id: "night", durationMs: 50 * MINUTO_ARROZAL, icon: "moon", effects: { voidRecharge: 0.2, fissureBonus: 0.2 } },
  ]),
  orbe: freezeCycle([
    { id: "cold", durationMs: 1_200_000, icon: "snow", effects: { passiveBonus: 0.2, offlineBonus: 0.15 } },
    { id: "warm", durationMs: 400_000, icon: "flame", effects: { extractorBonus: 0.25, visitaMult: 0.2 } },
  ]),
  deimos: freezeCycle([
    { id: "fass", durationMs: 100 * MINUTO_ARROZAL, icon: "fass", effects: { fissureBonus: 0.25, visitaMult: 0.15 } },
    { id: "vome", durationMs: 50 * MINUTO_ARROZAL, icon: "vome", effects: { voidRecharge: 0.25, lightBonus: 0.15 } },
  ]),
  hollvania: freezeCycle([
    { id: "winter", durationMs: 7 * DAY_MS, icon: "snow", effects: { offlineBonus: 0.2, lightBonus: 0.15 } },
    { id: "spring", durationMs: 7 * DAY_MS, icon: "leaf", effects: { fieldBonus: 0.2, passiveBonus: 0.15 } },
    { id: "summer", durationMs: 7 * DAY_MS, icon: "sun", effects: { buildingProd: 0.2, orderBonus: 0.15 } },
    { id: "autumn", durationMs: 7 * DAY_MS, icon: "amber", effects: { extractorBonus: 0.2, fissureDuration: 0.15 } },
  ]),
  lua: freezeCycle([
    { id: "joy", durationMs: 2 * HORA_ARROZAL, icon: "sun", effects: { orderBonus: 0.25, lightBonus: 0.15 } },
    { id: "anger", durationMs: 2 * HORA_ARROZAL, icon: "flame", effects: { fissureBonus: 0.25, visitaMult: 0.15 } },
    { id: "envy", durationMs: 2 * HORA_ARROZAL, icon: "leaf", effects: { fieldBonus: 0.2, extractorBonus: 0.15 } },
    { id: "sorrow", durationMs: 2 * HORA_ARROZAL, icon: "moon", effects: { voidRecharge: 0.2, offlineBonus: 0.15 } },
    { id: "fear", durationMs: 2 * HORA_ARROZAL, icon: "amber", effects: { fissureDuration: 0.2, passiveBonus: 0.2 } },
  ]),
});

export const MAX_CLIMATE_FISSURE_DURATION = Math.max(
  0,
  ...Object.values(CLIMATE_CYCLES).flatMap((cycle) => cycle.phases.map((p) => p.effects.fissureDuration ?? 0)),
);

const safeTimestamp = (nowMs) => (Number.isFinite(nowMs) ? nowMs : 0);
const resolveTerrain = (terrain) => (ORDEN_TERRENOS.includes(terrain) && Object.hasOwn(CLIMATE_CYCLES, terrain) ? terrain : TERRENO_INICIO);

const emptyClimateBonuses = () => ({
  buildingProd: 0,
  orderBonus: 0,
  voidRecharge: 0,
  fissureBonus: 0,
  fissureDuration: 0,
  passiveBonus: 0,
  offlineBonus: 0,
  extractorBonus: 0,
  visitaMult: 0,
  lightBonus: 0,
  fieldBonus: 0,
  dailyFaction: null,
  dailyFactionBonus: 0,
});

function filterEchoes(rawEchoes, nowMs) {
  if (!Array.isArray(rawEchoes)) return [];
  let list = rawEchoes.filter((ts) => Number.isFinite(ts) && ts >= 0).sort((a, b) => a - b);
  if (nowMs !== null && Number.isFinite(nowMs)) {
    list = list.filter((ts) => ts <= nowMs + ECHO_FUTURE_SKEW_MS && nowMs - ts < CLIMATE_LIMITS.echoWindowMs);
  }
  return list.slice(-CLIMATE_LIMITS.echoMaxPerHour);
}

export function getTerrainClimate(terrain, nowMs, worldState = activeWorldState) {
  const id = resolveTerrain(terrain);
  const safeNow = safeTimestamp(nowMs);
  const cycle = CLIMATE_CYCLES[id];
  const live = worldState?.[id];
  if (live && typeof live === "object" && Number.isFinite(live.expiryMs) && live.expiryMs > safeNow) {
    const livePhase = cycle.phases.find((p) => p.id === live.phase);
    if (livePhase) {
      return {
        terrain: id,
        phase: livePhase.id,
        icon: livePhase.icon,
        effects: livePhase.effects,
        remainingMs: live.expiryMs - safeNow,
        source: "live",
      };
    }
  }
  let pos = ((safeNow % cycle.totalMs) + cycle.totalMs) % cycle.totalMs;
  for (const phase of cycle.phases) {
    if (pos < phase.durationMs) {
      return {
        terrain: id,
        phase: phase.id,
        icon: phase.icon,
        effects: phase.effects,
        remainingMs: phase.durationMs - pos,
        source: "utc",
      };
    }
    pos -= phase.durationMs;
  }
  const fallback = cycle.phases[0];
  return {
    terrain: id,
    phase: fallback.id,
    icon: fallback.icon,
    effects: fallback.effects,
    remainingMs: fallback.durationMs,
    source: "utc",
  };
}

export function getDailyFissure(nowMs, worldState = activeWorldState) {
  const safeNow = safeTimestamp(nowMs);
  const dayIndex = Math.floor(safeNow / DAY_MS);
  const count = ORDEN_CULTIVOS.length;
  const liveFaction = worldState?.dailyFaction;
  const faction =
    typeof liveFaction === "string" && ORDEN_CULTIVOS.includes(liveFaction)
      ? liveFaction
      : ORDEN_CULTIVOS[(((dayIndex * 5 + 3) % count) + count) % count];
  return {
    faction,
    dayIndex,
    remainingMs: (dayIndex + 1) * DAY_MS - safeNow,
    bonus: CLIMATE_LIMITS.fissureOfDayBonus,
  };
}

export function createClimateState() {
  return { attuned: false, echoes: [] };
}

export function sanitizeClimateState(raw, nowMs = null) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return createClimateState();
  return {
    attuned: raw.attuned === true,
    echoes: filterEchoes(raw.echoes, nowMs),
  };
}

export function toggleClimateAttunement(e, enabled) {
  if (!e || typeof e !== "object") return false;
  e.climate = sanitizeClimateState(e.climate, null);
  e.climate.attuned = Boolean(enabled);
  return e.climate.attuned;
}

export function climateBonuses(e, nowMs = e?.t ?? 0, worldState = activeWorldState) {
  if (!e?.climate?.attuned) return emptyClimateBonuses();
  const out = emptyClimateBonuses();
  const current = getTerrainClimate(e.donde ?? TERRENO_INICIO, nowMs, worldState);
  for (const key of BONUS_KEYS) {
    if (current.effects[key]) out[key] = current.effects[key];
  }
  const daily = getDailyFissure(nowMs, worldState);
  out.dailyFaction = daily.faction;
  out.dailyFactionBonus = daily.bonus;
  return out;
}

export function climateFactionMultiplier(e, faction, nowMs = e?.t ?? 0, worldState = activeWorldState) {
  if (!e?.climate?.attuned) return 1;
  return getDailyFissure(nowMs, worldState).faction === faction ? 1 + CLIMATE_LIMITS.fissureOfDayBonus : 1;
}

export function missionEchoStatus(e, nowMs) {
  const safeNow = safeTimestamp(nowMs);
  const echoes = filterEchoes(e?.climate?.echoes, safeNow);
  const used = echoes.length;
  const remaining = Math.max(0, CLIMATE_LIMITS.echoMaxPerHour - used);
  const nextSlotMs = remaining === 0 ? Math.max(0, echoes[0] + CLIMATE_LIMITS.echoWindowMs - safeNow) : 0;
  const webCooldownMs = used > 0 ? Math.max(0, echoes.at(-1) + CLIMATE_LIMITS.webEchoCooldownMs - safeNow) : 0;
  return {
    used,
    remaining,
    nextSlotMs,
    webCooldownMs,
    webReady: remaining > 0 && webCooldownMs === 0,
  };
}

export function consumeEchoCharge(e, nowMs, { source = "web" } = {}) {
  const safeNow = safeTimestamp(nowMs);
  e.climate = sanitizeClimateState(e.climate, safeNow);
  const { echoes } = e.climate;
  if (echoes.length >= CLIMATE_LIMITS.echoMaxPerHour) {
    return { ok: false, reason: "cap", remaining: 0 };
  }
  if (source === "web" && echoes.length > 0 && safeNow - echoes.at(-1) < CLIMATE_LIMITS.webEchoCooldownMs) {
    return { ok: false, reason: "cooldown", remaining: CLIMATE_LIMITS.echoMaxPerHour - echoes.length };
  }
  echoes.push(safeNow);
  return { ok: true, remaining: CLIMATE_LIMITS.echoMaxPerHour - echoes.length, source };
}

export function dominantBoardFaction(e) {
  if (!Array.isArray(e?.parcelas)) return null;
  const counts = Object.create(null);
  let total = 0;
  for (const plot of e.parcelas) {
    if (!plot?.viva || !ORDEN_CULTIVOS.includes(plot.c)) continue;
    counts[plot.c] = (counts[plot.c] ?? 0) + 1;
    total++;
  }
  if (total < 2) return null;
  let bestFaction = null;
  let bestCount = 0;
  for (const faction of ORDEN_CULTIVOS) {
    const count = counts[faction] ?? 0;
    if (count > bestCount) {
      bestCount = count;
      bestFaction = faction;
    }
  }
  if (!bestFaction || bestCount / total < CLIMATE_LIMITS.dominantFactionMinShare) return null;
  return { faction: bestFaction, count: bestCount, total };
}
