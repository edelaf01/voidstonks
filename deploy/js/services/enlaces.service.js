import { FRASES_ENLACE, OBJETOS_TEXTS } from "../assets/objetos_texts.js";
import { state } from "../state.js";
import { ORIGENES } from "../utils/preguntas/adversarios_datos.js";
import { tieneOrigen } from "./adversarios.service.js";
import { objetoDe, preguntaVisible, tieneRespuesta } from "./preguntas.service.js";

const DE_SITIO = ["donde", "como", "hay", "quien"];
const escapa = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const claveDe = (q, o) => (tieneOrigen(o) && DE_SITIO.includes(q) ? `origen|${o.de || o.n}` : `${preguntaVisible(q, o)}|${o.n}`);

function frasesFijas(idioma) {
  const { objetos, temas } = FRASES_ENLACE[idioma];
  return [
    ...Object.keys(ORIGENES).map((n) => [n, n]),
    ...Object.entries(OBJETOS_TEXTS[idioma]).filter(([n]) => n !== "Kuva").map(([n, { s }]) => [s || n, n]),
    ...Object.entries(objetos),
    ...Object.entries(temas).map(([frase, n]) => [frase, { n, k: "tema" }]),
  ];
}

function frasesDeFamilia(familia) {
  const palabra = new RegExp(`\\b${familia}\\b`, "i");
  return Object.keys(ORIGENES).filter((n) => palabra.test(n)).map((n) => [n.replace(palabra, "").trim(), n]);
}

function nombresDeFila(texto) {
  const nombres = texto.split(": ")[0].split(", ").map((n) => n.replace(/^[\d.,]+X? /i, "").replace(/ x[\d.,]+$/, ""));
  return nombres.filter(objetoDe).map((n) => [n, n]);
}

export function creaEnlazador(q, o) {
  const fijas = frasesFijas(FRASES_ENLACE[state.currentLang] ? state.currentLang : "en");
  const vistos = new Set([claveDe(q, o)]);

  const enlaceA = (destino) => {
    const objeto = typeof destino === "string" ? objetoDe(destino) : destino;
    if (!objeto) return null;
    const pregunta = preguntaVisible("donde", objeto);
    const clave = claveDe(pregunta, objeto);
    if (vistos.has(clave) || !tieneRespuesta(pregunta, objeto)) return null;
    vistos.add(clave);
    return { q: pregunta, o: objeto };
  };

  return (texto, { fila = false, familia = "", objeto = "" } = {}) => {
    if (objeto) {
      const enlace = enlaceA(objeto);
      return [enlace ? { texto, ...enlace } : texto];
    }
    const frases = new Map([...(fila ? nombresDeFila(texto) : []), ...fijas, ...(familia ? frasesDeFamilia(familia) : [])]);
    const alternativas = [...frases.keys()].sort((a, b) => b.length - a.length).map(escapa).join("|");
    const trozos = [];
    let fin = 0;
    for (const { 0: frase, index } of texto.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternativas})(?![\\p{L}\\p{N}])`, "gu"))) {
      const enlace = enlaceA(frases.get(frase));
      if (!enlace) continue;
      trozos.push(texto.slice(fin, index), { texto: frase, ...enlace });
      fin = index + frase.length;
    }
    return [...trozos, texto.slice(fin)].filter(Boolean);
  };
}
