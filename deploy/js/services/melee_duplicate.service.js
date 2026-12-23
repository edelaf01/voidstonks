import { state } from "../state.js";
import { leeMeleeDuplicateGuardado, guardaMeleeDuplicateGuardado } from "../repositories/storage.repository.js";
import { cargaJson } from "../repositories/json.repository.js";
import { normalizaConfigMD } from "../utils/melee_duplicate.js";
import { getSlug } from "../utils/slugs.utils.js";
import { cargaCombatStats } from "./rivens/rivens.service.js";

const red2 = (n) => Math.round(n * 100) / 100;

async function cargaExaltadas() {
  const json = await cargaJson("assets/json/exalted_melee.json").catch(() => null);
  return Array.isArray(json) ? json : [];
}

async function cargaOverrides() {
  const json = await cargaJson("assets/json/combat_stats_overrides.json").catch(() => null);
  if (!json || typeof json !== "object" || Array.isArray(json) || !Object.keys(json).length) return null;
  return new Set(Object.keys(json).filter((k) => k !== "_comment"));
}

export async function cargaDetallesArmas() {
  if (state.weaponDetailsDB) return;
  const detalles = await cargaJson("assets/json/cleaned_weapons.json").catch(() => null);
  if (detalles) state.weaponDetailsDB = detalles;
}

export function leeConfigMeleeDuplicate() {
  return normalizaConfigMD(leeMeleeDuplicateGuardado());
}

export function guardaConfigMeleeDuplicate(config) {
  guardaMeleeDuplicateGuardado(normalizaConfigMD(config));
}

export async function cargaArmasMeleeDuplicate() {
  let overrides = null;
  let exalted = [];
  try {
    [, overrides, exalted] = await Promise.all([cargaCombatStats(), cargaOverrides(), cargaExaltadas()]);
  } catch {
    return { armas: [], error: true };
  }
  const db = state.combatStatsDB;
  if (!db || typeof db !== "object") return { armas: [], error: true };
  const armas = [];
  const byName = new Map();
  for (const [name, s] of Object.entries(db)) {
    if (s && s.type === "Melee" && Number.isFinite(s.critChance) && s.critChance > 0) {
      const entry = { name, cc: red2(s.critChance) };
      armas.push(entry);
      byName.set(name, entry);
    }
  }
  const hasCatalog = overrides
    ? armas.some((w) => !overrides.has(w.name))
    : armas.length >= 10;
  if (!hasCatalog) return { armas: [], error: true };
  for (const item of exalted) {
    if (!item || typeof item.name !== "string" || !item.name) continue;
    const warframe = typeof item.warframe === "string" ? item.warframe.trim() : "";
    const slug = getSlug(warframe);
    const img = slug ? `assets/relic_contents/${slug}.webp` : "";
    const existing = byName.get(item.name);
    if (existing) {
      existing.exalted = true;
      existing.noHeavy = item.noHeavy === true;
      if (warframe) existing.warframe = warframe;
      if (img) existing.img = img;
      continue;
    }
    if (!Number.isFinite(item.cc) || item.cc <= 0) continue;
    const entry = {
      name: item.name,
      cc: red2(item.cc),
      exalted: true,
      noHeavy: item.noHeavy === true,
    };
    if (warframe) entry.warframe = warframe;
    if (img) entry.img = img;
    byName.set(item.name, entry);
    armas.push(entry);
  }
  armas.sort((a, b) => a.name.localeCompare(b.name));
  return { armas, error: false };
}
