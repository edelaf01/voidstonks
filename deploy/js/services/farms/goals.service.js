import { state } from "../../state.js";
import { exposeGlobals } from "../../utils/global_registry.js";

const GOALS_KEY = "vs_goals_v1";
export const GOALS_CHANGED_EVENT = "vs:goals-changed";

function hasLoadedSets(setsDatabase) {
  return Boolean(setsDatabase && typeof setsDatabase === "object" && Object.keys(setsDatabase).length > 0);
}

function readRawGoals() {
  try {
    const raw = localStorage.getItem(GOALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of parsed) {
      const set = typeof entry?.set === "string" ? entry.set.trim() : "";
      if (!set || seen.has(set)) continue;
      seen.add(set);
      out.push({ set, added: Number(entry.added) || 0 });
    }
    return out;
  } catch {
    return [];
  }
}

function writeRawGoals(list) {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(list));
  } catch {}
}

function emitGoalsChanged() {
  const target = typeof globalThis.window?.dispatchEvent === "function"
    ? globalThis.window
    : globalThis;
  if (typeof target?.dispatchEvent !== "function") return;
  const ev = typeof CustomEvent === "function"
    ? new CustomEvent(GOALS_CHANGED_EVENT)
    : { type: GOALS_CHANGED_EVENT };
  target.dispatchEvent(ev);
}

function resolveSetName(setName, setsDatabase) {
  const clean = typeof setName === "string" ? setName.trim() : "";
  if (!clean) return "";
  if (!hasLoadedSets(setsDatabase)) return clean;
  if (Object.hasOwn(setsDatabase, clean)) return clean;
  const lower = clean.toLowerCase();
  for (const key of Object.keys(setsDatabase)) {
    if (key.toLowerCase() === lower) return key;
  }
  return "";
}

export function getGoals(setsDatabase = state.setsDatabase) {
  const list = readRawGoals();
  if (!hasLoadedSets(setsDatabase)) return list;
  return list.filter((g) => Object.hasOwn(setsDatabase, g.set));
}

export function hasGoal(setName, setsDatabase = state.setsDatabase) {
  const resolved = resolveSetName(setName, setsDatabase);
  if (!resolved) return false;
  return getGoals(setsDatabase).some((g) => g.set === resolved);
}

export function addGoal(setName, setsDatabase = state.setsDatabase) {
  const resolved = resolveSetName(setName, setsDatabase);
  if (!resolved) return false;
  const list = readRawGoals();
  if (list.some((g) => g.set === resolved)) return false;
  list.push({ set: resolved, added: Date.now() });
  writeRawGoals(list);
  emitGoalsChanged();
  return true;
}

export function removeGoal(setName) {
  const clean = typeof setName === "string" ? setName.trim() : "";
  if (!clean) return false;
  const list = readRawGoals();
  const next = list.filter((g) => g.set !== clean);
  if (next.length === list.length) return false;
  writeRawGoals(next);
  emitGoalsChanged();
  return true;
}

exposeGlobals({ addGoal, removeGoal, hasGoal }, "services/farms/goals.service.js");
