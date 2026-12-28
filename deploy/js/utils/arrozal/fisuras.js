import { climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { porEdificio } from "./edificios.js";
import { hybridBonuses } from "./hybrids.js";
import { nivelDe } from "./mejoras.js";
import { modBonuses } from "./mods.js";
import { mideFaccion, produccion, resumenVacio, suma } from "./motor.js";
import { EFECTO_SEGURO, EFECTOS_FISURA, FISURA, MEJORAS_FISURA, MINUTO_ARROZAL } from "./reglas.js";
import { addVoidTraces, grantRelicDrop, relicMarketBonuses } from "./relic_market.js";
import { steelPathBonuses, steelPathModifiers } from "./steel_path.js";
import { bonosSindicato, VACIO } from "./vacio.js";

export const hayFisuras = (e) => !steelPathModifiers(e).noFissures && e.vida >= FISURA.desde && nivelDe(e, "resiembra") > 0 && nivelDe(e, "voidy") > 0;
export const fisuraFija = (e) => e.fisura.cerradas === 0;

const faccionesActivas = (e) => Object.entries(porEdificio(e)).filter(([, da]) => da > 0);

function sorteaFaccion(e, azar) {
  const hay = faccionesActivas(e);
  let tirada = azar() * hay.reduce((s, [, da]) => s + da, 0);
  return (hay.find(([, da]) => (tirada -= da) < 0) ?? hay.at(-1) ?? [null])[0];
}

export function ventajasFisura(cerradas) {
  const ganadas = Object.values(MEJORAS_FISURA).filter((m) => cerradas >= m.cerradas);
  return ganadas.reduce(
    (v, { prisa = 1, duraMs = 0, alarga = 1 }) => ({ prisa: v.prisa * prisa, duraMs: Math.max(v.duraMs, duraMs), alarga: v.alarga * alarga }),
    { prisa: 1, duraMs: FISURA.duraMs, alarga: 1 },
  );
}

export function esperaFisura(e, azar) {
  const { esperaMinima, esperaVariable, esperaEscala, esperaPotencia } = FISURA;
  const minutos = esperaMinima + esperaVariable * (-Math.log(1 - azar()) / esperaEscala) ** (1 / esperaPotencia);
  const base = minutos * MINUTO_ARROZAL * ventajasFisura(e.fisura.cerradas).prisa * (1 + bonosSindicato(e).fisuraPrisa);
  const rate = modBonuses(e).fissureRate;
  return rate ? base * Math.max(0.5, 1 + rate) : base;
}

export function produccionAhora(e) {
  const base = produccion(e);
  if (!base) return 0;
  let porMinuto = base;
  let todo = 1;
  const hayFx = e.fisura.efectos.length > 0;
  const pot = hayFx ? Math.max(0.5, 1 + bonosSindicato(e).fisuraMult + decreeBonuses(e).fissureBonus + modBonuses(e).fissureBonus + hybridBonuses(e).fissureBonus + steelPathBonuses(e).fissureBonus + climateBonuses(e).fissureBonus + relicMarketBonuses(e).fissureBonus) * (e.vacio?.mad > 0 ? VACIO.maduraiMult : 1) : 1;
  for (const { id, c } of e.fisura.efectos) {
    const { mult = 1, faccion } = EFECTOS_FISURA[id];
    if (faccion) porMinuto += mideFaccion(e, c) * (mult - 1) * pot;
    else todo *= 1 + (mult - 1) * pot;
  }
  return Math.min(porMinuto * todo, base * VACIO.techoCombo);
}

export const botinEntero = (e) => (produccion(e) * EFECTOS_FISURA.botin.minutos) / EFECTOS_FISURA.botin.parte;

const puedeDarse = (e, { faccion, guarda }) => (!faccion || faccionesActivas(e).length > 1) && (!guarda || e.fisura.reliquias < FISURA.bolsillo);

export function sorteaEfecto(e, azar, { deReliquia = false } = {}) {
  const tabla = Object.entries(EFECTOS_FISURA).filter(([, { guarda }]) => !deReliquia || !guarda);
  const pesos = tabla.map(([id, { peso }]) => [id, id === e.fisura.ultima ? peso * FISURA.repite : peso]);
  let tirada = azar() * pesos.reduce((s, [, peso]) => s + peso, 0);
  const [id] = pesos.find(([, peso]) => (tirada -= peso) < 0) ?? pesos[0];
  return puedeDarse(e, EFECTOS_FISURA[id]) ? id : EFECTO_SEGURO;
}

function pagaMinutos(e, minutos, res, tope = Infinity) {
  const normal = produccion(e);
  if (!normal) return;
  const paga = Math.min((minutos * produccionAhora(e)) / normal, FISURA.topeMinutos - e.fisura.pagado);
  e.fisura.pagado += paga;
  suma(e, Math.min(paga * normal, tope), res);
}

function activa(e, id, azar) {
  const { dura, faccion } = EFECTOS_FISURA[id];
  const entera = dura * ventajasFisura(e.fisura.cerradas).alarga * Math.max(0.5, 1 + bonosSindicato(e).fisuraDura + decreeBonuses(e).fissureDuration + modBonuses(e).fissureDuration + climateBonuses(e).fissureDuration + relicMarketBonuses(e).fissureDuration);
  const ya = e.fisura.efectos.find((x) => x.id === id);
  if (ya) {
    ya.queda = Math.min(ya.queda + entera, FISURA.acumula * entera);
    return ya;
  }
  const nuevo = { id, c: faccion ? sorteaFaccion(e, azar) : null, queda: entera };
  e.fisura.efectos.push(nuevo);
  return nuevo;
}

const abreOleada = (id, oleada) => ({ id, oleada, quedan: EFECTOS_FISURA[id].grietas, queda: EFECTOS_FISURA[id].grietaMs });

function da(e, id, res, azar) {
  const f = e.fisura;
  const { minutos, parte, dura, oleadas, guarda } = EFECTOS_FISURA[id];
  Object.assign(f, { ultima: id, pagado: 0 });
  if (minutos) pagaMinutos(e, minutos * Math.max(0.5, 1 + bonosSindicato(e).botinFisura + decreeBonuses(e).fissureBonus + modBonuses(e).fissureBonus + hybridBonuses(e).fissureBonus + steelPathBonuses(e).fissureBonus + climateBonuses(e).fissureBonus + relicMarketBonuses(e).fissureBonus), res, parte ? e.grano * parte : Infinity);
  if (oleadas) f.abierta = abreOleada(id, 0);
  if (guarda) f.reliquias++;
  const { c = null } = dura ? activa(e, id, azar) : {};
  res.fisura = { id, c, grieta: false, mejora: null };
}

function cierraGrieta(e, res) {
  const f = e.fisura;
  const { id, oleada, quedan } = f.abierta;
  const { oleadas } = EFECTOS_FISURA[id];
  pagaMinutos(e, oleadas[oleada], res);
  if (quedan > 1) f.abierta.quedan--;
  else f.abierta = oleada + 1 < oleadas.length ? abreOleada(id, oleada + 1) : null;
  res.fisura = { id, c: null, grieta: true, mejora: null };
}

export function cierraFisura(e, azar = Math.random) {
  const f = e.fisura;
  if (!f.abierta) return null;
  const res = resumenVacio();
  if (f.abierta.id) {
    cierraGrieta(e, res);
    return res;
  }
  const id = fisuraFija(e) ? EFECTO_SEGURO : sorteaEfecto(e, azar);
  f.abierta = null;
  f.cerradas++;
  f.falta = esperaFisura(e, azar);
  da(e, id, res, azar);
  res.fisura.mejora = Object.keys(MEJORAS_FISURA).find((m) => MEJORAS_FISURA[m].cerradas === f.cerradas) ?? null;
  res.tracesAdded = addVoidTraces(e, 12 + Math.floor(azar() * 14)).added;
  res.relicDrop = grantRelicDrop(e, { terrain: e.donde, random: azar });
  return res;
}

export function abreReliquia(e, azar = Math.random) {
  const f = e.fisura;
  if (!f.reliquias || f.abierta) return null;
  const res = resumenVacio();
  f.reliquias--;
  da(e, sorteaEfecto(e, azar, { deReliquia: true }), res, azar);
  return res;
}

const deToques = ({ efectos }) => efectos.find(({ id }) => EFECTOS_FISURA[id].minutosToque);
export const seSiega = (e) => Boolean(deToques(e.fisura));

export function siega(e) {
  const f = e.fisura;
  const activo = deToques(f);
  if (!activo || f.cupo < 1) return null;
  const res = resumenVacio();
  f.cupo--;
  res.fisura = { id: activo.id, c: null, grieta: false, mejora: null };
  pagaMinutos(e, EFECTOS_FISURA[activo.id].minutosToque, res);
  return res;
}

function gastaEfectos(e, ms, res) {
  const f = e.fisura;
  f.cupo = Math.min(FISURA.toquesSeguidos, f.cupo + (ms * FISURA.toquesSegundo) / 1000);
  for (let resto = ms; resto > 0 && f.efectos.length; ) {
    const tramo = Math.min(resto, ...f.efectos.map((x) => x.queda));
    suma(e, ((produccionAhora(e) - produccion(e)) * tramo) / MINUTO_ARROZAL, res);
    for (const x of f.efectos) x.queda -= tramo;
    f.efectos = f.efectos.filter((x) => x.queda > 0);
    resto -= tramo;
  }
}

function vuelve(e, ms, azar) {
  const f = e.fisura;
  const [corta, larga] = FISURA.trasAusenciaMs;
  if (f.abierta) f.abierta.queda = Math.max(f.abierta.queda, FISURA.vuelveMs);
  if (ms >= FISURA.ausenciaMs) f.falta = Math.min(f.falta, corta + azar() * (larga - corta));
}

const duraAbierta = ({ abierta: { id }, cerradas }) => (id ? EFECTOS_FISURA[id].grietaMs : ventajasFisura(cerradas).duraMs);

export function pasaFisura(e, ms, { azar = Math.random, sinPrisa = false } = {}) {
  const res = resumenVacio();
  const f = e.fisura;
  if (ms > FISURA.saltoMs) {
    vuelve(e, ms, azar);
    return res;
  }
  gastaEfectos(e, ms, res);
  if (f.abierta) {
    if (!fisuraFija(e)) f.abierta.queda -= sinPrisa ? (ms * duraAbierta(f)) / FISURA.sinPrisaMs : ms;
    if (f.abierta.queda > 0) return res;
    if (!f.abierta.id) f.falta = esperaFisura(e, azar);
    f.abierta = null;
  } else if (hayFisuras(e)) {
    f.falta = Math.max(0, f.falta - ms);
    if (!f.falta) f.abierta = { id: null, oleada: 0, quedan: 1, queda: ventajasFisura(f.cerradas).duraMs };
  }
  return res;
}
