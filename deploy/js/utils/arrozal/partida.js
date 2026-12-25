import { CULTIVOS, DESBLOQUEOS_ROPA, MEJORAS, ORDEN_CULTIVOS, ORDEN_MEJORAS, ORDEN_ROPA, PALETAS_VISITA, PARCELAS_INICIO, POSICIONES, RANGO_MAXIMO } from "./reglas.js";
import { desbloqueados, desbloqueaRopa, partidaNueva, pedidoNuevo, VERSION_PARTIDA } from "./motor.js";

const VIDA_V1 = { G: 0, C: 250, I: 2000, O: 15000, S: 250000, N: 1.5e6, M: 6e6, R: 2e7, L: 2e7 };
const ANCHO_V1 = { 4: 2, 6: 3, 9: 3, 12: 4, 16: 4 };
const VOIDY_V1 = { 4: 2, 6: 3, 9: 5, 12: 7, 16: 9 };
const MANOS_V1 = 3;
const ALTERNAR_V2 = "*";
const DEVUELTO_V2 = 220;
const RECUERDOS = 20;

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
    lista: Math.min(p.lista, p.ini + CULTIVOS[p.c].min * 60000),
    gota: numero(p.gota, 0, 1) ? p.gota : 1,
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
    vida: Math.max(cruda.vida, CULTIVOS[abiertas.at(-1)].vida),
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
  if (!Array.isArray(v.parcelas) || ![v.t, v.vida, v.grano].every((n) => numero(n))) return null;
  const hay = desbloqueados(v.vida);
  const { alternar = 0, racha = 0, constancia = 0, cuaderno = 0, ...mejoras } = v.mejoras ?? {};
  const devuelto = alternar ? DEVUELTO_V2 : 0;
  const parcelas = v.parcelas.map((p, i) => {
    if (!p) return null;
    const plan = listaDe(p.plan, hay.length).filter((c) => hay.includes(c));
    const lista = plan.length ? plan : v.mano === ALTERNAR_V2 ? hay.slice(-2) : [v.mano];
    const [x, y] = POSICIONES[i] ?? [0, 0];
    return { c: lista[(x + y) % lista.length], viva: false, ini: v.t, lista: v.t, gota: 0, polo: p.polo };
  });
  return { ...v, version: VERSION_PARTIDA, grano: v.grano + devuelto, vida: v.vida + devuelto, parcelas, mano: parcelas.at(-1)?.c, mejoras: { ...mejoras, resiembra: 1, mezcla: cuaderno, lindes: racha, vecindad: constancia } };
}

const MUDANZAS = { 1: (v) => desdeV2(desdeV1(v) ?? {}), 2: desdeV2 };

function valida(cruda) {
  if (!cruda || typeof cruda !== "object") return null;
  const v = Object.hasOwn(MUDANZAS, cruda.version) ? MUDANZAS[cruda.version](cruda) : cruda;
  if (!v || v.version !== VERSION_PARTIDA) return null;
  if (![v.t, v.grano, v.vida].every((n) => numero(n))) return null;
  if (!entero(v.rango, 0, RANGO_MAXIMO) || !entero(v.formas) || !Array.isArray(v.parcelas)) return null;
  if (!numero(v.parcelas.length, PARCELAS_INICIO, POSICIONES.length)) return null;
  const parcelas = v.parcelas.map(parcelaValida);
  if (parcelas.includes(null)) return null;
  const e = {
    ...partidaNueva(v.t),
    libre: numero(v.libre) ? Math.min(v.libre, v.t + 5000) : v.t,
    molino: numero(v.molino, 0, v.t) ? v.molino : v.t,
    grano: Math.min(v.grano, v.vida),
    vida: v.vida,
    rango: v.rango,
    formas: v.formas,
    puntos: entero(v.puntos) ? v.puntos : 0,
    sellos: entero(v.sellos) ? v.sellos : 0,
    parcelas,
    siembras: entero(v.siembras) ? v.siembras : 0,
    pedidos: entero(v.pedidos) ? v.pedidos : 0,
    visita: visitaValida(v.visita),
    proximaVisita: numero(v.proximaVisita) ? v.proximaVisita : null,
    pistas: Array.isArray(v.pistas) ? v.pistas.filter((p) => typeof p === "string").slice(0, RECUERDOS) : [],
  };
  for (const id of ORDEN_MEJORAS) {
    const nivel = v.mejoras?.[id];
    if (id !== "rango" && id !== "parcela" && entero(nivel, 1, MEJORAS[id].tope)) e.mejoras[id] = nivel;
  }
  if (esCultivo(v.mano) && e.vida >= CULTIVOS[v.mano].vida) e.mano = v.mano;
  for (const c of ORDEN_CULTIVOS) {
    const cuenta = v.album?.[c];
    if (Array.isArray(cuenta) && cuenta.length === PALETAS_VISITA.length && cuenta.every((n) => entero(n))) e.album[c] = [...cuenta];
    const cosecha = v.cosechas?.[c];
    if (entero(cosecha, 1)) e.cosechas[c] = cosecha;
  }
  const prev = new Set(Array.isArray(v.ropa) ? v.ropa.filter((id) => Object.hasOwn(DESBLOQUEOS_ROPA, id)) : []);
  e.ropa = ORDEN_ROPA.filter((id) => prev.has(id));
  desbloqueaRopa(e);
  e.pedido = pedidoValido(v.pedido, e);
  return e;
}

export function abrePartida(texto) {
  try {
    return valida(JSON.parse(texto));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
