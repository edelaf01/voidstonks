import { setOrbitalWorldState } from "../utils/arrozal/climate.js";
import { setLiveBaroState } from "../utils/arrozal/relic_market.js";

const WORLDSTATE_URL = "https://api.warframestat.us/pc";
const CACHE_TTL_MS = 600_000;
const RETRY_BACKOFF_MS = 60_000;
const TIMEOUT_MS = 5_000;
const DUVIRI_PHASES = new Set(["joy", "anger", "envy", "sorrow", "fear"]);
const TRACKED_TERRAINS = ["casa", "orbe", "deimos", "lua"];

let cached = null;
let fetchedAtMs = -Infinity;
let retryAfterMs = -Infinity;
let inFlight = null;

function parseExpiryMs(value, nowMs) {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed > nowMs ? parsed : null;
}

function parseOrbitalWorldState(data, nowMs) {
  if (!data || typeof data !== "object") return null;
  const out = {};
  if (data.cetusCycle && typeof data.cetusCycle.isDay === "boolean") {
    const expiryMs = parseExpiryMs(data.cetusCycle.expiry, nowMs);
    if (expiryMs !== null) out.casa = { phase: data.cetusCycle.isDay ? "day" : "night", expiryMs };
  }
  if (data.vallisCycle && typeof data.vallisCycle.isWarm === "boolean") {
    const expiryMs = parseExpiryMs(data.vallisCycle.expiry, nowMs);
    if (expiryMs !== null) out.orbe = { phase: data.vallisCycle.isWarm ? "warm" : "cold", expiryMs };
  }
  if (data.cambionCycle && (data.cambionCycle.active === "fass" || data.cambionCycle.active === "vome")) {
    const expiryMs = parseExpiryMs(data.cambionCycle.expiry, nowMs);
    if (expiryMs !== null) out.deimos = { phase: data.cambionCycle.active, expiryMs };
  }
  if (data.duviriCycle && DUVIRI_PHASES.has(data.duviriCycle.state)) {
    const expiryMs = parseExpiryMs(data.duviriCycle.expiry, nowMs);
    if (expiryMs !== null) out.lua = { phase: data.duviriCycle.state, expiryMs };
  }
  const vt = data.voidTrader;
  if (vt && typeof vt === "object" && typeof vt.active === "boolean") {
    const activationMs = parseExpiryMs(vt.activation, nowMs);
    const expiryMs = parseExpiryMs(vt.expiry, nowMs);
    if ((vt.active && expiryMs !== null) || (!vt.active && activationMs !== null)) {
      out.baro = {
        active: vt.active,
        activationMs,
        expiryMs,
        location: typeof vt.location === "string" && vt.location.trim() ? vt.location.trim() : null,
      };
    }
  }
  return Object.keys(out).length ? out : null;
}

function hasExpiredEntry(state, nowMs) {
  if (!state) return false;
  if (TRACKED_TERRAINS.some((id) => state[id] && state[id].expiryMs <= nowMs)) return true;
  if (state.baro) {
    return state.baro.active
      ? state.baro.expiryMs !== null && state.baro.expiryMs <= nowMs
      : state.baro.activationMs !== null && state.baro.activationMs <= nowMs;
  }
  return false;
}

export function getCachedOrbitalWorldState() {
  return cached;
}

export function resetOrbitalWorldStateCache() {
  cached = null;
  fetchedAtMs = -Infinity;
  retryAfterMs = -Infinity;
  inFlight = null;
  setOrbitalWorldState(null);
  setLiveBaroState(null);
}

export function fetchOrbitalWorldState({ fetchImpl = globalThis.fetch, nowMs = Date.now() } = {}) {
  if (cached && nowMs - fetchedAtMs < CACHE_TTL_MS && !hasExpiredEntry(cached, nowMs)) return Promise.resolve(cached);
  if (nowMs < retryAfterMs) return Promise.resolve(cached);
  if (inFlight) return inFlight;
  if (typeof fetchImpl !== "function") return Promise.resolve(cached);

  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;

  inFlight = (async () => {
    try {
      const response = await fetchImpl(WORLDSTATE_URL, controller ? { signal: controller.signal } : undefined);
      if (!response?.ok) {
        retryAfterMs = nowMs + RETRY_BACKOFF_MS;
        return cached;
      }
      const data = await response.json();
      const parsed = parseOrbitalWorldState(data, nowMs);
      if (!parsed) {
        retryAfterMs = nowMs + RETRY_BACKOFF_MS;
        return cached;
      }
      cached = parsed;
      setOrbitalWorldState(cached);
      setLiveBaroState(cached?.baro ?? null);
      fetchedAtMs = nowMs;
      retryAfterMs = -Infinity;
      return cached;
    } catch (error) {
      console.warn("[arrozal] orbital climate fetch failed", error);
      retryAfterMs = nowMs + RETRY_BACKOFF_MS;
      return cached;
    } finally {
      if (timer !== null) clearTimeout(timer);
      inFlight = null;
    }
  })();

  return inFlight;
}
