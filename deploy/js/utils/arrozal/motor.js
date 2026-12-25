import { asoma, efecto, entradasAlbum, fuerzaPasivas, monedaDe, multiplicadorGranja, nivelDe, oferta, premioMolino, ritmoVoidy, topeAusencia } from "./mejoras.js";
import {
  CULTIVOS,
  DESBLOQUEOS_ROPA,
  FISURA,
  MEJORAS,
  MINUTO_ARROZAL,
  ORDEN_CULTIVOS,
  ORDEN_ROPA,
  PALETAS_VISITA,
  PAREJAS_PEDIDO,
  PARCELAS_INICIO,
  PASIVAS,
  POSICIONES,
  RANGO_MAXIMO,
  REGLAS,
} from "./reglas.js";

export const VERSION_PARTIDA = 3;
const CORTES_RECIENTES = 12;
const PACTOS = Object.entries(MEJORAS).filter(([, m]) => m.pacto).map(([id, m]) => [id, m.pacto]);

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

function pasivasDe({ parcelas }, { fuerza, polo, propio }) {
  const campo = parcelas.map(() => ({ bono: 0, vel: 0, prima: 0, ayudas: [] }));
  const mapa = mapaDe(parcelas.length);
  const cultivo = (j) => parcelas[j].c;
  const base = parcelas.map(({ c, polo: conPolo }) => CULTIVOS[c].pago * (conPolo ? polo : 1) * propio[c]);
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
      vale: (j) => base[j] / base[i],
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

export const desbloqueados = (vida) => ORDEN_CULTIVOS.filter((c) => vida >= CULTIVOS[c].vida);
export const siguienteCultivo = (vida) => ORDEN_CULTIVOS.find((c) => vida < CULTIVOS[c].vida) ?? null;

const tasaTipica = (e) => REGLAS.granoMinuto * e.parcelas.length * REGLAS.campoTipico * efecto(e, "riego") * multiplicadorGranja(e);

export function premioVisita(e) {
  const { paleta, especial } = e.visita;
  return tasaTipica(e) * REGLAS.visitaPremioMinutos * PALETAS_VISITA[paleta].premio * (especial ? 2 : 1) * efecto(e, "campana") * efecto(e, "regalos");
}

const tamanoPedido = (e) => Math.min(1, ((e.pedidos + 1) / REGLAS.pedidoArranque) ** 2);

export const premioPedido = (e) => tasaTipica(e) * REGLAS.pedidoPremioMinutos * tamanoPedido(e) * efecto(e, "trato");

function contexto(e) {
  const replanta = nivelDe(e, "resiembra") > 0;
  const pacto = 1 + efecto(e, "alianza");
  const propio = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 1]));
  for (const [id, par] of PACTOS) if (nivelDe(e, id)) for (const c of par) propio[c] *= pacto;
  const ctx = {
    mult: multiplicadorGranja(e),
    vel: efecto(e, "riego"),
    ritmo: replanta ? ritmoVoidy(e) : Infinity,
    fuerza: fuerzaPasivas(e),
    oro: efecto(e, "oro"),
    polo: 1 + efecto(e, "polaridad"),
    toque: efecto(e, "toque"),
    propio,
    replanta,
  };
  ctx.campo = pasivasDe(e, ctx);
  return ctx;
}

const goteoDe = (c) => (CULTIVOS[c].min < REGLAS.goteoDesde ? 0 : REGLAS.goteo);
const tarda = (e, i, ctx) => (CULTIVOS[e.parcelas[i].c].min * MINUTO_ARROZAL) / (ctx.vel * (1 + ctx.campo[i].vel));

function planton(e, i, ctx) {
  const { c, polo } = e.parcelas[i];
  const { min, pago } = CULTIVOS[c];
  return min * pago * REGLAS.granoMinuto * (1 + ctx.campo[i].bono) * (polo ? ctx.polo : 1) * ctx.propio[c] * ctx.mult;
}

const enParcela = (e, i, ctx) => planton(e, i, ctx) * (e.parcelas[i].oro ? REGLAS.oroMultiplica : 1);

export function miraCampo(e) {
  const ctx = contexto(e);
  return e.parcelas.map(({ c, viva, lista }, i) => ({
    prima: ctx.campo[i].prima,
    ayudas: ctx.campo[i].ayudas,
    dara: viva ? enParcela(e, i, ctx) * (1 - goteoDe(c)) : 0,
    falta: Math.max(0, lista - e.t),
  }));
}

function conCambios(e, cambios) {
  const parcelas = [...e.parcelas];
  for (const [i, c] of cambios) parcelas[i] = { ...parcelas[i], c, viva: true };
  return { ...e, parcelas };
}

function esperaDeCola(tiempos, ritmo) {
  const cortes = (espera) => tiempos.reduce((n, d) => n + 1 / (d + espera), 0);
  if (ritmo === Infinity || cortes(0) <= 1 / ritmo) return 0;
  let [bajo, alto] = [0, ritmo * tiempos.length];
  for (let k = 0; k < 30; k++) {
    const medio = (bajo + alto) / 2;
    if (cortes(medio) > 1 / ritmo) bajo = medio;
    else alto = medio;
  }
  return alto;
}

function rinde(e, ctx, soloDe = null) {
  const vivas = e.parcelas.flatMap((p, i) => (p.viva ? [i] : []));
  const tiempos = vivas.map((i) => tarda(e, i, ctx));
  const espera = esperaDeCola(tiempos, ctx.ritmo);
  const oro = ctx.oro ? 1 + (REGLAS.oroMultiplica - 1) / ctx.oro : 1;
  const cuenta = (i) => !soloDe || e.parcelas[i].c === soloDe;
  return vivas.reduce((total, i, k) => (cuenta(i) ? total + (planton(e, i, ctx) * oro * MINUTO_ARROZAL) / (tiempos[k] + espera) : total), 0);
}

export function comparaCultivos(e, i) {
  return desbloqueados(e.vida).map((c) => {
    const otro = conCambios(e, [[i, c]]);
    const ctx = contexto(otro);
    return { c, tarda: tarda(otro, i, ctx), dara: planton(otro, i, ctx) * (1 - goteoDe(c)) };
  });
}

export function previa(e, i, c) {
  const otro = conCambios(e, [[i, c]]);
  const [antes, luego] = [contexto(e), contexto(otro)];
  const cambia = (j) => luego.campo[j].prima - antes.campo[j].prima;
  return {
    cambio: rinde(otro, luego) - rinde(e, antes),
    ayudas: luego.campo.map((p) => p.ayudas),
    parcelas: e.parcelas.map((_, j) => ({
      prima: j === i ? luego.campo[j].prima : cambia(j),
      toca: j !== i && (luego.campo[j].ayudas.some(({ de }) => de === i) || luego.campo[i].ayudas.some(({ de }) => de === j) || Math.abs(cambia(j)) > 1e-9),
    })),
  };
}

function siembra(e, i, t, ctx) {
  const p = e.parcelas[i];
  Object.assign(p, { viva: true, ini: t, lista: t + tarda(e, i, ctx), gota: 0 });
  p.oro = ctx.oro > 0 && ++e.siembras % ctx.oro === 0;
}

function mudaCampo(e, ctx, muda) {
  const antes = ctx.campo;
  muda();
  ctx.campo = pasivasDe(e, ctx);
  e.parcelas.forEach((p, i) => {
    const r = (1 + antes[i].vel) / (1 + ctx.campo[i].vel);
    if (!p.viva || p.lista <= e.t || r === 1) return;
    p.ini = e.t - (e.t - p.ini) * r;
    p.lista = e.t + (p.lista - e.t) * r;
  });
}

const parcelaVacia = (c, t) => ({ c, viva: false, ini: t, lista: t, gota: 0, polo: false, oro: false });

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
    libre: ahora,
    molino: ahora,
    grano: 0,
    vida: 0,
    rango: 0,
    formas: 0,
    puntos: 0,
    sellos: 0,
    mejoras: {},
    mano: "G",
    parcelas: Array.from({ length: PARCELAS_INICIO }, () => parcelaVacia("G", ahora)),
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
  };
}

const apagaFisura = ({ fisura }) => Object.assign(fisura, { efectos: [], abierta: null, pagado: 0 });

export function pedidoNuevo(e) {
  if (e.vida < REGLAS.pedidosDesde) return null;
  const hay = desbloqueados(e.vida);
  const parejas = PAREJAS_PEDIDO.filter((par) => par.every((c) => hay.includes(c)));
  const lados = [...parejas[e.pedidos % parejas.length]];
  return { lados, elegido: null, lleva: 0, meta: Math.max(1, Math.round(REGLAS.pedidoMinutosParcela * e.parcelas.length * tamanoPedido(e))) };
}

export function suma(e, valor, res) {
  res.grano += valor;
  const antes = desbloqueados(e.vida).length;
  e.grano += valor;
  e.vida += valor;
  const ahora = desbloqueados(e.vida);
  if (ahora.length > antes) res.nuevos.push(...ahora.slice(antes));
  e.pedido ??= pedidoNuevo(e);
}

function entrega(e, c, res) {
  const p = e.pedido;
  if (!p?.elegido) return;
  p.lleva += CULTIVOS[c].min * (p.elegido === c ? REGLAS.pedidoElegido : 1);
  if (p.lleva < p.meta) return;
  const premio = premioPedido(e);
  e.pedidos++;
  e.sellos++;
  res.pedidos.push({ c: p.elegido, premio });
  e.pedido = pedidoNuevo(e);
  suma(e, premio, res);
}

export const avanceDe = (e, p) => (p.lista > p.ini ? Math.min(1, Math.max(0, (e.t - p.ini) / (p.lista - p.ini))) : 1);

function gotea(e, i, res, ctx) {
  const p = e.parcelas[i];
  const parte = avanceDe(e, p);
  if (!p.viva || !goteoDe(p.c) || parte <= p.gota) return;
  suma(e, enParcela(e, i, ctx) * goteoDe(p.c) * (parte - p.gota), res);
  p.gota = parte;
}

function corta(e, i, t, res, ctx, aMano = 1) {
  gotea(e, i, res, ctx);
  const p = e.parcelas[i];
  const { c, oro } = p;
  const valor = enParcela(e, i, ctx) * (1 - goteoDe(c)) * aMano;
  e.cosechas ??= {};
  e.cosechas[c] = (e.cosechas[c] ?? 0) + 1;
  res.cortes.push({ i, c, valor, ayuda: ctx.campo[i].prima > 0, oro });
  if (res.cortes.length > CORTES_RECIENTES) res.cortes.shift();
  if (ctx.replanta) siembra(e, i, t, ctx);
  else p.viva = false;
  suma(e, valor, res);
  entrega(e, c, res);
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

function desplaza(e, ms) {
  e.t += ms;
  e.libre += ms;
  e.molino += ms;
  if (e.proximaVisita !== null) e.proximaVisita += ms;
  for (const p of e.parcelas) {
    p.ini += ms;
    p.lista += ms;
  }
}

export const resumenVacio = () => ({ ms: 0, grano: 0, nuevos: [], pedidos: [], cortes: [], ropa: [], topado: false });

export function avanza(e, ahora, { azar = Math.random, visitan = [] } = {}) {
  const res = resumenVacio();
  if (ahora < e.t) desplaza(e, ahora - e.t);
  const fin = Math.min(ahora, e.t + topeAusencia(e));
  res.ms = fin - e.t;
  res.topado = fin < ahora;
  const ctx = contexto(e);
  const giro = premioMolino(e, ctx.mult);
  const { parcelas } = e;
  if (ctx.replanta && parcelas.some((p) => !p.viva)) mudaCampo(e, ctx, () => parcelas.forEach((p, i) => p.viva || siembra(e, i, e.t, ctx)));
  for (;;) {
    let i = 0;
    for (let j = 1; j < parcelas.length; j++) if (parcelas[j].lista < parcelas[i].lista) i = j;
    const corte = ctx.ritmo < Infinity ? Math.max(e.t, parcelas[i].lista, e.libre) : Infinity;
    const muele = giro ? Math.max(e.t, e.molino + REGLAS.molinoMs) : Infinity;
    const visita = e.proximaVisita === null ? Infinity : Math.max(e.t, e.proximaVisita);
    const t = Math.min(corte, muele, visita);
    if (!(t <= fin)) break;
    e.t = t;
    if (t === visita) {
      const facciones = desbloqueados(e.vida).filter((c) => visitan.includes(c));
      if (facciones.length) llegaVisita(e, facciones, azar);
      else e.proximaVisita = null;
    } else if (t === muele) {
      e.molino = t;
      suma(e, giro, res);
    } else {
      corta(e, i, t, res, ctx);
      e.libre = t + ctx.ritmo;
    }
  }
  e.t = fin;
  parcelas.forEach((_, i) => gotea(e, i, res, ctx));
  if (!e.visita && e.proximaVisita === null && visitan.length && e.vida >= REGLAS.visitasDesde) citaVisita(e, fin, azar);
  if (res.topado) desplaza(e, ahora - fin);
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export function repara(e, ahora) {
  Object.assign(e, { t: ahora, libre: ahora, molino: ahora, visita: null, proximaVisita: null, pedido: null });
  for (const p of e.parcelas) Object.assign(p, { ini: ahora, lista: ahora, gota: 1 });
  apagaFisura(e);
}

export function toca(e, i) {
  const p = e.parcelas[i];
  if (!p) return null;
  const res = resumenVacio();
  const ctx = contexto(e);
  if (!p.viva) {
    mudaCampo(e, ctx, () => siembra(e, i, e.t, ctx));
    return res;
  }
  if (p.lista <= e.t) {
    mudaCampo(e, ctx, () => corta(e, i, e.t, res, ctx, ctx.toque));
    res.ropa.push(...desbloqueaRopa(e));
    return res;
  }
  if (CULTIVOS[p.c].min < REGLAS.toqueCorto) {
    p.lista = Math.max(e.t, p.lista - REGLAS.toqueMs * ctx.toque);
    return res;
  }
  const valor = ((REGLAS.granoMinuto * REGLAS.toqueMs) / MINUTO_ARROZAL) * ctx.toque * ctx.mult;
  res.cortes.push({ i, c: p.c, valor, ayuda: false, oro: false });
  suma(e, valor, res);
  return res;
}

export function compra(e, id, veces = 1) {
  if (!asoma(e, id)) return 0;
  const { veces: total, coste } = oferta(e, id, veces);
  const moneda = monedaDe(id);
  if (!total || e[moneda] < coste) return 0;
  e[moneda] -= coste;
  if (id === "parcela") {
    for (let k = 0; k < total; k++) e.parcelas.push(parcelaVacia(e.mano, e.t));
    return total;
  }
  if (id === "rango") {
    e.rango += total;
    return total;
  }
  if (id === "voidy" && !nivelDe(e, id)) e.libre = e.t;
  if (id === "molino" && !nivelDe(e, id)) e.molino = e.t;
  e.mejoras[id] = nivelDe(e, id) + total;
  return total;
}

export function plantaEn(e, cambios) {
  const res = resumenVacio();
  const ctx = contexto(e);
  const hay = desbloqueados(e.vida);
  mudaCampo(e, ctx, () => {
    for (const [i, c] of cambios) {
      const p = e.parcelas[i];
      if (!p || !hay.includes(c) || (p.viva && p.c === c)) continue;
      if (p.viva && p.lista <= e.t) corta(e, i, e.t, res, ctx, ctx.toque);
      p.c = c;
      e.mano = c;
      siembra(e, i, e.t, ctx);
    }
  });
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export function mezcla(e) {
  const hay = desbloqueados(e.vida);
  const parejas = hay.length > 1 ? hay.flatMap((a) => hay.filter((b) => b !== a).map((b) => [a, b])) : [[hay[0], hay[0]]];
  const prueba = (par) => {
    const cambios = e.parcelas.map((_, i) => [i, par[(POSICIONES[i][0] + POSICIONES[i][1]) % 2]]);
    const otro = conCambios(e, cambios);
    return { cambios, da: rinde(otro, contexto(otro)) };
  };
  return parejas.map(prueba).reduce((a, b) => (b.da > a.da ? b : a)).cambios;
}

export function eligePedido(e, c) {
  if (!e.pedido?.lados.includes(c) || e.pedido.elegido) return false;
  e.pedido.elegido = c;
  return true;
}

export function golpeaVisita(e) {
  if (!e.visita) return null;
  const res = { ...resumenVacio(), vencida: false };
  if (--e.visita.golpes > 0) return res;
  const premio = premioVisita(e);
  const { c, paleta } = e.visita;
  e.album[c] ??= PALETAS_VISITA.map(() => 0);
  e.album[c][paleta]++;
  e.visita = null;
  res.vencida = true;
  suma(e, premio, res);
  res.ropa.push(...desbloqueaRopa(e));
  return res;
}

export const admiteForma = ({ parcelas }, i) => Boolean(parcelas[i]) && (!parcelas[i].polo || parcelas.every(({ polo }) => polo));

export function ponForma(e, i) {
  const p = e.parcelas[i];
  if (e.rango < RANGO_MAXIMO || !admiteForma(e, i)) return false;
  e.rango = efecto(e, "recuerdo");
  e.grano = 0;
  e.formas++;
  e.puntos++;
  p.polo = true;
  apagaFisura(e);
  desbloqueaRopa(e);
  return true;
}

export function mideCampo(e) {
  const ctx = contexto(e);
  return (ctx.ritmo < Infinity ? rinde(e, ctx) : 0) + (premioMolino(e, ctx.mult) * MINUTO_ARROZAL) / REGLAS.molinoMs;
}

export function mideFaccion(e, c) {
  const ctx = contexto(e);
  return ctx.ritmo < Infinity ? rinde(e, ctx, c) : 0;
}
