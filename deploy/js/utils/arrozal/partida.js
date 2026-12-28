import { MAX_CLIMATE_FISSURE_DURATION, sanitizeClimateState } from "./climate.js";
import { decreeBonuses, sanitizeDecreeState, syncDecreeMilestones } from "./decrees.js";
import { extractoresValidos, plantillasValidas, ultimoExtractorValido } from "./expediciones.js";
import { ventajasFisura } from "./fisuras.js";
import { sanitizeHybridState } from "./hybrids.js";
import { modBonuses, sanitizeModState } from "./mods.js";
import { desbloqueados, desbloqueaRopa, partidaNueva, pedidoNuevo, VERSION_PARTIDA } from "./motor.js";
import { desbloqueadosV3, desdeV3, VIDA_V3 } from "./mudanza_v3.js";
import { NUMEROS } from "./numeros.js";
import { CULTIVOS, DESBLOQUEOS_ROPA, EFECTOS_FISURA, FISURA, LOGROS, MEJORAS, MINUTO_ARROZAL, ORDEN_CULTIVOS, ORDEN_MEJORAS, ORDEN_ROPA, ORDEN_TERRENOS, PALETAS_VISITA, PARCELAS_INICIO, POSICIONES, RANGO_MAXIMO, TERRENO_INICIO } from "./reglas.js";
import { relicMarketBonuses, sanitizeRelicMarketState } from "./relic_market.js";
import { sanitizeSteelPathState } from "./steel_path.js";
import { sindicatoValido, vacioValido } from "./vacio.js";

const VIDA_V1 = { G: 0, C: 250, I: 2000, O: 15000, S: 250000, N: 1.5e6, M: 6e6, R: 2e7, L: 2e7 };
const ANCHO_V1 = { 4: 2, 6: 3, 9: 3, 12: 4, 16: 4 };
const VOIDY_V1 = { 4: 2, 6: 3, 9: 5, 12: 7, 16: 9 };
const MANOS_V1 = 3;
const ALTERNAR_V2 = "*";
const DEVUELTO_V2 = 220;
const RECUERDOS = 20;
const ESPERA_MAXIMA = (FISURA.esperaMinima + FISURA.esperaVariable) * MINUTO_ARROZAL;

const esCultivo = (c) => Object.hasOwn(CULTIVOS, c);
const numero = (n, min = 0, max = Number.MAX_VALUE) => Number.isFinite(n) && n >= min && n <= max;
const entero = (n, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isInteger(n) && n >= min && n <= max;
const listaDe = (lista, max) => (Array.isArray(lista) ? lista.filter(esCultivo).slice(0, max) : []);

function parcelaValida(p) {
  if (!p || !esCultivo(p.c) || !numero(p.ini) || !numero(p.lista) || p.lista < p.ini) return null;
  return {
    c: p.c,
    viva: p.viva === true,
    ini: p.ini,
    lista: Math.min(p.lista, p.ini + CULTIVOS[p.c].min * MINUTO_ARROZAL),
    polo: Boolean(p.polo),
    oro: p.oro === true,
  };
}

function visitaValida(v) {
  if (!v || !esCultivo(v.c) || !entero(v.paleta, 0, PALETAS_VISITA.length - 1) || !entero(v.semilla)) return null;
  const { golpes } = PALETAS_VISITA[v.paleta];
  return { c: v.c, paleta: v.paleta, especial: v.especial === true, semilla: v.semilla, golpes: entero(v.golpes, 1, golpes + 1) ? v.golpes : golpes };
}

function pedidoValido(p, e) {
  const lados = listaDe(p?.lados, 2);
  if (lados.length < 2 || !numero(p.lleva) || !numero(p.meta, 1)) return pedidoNuevo(e);
  return { lados, elegido: lados.includes(p.elegido) ? p.elegido : null, lleva: p.lleva, meta: p.meta };
}

function previoValido(p) {
  if (!p || typeof p !== "object" || !numero(p.porMinuto)) return null;
  const cultivos = Array.isArray(p.cultivos) ? [...new Set(p.cultivos)].filter(esCultivo) : [];
  return { porMinuto: p.porMinuto, cultivos };
}

const efectoDe = (id) => (Object.hasOwn(EFECTOS_FISURA, id) ? EFECTOS_FISURA[id] : null);

function efectoValido(x, alarga) {
  const { dura, faccion } = efectoDe(x?.id) ?? {};
  if (!dura || !numero(x.queda) || (faccion && !esCultivo(x.c))) return [];
  return [{ id: x.id, c: faccion ? x.c : null, queda: Math.min(x.queda, FISURA.acumula * dura * alarga) }];
}

function abiertaValida(a, duraMs) {
  const { oleadas = [0], grietas = 1, grietaMs = duraMs } = efectoDe(a?.id) ?? {};
  if (!a || (a.id !== null && !efectoDe(a.id)?.oleadas)) return null;
  const vale = entero(a.oleada, 0, oleadas.length - 1) && entero(a.quedan, 1, grietas) && numero(a.queda, 0, Math.max(grietaMs, FISURA.vuelveMs));
  return vale ? { id: a.id, oleada: a.oleada, quedan: a.quedan, queda: a.queda } : null;
}

function fisuraValida(f, nueva, durMult = 1) {
  if (!f || typeof f !== "object") return nueva;
  const cerradas = entero(f.cerradas) ? f.cerradas : 0;
  const { alarga, duraMs } = ventajasFisura(cerradas);
  const maxExtend = alarga * Math.max(1, durMult);
  const efectos = Array.isArray(f.efectos) ? f.efectos.flatMap((x) => efectoValido(x, maxExtend)) : [];
  return {
    falta: numero(f.falta, 0, ESPERA_MAXIMA) ? f.falta : nueva.falta,
    cerradas,
    ultima: efectoDe(f.ultima) ? f.ultima : null,
    efectos: efectos.filter((x, i) => efectos.findIndex(({ id }) => id === x.id) === i),
    reliquias: entero(f.reliquias, 0, FISURA.bolsillo) ? f.reliquias : 0,
    abierta: abiertaValida(f.abierta, duraMs),
    pagado: numero(f.pagado, 0, FISURA.topeMinutos) ? f.pagado : 0,
    cupo: numero(f.cupo, 0, FISURA.toquesSeguidos) ? f.cupo : 0,
  };
}

function parcelasV1(cruda) {
  const ancho = ANCHO_V1[cruda.parcelas.length];
  if (!ancho) return null;
  return POSICIONES.slice(0, cruda.parcelas.length).map(([x, y]) => {
    const p = cruda.parcelas[y * ancho + x];
    return p && { ...p, ini: cruda.t, lista: cruda.t };
  });
}

function desdeV1(cruda) {
  if (!Array.isArray(cruda.parcelas) || ![cruda.t, cruda.vida, cruda.grano].every((n) => numero(n))) return null;
  const parcelas = parcelasV1(cruda);
  if (!parcelas) return null;
  const abiertas = ORDEN_CULTIVOS.filter((c) => cruda.vida >= VIDA_V1[c]);
  const conVoidy = !entero(cruda.manos, 0, MANOS_V1 - 1);
  const { riego = 0, abono = 0, campana = 0 } = cruda.utiles ?? {};
  const devueltos = [riego, abono].reduce((s, n) => s + (entero(n, 0, 5) ? (n * (n + 1) * 2) / 2 : 0), 0);
  return {
    ...cruda,
    version: 2,
    vida: Math.max(cruda.vida, VIDA_V3[abiertas.at(-1)]),
    parcelas,
    puntos: cruda.formas,
    sellos: cruda.sellos + devueltos,
    mano: abiertas.length > 1 ? ALTERNAR_V2 : "G",
    mejoras: {
      voidy: conVoidy ? VOIDY_V1[parcelas.length] : 0,
      arrastre: conVoidy ? 1 : 0,
      campana,
    },
    pedido: null,
  };
}

function desdeV2(v) {
  if (!v || !Array.isArray(v.parcelas) || ![v.t, v.vida, v.grano].every((n) => numero(n))) return null;
  const hay = desbloqueadosV3(v.vida);
  const { alternar = 0, racha = 0, constancia = 0, cuaderno = 0, ...mejoras } = v.mejoras ?? {};
  const devuelto = alternar ? DEVUELTO_V2 : 0;
  const parcelas = v.parcelas.map((p, i) => {
    if (!p) return null;
    const plan = listaDe(p.plan, hay.length).filter((c) => hay.includes(c));
    const lista = plan.length ? plan : v.mano === ALTERNAR_V2 ? hay.slice(-2) : [v.mano];
    const [x, y] = POSICIONES[i] ?? [0, 0];
    return { c: lista[(x + y) % lista.length], viva: true, ini: v.t, lista: v.t, polo: p.polo };
  });
  return { ...v, version: 3, grano: v.grano + devuelto, vida: v.vida + devuelto, parcelas, mano: parcelas.at(-1)?.c, mejoras: { ...mejoras, resiembra: 1, mezcla: cuaderno, lindes: racha, vecindad: constancia } };
}

const MUDANZAS = {
  1: (v) => desdeV3(desdeV2(desdeV1(v))),
  2: (v) => desdeV3(desdeV2(v)),
  3: desdeV3,
};

function campoValido(lista) {
  if (!Array.isArray(lista) || !numero(lista.length, PARCELAS_INICIO, POSICIONES.length)) return null;
  const parcelas = lista.map(parcelaValida);
  return parcelas.includes(null) ? null : parcelas;
}

function camposValidos(v) {
  const dondePedido = v.donde == null ? TERRENO_INICIO : Object.hasOwn(NUMEROS.terrenos, v.donde) ? v.donde : null;
  const campos = {};
  if (v.guardados && typeof v.guardados === "object") {
    for (const t of ORDEN_TERRENOS) {
      if (t === dondePedido || !Object.hasOwn(v.guardados, t)) continue;
      const c = campoValido(v.guardados[t]);
      if (c) campos[t] = c;
    }
  }
  if (dondePedido) {
    const actual = campoValido(v.parcelas);
    if (actual) campos[dondePedido] = actual;
  }
  if (!Object.keys(campos).length) return null;
  campos[TERRENO_INICIO] ??= partidaNueva(v.t).parcelas;
  const donde = dondePedido && campos[dondePedido] ? dondePedido : TERRENO_INICIO;
  const guardados = Object.fromEntries(ORDEN_TERRENOS.filter((t) => t !== donde && campos[t]).map((t) => [t, campos[t]]));
  const terrenos = Object.fromEntries(ORDEN_TERRENOS.filter((t) => campos[t]).map((t) => [t, campos[t].length]));
  return { donde, parcelas: campos[donde], guardados, terrenos };
}

function valida(cruda) {
  if (!cruda || typeof cruda !== "object") return null;
  const v = Object.hasOwn(MUDANZAS, cruda.version) ? MUDANZAS[cruda.version](cruda) : cruda;
  if (!v || v.version !== VERSION_PARTIDA) return null;
  if (![v.t, v.grano, v.vida].every((n) => numero(n))) return null;
  if (!entero(v.rango, 0, RANGO_MAXIMO) || !entero(v.formas)) return null;
  const campos = camposValidos(v);
  if (!campos) return null;
  const e = {
    ...partidaNueva(v.t),
    maxT: numero(v.maxT) ? Math.max(v.t, v.maxT) : v.t,
    libre: numero(v.libre) ? Math.min(v.libre, v.t + 5000) : v.t,
    grano: Math.min(v.grano, v.vida),
    vida: v.vida,
    rango: v.rango,
    formas: v.formas,
    puntos: entero(v.puntos) ? v.puntos : 0,
    sellos: entero(v.sellos) ? v.sellos : 0,
    ...campos,
    manos: entero(v.manos, 0, NUMEROS.manos.pide.length) ? v.manos : 0,
    abonos: entero(v.abonos, 0, NUMEROS.abonos.tope) ? v.abonos : 0,
    previo: previoValido(v.previo),
    siembras: entero(v.siembras) ? v.siembras : 0,
    pedidos: entero(v.pedidos) ? v.pedidos : 0,
    visita: visitaValida(v.visita),
    proximaVisita: numero(v.proximaVisita) ? v.proximaVisita : null,
    logros: Array.isArray(v.logros) ? [...new Set(v.logros)].filter((id) => Object.hasOwn(LOGROS, id)) : [],
    pistas: Array.isArray(v.pistas) ? v.pistas.filter((p) => typeof p === "string").slice(0, RECUERDOS) : [],
  };
  for (const c of NUMEROS.orden) {
    const n = v.edificios?.[c];
    if (entero(n)) e.edificios[c] = n;
    const nivel = v.niveles?.[c];
    if (entero(nivel, 0, NUMEROS.niveles.pide.length)) e.niveles[c] = nivel;
    const max = v.maximos?.[c];
    e.maximos[c] = Math.max(e.edificios[c], entero(max) ? max : 0);
    if (c !== NUMEROS.cuadrillas.edificio && v.cuadrillas?.[c] === 1) e.cuadrillas[c] = 1;
  }
  for (let i = 0; i < NUMEROS.pactos.pares.length; i++) {
    const grado = v.pactos?.[i];
    if (entero(grado, 1, NUMEROS.pactos.pide.length)) e.pactos[i] = grado;
  }
  for (const id of ORDEN_MEJORAS) {
    const nivel = v.mejoras?.[id];
    if (id !== "rango" && id !== "parcela" && entero(nivel, 1, MEJORAS[id].tope)) e.mejoras[id] = nivel;
  }
  if (esCultivo(v.mano) && desbloqueados(e).includes(v.mano)) e.mano = v.mano;
  for (const c of ORDEN_CULTIVOS) {
    const cuenta = v.album?.[c];
    if (Array.isArray(cuenta) && cuenta.length === PALETAS_VISITA.length && cuenta.every((n) => entero(n))) e.album[c] = [...cuenta];
    const cosecha = v.cosechas?.[c];
    if (entero(cosecha, 1)) e.cosechas[c] = cosecha;
  }
  const prev = new Set(Array.isArray(v.ropa) ? v.ropa.filter((id) => Object.hasOwn(DESBLOQUEOS_ROPA, id)) : []);
  e.ropa = ORDEN_ROPA.filter((id) => prev.has(id));
  desbloqueaRopa(e);
  e.decrees = sanitizeDecreeState(v.decrees);
  syncDecreeMilestones(e);
  e.mods = sanitizeModState(v.mods);
  e.climate = sanitizeClimateState(v.climate, e.maxT);
  e.relicMarket = sanitizeRelicMarketState(v.relicMarket, e, e.maxT);
  e.hybrids = sanitizeHybridState(v.hybrids);
  e.steelPath = sanitizeSteelPathState(v.steelPath);
  e.fisura = fisuraValida(v.fisura, e.fisura, 1 + decreeBonuses(e).fissureDuration + modBonuses(e).fissureDuration + (e.climate?.attuned ? MAX_CLIMATE_FISSURE_DURATION : 0) + relicMarketBonuses(e).fissureDuration);
  e.pedido = pedidoValido(v.pedido, e);
  e.vacio = vacioValido(v.vacio, v.t);
  e.sindicato = sindicatoValido(v.sindicato, v.t);
  e.extractores = extractoresValidos(v.extractores, e);
  e.ultimoExtractor = ultimoExtractorValido(v.ultimoExtractor);
  e.plantillas = plantillasValidas(v.plantillas);
  return e;
}

function leeTexto(texto) {
  try {
    return JSON.parse(texto);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export function versionPartida(texto) {
  const v = leeTexto(texto)?.version;
  return entero(v, 1) ? v : null;
}

export const abrePartida = (texto) => valida(leeTexto(texto));
export const esPartidaFutura = (texto) => (versionPartida(texto) ?? 0) > VERSION_PARTIDA;
