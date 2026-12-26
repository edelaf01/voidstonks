import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { BARRAS, BLOQUES, selectorRespuesta } from "../utils/voidy_paseo.js";
import { openPalette } from "./ui_palette_atajos.js";
import { relevo, resalta } from "./ui_voidy.js";
import { creaVivo } from "./ui_voidy_vivo.js";

const ESCANER = "#scanner-toggle.active, #scanner-drawer.open, #mobile-scan-btn.scanning, #mobile-scan-btn.processing";
const CADA_BUSQUEDA = 250;

let paseo = null;

function creaPaseo(hayModal) {
  const oyentes = new AbortController();
  let relojSenal = 0;
  let saludo = document.body.classList.contains("palette-open");

  const vivo = creaVivo({
    selector: () => BLOQUES[state.activeTab],
    panel: () => document.getElementById(`mode-${state.activeTab}`),
    barras: BARRAS,
    distraido: () => hayModal() || document.body.classList.contains("voidy-guiando") || Boolean(document.querySelector(ESCANER)),
    alTocar() {
      relevo.saluda = true;
      openPalette();
    },
    travesuras: true,
  });

  function busca(destino, intentos = 12) {
    clearTimeout(relojSenal);
    relojSenal = setTimeout(() => {
      const selector = selectorRespuesta(destino);
      if (!selector) return;
      const bloque = hayModal() ? null : [...document.querySelectorAll(selector)].find(vivo.senala);
      if (bloque) resalta(bloque);
      else if (intentos) busca(destino, intentos - 1);
    }, CADA_BUSQUEDA);
  }

  function rotula() {
    vivo.toque.setAttribute("aria-label", TEXTS[state.currentLang].palette.title);
    vivo.refresca(state.currentLang);
  }
  const olvidaIdioma = state.subscribe("currentLang", rotula);
  rotula();
  document.addEventListener("vs:voidy", (e) => busca(e.detail), { signal: oyentes.signal });
  relevo.presta = vivo.presta;
  relevo.devuelve = (pos) => {
    vivo.vuelve(pos, saludo);
    saludo = false;
  };
  if (saludo) vivo.presta();
  else vivo.empieza();

  return () => {
    relevo.presta = null;
    relevo.devuelve = null;
    oyentes.abort();
    olvidaIdioma();
    clearTimeout(relojSenal);
    vivo.apaga();
  };
}

export function enciendePaseo(hayModal) {
  paseo ??= creaPaseo(hayModal);
}

export function apagaPaseo() {
  paseo?.();
  paseo = null;
}
