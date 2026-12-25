import { TEXTS } from "../../config.js";
import { plantilla } from "../inventory/reward_labels.js";

const COMPRA = /^[^/]+, (?!Rotation )/;

const unaDe = (mapa, clave) => mapa?.[clave] || clave;
const juegoDe = (idioma) => TEXTS[idioma] || TEXTS.en;

export const esCompra = (lugar, prob) => prob === 100 && COMPRA.test(lugar);

function modoVisible(modo, t, idioma) {
  const contrato = /^Level\s+(\d+) - (\d+) (.+) Bounty$/.exec(modo);
  if (contrato) return `${plantilla(t.contratoDe, { n: contrato[3] })}, ${plantilla(t.nivel, { n: `${contrato[1]}-${contrato[2]}` })}`;
  if (modo === "Caches") return t.caches;
  return juegoDe(idioma).modes[modo.toLowerCase()] || modo;
}

function rotacionVisible(rotaciones, t, idioma) {
  if (!rotaciones.length) return "";
  const letras = rotaciones.filter((r) => /^[A-C]$/.test(r));
  if (letras.length !== rotaciones.length) return rotaciones.join(", ");
  const lista = new Intl.ListFormat(idioma, { type: "conjunction" }).format(letras);
  return plantilla(letras.length > 1 ? t.rotaciones : t.rotacion, { n: lista });
}

export function lugarDeTexto(texto, t, idioma) {
  const [sitio, rotacion = ""] = texto.split(/, Rotation /);
  const partes = /^([^/]+)\/(.+?)(?: \(([^()]*)\))?$/.exec(sitio);
  const cola = rotacionVisible(rotacion ? rotacion.split(", ") : [], t, idioma);
  if (!partes) return [sitio, cola].filter(Boolean).join(", ");
  const [, planeta, nodo, modo] = partes;
  return [`${nodo} (${unaDe(juegoDe(idioma).planets, planeta)})`, modo && modoVisible(modo, t, idioma), cola].filter(Boolean).join(", ");
}

export function agrupaFuentes(fuentes) {
  const grupos = new Map();
  for (const f of fuentes) {
    const clave = `${f.location}|${f.mission}|${f.chance}`;
    const g = grupos.get(clave) || { ...f, rotaciones: [] };
    if (f.rotation && !g.rotaciones.includes(f.rotation)) g.rotaciones.push(f.rotation);
    grupos.set(clave, g);
  }
  return [...grupos.values()].sort((a, b) => b.chance - a.chance);
}

export function lugarDeFuente(f, t, idioma) {
  const cola = rotacionVisible(f.rotaciones, t, idioma);
  const modo = f.mission ? modoVisible(f.mission, t, idioma) : "";
  if (f.type === "bounty") return [modo || f.location, cola].filter(Boolean).join(", ");
  const partes = /^(.*) \(([^()]*)\)$/.exec(f.location);
  const sitio = partes ? `${partes[1]} (${unaDe(juegoDe(idioma).planets, partes[2])})` : f.location;
  return [sitio, modo, cola].filter(Boolean).join(", ");
}

export function repetidorVisible(sitio, t, idioma) {
  return String(sitio || "")
    .replace(/^Maroo's Bazaar/, t.bazar)
    .replace(/^(\S+) Relay/, (_, n) => plantilla(t.repetidor, { n }))
    .replace(/\(([^()]*)\)$/, (_, p) => `(${unaDe(juegoDe(idioma).planets, p)})`);
}
