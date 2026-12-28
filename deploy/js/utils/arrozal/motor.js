import { CLIMATE_LIMITS, climateBonuses, consumeEchoCharge, createClimateState, missionEchoStatus, sanitizeClimateState } from "./climate.js";
import { createDecreeState, decreeBonuses, resetDecreesOnForma, sanitizeDecreeState, syncDecreeMilestones } from "./decrees.js";
import { campoDe, compraEdificio, compraUnica, edificiosNuevos, porEdificio, produccionEdificios } from "./edificios.js";
import { cambiosPlantilla, extractoresValidos, plantillasValidas, recogeExtractores, repiteExtractores, ultimoExtractorValido } from "./expediciones.js";
import { createHybridState, harvestHybridSlot, hybridBonuses, sanitizeHybridState } from "./hybrids.js";
import { asoma, efecto, entradasAlbum, fuerzaPasivas, luzDelLoto, monedaDe, nivelDe, oferta, ritmoVoidy, topeAusencia } from "./mejoras.js";
import { createModState, grantModDrop, modBonuses, sanitizeModState } from "./mods.js";
import { NUMEROS } from "./numeros.js";
import {
  CULTIVOS,
  DESBLOQUEOS_ROPA,
  FISURA,
  MEJORAS,
  MINUTO_ARROZAL,
  ORDEN_CULTIVOS,
  ORDEN_ROPA,
  ORDEN_TERRENOS,
  PALETAS_VISITA,
  PAREJAS_PEDIDO,
  PARCELAS_INICIO,
  PASIVAS,
  POSICIONES,
  RANGO_MAXIMO,
  REGLAS,
  TERRENO_INICIO,
} from "./reglas.js";
import { createRelicMarketState, relicMarketBonuses, sanitizeRelicMarketState, strikeInvasionRound } from "./relic_market.js";
import { automationMilestones, canEnterSteelPath, claimArchimedeaRun, createSteelPathState, resetArchimedeaRun, sanitizeSteelPathState, steelEssenceGain, steelPathBonuses } from "./steel_path.js";
import { bonosSindicato, hayVacio, lanzaHabilidad, pasaVacio, sindicatoNuevo, sindicatoValido, VACIO, vacioNuevo, vacioValido } from "./vacio.js";

export const VERSION_PARTIDA = 4;
const CORTES_RECIENTES = 12;

const mapas = new Map();

export function mapaDe(total) {
  if (!mapas.has(total)) {
    const hay = POSICIONES.slice(0, total);
    const cerca = (vale) => hay.map(([x, y], i) => hay.flatMap(([a, b], j) => (i !== j && vale(Math.abs(a - x), Math.abs(b - y)) ? [j] : [])));
    mapas.set(total, { lado: cerca((dx, dy) => dx + dy === 1), esquina: cerca((dx, dy) => dx === 1 && dy === 1), fila: cerca((_, dy) => dy === 0) });
  }
  return mapas.get(total);
}

const PASAN = {
  G: ({ otras, da }) => otras.forEach((j) => da(j, "vel")),
  C: ({ otras, toma, vale }) => otras.forEach((j) => toma(j, vale(j))),
  I: ({ lado, otras, toma }) => lado.filter((j) => !otras.includes(j)).forEach((j) => toma(j)),
  S: ({ otras, cultivo, toma }) => otras.filter((j, k) => otras.findIndex((o) => cultivo(o) === cultivo(j)) === k).forEach((j) => toma(j)),
  N: ({ lado, otras, cultivo, da }) => {
    if (otras.length > 1 && otras.length === lado.length && otras.every((j) => cultivo(j) === cultivo(otras[0]))) otras.forEach((j) => da(j));
  },
  M: ({ esquina, da }) => esquina.forEach((j) => da(j)),
  R: ({ fila, da }) => fila.forEach((j) => da(j)),
  L: ({ otras, toma, resta }) => otras.forEach((j) => {
    toma(j);
    resta(j);
  }),
};

export function pasivasDe({ parcelas }, fuerza, base = null) {
  const campo = parcelas.map(() => ({ bono: 0, vel: 0, prima: 0, ayudas: [] }));
  const mapa = mapaDe(parcelas.length);
  const cultivo = (j) => parcelas[j].c;
  const apunta = (i, de, tipo, valor) => {
    campo[i][tipo] += valor;
    campo[i].ayudas.push({ de, c: cultivo(de), valor });
  };
  parcelas.forEach(({ c, viva }, i) => {
    if (!viva || !PASAN[c]) return;
    const vivas = (lista) => lista.filter((j) => parcelas[j].viva);
    const ajenas = (lista) => vivas(lista).filter((j) => cultivo(j) !== c);
    const n = PASIVAS[c] * fuerza;
    PASAN[c]({
      cultivo,
      lado: vivas(mapa.lado[i]),
      otras: ajenas(mapa.lado[i]),
      esquina: ajenas(mapa.esquina[i]),
      fila: ajenas(mapa.fila[i]),
      vale: (j) => (base ? base[j] / base[i] : 1),
      da: (j, tipo = "bono") => apunta(j, i, tipo, n),
      toma: (j, veces = 1) => apunta(i, j, "bono", n * veces),
      resta: (j) => apunta(j, i, "bono", -REGLAS.quema),
    });
  });
  const cierra = (p) => (p.prima = p.bono + p.vel);
  campo.forEach(cierra);
  const copias = parcelas.map(({ c, viva }, i) => {
    if (!viva || c !== "O") return null;
    const [mejor] = mapa.lado[i].filter((j) => parcelas[j].viva && cultivo(j) !== "O").sort((a, b) => campo[b].prima - campo[a].prima);
    return mejor !== undefined && campo[mejor].prima > 0 ? { mejor, valor: campo[mejor].prima * PASIVAS.O } : null;
  });
  copias.forEach((copia, i) => {
    if (!copia) return;
    apunta(i, copia.mejor, "bono", copia.valor);
    cierra(campo[i]);
  });
  return campo;
}

const estaAbierto = (e, id) => id === (e.donde ?? TERRENO_INICIO) || Object.hasOwn(e.guardados ?? {}, id);
const parcelasDe = (e, id) => (id === (e.donde ?? TERRENO_INICIO) ? e.parcelas : e.guardados?.[id] ?? []);
export const todasParcelas = (e) => [e.parcelas, ...Object.values(e.guardados ?? {})].flat();

const calidades = new WeakMap();

function calidadCampo(parcelas, fuerza) {
  let clave = `${fuerza}`;
  for (const { c, viva } of parcelas) clave += `|${c}:${viva ? 1 : 0}`;
  const guardada = calidades.get(parcelas);
  if (guardada?.clave === clave) return guardada.valor;
  const campo = pasivasDe({ parcelas }, fuerza);
  const v = parcelas.length ? parcelas.reduce((s, p, i) => s + (p.viva ? (1 + campo[i].bono) * (1 + campo[i].vel) : 0), 0) / parcelas.length : 0;
  const valor = NUMEROS.campo.tablero + NUMEROS.campo.peso * (v - NUMEROS.campo.tablero);
  calidades.set(parcelas, { clave, valor });
  return valor;
}

function bonoCampo(e) {
  const fuerza = fuerzaPasivas(e);
  const db = decreeBonuses(e);
  const mb = modBonuses(e);
  const hb = hybridBonuses(e);
  const spb = steelPathBonuses(e);
  const base = campoDe(e, (t) => calidadCampo(parcelasDe(e, t), fuerza), efecto(e, "polaridad") * Math.max(0.5, 1 + bonosSindicato(e).polaridad + db.polarityBonus + mb.polarityBonus + hb.polarityBonus));
  const fieldMult = db.fieldBonus + mb.fieldBonus + hb.fieldBonus + spb.fieldBonus + climateBonuses(e).fieldBonus + relicMarketBonuses(e).fieldBonus;
  return fieldMult ? base * Math.max(0.5, 1 + fieldMult) : base;
}

export const porEdificios = (e) => produccionEdificios(e, luzDelLoto(e), bonoCampo(e)) * efecto(e, "ofrenda");

export function sumaria(e, c, veces = 1) {
  if (!Object.hasOwn(NUMEROS.edificios.base, c) || !Number.isFinite(veces) || veces < 1) return 0;
  const otro = { ...e, edificios: { ...e.edificios, [c]: (e.edificios[c] ?? 0) + Math.floor(veces) } };
  const luz = luzDelLoto(e);
  const bono = bonoCampo(e);
  const mult = efecto(e, "ofrenda");
  return (produccionEdificios(otro, luz, bono) - produccionEdificios(e, luz, bono)) * mult;
}

export const produccion = (e) => Math.max(porEdificios(e), e.previo?.porMinuto ?? 0);

export function mideFaccion(e, c) {
  const por = porEdificio(e);
  const total = Object.values(por).reduce((s, x) => s + x, 0);
  return total ? (produccion(e) * (por[c] ?? 0)) / total : 0;
}

export const valorToque = (e) => (1 + produccion(e) * REGLAS.toqueParte) * efecto(e, "toque");

export const desbloqueados = (e) => ORDEN_CULTIVOS.filter((c) => c === "G" || e.maximos[c] > 0 || e.previo?.cultivos.includes(c));
export const siguienteCultivo = (e) => NUMEROS.orden.find((c) => !e.maximos[c]) ?? null;

export function premioVisita(e) {
  const { paleta, especial } = e.visita;
  const multV = Math.max(0.5, 1 + bonosSindicato(e).visitaMult + modBonuses(e).visitaMult + hybridBonuses(e).visitaMult + steelPathBonuses(e).visitaMult + climateBonuses(e).visitaMult + relicMarketBonuses(e).visitaMult) * (e.vacio?.mad > 0 ? VACIO.maduraiMult : 1);
  return produccion(e) * REGLAS.visitaPremioMinutos * PALETAS_VISITA[paleta].premio * (especial ? 2 : 1) * efecto(e, "campana") * efecto(e, "regalos") * multV;
}

const tamanoPedido = (e) => Math.min(1, ((e.pedidos + 1) / REGLAS.pedidoArranque) ** 2);

export const premioPedido = (e, prod = produccion(e)) => {
  const base = prod * REGLAS.pedidoPremioMinutos * tamanoPedido(e) * efecto(e, "trato");
  const bonus = decreeBonuses(e).orderBonus + modBonuses(e).orderBonus + hybridBonuses(e).orderBonus + steelPathBonuses(e).orderBonus + climateBonuses(e).orderBonus + relicMarketBonuses(e).orderBonus;
  return bonus ? base * Math.max(0.5, 1 + bonus) : base;
};

function contexto(e) {
  const replanta = nivelDe(e, "resiembra") > 0;
  const fuerza = fuerzaPasivas(e);
  return {
    vel: efecto(e, "riego"),
    ritmo: replanta ? ritmoVoidy(e) : Infinity,
    fuerza,
    oro: efecto(e, "oro"),
    toque: efecto(e, "toque"),
    replanta,
    campo: pasivasDe(e, fuerza),
  };
}

const tarda = (e, i, ctx) => (CULTIVOS[e.parcelas[i].c].min * MINUTO_ARROZAL) / (ctx.vel * (1 + ctx.campo[i].vel));

export function miraCampo(e) {
  const ctx = contexto(e);
  return e.parcelas.map(({ lista }, i) => ({
    prima: ctx.campo[i].prima,
    ayudas: ctx.campo[i].ayudas,
    falta: Math.max(0, lista - e.t),
  }));
}

function conCambios(e, cambios) {
  const parcelas = [...e.parcelas];
  for (const [i, c] of cambios) parcelas[i] = { ...parcelas[i], c, viva: true };
  return { ...e, parcelas };
}

export function comparaCultivos(e, i) {
  const antes = porEdificios(e);
  return desbloqueados(e).map((c) => {
    const otro = conCambios(e, [[i, c]]);
    return { c, tarda: tarda(otro, i, contexto(otro)), cambio: porEdificios(otro) - antes };
  });
}

export function previa(e, i, c) {
  const otro = conCambios(e, [[i, c]]);
  const fuerza = fuerzaPasivas(e);
  const [antes, luego] = [pasivasDe(e, fuerza), pasivasDe(otro, fuerza)];
  const cambia = (j) => luego[j].prima - antes[j].prima;
  return {
    cambio: porEdificios(otro) - porEdificios(e),
    ayudas: luego.map((p) => p.ayudas),
    parcelas: e.parcelas.map((_, j) => ({
      prima: j === i ? luego[j].prima : cambia(j),
      toca: j !== i && (luego[j].ayudas.some(({ de }) => de === i) || luego[i].ayudas.some(({ de }) => de === j) || Math.abs(cambia(j)) > 1e-9),
    })),
  };
}

function siembra(e, i, t, ctx) {
  const p = e.parcelas[i];
  Object.assign(p, { viva: true, ini: t, lista: t + tarda(e, i, ctx) });
  p.oro = ctx.oro > 0 && ++e.siembras % ctx.oro === 0;
}

function mudaCampo(e, ctx, muda) {
  const antes = ctx.campo;
  muda();
  ctx.campo = pasivasDe(e, ctx.fuerza);
  e.parcelas.forEach((p, i) => {
    const r = (1 + antes[i].vel) / (1 + ctx.campo[i].vel);
    if (!p.viva || p.lista <= e.t || r === 1) return;
    p.ini = e.t - (e.t - p.ini) * r;
    p.lista = e.t + (p.lista - e.t) * r;
  });
}

const parcelaVacia = (c, t) => ({ c, viva: false, ini: t, lista: t, polo: false, oro: false });

export function progresoRopa(e, id) {
  const regla = DESBLOQUEOS_ROPA[id];
  if (!regla || regla.tipo === "inicio") return { lleva: 0, meta: 0, ganada: true };
  const lleva =
    regla.tipo === "cosecha" ? (e.cosechas?.[regla.c] ?? 0) :
    regla.tipo === "album" ? entradasAlbum(e) :
    e.formas;
  return { lleva, meta: regla.meta, ganada: Boolean(e.ropa?.includes(id)) || lleva >= regla.meta };
}

export function desbloqueaRopa(e) {
  const prev = new Set(e.ropa ?? []);
  const ganadas = [];
  for (const id of ORDEN_ROPA) {
    if (prev.has(id)) continue;
    if (progresoRopa(e, id).ganada) {
      prev.add(id);
      ganadas.push(id);
    }
  }
  e.ropa = ORDEN_ROPA.filter((id) => prev.has(id));
  return ganadas;
}

export function partidaNueva(ahora) {
  return {
    version: VERSION_PARTIDA,
    t: ahora,
    maxT: ahora,
    libre: ahora,
    grano: 0,
    vida: 0,
    rango: 0,
    formas: 0,
    puntos: 0,
    sellos: 0,
    mejoras: {},
    ...edificiosNuevos(),
    previo: null,
    mano: "G",
    donde: TERRENO_INICIO,
    parcelas: Array.from({ length: PARCELAS_INICIO }, () => parcelaVacia("G", ahora)),
    guardados: {},
    siembras: 0,
    cosechas: {},
    pedido: null,
    pedidos: 0,
    visita: null,
    proximaVisita: null,
    album: {},
    ropa: ["cabeza_paja"],
    pistas: [],
    logros: [],
    fisura: { falta: FISURA.primeraMs, cerradas: 0, ultima: null, efectos: [], reliquias: 0, abierta: null, pagado: 0, cupo: 0 },
    vacio: vacioNuevo(ahora),
    sindicato: sindicatoNuevo(ahora),
    extractores: [],
    ultimoExtractor: [],
    plantillas: [null, null],
    decrees: createDecreeState(),
    mods: createModState(),
    climate: createClimateState(),
    relicMarket: createRelicMarketState(),
    hybrids: createHybridState(),
    steelPath: createSteelPathState(),
  };
}

const apagaFisura = ({ fisura }) => Object.assign(fisura, { efectos: [], abierta: null, pagado: 0 });

const metaPedido = (e) => Math.max(1, Math.round(REGLAS.pedidoMinutosParcela * e.parcelas.length * tamanoPedido(e)));

export function pedidoNuevo(e) {
  if (e.vida < REGLAS.pedidosDesde) return null;
  const hay = desbloqueados(e);
  const parejas = PAREJAS_PEDIDO.filter((par) => par.every((c) => hay.includes(c)));
  if (!parejas.length) return null;
  const lados = [...parejas[e.pedidos % parejas.length]];
  return { lados, elegido: null, lleva: 0, meta: metaPedido(e) };
}

export function suma(e, valor, res) {
  res.grano += valor;
  e.grano += valor;
  e.vida += valor;
  e.pedido ??= pedidoNuevo(e);
}

function entrega(e, c, res, prod) {
  const p = e.pedido;
  if (!p?.elegido) return;
  const velPed = Math.max(0.5, 1 + bonosSindicato(e).pedidoVel);
  p.lleva += CULTIVOS[c].min * (p.elegido === c ? REGLAS.pedidoElegido : 1) * velPed;
  if (p.lleva < p.meta) return;
  const premio = premioPedido(e, prod);
  let sellos = 1;
  if (e.vacio?.vaz) {
    sellos *= 2;
    e.vacio.vaz = false;
  }
  const bonoS = bonosSindicato(e).sellosBono;
  if (bonoS > 0 && Math.floor((e.pedidos + 1) * bonoS) > Math.floor(e.pedidos * bonoS)) sellos += 1;
  e.pedidos++;
  e.sellos += sellos;
  if (e.climate?.attuned) claimOrbitalEcho(e, Math.max(e.t, e.maxT ?? e.t), { source: "order" });
  syncDecreeMilestones(e);
  res.pedidos.push(sellos === 1 ? { c: p.elegido, premio } : { c: p.elegido, premio, sellos });
  e.pedido = pedidoNuevo(e);
  suma(e, premio, res);
}

export const avanceDe = (e, p) => (p.lista > p.ini ? Math.min(1, Math.max(0, (e.t - p.ini) / (p.lista - p.ini))) : 1);

function corta(e, i, t, res, ctx, prod) {
  const p = e.parcelas[i];
  const { c, oro } = p;
  const valor = oro ? ((prod ?? produccion(e)) * CULTIVOS[c].min * REGLAS.oroParte) / e.parcelas.length : 0;
  e.cosechas ??= {};
  e.cosechas[c] = (e.cosechas[c] ?? 0) + 1;
  res.cortes.push({ i, c, valor, ayuda: ctx.campo[i].prima > 0, oro });
  if (res.cortes.length > CORTES_RECIENTES) res.cortes.shift();
  if (ctx.replanta) siembra(e, i, t, ctx);
  else p.viva = false;
  if (valor) suma(e, valor, res);
  entrega(e, c, res, prod);
}

function citaVisita(e, t, azar) {
  const { visitaMinimo: min, visitaMaximo: max, visitaPrimera } = REGLAS;
  const espera = Object.keys(e.album).length ? min + azar() * (max - min) : visitaPrimera;
  e.proximaVisita = t + (espera * MINUTO_ARROZAL) / efecto(e, "farolillos");
}

const atrae = ({ parcelas }, c) => parcelas.filter((p) => p.viva && p.c === c).length / parcelas.length >= REGLAS.atraeParte;

function llegaVisita(e, facciones, azar) {
  const bolsa = facciones.flatMap((c) => Array(atrae(e, c) ? REGLAS.atraeVeces : 1).fill(c));
  const c = bolsa[Math.floor(azar() * bolsa.length)];
  let tirada = azar();
  let paleta = PALETAS_VISITA.findIndex((p) => (tirada -= p.azar) < 0);
  if (paleta < 0) paleta = 0;
  const especial = azar() < REGLAS.especialAzar;
  e.visita = { c, paleta, especial, semilla: Math.floor(azar() * 2 ** 31), golpes: PALETAS_VISITA[paleta].golpes + (especial ? 1 : 0) };
  e.proximaVisita = null;
}

function mueveRelojes(parcelas, ms) {
  for (const p of parcelas) {
    p.ini += ms;
    p.lista += ms;
  }
}

function desplaza(e, ms) {
  e.t += ms;
  e.libre += ms;
  if (e.proximaVisita !== null) e.proximaVisita += ms;
  mueveRelojes(todasParcelas(e), ms);
}

export const resumenVacio = () => ({ ms: 0, grano: 0, pedidos: [], cortes: [], ropa: [], topado: false });

export function avanza(e, ahora, { azar = Math.random, visitan = [] } = {}) {
  const res = resumenVacio();
  const topeVisto = Math.max(e.t, e.maxT ?? e.t);
  if (ahora < topeVisto) {
    if (ahora !== e.t) desplaza(e, ahora - e.t);
    e.maxT = topeVisto;
    return res;
  }
  pasaVacio(e, ahora);
  if (e.t < topeVisto) desplaza(e, topeVisto - e.t);
  e.maxT = Math.max(topeVisto, ahora);
  const fin = Math.min(ahora, e.t + topeAusencia(e));
  res.ms = fin - e.t;
  res.topado = fin < ahora;
  const ctx = contexto(e);
  const { parcelas } = e;
  if (ctx.replanta && parcelas.some((p) => !p.viva)) mudaCampo(e, ctx, () => parcelas.forEach((p, i) => p.viva || siembra(e, i, e.t, ctx)));
  const prod = produccion(e);
  for (;;) {
    let i = 0;
    for (let j = 1; j < parcelas.length; j++) if (parcelas[j].lista < parcelas[i].lista) i = j;
    const corte = ctx.ritmo < Infinity ? Math.max(e.t, parcelas[i].lista, e.libre) : Infinity;
    const visita = e.proximaVisita === null ? Infinity : Math.max(e.t, e.proximaVisita);
    const t = Math.min(corte, visita);
    if (!(t <= fin)) break;
    e.t = t;
    if (t === visita) {
      const facciones = desbloqueados(e).filter((c) => visitan.includes(c));
      if (facciones.length) llegaVisita(e, facciones, azar);
      else e.proximaVisita = null;
    } else {
      corta(e, i, t, res, ctx, prod);
      e.libre = t + ctx.ritmo;
    }
  }
  e.t = fin;
  if (res.ms > 0) {
    for (const campo of Object.values(e.guardados ?? {})) mueveRelojes(campo, res.ms);
    const offlineBonus = bonosSindicato(e).offline + decreeBonuses(e).offlineBonus + modBonuses(e).offlineBonus + hybridBonuses(e).offlineBonus + steelPathBonuses(e).offlineBonus + climateBonuses(e).offlineBonus + relicMarketBonuses(e).offlineBonus;
    const multOff = res.ms >= MINUTO_ARROZAL && offlineBonus > 0 ? 1 + offlineBonus : 1;
    suma(e, (prod * res.ms * multOff) / MINUTO_ARROZAL, res);
  }
  if (!e.visita && e.proximaVisita === null && visitan.length && e.vida >= REGLAS.visitasDesde) citaVisita(e, fin, azar);
  if (res.topado) desplaza(e, ahora - fin);
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export function repara(e, ahora) {
  Object.assign(e, { t: ahora, maxT: ahora, libre: ahora, visita: null, proximaVisita: null, pedido: null });
  for (const p of todasParcelas(e)) Object.assign(p, { ini: ahora, lista: ahora });
  apagaFisura(e);
  e.vacio = vacioValido(e.vacio, ahora);
  e.sindicato = sindicatoValido(e.sindicato, ahora);
  e.extractores = extractoresValidos(e.extractores, e);
  e.ultimoExtractor = ultimoExtractorValido(e.ultimoExtractor);
  e.plantillas = plantillasValidas(e.plantillas);
  e.decrees = sanitizeDecreeState(e.decrees);
  syncDecreeMilestones(e);
  e.mods = sanitizeModState(e.mods);
  e.climate = sanitizeClimateState(e.climate, ahora);
  e.relicMarket = sanitizeRelicMarketState(e.relicMarket, e);
  e.hybrids = sanitizeHybridState(e.hybrids);
  e.steelPath = sanitizeSteelPathState(e.steelPath);
}

export function toca(e, i) {
  const p = e.parcelas[i];
  if (!p) return null;
  const res = resumenVacio();
  const ctx = contexto(e);
  const valor = valorToque(e);
  if (!p.viva) {
    mudaCampo(e, ctx, () => siembra(e, i, e.t, ctx));
  } else if (p.lista <= e.t) {
    mudaCampo(e, ctx, () => corta(e, i, e.t, res, ctx));
    res.ropa.push(...desbloqueaRopa(e));
  } else if (CULTIVOS[p.c].min < REGLAS.toqueCorto) {
    p.lista = Math.max(e.t, p.lista - REGLAS.toqueMs * ctx.toque);
  }
  res.cortes.push({ i, c: p.c, valor, ayuda: false, oro: false });
  suma(e, valor, res);
  return res;
}

export function compra(e, id, veces = 1) {
  if (NUMEROS.orden.includes(id)) {
    const total = compraEdificio(e, id, veces);
    if (total) {
      e.pedido ??= pedidoNuevo(e);
      syncDecreeMilestones(e);
    }
    return total;
  }
  if (!Object.hasOwn(MEJORAS, id)) return veces > 0 && compraUnica(e, id) ? 1 : 0;
  if (!asoma(e, id)) return 0;
  const { veces: total, coste } = oferta(e, id, veces);
  const moneda = monedaDe(id);
  if (!total || e[moneda] < coste) return 0;
  e[moneda] -= coste;
  if (id === "parcela") {
    for (let k = 0; k < total; k++) e.parcelas.push(parcelaVacia(e.mano, e.t));
    e.terrenos[e.donde ?? TERRENO_INICIO] = e.parcelas.length;
    syncDecreeMilestones(e);
    return total;
  }
  if (id === "rango") {
    e.rango += total;
    return total;
  }
  if (id === "voidy" && !nivelDe(e, id)) e.libre = e.t;
  e.mejoras[id] = nivelDe(e, id) + total;
  return total;
}

export function plantaEn(e, cambios) {
  const res = resumenVacio();
  const ctx = contexto(e);
  const hay = desbloqueados(e);
  mudaCampo(e, ctx, () => {
    for (const [i, c] of cambios) {
      const p = e.parcelas[i];
      if (!p || !hay.includes(c) || (p.viva && p.c === c)) continue;
      if (p.viva && p.lista <= e.t) corta(e, i, e.t, res, ctx);
      p.c = c;
      e.mano = c;
      siembra(e, i, e.t, ctx);
    }
  });
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export function mezcla(e) {
  const hay = desbloqueados(e);
  const fuerza = fuerzaPasivas(e);
  const parejas = hay.length > 1 ? hay.flatMap((a) => hay.filter((b) => b !== a).map((b) => [a, b])) : [[hay[0], hay[0]]];
  const prueba = (par) => {
    const cambios = e.parcelas.map((_, i) => [i, par[(POSICIONES[i][0] + POSICIONES[i][1]) % 2]]);
    return { cambios, da: calidadCampo(conCambios(e, cambios).parcelas, fuerza) };
  };
  return parejas.map(prueba).reduce((a, b) => (b.da > a.da ? b : a)).cambios;
}

export function eligePedido(e, c) {
  if (!e.pedido?.lados.includes(c) || e.pedido.elegido) return false;
  e.pedido.elegido = c;
  return true;
}

export function golpeaVisita(e, { critico = false, azar = Math.random } = {}) {
  if (!e.visita) return null;
  const res = { ...resumenVacio(), vencida: false, critico };
  e.visita.golpes -= critico ? 2 : 1;
  if (e.visita.golpes > 0) return res;
  const premio = premioVisita(e) * (critico ? 1.15 : 1);
  const { c, paleta } = e.visita;
  e.album[c] ??= PALETAS_VISITA.map(() => 0);
  e.album[c][paleta]++;
  e.visita = null;
  res.vencida = true;
  suma(e, premio, res);
  if (azar() < 0.35) res.modDrop = grantModDrop(e, { terrain: e.donde ?? TERRENO_INICIO, random: azar });
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export const admiteForma = ({ parcelas }, i) => Boolean(parcelas[i]) && (!parcelas[i].polo || parcelas.every(({ polo }) => polo));

export function ponForma(e, i) {
  const p = e.parcelas[i];
  if (e.rango < RANGO_MAXIMO || !admiteForma(e, i)) return false;
  if (e.steelPath?.archimedea?.active?.length > 0 && !e.steelPath.archimedea.claimed) {
    claimArchimedeaRun(e);
  }
  resetArchimedeaRun(e);
  e.rango = efecto(e, "recuerdo");
  e.formas++;
  e.puntos++;
  p.polo = true;
  e.decrees = resetDecreesOnForma();
  syncDecreeMilestones(e);
  apagaFisura(e);
  if (automationMilestones(e).applyTemplate && e.steelPath?.auto?.applyTemplate && e.plantillas?.[0]) {
    const cambios = cambiosPlantilla(e, 0, desbloqueados(e));
    for (const [idx, c] of cambios) {
      if (e.parcelas[idx]) e.parcelas[idx].c = c;
    }
  }
  desbloqueaRopa(e);
  return true;
}

function puedeAbrir(e, id) {
  if (!Object.hasOwn(NUMEROS.terrenos, id) || estaAbierto(e, id)) return false;
  const { coste, formas = 0, antes } = NUMEROS.terrenos[id];
  return (!antes || estaAbierto(e, antes)) && e.formas >= formas && e.grano >= coste;
}

export function terrenosDe(e) {
  const abiertos = ORDEN_TERRENOS.filter((id) => estaAbierto(e, id));
  const id = ORDEN_TERRENOS.find((t) => !estaAbierto(e, t) && (!NUMEROS.terrenos[t].antes || estaAbierto(e, NUMEROS.terrenos[t].antes)));
  const siguiente = id ? { id, coste: NUMEROS.terrenos[id].coste, formas: NUMEROS.terrenos[id].formas ?? 0, puede: puedeAbrir(e, id) } : null;
  return { abiertos, donde: e.donde, siguiente };
}

export function abreTerreno(e, id) {
  if (!puedeAbrir(e, id)) return false;
  e.grano -= NUMEROS.terrenos[id].coste;
  e.guardados[id] = Array.from({ length: PARCELAS_INICIO }, () => parcelaVacia(e.mano, e.t));
  e.terrenos[id] = PARCELAS_INICIO;
  return true;
}

export function viajaA(e, id) {
  if (id === e.donde || !Object.hasOwn(e.guardados, id)) return false;
  e.guardados[e.donde] = e.parcelas;
  e.parcelas = e.guardados[id];
  delete e.guardados[id];
  e.donde = id;
  if (e.pedido) {
    const meta = metaPedido(e);
    e.pedido.lleva = (e.pedido.lleva / e.pedido.meta) * meta;
    e.pedido.meta = meta;
  }
  return true;
}

export function usaHabilidad(e, hab, ahora = Date.now(), { azar = Math.random } = {}) {
  const out = lanzaHabilidad(e, hab, ahora, {
    azar,
    prod: produccion(e),
    cortaCampo: () => {
      const r = resumenVacio();
      const ctx = contexto(e);
      const p = produccion(e);
      mudaCampo(e, ctx, () => {
        e.parcelas.forEach((par, i) => {
          if (par.viva) corta(e, i, e.t, r, ctx, p);
        });
      });
      return r;
    },
  });
  if (!out.ok) return null;
  const res = out.cortesRes || resumenVacio();
  if (out.grano > 0) suma(e, out.grano, res);
  res.ropa.push(...desbloqueaRopa(e));
  res.vacio = out;
  return res;
}

export function claimOrbitalEcho(e, ahora = Date.now(), { source = "web" } = {}) {
  if (!e || !hayVacio(e)) return { ok: false, reason: "locked", remaining: 0, energy: e?.vacio?.e ?? 0, gained: 0 };
  const safeNow = Math.max(ahora, e.maxT ?? ahora);
  if (!e.vacio || safeNow > e.vacio.t) pasaVacio(e, safeNow);
  if (e.vacio.e >= VACIO.energiaMax) {
    return { ok: false, reason: "full", energyAdded: 0, gained: 0, energy: e.vacio.e, remaining: missionEchoStatus(e, safeNow).remaining };
  }
  const charge = consumeEchoCharge(e, safeNow, { source });
  if (!charge.ok) return { ...charge, energy: e.vacio.e, gained: 0 };
  const before = e.vacio.e;
  e.vacio.e = Math.min(VACIO.energiaMax, before + CLIMATE_LIMITS.echoEnergy);
  return { ok: true, source, remaining: charge.remaining, energy: e.vacio.e, gained: e.vacio.e - before };
}

export function cobraExtractores(e, ahora = Date.now(), { azar = Math.random } = {}) {
  const out = recogeExtractores(e, ahora, { prod: produccion(e), azar });
  if (!out) return null;
  const res = resumenVacio();
  if (out.grano > 0) suma(e, out.grano, res);
  e.sellos += out.sellos;
  res.ropa.push(...desbloqueaRopa(e));
  return { ...res, extractores: out };
}

export function hitWeeklyInvasion(e, ahora = Date.now(), { critical = false, random = Math.random } = {}) {
  const out = strikeInvasionRound(e, ahora, { critical, random });
  if (!out.ok) return out;
  const res = resumenVacio();
  if (out.completed && out.grainMinutes > 0) suma(e, produccion(e) * out.grainMinutes, res);
  return { ...res, ...out, grano: res.grano };
}

export function harvestHybridInGame(e, slotIndex, ahora = Date.now()) {
  const out = harvestHybridSlot(e, slotIndex, ahora);
  if (!out.ok) return null;
  const res = resumenVacio();
  if (out.grainMinutes > 0) suma(e, produccion(e) * out.grainMinutes, res);
  return { ...res, hybrid: out };
}

export function ascendSteelPath(e, ahora = Date.now()) {
  if (!canEnterSteelPath(e)) return { ok: false, reason: "req" };
  const baseEssence = steelEssenceGain(e);
  let archEssence = 0;
  if (e.steelPath?.archimedea?.active?.length > 0 && e.rango >= RANGO_MAXIMO && !e.steelPath.archimedea.claimed) {
    const arch = claimArchimedeaRun(e);
    if (arch.ok) archEssence = arch.essenceAdded;
  }
  const sp = e.steelPath;
  sp.cycles++;
  sp.essence += baseEssence;
  resetArchimedeaRun(e);
  const fresh = partidaNueva(ahora);
  e.t = ahora;
  e.maxT = ahora;
  e.libre = ahora;
  e.grano = fresh.grano;
  e.vida = fresh.vida;
  e.rango = fresh.rango;
  e.formas = fresh.formas;
  e.puntos = fresh.puntos;
  e.sellos = fresh.sellos;
  e.edificios = fresh.edificios;
  e.niveles = fresh.niveles;
  e.maximos = fresh.maximos;
  e.manos = fresh.manos;
  e.cuadrillas = fresh.cuadrillas;
  e.pactos = fresh.pactos;
  e.abonos = fresh.abonos;
  e.terrenos = fresh.terrenos;
  e.mejoras = fresh.mejoras;
  e.donde = fresh.donde;
  e.parcelas = fresh.parcelas;
  e.guardados = fresh.guardados;
  e.siembras = fresh.siembras;
  e.cosechas = fresh.cosechas;
  e.pedido = null;
  e.pedidos = 0;
  e.visita = null;
  e.proximaVisita = null;
  e.fisura = fresh.fisura;
  e.decrees = fresh.decrees;
  e.previo = null;
  e.mano = fresh.mano;
  e.extractores = [];
  desbloqueaRopa(e);
  return { ok: true, cycles: sp.cycles, essenceAdded: baseEssence + archEssence };
}

export function runSteelPathAutomation(e, ahora = Date.now()) {
  const sp = e?.steelPath;
  if (!sp) return false;
  const unlocked = automationMilestones(e);
  let changed = false;
  if (unlocked.buyBuildings && sp.auto.buyBuildings) {
    for (const c of NUMEROS.orden) {
      if (compraEdificio(e, c, Infinity) > 0) changed = true;
    }
  }
  if (unlocked.renewExtractors && sp.auto.renewExtractors) {
    if (cobraExtractores(e, ahora)) changed = true;
    if (repiteExtractores(e, ahora) > 0) changed = true;
  }
  return changed;
}
