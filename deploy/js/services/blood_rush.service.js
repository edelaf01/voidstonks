import { state } from "../state.js";
import { leeBloodRushGuardado, guardaBloodRushGuardado } from "../repositories/storage.repository.js";
import { normalizaConfigBR } from "../utils/blood_rush.js";
import { cargaCombatStats } from "./rivens/rivens.service.js";

const red2 = (n) => Math.round(n * 100) / 100;
let detallesPromise = null;

export async function cargaDetallesArmas() {
  if (state.weaponDetailsDB) return;
  if (!detallesPromise) {
    detallesPromise = (async () => {
      try {
        const res = await fetch("assets/json/cleaned_weapons.json");
        if (res.ok) state.weaponDetailsDB = await res.json();
      } catch {}
      if (!state.weaponDetailsDB) detallesPromise = null;
    })();
  }
  await detallesPromise;
}

export function leeConfigBloodRush() {
  return normalizaConfigBR(leeBloodRushGuardado());
}

export function guardaConfigBloodRush(config) {
  guardaBloodRushGuardado(normalizaConfigBR(config));
}

export async function cargaArmasBloodRush() {
  await cargaCombatStats();
  const db = state.combatStatsDB;
  if (!db || typeof db !== "object") return [];
  const armas = [];
  for (const [name, s] of Object.entries(db)) {
    if (s && s.type === "Melee" && Number.isFinite(s.critChance) && s.critChance > 0 && Number.isFinite(s.critMult) && s.critMult > 0) {
      armas.push({ name, cc: red2(s.critChance), cd: red2(s.critMult) });
    }
  }
  armas.sort((a, b) => a.name.localeCompare(b.name));
  return armas;
}
