import { limpiaPregunta } from "./preguntas/motor_preguntas.js";
import { LADO } from "./voidy_paseo.js";

export const RECORRIDOS = {
  relic: [
    { id: "busca", senal: "#relicInput", hueco: 280, hecho: { de: "#relic-contents", es: ":not(.hidden)" } },
    { id: "precio", senal: "#relic-profit-display", espera: { de: "#relic-profit-display", es: ":not(.loading)" } },
    { id: "suma", senal: "#btn-relic-inv-add", pulsa: "#btn-relic-inv-add" },
    {
      id: "fisuras",
      senal: "#mission-toggle-btn",
      hecho: { de: "#best-missions-container", es: ".open" },
      siHecho: { id: "fisurasAbiertas", senal: "#best-missions-container" },
    },
    { id: "pregunta", senal: "#btn-palette-trigger", hecho: { de: "body", es: ".palette-open" } },
  ],
};

const PETICION = new RegExp(
  "^((quiero |ver |el |un |a |the )*(tutorial|recorrido|tour)|ensename|muestrame" +
    "|(me )?(ensename|ensenas|ensena|muestrame) (a usar (esto|la app|la pagina|voidstonks)|como (se usa|funciona)( esto)?|esto|esta pestana|la app|la pagina)" +
    "|como (se usa|funciona|uso) (esto|la app|la pagina|voidstonks|esta pestana)" +
    "|(can you )?(show|teach) me( around|( how)? to use (this|voidstonks)| how (this|it) works| this( tab)?)?" +
    "|how (do i|to) use (this|voidstonks|this tab)|how does this work)$",
);

const PETICION_ROPA = new RegExp(
  "^((quiero|puedo|como|how do i|how to|how can i|can i|i want to) )*(personalizar?|vestir|viste|visto|vestidor|ropa|disfra(z|ces|zar)|sombreros?|accesorios" +
    "|(cambia|cambiar|cambio|poner|pon) (de |la |el )?(ropa|sombrero)|customi[sz]e|wardrobe|outfits?|clothes|hats?|accessories|dress( up)?|change (the )?(clothes|outfit|hat))" +
    "( (a|de|del|para|for|of|to))?( voidys?)?$|^voidys? (ropa|outfits?|clothes|hats?|wardrobe)$",
);

const PALABRAS_RECORRIDO = [["tutorial", 3], ["tour", 3], ["recorrido", 4]];

export function completaRecorrido(texto) {
  const limpio = limpiaPregunta(texto);
  return PALABRAS_RECORRIDO.find(([palabra, minimo]) => limpio.length >= minimo && palabra.startsWith(limpio))?.[0];
}

export const pideRecorrido = (texto) => PETICION.test(limpiaPregunta(texto));

export const pideRopa = (texto) => PETICION_ROPA.test(limpiaPregunta(texto));

export function creaRecorrido(pasos, { seVe, cumple, escucha, aguarda, pinta, celebra, acaba }) {
  let i = -1;
  let turno = 0;
  let olvida = null;

  function sale() {
    turno += 1;
    olvida?.();
    olvida = null;
  }

  function elige(paso) {
    const queda = paso.hecho && cumple(paso.hecho) ? paso.siHecho : paso;
    return queda && seVe(queda.senal) ? queda : null;
  }

  async function logra() {
    sale();
    const mio = turno;
    await celebra();
    if (mio !== turno) return;
    const { espera, senal } = pasos[i + 1] || {};
    const listo = () => cumple(espera) && seVe(senal);
    if (!espera || listo()) sigue();
    else olvida = aguarda(listo, sigue);
  }

  function sigue() {
    sale();
    while (++i < pasos.length) {
      const paso = elige(pasos[i]);
      if (!paso) continue;
      olvida = escucha(paso, logra);
      pinta(paso, { n: i + 1, m: pasos.length });
      return;
    }
    acaba();
  }

  return { sigue, sale };
}

export function sitiosJunto(r, { ancho, techo, suelo }) {
  const abajo = [0.5, 0.3, 0.7, 0.1, 0.9].map((parte) => ({ x: ancho * parte - LADO / 2, y: suelo - LADO }));
  const centro = r && (r.left + r.right - LADO) / 2;
  const cerca = r ? [
    { x: r.left - LADO - 4, y: Math.min(r.bottom, suelo) - LADO },
    { x: r.right + 4, y: Math.min(r.bottom, suelo) - LADO },
    { x: centro, y: r.top - LADO },
    { x: centro, y: r.bottom + 4 },
  ] : [];
  return [...cerca.map((p) => ({ ...p, junto: true })), ...abajo.map((p) => ({ ...p, junto: false }))]
    .map(({ x, y, junto }) => ({ x: Math.round(x), y: Math.round(y), junto }))
    .filter(({ x, y }) => x >= 0 && x + LADO <= ancho && y >= techo && y + LADO <= suelo);
}

export const seTocan = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
