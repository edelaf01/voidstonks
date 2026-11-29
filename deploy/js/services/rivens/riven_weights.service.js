import { state } from "../../state.js";
import { RIVEN_SPLICED_BASE_STATS } from "../../config.js";
import { extractFamilyName } from "../../utils/rivens/riven_family.js";
import { claveStat, tipoDeArma } from "../../utils/rivens/riven_cycling.js";
import { nombreArma } from "../../utils/rivens/riven_nivel.js";

const MELEE_ONLY_STATS = new Set([
  "range", "initial combo", "combo duration", "chance to gain extra combo count",
  "heavy attack efficiency", "heavy attack damage", "finisher damage",
  "critical chance on slide attack", "slide crit chance", "combo count chance",
]);
const RANGED_ONLY_STATS = new Set([
  "multishot", "punch through", "recoil", "weapon recoil", "magazine capacity",
  "ammo maximum", "reload speed", "projectile speed", "projectile flight speed", "zoom",
]);

export function metaConPesosDeFamilia(meta, weaponName) {
  if (!meta) return meta;

  const familia = extractFamilyName(String(weaponName || meta.name || ""));
  if (!familia) return meta;
  const tabla = globalThis.dynamicMetaStats || {};
  const fl = familia.toLowerCase();
  const clave = Object.keys(tabla).find(k => k.toLowerCase() === fl);
  const fam = clave ? tabla[clave] : null;
  if (!fam) return meta;

  const salida = { ...meta };
  for (const campo of ["dynamic_weights", "pos", "midPos", "neg", "midNeg", "pos_tier"]) {
    const propio = meta[campo];
    const vacio = !propio || (Array.isArray(propio) ? !propio.length : !Object.keys(propio).length);
    const deFam = fam[campo];
    const famTiene = deFam && (Array.isArray(deFam) ? deFam.length : Object.keys(deFam).length);
    if (famTiene && (vacio || clave.toLowerCase() !== String(weaponName || "").toLowerCase())) {
      salida[campo] = deFam;
    }
  }
  return salida;
}

export function pesosFinosDeArma(weaponName, tipo = "pos") {
  const tabla = state.rivenStatWeights;
  if (!tabla || typeof tabla !== "object") return null;
  const candidatos = [String(weaponName || ""), extractFamilyName(String(weaponName || ""))];
  for (const nombre of candidatos) {
    if (!nombre) continue;
    const nl = nombre.toLowerCase();
    const clave = Object.keys(tabla).find(k => k.toLowerCase() === nl);
    // in neg a high weight means a harmless curse, so higher = better for both groups
    const grupo = clave && tabla[clave] && tabla[clave][tipo];
    if (!grupo || typeof grupo !== "object") continue;
    const plano = {};
    for (const tier of Object.values(grupo)) {
      if (tier && typeof tier === "object") Object.assign(plano, tier);
    }
    if (Object.keys(plano).length) return tipo === "pos" ? encogerAlPrior(plano, candidatos) : plano;
  }
  return null;
}

const K_ENCOGIMIENTO = 1000;

function encogerAlPrior(plano, candidatos) {
  const nsamp = state.rivenStatNsamp;
  const prior = state.rivenStatPrior;
  if (!nsamp || typeof nsamp !== "object" || !prior || typeof prior !== "object") return plano;
  let n = 0;
  for (const nombre of candidatos) {
    const nl = nombre.toLowerCase();
    const clave = nombre && Object.keys(nsamp).find(k => k.toLowerCase() === nl);
    if (clave) { n = Number(nsamp[clave]) || 0; break; }
  }
  const a = n / (n + K_ENCOGIMIENTO);
  const out = {};
  for (const [s, p] of Object.entries(plano)) {
    const q = prior[s];
    out[s] = typeof q === "number" ? a * p + (1 - a) * q : p;
  }
  return out;
}

export function statsSinDatoPropio(weaponName, grupo = "pos") {
  const tabla = state.rivenStatWeights;
  if (!tabla || typeof tabla !== "object") return new Set();
  const campo = grupo === "neg" ? "baja_confianza_neg" : "baja_confianza";
  const candidatos = [String(weaponName || ""), extractFamilyName(String(weaponName || ""))];
  for (const nombre of candidatos) {
    if (!nombre) continue;
    const nl = nombre.toLowerCase();
    const clave = Object.keys(tabla).find(k => k.toLowerCase() === nl);
    const lista = clave && tabla[clave] && tabla[clave][campo];
    if (Array.isArray(lista)) return new Set(lista.map(s => String(s).toLowerCase()));
  }
  return new Set();
}

function esMelee(weaponType) {
  const t = (weaponType || "").toLowerCase();
  return t.includes("melee") || t.includes("zaw") || t.includes("glaive");
}

function indiceTipo(weaponType) {
  if (esMelee(weaponType)) return 3;
  return (weaponType || "").toLowerCase().includes("arch") ? 4 : tipoDeArma(weaponType);
}

export function isStatAllowedForWeaponType(statName, weaponType) {
  const n = (statName || "").toLowerCase().trim();
  const typeIdx = indiceTipo(weaponType);
  const clave = claveStat(n, typeIdx);
  if (clave && clave in RIVEN_SPLICED_BASE_STATS) {
    return RIVEN_SPLICED_BASE_STATS[clave][typeIdx] > 0;
  }
  return esMelee(weaponType) ? !RANGED_ONLY_STATS.has(n) : !MELEE_ONLY_STATS.has(n);
}

function aplanar(tabla) {
  if (!tabla || typeof tabla !== "object") return {};
  const plano = {};
  for (const [k, v] of Object.entries(tabla)) {
    if (v && typeof v === "object") Object.assign(plano, v);
    else plano[k] = v;
  }
  return plano;
}

function referenciaDe(tabla, typeIdx) {
  const pares = [];
  for (const [k, v] of Object.entries(aplanar(tabla))) {
    const peso = parseFloat(v);
    const clave = claveStat(k, typeIdx);
    if (!Number.isFinite(peso) || !clave || clave in RIVEN_SPLICED_BASE_STATS) continue;
    pares.push([clave, peso]);
  }
  return pares;
}

function neutroDe(pares) {
  const positivos = pares.map(([, p]) => p).filter(p => p > 0);
  return positivos.length ? positivos.reduce((a, b) => a + b, 0) / positivos.length : null;
}

const _clavesModelo = new WeakMap();

function efectosRecientes(weaponName, typeIdx) {
  const modelo = state.rivenNivelTirada;
  if (!modelo || !modelo.efectos || !modelo.efectos.pos_global) return null;
  let porTipo = _clavesModelo.get(modelo);
  if (!porTipo) { porTipo = new Map(); _clavesModelo.set(modelo, porTipo); }
  let claves = porTipo.get(typeIdx);
  if (!claves) {
    claves = new Map();
    for (const s of Object.keys(modelo.efectos.pos_global)) {
      const c = claveStat(s, typeIdx);
      if (c && !claves.has(c)) claves.set(c, s);
    }
    porTipo.set(typeIdx, claves);
  }
  const arma = weaponName ? nombreArma(modelo, weaponName) : null;
  const local = arma ? modelo.efectos.pos_local?.[arma] : null;
  return (clave) => {
    const s = claves.get(clave);
    if (!s) return null;
    const e = local && Number.isFinite(local[s]) ? local[s] : modelo.efectos.pos_global[s];
    return Number.isFinite(e) ? e : null;
  };
}

export function pesoDeFusionado(nombre, weaponName, weaponType, tabla) {
  const typeIdx = indiceTipo(weaponType);
  const clave = claveStat(String(nombre || "").toLowerCase().trim(), typeIdx);
  if (!clave || !(clave in RIVEN_SPLICED_BASE_STATS) || !(RIVEN_SPLICED_BASE_STATS[clave][typeIdx] > 0)) return null;
  let pares = referenciaDe(tabla, typeIdx);
  if (neutroDe(pares) === null) pares = referenciaDe(state.rivenStatBaseline?.stat_weights ?? state.rivenStatPrior, typeIdx);
  const neutro = neutroDe(pares);
  if (neutro === null) return null;

  const efecto = efectosRecientes(weaponName, typeIdx);
  const propioBruto = efecto ? efecto(clave) : null;
  if (propioBruto === null) return neutro;
  const conEfecto = pares.map(([c, p]) => [efecto(c), p]).filter(([e]) => e !== null);
  if (conEfecto.length < 2) return neutro;

  const media = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const fusionados = Object.keys(RIVEN_SPLICED_BASE_STATS)
    .filter(k => RIVEN_SPLICED_BASE_STATS[k][typeIdx] > 0)
    .map(k => efecto(k))
    .filter(e => e !== null);
  const propio = propioBruto - (media(fusionados) - media(conEfecto.map(([e]) => e)));
  const n = conEfecto.length;
  const debajo = conEfecto.filter(([e]) => e < propio).length;
  const iguales = conEfecto.filter(([e]) => e === propio).length;
  const posicion = ((debajo + 0.5 * iguales) / n) * (n - 1);
  const pesos = conEfecto.map(([, p]) => p).sort((a, b) => a - b);
  const i = Math.floor(posicion);
  const j = Math.min(n - 1, i + 1);
  return pesos[i] + (pesos[j] - pesos[i]) * (posicion - i);
}

export function fusionadosDeArma(weaponName, weaponType, tabla) {
  const salida = {};
  for (const clave of Object.keys(RIVEN_SPLICED_BASE_STATS)) {
    const peso = pesoDeFusionado(clave, weaponName, weaponType, tabla);
    if (peso !== null) salida[clave] = peso;
  }
  return salida;
}
