import { climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { hybridBonuses } from "./hybrids.js";
import { MOD_LIMITS, modBonuses } from "./mods.js";
import { NUMEROS } from "./numeros.js";
import { EFECTOS_FISURA, FISURA, HORA_ARROZAL, MEJORAS_FISURA, MINUTO_ARROZAL } from "./reglas.js";
import { relicMarketBonuses } from "./relic_market.js";
import { steelPathBonuses, steelPathModifiers } from "./steel_path.js";

export const VACIO = Object.freeze({
  desde: 150,
  energiaMax: 100,
  recargaMs: 40 * MINUTO_ARROZAL,
  sobrecargaUmbral: 20,
  cadenaMs: 30000,
  sobrecargaAzar: 0.15,
  sobrecargaMs: 3 * MINUTO_ARROZAL,
  techoCombo: 45,
  estasisParte: 0.25,
  estasisMaxMs: 45000,
  siegaMinutos: 30,
  siegaParte: 0.25,
  siegaMinimo: 6,
  maduraiDuraMs: 25000,
  maduraiMult: 1.5,
  zenurikDuraMs: 60 * MINUTO_ARROZAL,
  zenurikRecarga: 1.35,
  unairuUsos: 5,
  unairuDescuento: 0.10,
  naramonMinutos: 3,
});

export const HABILIDADES_VACIO = Object.freeze({
  desgarro: Object.freeze({ coste: 55 }),
  siega: Object.freeze({ coste: 40 }),
  estasis: Object.freeze({ coste: 30 }),
  pulso: Object.freeze({ coste: 50 }),
});

export const ORDEN_HABILIDADES = Object.freeze(["desgarro", "siega", "estasis", "pulso"]);
export const ESCUELAS = Object.freeze(["madurai", "zenurik", "vazarin", "naramon", "unairu"]);

export const SINDICATOS = Object.freeze({
  loka: Object.freeze({ aliado: "perrin", luz: 0.35, offline: 0.35, fisuraPrisa: 0.25 }),
  perrin: Object.freeze({ aliado: "loka", costeEdif: -0.12, sellosBono: 0.40, botinFisura: -0.20 }),
  velo: Object.freeze({ aliado: "meridiano", fisuraMult: 0.45, visitaMult: 0.45, edifProd: -0.15 }),
  meridiano: Object.freeze({ aliado: "velo", pasivas: 0.40, polaridad: 0.40, pedidoVel: -0.20 }),
  suda: Object.freeze({ aliado: "arbitros", recargaVacio: 0.35, luz: -0.15 }),
  arbitros: Object.freeze({ aliado: "suda", formaBono: 0.20, arranque: 0.25, fisuraDura: -0.15 }),
});

export const ORDEN_SINDICATOS = Object.freeze(["loka", "perrin", "velo", "meridiano", "suda", "arbitros"]);
export const CAMBIOS_PACTO_MS = Object.freeze([1 * HORA_ARROZAL, 4 * HORA_ARROZAL, 16 * HORA_ARROZAL]);

const CLAVES_BONO = [
  "luz", "offline", "fisuraPrisa",
  "costeEdif", "sellosBono", "botinFisura",
  "fisuraMult", "visitaMult", "edifProd",
  "pasivas", "polaridad", "pedidoVel",
  "recargaVacio", "formaBono", "arranque", "fisuraDura",
];

const sinBonos = () => ({
  luz: 0, offline: 0, fisuraPrisa: 0,
  costeEdif: 0, sellosBono: 0, botinFisura: 0,
  fisuraMult: 0, visitaMult: 0, edifProd: 0,
  pasivas: 0, polaridad: 0, pedidoVel: 0,
  recargaVacio: 0, formaBono: 0, arranque: 0, fisuraDura: 0,
});

const numeroEn = (n, min = 0, max = Number.MAX_VALUE) => Number.isFinite(n) && n >= min && n <= max;
const clamp = (n, min, max) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);

export function vacioNuevo(ahora = 0) {
  return { e: VACIO.energiaMax, t: ahora, esc: "madurai", ult: 0, sobre: 0, mad: 0, zen: 0, vaz: false, una: 0 };
}

export function sindicatoNuevo(ahora = 0) {
  return { id: null, cargas: 3, t: ahora };
}

export function vacioValido(raw, ahora = 0) {
  const base = vacioNuevo(ahora);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  return {
    e: Number.isFinite(raw.e) ? clamp(raw.e, 0, VACIO.energiaMax) : base.e,
    t: numeroEn(raw.t) ? raw.t : base.t,
    esc: ESCUELAS.includes(raw.esc) ? raw.esc : base.esc,
    ult: numeroEn(raw.ult) ? raw.ult : 0,
    sobre: clamp(raw.sobre, 0, VACIO.sobrecargaMs),
    mad: clamp(raw.mad, 0, VACIO.maduraiDuraMs * 2),
    zen: clamp(raw.zen, 0, VACIO.zenurikDuraMs * 2),
    vaz: raw.vaz === true,
    una: Number.isInteger(raw.una) ? Math.min(VACIO.unairuUsos, Math.max(0, raw.una)) : 0,
  };
}

export function sindicatoValido(raw, ahora = 0) {
  const base = sindicatoNuevo(ahora);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const id = typeof raw.id === "string" && Object.hasOwn(SINDICATOS, raw.id) ? raw.id : null;
  const cargas = Number.isInteger(raw.cargas) ? Math.min(3, Math.max(0, raw.cargas)) : 3;
  return {
    id,
    cargas,
    t: numeroEn(raw.t) ? raw.t : ahora,
  };
}

export const hayVacio = (e) => e.vida >= VACIO.desde && (e.mejoras?.resiembra ?? 0) > 0 && (e.mejoras?.voidy ?? 0) > 0;

export function bonosSindicato(e) {
  const out = sinBonos();
  const id = e?.sindicato?.id;
  if (!id || !Object.hasOwn(SINDICATOS, id)) return out;
  const prin = SINDICATOS[id];
  const alia = SINDICATOS[prin.aliado];
  for (const k of CLAVES_BONO) {
    out[k] = (prin[k] ?? 0) + 0.5 * (alia?.[k] ?? 0);
  }
  return out;
}

export function descuentoSindicato(e) {
  return Math.max(1 - MOD_LIMITS.maxBuildingCostDiscount, 1 + bonosSindicato(e).costeEdif + decreeBonuses(e).buildingCost + modBonuses(e).buildingCost + relicMarketBonuses(e).buildingCost);
}

export function descuentoEdificio(e) {
  return Math.max(1 - MOD_LIMITS.maxBuildingCostDiscount, 1 + bonosSindicato(e).costeEdif + decreeBonuses(e).buildingCost + modBonuses(e).buildingCost + relicMarketBonuses(e).buildingCost - (e?.vacio?.una > 0 ? VACIO.unairuDescuento : 0));
}

function avanzaPacto(s, ahora) {
  if (ahora < s.t) {
    s.t = ahora;
    return;
  }
  if (s.cargas >= 3) {
    if (ahora > s.t) s.t = ahora;
    return;
  }
  let dt = ahora - s.t;
  if (!(dt > 0)) return;
  while (s.cargas < 3) {
    const pide = CAMBIOS_PACTO_MS[2 - s.cargas];
    if (dt < pide) break;
    dt -= pide;
    s.t += pide;
    s.cargas++;
  }
  if (s.cargas >= 3) s.t = ahora;
}

export function siguienteCargaPactoMs(e, ahora = e?.t ?? 0) {
  const s = e?.sindicato;
  if (!s || s.cargas >= 3) return 0;
  let cargas = s.cargas;
  let dt = Math.max(0, ahora - s.t);
  while (cargas < 3) {
    const pide = CAMBIOS_PACTO_MS[2 - cargas];
    if (dt < pide) return pide - dt;
    dt -= pide;
    cargas++;
  }
  return 0;
}

function calculaAvanceVacio(e, ahora) {
  const v = { ...e.vacio };
  const s = { ...e.sindicato };
  if (ahora < v.t) {
    v.t = ahora;
    if (v.ult > ahora) v.ult = 0;
  } else if (ahora > v.t) {
    let resto = ahora - v.t;
    const baseRate = Math.max(MOD_LIMITS.minVoidRecharge, 1 + bonosSindicato(e).recargaVacio + decreeBonuses(e).voidRecharge + modBonuses(e).voidRecharge + hybridBonuses(e).voidRecharge + steelPathBonuses(e).voidRecharge + climateBonuses(e, ahora).voidRecharge + relicMarketBonuses(e).voidRecharge);
    while (resto > 0) {
      let paso = resto;
      if (v.sobre > 0) paso = Math.min(paso, v.sobre);
      if (v.zen > 0) paso = Math.min(paso, v.zen);
      const mult = baseRate * (v.zen > 0 ? VACIO.zenurikRecarga : 1) * (v.sobre > 0 ? 0.5 : 1);
      v.e = Math.min(VACIO.energiaMax, v.e + (paso * VACIO.energiaMax * mult) / VACIO.recargaMs);
      if (v.sobre > 0) v.sobre = Math.max(0, v.sobre - paso);
      if (v.zen > 0) v.zen = Math.max(0, v.zen - paso);
      if (v.mad > 0) v.mad = Math.max(0, v.mad - paso);
      resto -= paso;
    }
    v.t = ahora;
  }
  avanzaPacto(s, ahora);
  return { v, s };
}

export function pasaVacio(e, ahora) {
  if (!e.vacio) e.vacio = vacioNuevo(ahora);
  if (!e.sindicato) e.sindicato = sindicatoNuevo(ahora);
  const { v, s } = calculaAvanceVacio(e, ahora);
  e.vacio = v;
  e.sindicato = s;
}

export function eligeEscuela(e, escuela) {
  if (!ESCUELAS.includes(escuela)) return false;
  if (!e.vacio) e.vacio = vacioNuevo(e.t ?? 0);
  e.vacio.esc = escuela;
  return true;
}

export function eligeSindicato(e, id, ahora = Date.now()) {
  pasaVacio(e, ahora);
  if (id !== null && !Object.hasOwn(SINDICATOS, id)) return false;
  if (id === e.sindicato.id) return false;
  if (e.sindicato.id === null) {
    e.sindicato.id = id;
    return true;
  }
  if (e.sindicato.cargas <= 0) return false;
  if (e.sindicato.cargas === 3) e.sindicato.t = ahora;
  e.sindicato.cargas--;
  e.sindicato.id = id;
  return true;
}

function duraYAlarga(cerradas) {
  return Object.values(MEJORAS_FISURA)
    .filter((m) => cerradas >= m.cerradas)
    .reduce(
      (acc, { duraMs = 0, alarga = 1 }) => ({ duraMs: Math.max(acc.duraMs, duraMs), alarga: acc.alarga * alarga }),
      { duraMs: FISURA.duraMs, alarga: 1 },
    );
}

const topeEfecto = (e, fx, alarga) =>
  FISURA.acumula * (EFECTOS_FISURA[fx.id]?.dura ?? 0) * alarga * Math.max(0.5, 1 + bonosSindicato(e).fisuraDura + decreeBonuses(e).fissureDuration + modBonuses(e).fissureDuration + climateBonuses(e).fissureDuration + relicMarketBonuses(e).fissureDuration);

const hasProduction = (e) => Boolean((e?.previo?.porMinuto ?? 0) > 0 || NUMEROS.orden.some((c) => (e?.edificios?.[c] ?? 0) > 0));

export function voidReapReward(e, prod) {
  if (!Number.isFinite(prod) || !(prod > 0)) return 0;
  const bank = Number.isFinite(e?.grano) && e.grano > 0 ? e.grano : 0;
  return Math.max(prod * VACIO.siegaMinimo, Math.min(prod * VACIO.siegaMinutos, bank * VACIO.siegaParte));
}

function puedeConEstado(e, v, hab) {
  if (steelPathModifiers(e).noVoidSkills) return false;
  if (!hayVacio(e) || !Object.hasOwn(HABILIDADES_VACIO, hab)) return false;
  if (v.e < HABILIDADES_VACIO[hab].coste) return false;
  if (hab === "desgarro") return !e.fisura?.abierta;
  if (hab === "siega") return hasProduction(e);
  if (hab === "estasis") {
    const { alarga } = duraYAlarga(e.fisura?.cerradas ?? 0);
    return Boolean(e.fisura?.efectos?.some((fx) => fx.queda + 1 < topeEfecto(e, fx, alarga)));
  }
  if (hab === "pulso" && v.esc === "vazarin") return !v.vaz;
  if (hab === "pulso" && v.esc === "unairu") return (v.una ?? 0) < VACIO.unairuUsos;
  return true;
}

export function puedeLanzarAhora(e, hab) {
  return Boolean(e?.vacio && puedeConEstado(e, e.vacio, hab));
}

export function puedeLanzar(e, hab, ahora = Date.now()) {
  if (!e?.vacio) return false;
  const { v } = e.sindicato ? calculaAvanceVacio(e, ahora) : { v: { ...e.vacio } };
  return puedeConEstado(e, v, hab);
}

export function lanzaHabilidad(e, hab, ahora, { azar = Math.random, prod = 0, cortaCampo = null } = {}) {
  pasaVacio(e, ahora);
  if (!puedeConEstado(e, e.vacio, hab)) return { ok: false };
  const coste = HABILIDADES_VACIO[hab].coste;
  const riesgosa = (e.vacio.e - coste) < VACIO.sobrecargaUmbral || (e.vacio.ult > 0 && ahora >= e.vacio.ult && ahora - e.vacio.ult <= VACIO.cadenaMs);
  e.vacio.e -= coste;
  e.vacio.ult = ahora;
  let sobrecarga = false;
  if (riesgosa && azar() < VACIO.sobrecargaAzar) {
    e.vacio.sobre = VACIO.sobrecargaMs;
    sobrecarga = true;
  }
  const out = { ok: true, hab, escuela: e.vacio.esc, grano: 0, sobrecarga, fisuraAbierta: false, extendidoMs: 0, cortesRes: null };
  if (hab === "desgarro") {
    const { duraMs } = duraYAlarga(e.fisura?.cerradas ?? 0);
    e.fisura.abierta = { id: null, oleada: 0, quedan: 1, queda: duraMs };
    out.fisuraAbierta = true;
  } else if (hab === "siega") {
    out.grano = voidReapReward(e, prod);
  } else if (hab === "estasis") {
    const { alarga } = duraYAlarga(e.fisura?.cerradas ?? 0);
    for (const fx of e.fisura.efectos) {
      const tope = topeEfecto(e, fx, alarga);
      const sumaMs = Math.min(VACIO.estasisMaxMs, fx.queda * VACIO.estasisParte);
      const nuevo = Math.min(Math.max(fx.queda, tope), fx.queda + sumaMs);
      out.extendidoMs = Math.max(out.extendidoMs, nuevo - fx.queda);
      fx.queda = nuevo;
    }
  } else if (hab === "pulso") {
    if (e.vacio.esc === "madurai") e.vacio.mad = VACIO.maduraiDuraMs;
    else if (e.vacio.esc === "zenurik") e.vacio.zen = VACIO.zenurikDuraMs;
    else if (e.vacio.esc === "vazarin") e.vacio.vaz = true;
    else if (e.vacio.esc === "unairu") e.vacio.una = VACIO.unairuUsos;
    else if (e.vacio.esc === "naramon") {
      if (typeof cortaCampo === "function") out.cortesRes = cortaCampo();
      out.grano = prod * VACIO.naramonMinutos;
    }
  }
  return out;
}
