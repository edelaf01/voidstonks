import { climateBonuses } from "./climate.js";
import { decreeBonuses } from "./decrees.js";
import { hybridBonuses, hybridCodexLight } from "./hybrids.js";
import { modBonuses } from "./mods.js";
import { NUMEROS } from "./numeros.js";
import { HORA_ARROZAL, LUZ, MEJORAS, ORDEN_MEJORAS, PARCELAS_INICIO, REGLAS, TERRENO_INICIO } from "./reglas.js";
import { relicMarketBonuses } from "./relic_market.js";
import { steelPathBonuses } from "./steel_path.js";
import { bonosSindicato } from "./vacio.js";

const HITOS = [10, 25, 50, 100];

export const hitos = (n) => (n >= 200 ? HITOS.length - 1 + Math.floor(n / 100) : HITOS.filter((h) => n >= h).length);
export const siguienteHito = (n) => HITOS.find((h) => n < h) ?? (Math.floor(n / 100) + 1) * 100;

export function nivelDe(e, id) {
  if (id === "rango") return e.rango;
  if (id === "parcela") return e.parcelas.length - PARCELAS_INICIO;
  return e.mejoras[id] ?? 0;
}

export const EFECTOS = {
  toque: (n) => 1 + 0.05 * n,
  voidy: (n) => (n ? 4 * 0.82 ** (n - 1) : 0),
  parcela: (n) => PARCELAS_INICIO + n,
  rango: (n) => 1 + NUMEROS.rango.suma * n,
  riego: (n) => (1 + 0.02 * n) * 1.1 ** hitos(n),
  farolillos: (n) => 1 + 0.4 * n,
  silo: (n) => REGLAS.ausenciaHoras * (n + 1),
  lindes: (n) => 1 + 0.15 * n,
  campana: (n) => 1 + 0.25 * n,
  trato: (n) => 1 + 0.1 * n,
  ofrenda: (n) => 1 + 0.01 * n,
  recuerdo: (n) => 5 * n,
  oro: (n) => (n ? 25 - 5 * n : 0),
  polaridad: (n) => NUMEROS.forma.polo + 0.05 * n,
  manos: (n) => 1 + 0.6 * n,
  regalos: (n) => 1 + 0.5 * n,
  vecindad: (n) => 1 + 0.25 * n,
};

export const efecto = (e, id) => EFECTOS[id](nivelDe(e, id));

export const entradasAlbum = ({ album = {} }) => Object.values(album).flat().filter((n) => n > 0).length;
export const luzDelLoto = (e) => (LUZ.logro * e.logros.length + LUZ.casilla * entradasAlbum(e) + hybridCodexLight(e)) * Math.max(0.5, 1 + bonosSindicato(e).luz + decreeBonuses(e).lightBonus + modBonuses(e).lightBonus + hybridBonuses(e).lightBonus + steelPathBonuses(e).lightBonus + climateBonuses(e).lightBonus + relicMarketBonuses(e).lightBonus);

export const fuerzaPasivas = (e) => efecto(e, "lindes") * efecto(e, "vecindad") * Math.max(0.5, 1 + bonosSindicato(e).pasivas + decreeBonuses(e).passiveBonus + modBonuses(e).passiveBonus + hybridBonuses(e).passiveBonus + steelPathBonuses(e).passiveBonus + climateBonuses(e).passiveBonus + relicMarketBonuses(e).passiveBonus);
export const ritmoVoidy = (e) => (nivelDe(e, "voidy") ? (efecto(e, "voidy") * 1000) / efecto(e, "manos") : Infinity);
export const topeAusencia = (e) => efecto(e, "silo") * HORA_ARROZAL;

export const monedaDe = (id) => MEJORAS[id].moneda ?? "grano";

function mejoraDe(e, id) {
  const m = MEJORAS[id];
  if (id !== "parcela") return m;
  const t = NUMEROS.terrenos[e.donde ?? TERRENO_INICIO] ?? NUMEROS.terrenos[TERRENO_INICIO];
  return { ...m, coste: t.parcela, sube: t.sube };
}

function costeNivel(e, id, n) {
  const m = mejoraDe(e, id);
  if (m.moneda) return m.coste * (n + 1);
  const encarece = id === "rango" ? NUMEROS.rango.encareceForma ** e.formas : 1;
  return Math.ceil(m.coste * m.sube ** n * encarece);
}

export function oferta(e, id, veces) {
  const n = nivelDe(e, id);
  const quedan = mejoraDe(e, id).tope - n;
  const saldo = e[monedaDe(id)];
  let total = 0;
  let coste = 0;
  while (total < Math.min(veces, quedan)) {
    const suma = coste + costeNivel(e, id, n + total);
    if (veces === Infinity && total && suma > saldo) break;
    coste = suma;
    total++;
  }
  return { veces: total, coste };
}

function requisitos(e, id) {
  const { vida = 0, pide = {} } = MEJORAS[id];
  return e.vida >= vida && Object.entries(pide).every(([otra, n]) => nivelDe(e, otra) >= n);
}

export function asoma(e, id) {
  const { moneda, coste } = mejoraDe(e, id);
  if (nivelDe(e, id)) return true;
  if (!requisitos(e, id)) return false;
  if (moneda === "sellos") return e.pedidos > 0;
  if (moneda === "puntos") return e.formas > 0;
  return e.vida >= coste * 0.5;
}

export function siguienteOculta(e, grupo) {
  const ocultas = ORDEN_MEJORAS.filter((id) => MEJORAS[id].grupo === grupo && !MEJORAS[id].moneda && requisitos(e, id) && !asoma(e, id));
  return ocultas.sort((a, b) => mejoraDe(e, a).coste - mejoraDe(e, b).coste)[0] ?? null;
}
