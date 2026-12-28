import { climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { hybridBonuses } from "./hybrids.js";
import { grantModDrop, modBonuses } from "./mods.js";
import { CULTIVOS, HORA_ARROZAL, ORDEN_TERRENOS, PALETAS_VISITA, PARCELAS_INICIO, POSICIONES, TERRENO_INICIO } from "./reglas.js";
import { addVoidTraces, grantRelicDrop, relicMarketBonuses } from "./relic_market.js";
import { steelPathBonuses } from "./steel_path.js";
import { VACIO } from "./vacio.js";

export const EXTRACTORES = Object.freeze({
  titan: Object.freeze({ duraMs: 4 * HORA_ARROZAL, horasGrano: 1.8, azarAlbum: 0.15, azarSello: 0.25 }),
  destilador: Object.freeze({ duraMs: 8 * HORA_ARROZAL, horasGrano: 1.4, azarAlbum: 0.5, azarSello: 0.6, raro: true }),
});

export const ORDEN_EXTRACTORES = Object.freeze(["titan", "destilador"]);
export const MAX_EXTRACTORES = 3;
export const MAX_PLANTILLAS = 2;

export const TERRENO_FACCION = Object.freeze({
  casa: Object.freeze(["G", "C", "I"]),
  lua: Object.freeze(["O", "S"]),
  orbe: Object.freeze(["C", "N"]),
  deimos: Object.freeze(["I", "M"]),
  hollvania: Object.freeze(["R", "L"]),
});

const PESOS_TITAN = [0.65, 0.25, 0.08, 0.02];
const PESOS_DESTILADOR = [0.35, 0.35, 0.2, 0.1];

const esTerreno = (t) => ORDEN_TERRENOS.includes(t);
const esExtractor = (tipo) => Object.hasOwn(EXTRACTORES, tipo);
const esCultivo = (c) => Object.hasOwn(CULTIVOS, c);
const numero = (n) => Number.isFinite(n) && n >= 0;
const terrenoAbierto = (e, terreno) => terreno === (e?.donde ?? TERRENO_INICIO) || Object.hasOwn(e?.guardados ?? {}, terreno);

export const slotsExtractores = (e) => Math.min(MAX_EXTRACTORES, Math.max(1, Object.keys(e?.terrenos ?? { casa: PARCELAS_INICIO }).length));

export function extractoresValidos(raw, e = null) {
  if (!Array.isArray(raw)) return [];
  const tope = e ? slotsExtractores(e) : MAX_EXTRACTORES;
  const vistos = new Set();
  const out = [];
  for (const x of raw) {
    if (out.length >= tope) break;
    if (!x || typeof x !== "object" || !esExtractor(x.tipo) || !esTerreno(x.terreno) || vistos.has(x.terreno)) continue;
    if (e && !terrenoAbierto(e, x.terreno)) continue;
    if (!numero(x.ini) || !numero(x.fin) || x.fin < x.ini) continue;
    vistos.add(x.terreno);
    out.push({ tipo: x.tipo, terreno: x.terreno, ini: x.ini, fin: Math.min(x.fin, x.ini + EXTRACTORES[x.tipo].duraMs) });
  }
  return out;
}

export function ultimoExtractorValido(raw) {
  if (!Array.isArray(raw)) return [];
  const vistos = new Set();
  const out = [];
  for (const x of raw) {
    if (out.length >= MAX_EXTRACTORES) break;
    if (!x || typeof x !== "object" || !esExtractor(x.tipo) || !esTerreno(x.terreno) || vistos.has(x.terreno)) continue;
    vistos.add(x.terreno);
    out.push({ tipo: x.tipo, terreno: x.terreno });
  }
  return out;
}

export function plantillasValidas(raw) {
  return Array.from({ length: MAX_PLANTILLAS }, (_, i) => {
    const lista = Array.isArray(raw) ? raw[i] : null;
    if (!Array.isArray(lista) || lista.length < PARCELAS_INICIO || lista.length > POSICIONES.length) return null;
    return lista.every(esCultivo) ? [...lista] : null;
  });
}

export const extractoresListos = (e, ahora) => (e?.extractores ?? []).filter((x) => x.fin <= ahora);

export function despliegaExtractor(e, tipo, terreno, ahora) {
  if (!e || !esExtractor(tipo) || !esTerreno(terreno) || !terrenoAbierto(e, terreno)) return false;
  e.extractores ??= [];
  e.ultimoExtractor ??= [];
  if (e.extractores.length >= slotsExtractores(e)) return false;
  if (e.extractores.some((x) => x.terreno === terreno)) return false;
  const dura = EXTRACTORES[tipo].duraMs / (e.vacio?.zen > 0 ? VACIO.zenurikRecarga : 1);
  const base = Math.max(ahora, e.maxT ?? ahora);
  e.extractores.push({ tipo, terreno, ini: base, fin: base + dura });
  const prev = e.ultimoExtractor.find((x) => x.terreno === terreno);
  if (prev) prev.tipo = tipo;
  else {
    e.ultimoExtractor.push({ tipo, terreno });
    if (e.ultimoExtractor.length > MAX_EXTRACTORES) e.ultimoExtractor.shift();
  }
  return true;
}

export function recogeExtractores(e, ahora, { prod = 0, azar = Math.random, random = azar } = {}) {
  const activos = e?.extractores ?? [];
  const listos = [];
  const pendientes = [];
  for (const x of activos) (x.fin <= ahora ? listos : pendientes).push(x);
  if (!listos.length) return null;
  e.extractores = pendientes;
  let grano = 0;
  let sellos = 0;
  const album = [];
  const modDrops = [];
  const relicDrops = [];
  let tracesAdded = 0;
  const bonus = decreeBonuses(e).extractorBonus + modBonuses(e).extractorBonus + hybridBonuses(e).extractorBonus + steelPathBonuses(e).extractorBonus + climateBonuses(e, ahora).extractorBonus + relicMarketBonuses(e).extractorBonus;
  for (const { tipo, terreno } of listos) {
    const cfg = EXTRACTORES[tipo];
    const baseGrano = prod * 60 * cfg.horasGrano;
    grano += bonus ? baseGrano * (1 + bonus) : baseGrano;
    if ((e.pedidos ?? 0) > 0 && azar() < cfg.azarSello) sellos += 1;
    if (azar() < cfg.azarAlbum) {
      const facciones = TERRENO_FACCION[terreno] ?? ["G"];
      const c = facciones[Math.min(facciones.length - 1, Math.floor(azar() * facciones.length))];
      const pesos = cfg.raro ? PESOS_DESTILADOR : PESOS_TITAN;
      let tirada = azar();
      let paleta = pesos.findIndex((p) => (tirada -= p) < 0);
      if (paleta < 0) paleta = pesos.length - 1;
      e.album ??= {};
      e.album[c] ??= PALETAS_VISITA.map(() => 0);
      e.album[c][paleta]++;
      album.push({ c, paleta });
    }
    const dropChance = tipo === "destilador" ? 0.45 : 0.2;
    if (random() < dropChance) modDrops.push(grantModDrop(e, { terrain: terreno, random }));
  }
  for (const { tipo, terreno } of listos) {
    tracesAdded += addVoidTraces(e, tipo === "destilador" ? 10 : 18).added;
    const relicChance = tipo === "destilador" ? 0.65 : 0.25;
    if (random() < relicChance) relicDrops.push(grantRelicDrop(e, { terrain: terreno, random }));
  }
  return { recogidos: listos.length, grano, sellos, album, modDrops, tracesAdded, relicDrops };
}

export function repiteExtractores(e, ahora) {
  let puestos = 0;
  for (const item of [...(e?.ultimoExtractor ?? [])]) {
    if (despliegaExtractor(e, item.tipo, item.terreno, ahora)) puestos++;
  }
  return puestos;
}

export function guardaPlantilla(e, idx) {
  if (!Number.isInteger(idx) || idx < 0 || idx >= MAX_PLANTILLAS) return false;
  if (!Array.isArray(e?.parcelas) || e.parcelas.length < PARCELAS_INICIO || e.parcelas.length > POSICIONES.length) return false;
  e.plantillas = plantillasValidas(e.plantillas);
  e.plantillas[idx] = e.parcelas.map((p) => p.c);
  return true;
}

export function cambiosPlantilla(e, idx, abiertos) {
  if (!Number.isInteger(idx) || idx < 0 || idx >= MAX_PLANTILLAS) return [];
  const tpl = e?.plantillas?.[idx];
  if (!Array.isArray(tpl) || !Array.isArray(e?.parcelas)) return [];
  const hay = new Set(abiertos ?? []);
  const out = [];
  const n = Math.min(tpl.length, e.parcelas.length);
  for (let i = 0; i < n; i++) {
    if (hay.has(tpl[i])) out.push([i, tpl[i]]);
  }
  return out;
}
