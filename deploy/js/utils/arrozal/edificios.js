import { CLIMATE_LIMITS, climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { hybridBonuses } from "./hybrids.js";
import { modBonuses } from "./mods.js";
import { NUMEROS } from "./numeros.js";
import { relicMarketBonuses } from "./relic_market.js";
import { STEEL_PATH_LIMITS, steelPathBonuses, steelPathModifiers } from "./steel_path.js";
import { bonosSindicato, descuentoEdificio, descuentoSindicato } from "./vacio.js";

const { orden, edificios, niveles, manos, cuadrillas, pactos, abonos, rango, forma, campo, terrenos } = NUMEROS;
const { base, sube, asoma } = edificios;
const INDICE = Object.fromEntries(orden.map((c, i) => [c, i]));
const PARES = pactos.pares.map((par) => par.map((c) => INDICE[c]));
const POR_NIVEL = [1, ...niveles.pide].map((_, i) => niveles.mult ** i);
const POR_MANO = [0, ...manos.mult.reduce((a, x) => (a.push((a.at(-1) ?? manos.porOtro) * x), a), [])];
const INDICE_CUADRILLA = INDICE[cuadrillas.edificio];
const INDICE_APOYO = INDICE[manos.edificio];
const LOG_SUBE = Math.log(sube);

const cero = () => Object.fromEntries(orden.map((c) => [c, 0]));
const asomaUno = (e, c) => c === orden[0] || Boolean(e.edificios[c]) || e.vida >= base[c].coste * asoma;
const costeDe = (p0, k) => (k === 1 ? p0 : p0 * ((sube ** k - 1) / (sube - 1)));
const sumaEdificios = (e) => Object.values(porEdificio(e)).reduce((s, x) => s + x, 0);

export function edificiosNuevos() {
  return {
    edificios: cero(),
    niveles: cero(),
    maximos: cero(),
    manos: 0,
    cuadrillas: {},
    pactos: {},
    abonos: 0,
    terrenos: { casa: campo.parcelas },
  };
}

export const cuentaEdificios = (e) => orden.reduce((s, c) => s + (e.edificios[c] ?? 0), 0);

export function porEdificio(e) {
  const dailyFaction = e?.climate?.attuned ? climateBonuses(e).dailyFaction : null;
  const unidades = orden.map((c) => e.edificios[c] ?? 0);
  const jefas = unidades[INDICE_CUADRILLA] * cuadrillas.porUnidad;
  const p = new Array(orden.length);
  let multCuadrillas = 1;
  let vecinos = 0;
  for (let i = 0; i < orden.length; i++) {
    const c = orden[i];
    vecinos += unidades[i];
    p[i] = base[c].porMinuto * POR_NIVEL[e.niveles[c] ?? 0];
    if (i === INDICE_CUADRILLA || !e.cuadrillas[c]) continue;
    p[i] *= 1 + jefas / i;
    multCuadrillas *= cuadrillas.mult;
  }
  p[INDICE_CUADRILLA] *= multCuadrillas;
  p[INDICE_APOYO] += POR_MANO[e.manos] * (vecinos - unidades[INDICE_APOYO]);
  for (let i = 0; i < PARES.length; i++) {
    const [menor, mayor] = PARES[i];
    for (let grado = e.pactos[i] ?? 0; grado > 0; grado--) {
      p[menor] *= 1 + pactos.alMenor * unidades[mayor];
      p[mayor] *= 1 + pactos.alMayor * unidades[menor];
    }
  }
  if (dailyFaction) {
    const dailyIndex = INDICE[dailyFaction];
    if (dailyIndex !== undefined) p[dailyIndex] *= 1 + CLIMATE_LIMITS.fissureOfDayBonus;
  }
  return Object.fromEntries(orden.map((c, i) => [c, p[i] * unidades[i]]));
}

export function aporta(e, c) {
  if (!Object.hasOwn(base, c)) return 0;
  return sumaEdificios({ ...e, edificios: { ...e.edificios, [c]: (e.edificios[c] ?? 0) + 1 } }) - sumaEdificios(e);
}

export function general(e, luz = 0) {
  const b = bonosSindicato(e);
  const sumaForma = forma.suma * (1 + b.formaBono);
  const arranque = b.arranque * Math.max(0, 1 - e.rango / rango.tope);
  const pasivo = Math.max(0.5, 1 + b.edifProd + decreeBonuses(e).buildingProd + modBonuses(e).buildingProd + hybridBonuses(e).buildingProd + steelPathBonuses(e).buildingProd + climateBonuses(e).buildingProd + relicMarketBonuses(e).buildingProd);
  return (1 + rango.suma * e.rango + sumaForma * e.formas + arranque) * (1 + abonos.suma) ** e.abonos * (1 + luz) * pasivo;
}

export function campoDe(e, calidad, polo = forma.polo) {
  const abiertos = Object.keys(e.terrenos).filter((t) => Object.hasOwn(terrenos, t) && e.terrenos[t] > 0);
  const total = abiertos.reduce((s, t) => s + e.terrenos[t], 0);
  if (!total) return 0;
  const multPolo = 1 + (polo * Math.min(e.formas, total)) / total;
  return abiertos.reduce((s, t) => s + terrenos[t].parte * (e.terrenos[t] / campo.tope) * calidad(t, e.terrenos[t]), 0) * multPolo;
}

export const produccionEdificios = (e, luz = 0, bonoCampo = 0) => sumaEdificios(e) * general(e, luz) * (1 + bonoCampo);

function maxComprables(p, dinero) {
  if (!(dinero >= p) || !Number.isFinite(p)) return 0;
  let k = Math.max(1, Math.floor(Math.log1p((dinero / p) * (sube - 1)) / LOG_SUBE));
  while (k > 1 && costeDe(p, k) > dinero) k--;
  while (costeDe(p, k + 1) <= dinero) k++;
  return k;
}

export function ofertaEdificio(e, c, veces = 1) {
  if (!Object.hasOwn(base, c)) return { veces: 0, coste: 0 };
  const pSin = base[c].coste * sube ** (e.edificios[c] ?? 0) * steelPathModifiers(e).buildingCostMult;
  const dU = descuentoEdificio(e);
  const dS = descuentoSindicato(e);
  const una = e.vacio?.una > 0 ? e.vacio.una : 0;
  const costeTramo = (k) => {
    if (!k) return 0;
    if (una <= 0 || dU === dS) return costeDe(pSin * dS, k);
    const c1 = Math.min(k, una);
    return costeDe(pSin * dU, c1) + (k > c1 ? costeDe(pSin * sube ** c1 * dS, k - c1) : 0);
  };
  if (veces !== Infinity) {
    const k = Number.isFinite(veces) ? Math.max(0, Math.floor(veces)) : 0;
    return { veces: k, coste: costeTramo(k) };
  }
  const p0 = pSin * (una > 0 ? dU : dS);
  if (!(e.grano >= p0) || !Number.isFinite(p0)) return { veces: 1, coste: p0 };
  const saldo = Math.min(e.grano, Number.MAX_VALUE);
  let k;
  if (una <= 0 || dU === dS) {
    k = maxComprables(p0, saldo);
  } else {
    const costeUna = costeDe(pSin * dU, una);
    if (!Number.isFinite(costeUna) || saldo < costeUna) {
      k = Math.min(una - 1, maxComprables(p0, saldo));
    } else {
      k = una + maxComprables(pSin * sube ** una * dS, saldo - costeUna);
    }
  }
  while (k > 1 && costeTramo(k) > saldo) k--;
  while (costeTramo(k + 1) <= saldo) k++;
  return { veces: k, coste: costeTramo(k) };
}

export function asomaEdificio(e, c) {
  if (steelPathModifiers(e).noHighTiers && STEEL_PATH_LIMITS.highTierBuildings.includes(c)) return false;
  for (const x of orden) {
    if (!asomaUno(e, x)) return false;
    if (x === c) return true;
  }
  return false;
}

export function compraEdificio(e, c, veces = 1) {
  if (!asomaEdificio(e, c)) return 0;
  const { veces: total, coste } = ofertaEdificio(e, c, veces);
  if (!total || !Number.isFinite(coste) || !(e.grano >= coste)) return 0;
  e.grano -= coste;
  e.edificios[c] = (e.edificios[c] ?? 0) + total;
  e.maximos[c] = Math.max(e.maximos[c] ?? 0, e.edificios[c]);
  if (e.vacio?.una > 0) e.vacio.una = Math.max(0, e.vacio.una - total);
  return total;
}

export function unicas(e) {
  const lista = [];
  for (const c of orden) {
    if (!asomaUno(e, c)) break;
    const b = base[c];
    const n = e.edificios[c] ?? 0;
    const grado = e.niveles[c] ?? 0;
    if (n >= (niveles.pide[grado] ?? Infinity)) lista.push({ id: `nivel_${c}_${grado}`, tipo: "nivel", c, grado, coste: b.coste * niveles.precio[grado] });
    if (c !== cuadrillas.edificio && !e.cuadrillas[c] && n >= cuadrillas.pide) lista.push({ id: `cuadrilla_${c}`, tipo: "cuadrilla", c, coste: b.coste * cuadrillas.precio });
  }
  if ((e.edificios[manos.edificio] ?? 0) >= (manos.pide[e.manos] ?? Infinity)) lista.push({ id: `manos_${e.manos}`, tipo: "manos", grado: e.manos, coste: manos.precio[e.manos] });
  pactos.pares.forEach(([a, b], i) => {
    const grado = e.pactos[i] ?? 0;
    if (Math.min(e.edificios[a] ?? 0, e.edificios[b] ?? 0) < (pactos.pide[grado] ?? Infinity)) return;
    lista.push({ id: `pacto_${a}${b}_${grado}`, tipo: "pacto", par: [a, b], grado, coste: (base[a].coste * pactos.pesoMenor + base[b].coste) * pactos.precio[grado] });
  });
  const costeAbono = abonos.precio * abonos.sube ** e.abonos;
  if (e.abonos < abonos.tope && e.vida >= costeAbono * abonos.asoma) lista.push({ id: `abono_${e.abonos}`, tipo: "abono", coste: costeAbono });
  return lista;
}

export function compraUnica(e, id) {
  const u = unicas(e).find((x) => x.id === id);
  if (!u || !(e.grano >= u.coste)) return false;
  e.grano -= u.coste;
  if (u.tipo === "nivel") e.niveles[u.c] = u.grado + 1;
  else if (u.tipo === "cuadrilla") e.cuadrillas[u.c] = 1;
  else if (u.tipo === "manos") e.manos = u.grado + 1;
  else if (u.tipo === "pacto") e.pactos[pactos.pares.findIndex(([a, b]) => a === u.par[0] && b === u.par[1])] = u.grado + 1;
  else if (u.tipo === "abono") e.abonos++;
  return true;
}
