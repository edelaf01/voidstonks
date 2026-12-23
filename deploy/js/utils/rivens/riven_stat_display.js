import { state } from "../../state.js";
import { canBeNegative, resolveBaseStatKey, RIVEN_STATS } from "../../config.js";

const LOCALIZED_STAT_NAMES_MAP = {
  "Critical Damage": "Daño Crítico",
  "Critical Chance": "Prob. Crítica",
  "Multishot": "Multidisparo",
  "Damage": "Daño",
  "Base Damage / Melee Damage": "Daño Base",
  "Zoom": "Zoom",
  "Impact Damage": "Daño de Impacto",
  "Puncture Damage": "Daño de Perforación",
  "Slash Damage": "Daño de Cortante",
  "Fire Rate / Attack Speed": "Cadencia / Vel. Ataque",
  "Fire Rate": "Cadencia",
  "Attack Speed": "Vel. Ataque",
  "Reload Speed": "Vel. Recarga",
  "Ammo Maximum": "Munición Máxima",
  "Status Duration": "Duración de Estado",
  "Status Chance": "Prob. Estado",
  "Punch Through": "Atravesar",
  "Range": "Alcance",
  "Recoil": "Retroceso",
  "Weapon Recoil": "Retroceso",
  "Magazine Capacity": "Capacidad de Cargador",
  "Toxin Damage": "Daño de Toxina",
  "Heat Damage": "Daño de Calor",
  "Electric Damage": "Daño de Electricidad",
  "Cold Damage": "Daño de Frío",
  "Damage Vs Corpus": "Daño vs Corpus",
  "Damage Vs Grineer": "Daño vs Grineer",
  "Damage Vs Infested": "Daño vs Infestados",
  "Critical Chance On Slide Attack": "CC en Deslizamiento",
  "Finisher Damage": "Daño de Remate",
  "Combo Duration": "Duración de Combo",
  "Initial Combo": "Combo Inicial",
  "Heavy Attack Efficiency": "Eficiencia de Ataque Pesado",
  "Heavy Attack Damage": "Daño de Ataque Pesado",
  "Channeling Damage": "Combo Inicial",
  "Channeling Efficiency": "Eficiencia de Ataque Pesado",
  "Weak Point Damage": "Daño a Punto Débil",
  "Weak Point Critical Chance": "Prob. Crítica en Punto Débil",
  "Ammo Efficiency": "Eficiencia de Munición",
  "Magazine Reload when Holstered": "Recarga al Enfundar",
  "Status Damage": "Daño de Estado",
  "Gas": "Gas",
  "Corrosive": "Corrosivo",
  "Viral": "Viral",
  "Radiation": "Radiación",
  "Blast": "Explosión",
  "Magnetic": "Magnético",
  "Damage to Orokin": "Daño a Orokin",
  "Damage to Techrot": "Daño a Techrot",
  "Damage to Scaldra": "Daño a Scaldra",
  "Heavy Attack Wind Up Speed": "Vel. Carga Ataque Pesado",
  "Parry Angle": "Ángulo de Bloqueo",
  "Slam Attack Damage": "Daño de Ataque Terrestre",
  "Projectile Speed": "Vel. Proyectil",
  "Chance To Gain Extra Combo Count": "Prob. de combo extra"
};

export function getLocalizedStatName(nameEn) {
  if (!nameEn) return "";
  let normName = nameEn;
  if (normName === "Channeling Damage") {
    normName = "Initial Combo";
  } else if (normName === "Channeling Efficiency") {
    normName = "Heavy Attack Efficiency";
  } else if (normName === "Charge Damage") {
    normName = "Heavy Attack Damage";
  }
  if (state.currentLang !== "es") return normName;
  return LOCALIZED_STAT_NAMES_MAP[normName] || normName;
}

export const CANT_BE_NEGATIVE = { test: (s) => !canBeNegative(s) };

// not every stat is a percentage: punch through in meters, combo duration in seconds
export function statUnit(statName) {
  const norm = String(statName || "").trim().toLowerCase();
  if (norm === "punch through" || norm === "range") return "m";
  if (norm === "combo duration") return "s";
  if (norm === "initial combo" || norm === "channeling damage" || norm === "parry angle") return "";
  return "%";
}

export function valorDelStat(stat, typeIdx) {
  const nombre = resolveBaseStatKey(stat.name, typeIdx);
  if (/^Damage to /.test(nombre)) {
    const mult = 1 + (stat.isPositive ? stat.value : -stat.value) / 100;
    return `x${Number(mult.toFixed(2))}`;
  }
  const signo = stat.isPositive !== /^recoil$/i.test(nombre) ? "+" : "-";
  return `${signo}${stat.value}${statUnit(nombre)}`;
}

export function textoDelStat(stat, typeIdx) {
  const nombre = resolveBaseStatKey(stat.name, typeIdx);
  const def = RIVEN_STATS.find((s) => s.name_en === nombre);
  const rotulo = state.currentLang === "es" ? def?.name_es || getLocalizedStatName(nombre) : def?.label_en || nombre;
  return `${valorDelStat(stat, typeIdx)} ${rotulo}`;
}
