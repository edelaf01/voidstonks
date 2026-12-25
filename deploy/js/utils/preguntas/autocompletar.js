import { TEXTS } from "../../assets/texts.js";
import { squadSizeOf, squadTag } from "../chat_link.js";
import { INICIOS_LFG, esRefinado } from "./lfg_jerga.js";

const MIN_TROZO = 2;
const FALTA_NOMBRE = /^\s*(?:h|lf\w*)(?:\s+(?:relics?|reliquias?|radshare))?\s*$/;
const PEDIDO_EMPEZADO = /^\s*(?:h|lf\w*|(?:busco|necesito|faltan?|need)\s+[1-5])\s+([a-z]+)$/;
const PALABRA_RELIQUIA = /\s(rel|reli|reliq|reliqu|reliqui)$/;
const REFINADOS = [...new Set([TEXTS.es.refs, TEXTS.en.refs].flatMap((refs) => Object.values(refs).map((r) => r.toLowerCase())))];

const pliega = (s) => s.replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0]).toLowerCase();
const inicios = (s) => [...s.matchAll(/(?<!\S)\S/g)].map((m) => m.index);
const separa = (escrito, resto) => (/\s$/.test(escrito) ? resto : ` ${resto}`);

function restoDe(escrito, frase) {
  const entera = frase.slice(frase.startsWith("¿") && !escrito.startsWith("¿") ? 1 : 0).replace(/\?$/, "");
  return pliega(entera).startsWith(pliega(escrito)) ? entera.slice(escrito.length) : null;
}

function restoFinal(escrito, nombre, porDentro = false) {
  const nombres = porDentro ? inicios(nombre).map((i) => nombre.slice(i)) : [nombre];
  for (const i of inicios(escrito)) {
    const trozo = escrito.slice(i);
    if (trozo.trimEnd().length < MIN_TROZO) return null;
    for (const n of nombres) {
      const resto = restoDe(trozo, n) ?? (pliega(trozo.trimEnd()) === pliega(n) ? "" : null);
      if (resto !== null) return resto;
    }
  }
  return null;
}

function restoRefinado(escrito, palabras) {
  if (palabras.some(esRefinado)) return "";
  const ultima = /\s$/.test(escrito) ? "" : palabras.at(-1);
  const empezado = ultima.length >= MIN_TROZO && REFINADOS.find((r) => r.startsWith(ultima));
  return empezado ? empezado.slice(ultima.length) : separa(escrito, "rad");
}

function restoEscuadra(escrito, palabras, { activity, count }) {
  const tam = squadSizeOf(activity);
  if (palabras[0] !== "h" || /\d\/\d/.test(escrito)) return "";
  const empezada = /(?:^|\s)[1-5](\/?)$/.exec(escrito);
  if (empezada) return empezada[1] ? `${tam}` : `/${tam}`;
  return separa(escrito, squadTag(count, tam));
}

function restoLFG(escrito, { nombre, o: { lfg } }) {
  const limpio = pliega(escrito);
  const deReliquia = lfg.activity === "radshare";
  const propio = (deReliquia && lfg.extra) || nombre;
  const resto = restoFinal(escrito, propio, true);
  if (resto) return resto;
  const reliquia = PALABRA_RELIQUIA.exec(limpio)?.[1];
  if (resto === null && reliquia) return ("relic".startsWith(reliquia) ? "relic" : "reliquia").slice(reliquia.length);
  if (resto === null && FALTA_NOMBRE.test(limpio)) return separa(escrito, propio);
  const palabras = limpio.trim().split(/\s+/);
  return (deReliquia && restoRefinado(escrito, palabras)) || restoEscuadra(escrito, palabras, lfg);
}

function restoInicio(escrito) {
  const palabra = PEDIDO_EMPEZADO.exec(pliega(escrito))?.[1];
  return palabra ? (INICIOS_LFG.find((inicio) => inicio.startsWith(palabra)) || palabra).slice(palabra.length) : "";
}

export function autocompleta(escrito, opciones) {
  if (!escrito.trim()) return "";
  for (const opcion of opciones) {
    const resto = opcion.q === "lfg"
      ? restoLFG(escrito, opcion)
      : restoDe(escrito, opcion.texto || opcion.label) ?? restoFinal(escrito, opcion.nombre || opcion.label);
    if (resto !== null) return resto;
  }
  return restoInicio(escrito);
}
