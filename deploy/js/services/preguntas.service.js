import { state } from "../state.js";
import { TEXTS, TIER_URLS } from "../config.js";
import { OBJETOS_TEXTS } from "../assets/objetos_texts.js";
import { PREGUNTAS_TEXTS } from "../assets/preguntas_texts.js";
import { cargaJson } from "../repositories/json.repository.js";
import { armaMensajeLFG } from "../utils/chat_link.js";
import { creaMotorPreguntas, limpiaPregunta } from "../utils/preguntas/motor_preguntas.js";
import { agrupaFuentes, esCompra, lugarDeFuente, lugarDeTexto, repetidorVisible } from "../utils/preguntas/lugares.js";
import { dropProbability } from "../utils/inventory/relic_drop_odds.utils.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { fmtFecha, fmtNumero, fmtRestante } from "../utils/formato.js";
import { iconoItem, iconoObjeto } from "../utils/iconos_items.js";
import { inicioSemana } from "../utils/semana_wf.js";
import { getSlug } from "../utils/slugs.utils.js";
import { getRelicStatus, getRequiredCount, getSetName } from "../utils/ui_utils.js";
import { ducadosDePieza } from "../utils/inventory/catalog_parts.js";
import { getRelicCounts } from "../utils/inventory/relic_counts.js";
import { esFamilia, esTema, recursoExplicado, respondeFamilia, respondeOrigen, respondeTema, temasDe, tieneOrigen, tituloTema, vaATienda } from "./adversarios.service.js";
import { cargaFarmeo, farmeoDeRecurso, recursosPara } from "./farmeo.service.js";
import { fetchTradersData } from "./farms/traders.service.js";
import { cargaVendedores, stockDeLaSemana } from "./farms/vendedores_semanales.service.js";
import { MEMORY_CACHE, ensurePriceSnapshot, getPriceValue, getSnapshotAge } from "./market/prices.service.js";
import { serverNow } from "./server_clock.service.js";

const RUTA_FUENTES = "assets/json/fuentes_objetos.json";
const MAX_SITIOS = 6;
const MAX_RELIQUIAS = 8;
const SEMANA = 7 * 86400000;
const BARO = { id: "baro", nombre: { es: "Baro Ki'Teer", en: "Baro Ki'Teer" }, alias: ["Baro", "Kiteer"] };
const VARZIA = { id: "varzia", nombre: { es: "Varzia", en: "Varzia" } };

let fuentes = null;
let vendedores = [];
let avisos = [];
let motor = null;
let objetos = new Map();
let firma = "";
let recetas = {};
let viajeros = null;
let ventas = new Map();

const idioma = () => (PREGUNTAS_TEXTS[state.currentLang] ? state.currentLang : "en");
export const textosPreguntas = () => PREGUNTAS_TEXTS[idioma()];

function conExplicados(recursos) {
  const explicados = Object.entries(OBJETOS_TEXTS.es).map(([n, { s }]) => [n, { s, ...recursos[n], explicado: true, objeto: !recursos[n] }]);
  return { ...recursos, ...Object.fromEntries(explicados) };
}

function indiceDe(lista) {
  const indice = new Map((state.allRelicNames || []).map((n) => [n, { n, k: "reliquia" }]));
  for (const o of lista) {
    for (const nombre of [o.n, o.k === "recurso" && fuentes.recursos[o.n].s]) if (nombre && !indice.has(nombre)) indice.set(nombre, o);
  }
  return indice;
}

export async function preparaPreguntas() {
  ensurePriceSnapshot();
  fetchTradersData().then((datos) => { viajeros = datos; });
  const [json, semanales, farmeo] = await Promise.all([cargaJson(RUTA_FUENTES).catch(() => null), cargaVendedores(), cargaFarmeo()]);
  recetas = farmeo?.recetas || {};
  ventas = new Map();
  const nombres = state.allRelicNames || [];
  if (!json || !nombres.length) return null;
  const nueva = [nombres.length, Object.keys(state.setsDatabase || {}).length, semanales?.version, semanales?.vendedores?.length].join("|");
  if (motor && nueva === firma) return motor;
  fuentes = { ...json, recursos: conExplicados(json.recursos) };
  vendedores = semanales?.vendedores || [];
  avisos = semanales?.avisos || [];
  const sets = Object.fromEntries(Object.entries(state.setsDatabase || {}).filter(([s, piezas]) => Array.isArray(piezas) && !/Forma/.test(s)));
  motor = creaMotorPreguntas({
    reliquias: nombres,
    activas: new Set(nombres.filter((n) => getRelicStatus(n).key === "active")),
    sets,
    primes: json.primes,
    normales: json.normales,
    recursos: fuentes.recursos,
    vendedores: [...vendedores, BARO, VARZIA],
  });
  firma = nueva;
  objetos = indiceDe(motor.objetos);
  return motor;
}

export const objetoDe = (nombre) => objetos.get(nombre) || objetos.get(nombre.replace(/ Blueprint$/, ""));
const esObjeto = (o) => o.k === "recurso" && Boolean(fuentes?.recursos[o.n]?.objeto);
export const claseDe = (o) => textosPreguntas().clases[esObjeto(o) ? "objeto" : o.k];

export function mensajeDeLFG(o) {
  if (o?.k !== "lfg" || !o.lfg) return "";
  if (o.lfg.activity === "radshare" && !String(o.lfg.extra || "").trim()) return "";
  return armaMensajeLFG(o.lfg, TEXTS[idioma()]);
}

export function nombreVisible(o) {
  if (o.k === "lfg") return TEXTS[idioma()]?.lfgOpts?.[o.lfg?.activity] || o.lfg?.activity || o.n;
  if (o.k === "recurso" && idioma() === "es") return fuentes?.recursos[o.n]?.s || o.n;
  if (o.k === "vendedor") return [...vendedores, BARO, VARZIA].find((v) => v.id === o.id)?.nombre[idioma()] || o.n;
  return o.n.replace(/ Blueprint$/, "");
}

export function iconoReliquia(nombre) {
  const era = String(nombre).trim().split(/\s+/)[0].toLowerCase();
  return TIER_URLS[era.charAt(0).toUpperCase() + era.slice(1)] || "assets/relic.webp";
}

export function imagenDe(o) {
  if (o.k === "vendedor" || o.k === "tema") return "";
  if (o.k === "apartado") return "assets/fissureicon.webp";
  if (o.k === "lfg") return "assets/lfg.webp";
  if (o.k === "reliquia") return iconoReliquia(o.n);
  if (o.k === "recurso") return fuentes?.recursos[o.n]?.i || "";
  return iconoObjeto(o.de || o.n);
}

export function imagenDeFila(nombre) {
  const set = getSetName(nombre).replace(/ Set$/, "");
  if (set !== "Otros") return iconoObjeto(set);
  const suelto = nombre.replace(/^[\d,]+X /i, "").replace(/ Blueprint$/, "");
  const recurso = fuentes?.recursos[suelto];
  return recurso ? recurso.i || "" : iconoObjeto(suelto);
}

export function preguntaVisible(tipo, o) {
  if (o.k === "lfg") return "lfg";
  if (o.k === "tema") return o.n;
  if (o.k === "vendedor") return o.id === "baro" ? "baro" : "vendedor";
  const sinReceta = tipo === "recursos" && (o.k === "recurso" || (tieneOrigen(o) && !recetas[o.n]));
  if (sinReceta || (tipo === "precio" && o.k === "arma")) return preguntaVisible("donde", o);
  if (tipo === "tengo" && o.k === "set") return "faltan";
  if (tipo !== "donde") return tipo;
  if (o.k === "recurso") return esObjeto(o) ? "como" : "hay";
  return o.k === "reliquia" || o.k === "pieza" || o.k === "piezaNormal" ? "donde" : "como";
}

const enReliquias = (n) => state.itemsDatabase?.[n]?.length > 0;
const vigente = (o) => {
  const datos = viajeros?.[o.id === "baro" ? "baro" : "vault"];
  return datos && Date.parse(datos.expiry) > serverNow() ? datos : null;
};

function slugsDe(o) {
  if (o.k === "reliquia") return [slugReliquia(o.n)];
  return o.k === "set" ? [`${o.n} Set`, ...(state.setsDatabase[o.n] || [])].map((n) => getSlug(n)) : [getSlug(o.n)];
}

function seVende(o) {
  const clave = `${state.currentLang}|${o.n}`;
  if (!ventas.has(clave)) ventas.set(clave, filasQuienVende(o, textosPreguntas()).length > 0);
  return ventas.get(clave);
}

function tieneSitio(o) {
  if (o.k === "reliquia") {
    const { key, title } = getRelicStatus(o.n);
    return key !== "active" || Boolean(title || fuentes.requiem[o.n.toUpperCase()] || state.relicSourcesDatabase?.[o.n]?.length);
  }
  if (o.k === "recurso") {
    const r = fuentes.recursos[o.n];
    return Boolean(r[idioma()] || r.l || recursoExplicado(o.n, idioma()) || recetas[o.n] || enReliquias(o.n) || enReliquias(`${o.n} Blueprint`) || seVende(o));
  }
  if (o.k === "raro") return false;
  if (tieneOrigen(o)) return true;
  if (o.k === "pieza") return enReliquias(o.n) || Boolean(sitioNormal(o)?.l);
  if (o.k === "set" && (state.setsDatabase[o.n] || []).some(enReliquias)) return true;
  return !deNormal(o, textosPreguntas()).sinDato;
}

export function tieneRespuesta(q, o) {
  if (q === "fisuras" || q === "lfg" || esTema(q)) return true;
  if (o.id === "baro" || o.id === "varzia") return Boolean(vigente(o));
  if (o.k === "vendedor") return deSemanal(o, textosPreguntas()).bloques.length > 0;
  if (q === "precio") return slugsDe(o).some((slug) => MEMORY_CACHE.get(slug) > 0);
  if (q === "recursos") return Boolean(recetas[o.n]);
  if (q === "contenido") return state.relicsDatabase?.[o.n]?.length > 0;
  if (q === "tengo" || q === "faltan") return hayInventario();
  if (q === "ducados") return o.k === "set" ? (state.setsDatabase[o.n] || []).some(ducadosDePieza) : ducadosDePieza(o.n) > 0;
  return q === "quien" && !tieneOrigen(o) ? seVende(o) : tieneSitio(o);
}

export function preguntasDe(o) {
  if (o.k === "lfg") return ["lfg"];
  if (o.k === "apartado") return ["fisuras"];
  if (o.k === "tema") return temasDe(o);
  const principal = preguntaVisible("donde", o);
  const otras = { reliquia: ["contenido", "precio"], set: ["recursos", "precio"], pieza: ["precio"], warframe: ["recursos"], arma: ["recursos"] }[o.k] || [];
  return [principal, ...temasDe(o), ...otras].filter((q) => tieneRespuesta(q, o));
}

export const tituloPregunta = (q, o) => (esTema(q) ? tituloTema(q, idioma()) : plantilla(textosPreguntas().preguntas[q], { n: nombreVisible(o) }));

const pct = (n) => `${fmtNumero(n, { maximumFractionDigits: 2 })} %`;
const fecha = (v) => fmtFecha(v, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function piezaCorta(set, pieza, t) {
  const resto = pieza.startsWith(`${set} `) ? pieza.slice(set.length + 1) : pieza;
  const base = resto.replace(/ ?Blueprint$/i, "");
  return base ? t.piezas[base.toLowerCase()] || base : t.plano;
}

function piezaFabricada(clave, t) {
  const base = clave.replace(/ ?blueprint$/i, "");
  if (!base) return clave ? t.plano : t.sitios;
  const nombre = t.piezas[base.toLowerCase()] || base;
  return base === clave ? nombre : plantilla(t.planoDe, { n: nombre });
}

function bloqueSitios(titulo, { l = [], n = l.length }, t) {
  const filas = l.map(([sitio, prob]) => ({ n: lugarDeTexto(sitio, t, idioma()), ...(esCompra(sitio, prob) ? {} : { v: pct(prob) }) }));
  return { titulo, filas, mas: n - l.length };
}

function reliquiasDe(pieza) {
  const visibles = [];
  let guardadas = 0;
  for (const { relic } of state.itemsDatabase?.[pieza] || []) {
    const { key, text } = getRelicStatus(relic);
    if (key === "vaulted") guardadas++;
    else visibles.push({ n: relic, key, text });
  }
  visibles.sort((a, b) => Number(b.key === "active") - Number(a.key === "active") || a.n.localeCompare(b.n, undefined, { numeric: true }));
  return { visibles, guardadas, cae: visibles.some((r) => r.key === "active") };
}

function filaReliquias(nombre, pieza, t) {
  const { visibles, guardadas, cae } = reliquiasDe(pieza);
  const fila = { n: nombre, reliquias: visibles.slice(0, MAX_RELIQUIAS), cae };
  const sobran = visibles.length - fila.reliquias.length;
  const notas = [];
  if (sobran > 0) notas.push(plantilla(t.masReliquias, { n: sobran }));
  if (guardadas) notas.push(plantilla(visibles.length ? t.yEnBoveda : t.enBoveda, { n: guardadas }));
  if (!visibles.length && !guardadas) notas.push(t.sinReliquia);
  return { ...fila, nota: notas.join(", ") };
}

async function filaPrecio(rotulo, nombre, slug, t) {
  const p = await getPriceValue(nombre, slug);
  return { n: rotulo, v: p > 0 ? `${fmtNumero(p)} pl` : t.sinPrecio, precio: true };
}

async function conEdadDePrecio(bloques, lineas, t) {
  await ensurePriceSnapshot();
  const ms = getSnapshotAge();
  return { lineas, bloques, nota: ms === null ? "" : plantilla(t.precioDe, { n: fmtRestante(ms, { segundos: false }) }) };
}

const slugReliquia = (n) => `${getSlug(n)}_relic`;

async function deReliquia(q, o, t) {
  if (q === "precio") return conEdadDePrecio([{ filas: [await filaPrecio(o.n, o.n, slugReliquia(o.n), t)] }], [], t);
  if (q === "contenido") {
    const drops = state.relicsDatabase[o.n] || [];
    const filas = drops.map((d) => ({ n: d.name, prob: dropProbability(d, drops, "intact") * 100 })).sort((a, b) => a.prob - b.prob);
    return { bloques: [{ titulo: t.contenido, filas: filas.map((f) => ({ n: f.n, v: pct(f.prob), img: imagenDeFila(f.n) })) }] };
  }
  const { key, text, title } = getRelicStatus(o.n);
  const estado = { key, text };
  const fija = fuentes.requiem[o.n.toUpperCase()];
  if (fija) return { estado, bloques: [bloqueSitios(t.sitios, fija, t)] };
  const sitios = agrupaFuentes(state.relicSourcesDatabase?.[o.n] || []);
  const lineas = [{ aya: t.aya, palladino: t.palladino, vaulted: t.noCae, catulast: title }[key], key !== "catulast" && title].filter(Boolean);
  if (!sitios.length) return { estado, lineas: lineas.length ? lineas : [t.sinFuente], sinDato: !lineas.length };
  const filas = sitios.slice(0, MAX_SITIOS).map((f) => ({ n: lugarDeFuente(f, t, idioma()), v: pct(f.chance) }));
  return { estado, lineas: key === "vaulted" ? [] : lineas, bloques: [{ titulo: t.sitios, filas, mas: sitios.length - filas.length }] };
}

async function deSet(q, o, t) {
  const piezas = state.setsDatabase[o.n] || [];
  if (q === "precio") {
    const filas = await Promise.all([
      filaPrecio(t.setCompleto, `${o.n} Set`, getSlug(`${o.n} Set`), t),
      ...piezas.map(async (p) => ({ ...(await filaPrecio(piezaCorta(o.n, p, t), p, getSlug(p), t)), objeto: p })),
    ]);
    return conEdadDePrecio([{ filas }], [], t);
  }
  const filas = piezas.map((p) => filaReliquias(piezaCorta(o.n, p, t), p, t));
  if (filas.every((f) => f.nota === t.sinReliquia) && fuentes.normales[o.n]) return deNormal(o, t);
  const faltan = filas.filter((f) => !f.cae).length;
  return { lineas: [faltan ? plantilla(t.faltan, { n: faltan, m: filas.length }) : t.todasCaen], bloques: [{ filas }] };
}

function sitioNormal(o) {
  const parte = o.n.slice(o.de.length + 1).toLowerCase();
  const piezas = fuentes.normales[o.de]?.p;
  return piezas?.[parte] || piezas?.[parte.replace(/ blueprint$/, "")];
}

async function dePieza(q, o, t) {
  if (q === "precio") return conEdadDePrecio([{ filas: [await filaPrecio(nombreVisible(o), o.n, getSlug(o.n), t)] }], [], t);
  const fila = filaReliquias(t.reliquias, o.n, t);
  const normal = sitioNormal(o);
  if (fila.nota === t.sinReliquia && normal?.l) return { bloques: [bloqueSitios(t.sitios, normal, t)] };
  return { bloques: [{ filas: [fila] }] };
}

function deNormal(o, t) {
  const base = fuentes.normales[o.de || o.n];
  const nombreFuentes = (f) => f.map((k) => t.fuentes[k]).join(", ");
  const parte = o.k === "piezaNormal" ? o.n.slice(o.de.length + 1) : null;
  const piezas = Object.entries(base?.p || {}).filter(([k]) => !parte || k === parte);
  if (parte && !piezas.length) return { lineas: [t.sinFuente], sinDato: true };
  const directas = piezas.filter(([, v]) => v.f).map(([k, v]) => ({ n: piezaFabricada(k, t), v: nombreFuentes(v.f) }));
  if (base?.f && !parte) directas.unshift({ n: base.k === "warframe" && base.p ? t.plano : t.sitio, v: nombreFuentes(base.f) });
  const bloques = piezas.filter(([, v]) => v.l).map(([k, v]) => bloqueSitios(piezaFabricada(k, t), v, t));
  if (directas.length) bloques.unshift({ filas: directas });
  return bloques.length ? { bloques } : { lineas: [t.sinFuente], sinDato: true };
}

function filasQuienVende(o, t) {
  const buscado = limpiaPregunta(o.n.replace(/ Blueprint$/, ""));
  const es = (i) => limpiaPregunta(i.nombre.en.replace(/ Blueprint$/, "")) === buscado;
  const ms = serverNow();
  const filas = [];
  for (const v of vendedores) {
    const n = `${v.nombre[idioma()]}, ${v.lugar[idioma()]}`;
    const { fijos, posible } = stockDeLaSemana(v, ms, avisos);
    const semana = (v.ciclo || []).findIndex((_, k) => stockDeLaSemana(v, ms + k * SEMANA, avisos).exacto.flat().some(es));
    if (semana === 0) filas.push({ n, v: t.semana });
    else if (semana > 0) filas.push({ n, v: plantilla(t.vuelve, { n: fmtFecha(inicioSemana(ms + semana * SEMANA), { day: "numeric", month: "long", timeZone: "UTC" }) }) });
    if (fijos.some(es)) filas.push({ n, v: t.siempre });
    else if (posible.some(es)) filas.push({ n, v: t.quiza });
  }
  return filas;
}

async function baroPresente() {
  viajeros = await fetchTradersData();
  const baro = vigente(BARO);
  return baro && Date.parse(baro.activation) <= serverNow() ? baro : null;
}

const deFamilia = async (q) => respondeFamilia(q, idioma(), await baroPresente());

async function deArma(o, t) {
  const { lineas, bloques } = await respondeOrigen(o, idioma(), await baroPresente());
  const detalle = deNormal(o, t).bloques?.filter((b) => b.titulo) || [];
  return { lineas, bloques: [...bloques, ...detalle] };
}

async function deRecurso(o, t) {
  const r = fuentes.recursos[o.n];
  const explicado = recursoExplicado(o.n, idioma());
  const bloques = explicado ? [explicado] : [];
  if (r[idioma()]) bloques.push({ titulo: t.ubicacion, filas: [{ n: r[idioma()] }] });
  if (r.l) bloques.push(bloqueSitios(t.sitios, r, t));
  const farmeo = await farmeoDeRecurso(o.n, fuentes.recursos, idioma(), imagenDeFila);
  bloques.push(...farmeo.bloques);
  const pieza = [o.n, `${o.n} Blueprint`].find(enReliquias);
  if (pieza) bloques.push({ filas: [filaReliquias(t.reliquias, pieza, t)] });
  const venta = filasQuienVende(o, t);
  if (venta.length) bloques.push({ titulo: t.semanales, filas: venta });
  return bloques.length ? { ...farmeo, bloques } : { lineas: [t.sinFuente], sinDato: true };
}

async function deRecursosPara(o, t) {
  const piezas = o.k === "set" ? (await deSet("como", o, t)).bloques?.[0].filas.filter((f) => f.reliquias) : [];
  return recursosPara(o.n, fuentes.recursos, idioma(), imagenDeFila, piezas);
}

function deQuien(o, t) {
  if (o.k === "reliquia") {
    const { key } = getRelicStatus(o.n);
    if (key === "aya") return { lineas: [t.aya] };
    if (key === "palladino") return { lineas: [t.palladino] };
  }
  if (!vendedores.length) return { lineas: [t.sinVendedor], sinDato: true };
  const filas = filasQuienVende(o, t);
  return filas.length ? { bloques: [{ filas }] } : { lineas: [t.nadie], sinDato: true };
}

async function deViajero(o, t) {
  viajeros = await fetchTradersData();
  const datos = vigente(o);
  const ahora = serverNow();
  if (!datos) return { lineas: [t.sinVendedor], sinDato: true };
  const sitio = { n: t.sitio, v: repetidorVisible(datos.location, t, idioma()) };
  if (o.id === "varzia") {
    const reliquias = [...(state.activeResurgenceList || [])]
      .map((n) => state.allRelicNames.find((r) => r.toUpperCase() === n))
      .filter(Boolean)
      .map((n) => ({ n, key: "aya", text: getRelicStatus(n).text }));
    return { bloques: [{ filas: [{ n: t.hasta, v: fecha(datos.expiry) }, sitio, ...(reliquias.length ? [{ n: t.reliquias, reliquias }] : [])] }] };
  }
  const dentro = Date.parse(datos.activation) <= ahora;
  const filas = [...(dentro ? [] : [{ n: t.llega, v: fecha(datos.activation) }]), { n: t.seVa, v: fecha(datos.expiry) }, sitio];
  return { bloques: [{ filas }], nota: dentro ? t.baroDentro : t.baroStock };
}

function deSemanal(o, t) {
  const v = vendedores.find((x) => x.id === o.id);
  const fila = (i) => ({
    n: `${i.nombre[idioma()]}${i.cantidad ? ` x${fmtNumero(i.cantidad)}` : ""}`,
    objeto: i.nombre.en,
    img: iconoItem(i) || imagenDeFila(i.nombre.en),
    ...(i.coste ? { v: `${fmtNumero(i.coste.cantidad)} ${i.coste.moneda?.[idioma()] || ""}`.trim() } : {}),
  });
  const { exacto, fijos, posible, sinConfirmar } = stockDeLaSemana(v, serverNow(), avisos);
  const bloques = [[t.semana, exacto.flat()], [t.siempre, fijos], [t.quiza, posible]]
    .filter(([, lista]) => lista.length)
    .map(([titulo, lista]) => ({ titulo, filas: lista.map(fila) }));
  return { lineas: [v.lugar[idioma()], sinConfirmar && t.sinConfirmar].filter(Boolean), bloques };
}

const hayInventario = () => state.inventory?.length > 0 || Object.values(state.primeInventory || {}).some((n) => n > 0);

function deInventario(q, o, t) {
  if (!hayInventario()) return { lineas: [t.inventarioVacio], sinDato: true };
  const nota = t.segunInventario;
  if (q === "tengo") {
    const n = o.k === "reliquia" ? getRelicCounts()[o.n] : state.primeInventory?.[o.n];
    return { bloques: [{ filas: [{ n: nombreVisible(o), v: `x${fmtNumero(n || 0)}` }] }], nota };
  }
  const piezas = (state.setsDatabase[o.n] || []).map((p) => ({ n: piezaCorta(o.n, p, t), objeto: p, hay: state.primeInventory?.[p] || 0, pide: getRequiredCount(o.n, p) }));
  const faltan = piezas.filter((p) => p.hay < p.pide).length;
  return {
    lineas: [faltan ? plantilla(t.meFaltan, { n: faltan, m: piezas.length }) : t.tienesTodas],
    bloques: [{ filas: piezas.map((p) => ({ n: p.n, objeto: p.objeto, v: `${fmtNumero(p.hay)} / ${fmtNumero(p.pide)}` })) }],
    nota,
  };
}

function deDucados(o, t) {
  if (o.k === "pieza") {
    const n = ducadosDePieza(o.n);
    return n ? { bloques: [{ filas: [{ n: nombreVisible(o), v: fmtNumero(n) }] }] } : { lineas: [t.sinDucados], sinDato: true };
  }
  const piezas = (state.setsDatabase[o.n] || []).map((p) => ({ n: piezaCorta(o.n, p, t), objeto: p, v: ducadosDePieza(p), veces: getRequiredCount(o.n, p) }));
  if (!piezas.some((p) => p.v)) return { lineas: [t.sinDucados], sinDato: true };
  const filas = piezas.map((p) => ({ n: p.veces > 1 ? `${p.n} x${p.veces}` : p.n, objeto: p.objeto, v: fmtNumero(p.v * p.veces) }));
  return { bloques: [{ filas: [...filas, { n: t.totalDucados, v: fmtNumero(piezas.reduce((s, p) => s + p.v * p.veces, 0)) }] }] };
}

function deLFG(o, t) {
  const msg = mensajeDeLFG(o);
  if (!msg) return { lineas: [t.nose.falta_reliquia], sinDato: true };
  return { lineas: [msg], copiar: msg };
}

function destinoDe(o) {
  if (o.k === "lfg") return { tab: "lfg", lfg: o.lfg };
  if (o.k === "apartado") return { tab: "relic", fisuras: true };
  if (o.k === "reliquia") return { tab: "relic", ctx: o.n };
  if (o.k === "set" || o.k === "pieza") return { tab: "set", ctx: o.de || o.n };
  if (o.k === "vendedor") return { tab: "bounties", ctx: o.id === "baro" || o.id === "varzia" ? "traders" : "weekly", vendedor: o.id };
  return vaATienda(o) ? { tab: "bounties", ctx: "weapons" } : null;
}

function cuerpoDe(q, o, t) {
  if (o.k === "lfg") return deLFG(o, t);
  if (esFamilia(q)) return deFamilia(q);
  if (esTema(q)) return respondeTema(q, idioma());
  if (o.k === "apartado") return { lineas: [t.dondeFisuras] };
  if (o.k === "vendedor") return vendedores.some((v) => v.id === o.id) ? deSemanal(o, t) : deViajero(o, t);
  if (q === "tengo" || q === "faltan") return deInventario(q, o, t);
  if (q === "ducados") return deDucados(o, t);
  if (q === "recursos") return deRecursosPara(o, t);
  if (tieneOrigen(o) && q !== "precio" && !(o.k === "pieza" && sitioNormal(o)?.l)) return deArma(o, t);
  if (q === "quien") return deQuien(o, t);
  if (o.k === "reliquia") return deReliquia(q, o, t);
  if (o.k === "set") return deSet(q, o, t);
  if (o.k === "pieza") return dePieza(q, o, t);
  if (o.k === "recurso") return deRecurso(o, t);
  return o.k === "raro" ? { lineas: [t.sinReliquia] } : deNormal(o, t);
}

export async function respondePregunta(q, o) {
  const cuerpo = await cuerpoDe(q, o, textosPreguntas());
  return { titulo: tituloPregunta(q, o), estado: null, lineas: [], bloques: [], nota: "", sinDato: false, destino: destinoDe(o), ...cuerpo };
}
