import { VOIDY_ENTRADA_TEXTS } from "../assets/voidy_entrada_texts.js";
import { anotaEnEstaVisita, guardaPref, leePref, yaEnEstaVisita } from "../services/ui_prefs.service.js";
import { LADO, huecoLibre, sitioDelBocadillo } from "../utils/voidy_paseo.js";
import { creaNodo } from "./ui_ventana.js";
import { creaVivo } from "./ui_voidy_vivo.js";

const ESCONDIDO_KEY = "vs:voidy:entrada";
const SALUDADO_KEY = "vs:voidy:saludado";
const BLOQUES_ENTRADA = ".metric-card, .feature-stage, .demo-card, .table-wrap, .download-panel, .req-card, .story-card, #faq-list > *";
const DURA_SALUDO = 9000;
const REINTENTO = 3000;
const REINTENTOS = 20;
const TOQUES_SOMBREROS = 5;
const MARGEN = 8;

const textos = () => VOIDY_ENTRADA_TEXTS[document.documentElement.lang] || VOIDY_ENTRADA_TEXTS.en;

function creaEnlace(href, texto, clase) {
  const enlace = creaNodo("a", clase, texto);
  enlace.href = href;
  return enlace;
}

function creaBoton(texto, clase, alPulsar) {
  const boton = creaNodo("button", clase, texto);
  boton.type = "button";
  boton.addEventListener("click", alPulsar);
  return boton;
}

function creaPregunta({ pregunta, respuesta, ir, href }) {
  const ficha = creaNodo("details", "voidy-duda");
  const cuerpo = creaNodo("p", "voidy-respuesta", `${respuesta} `);
  ficha.name = "voidy-duda";
  cuerpo.append(creaEnlace(href, ir));
  ficha.append(creaNodo("summary", "", pregunta), cuerpo);
  return ficha;
}

function creaEntrada(alEsconder) {
  const oyentes = new AbortController();
  const saludo = creaNodo("div", "voidy-saludo");
  const panel = creaNodo("div", "voidy-panel");
  let abierto = null;
  let relojSaludo = 0;
  let toques = 0;
  let conSombreros = false;

  const vivo = creaVivo({
    selector: () => BLOQUES_ENTRADA,
    panel: () => document.getElementById("main-content"),
    distraido: () => Boolean(abierto),
    alTocar,
    desde: document.documentElement.clientWidth - LADO * 2,
  });
  const { caja, toque } = vivo;
  saludo.setAttribute("role", "status");
  panel.id = "voidy-panel";
  panel.setAttribute("role", "group");
  panel.hidden = true;
  toque.setAttribute("aria-controls", panel.id);
  toque.setAttribute("aria-expanded", "false");
  caja.append(saludo, panel);

  const debajo = (x, y) => document.elementsFromPoint(x, y).find((el) => !caja.contains(el));

  function coloca(nodo, sinTapar) {
    const voidy = caja.getBoundingClientRect();
    const { offsetWidth: ancho, offsetHeight: alto } = nodo;
    const limites = {
      left: MARGEN,
      right: document.documentElement.clientWidth - MARGEN,
      top: document.querySelector(".site-header").getBoundingClientRect().bottom + MARGEN,
      bottom: innerHeight - MARGEN,
    };
    const sitio = sitioDelBocadillo({ voidy, ancho, alto, limites, libre: sinTapar && ((p) => huecoLibre(p, ancho, alto, debajo)) });
    if (!sitio) return false;
    nodo.style.left = `${sitio.x - voidy.left}px`;
    nodo.style.top = `${sitio.y - voidy.top}px`;
    return true;
  }

  function aLaVista() {
    const { top, bottom } = caja.getBoundingClientRect();
    return bottom > 0 && top < innerHeight;
  }

  function cierra() {
    clearTimeout(relojSaludo);
    if (abierto === panel && panel.contains(document.activeElement)) toque.focus({ preventScroll: true });
    abierto = null;
    saludo.replaceChildren();
    saludo.classList.remove("is-abierto");
    panel.hidden = true;
    toque.setAttribute("aria-expanded", "false");
  }

  function llenaPanel() {
    const t = textos();
    const cabecera = creaNodo("div", "voidy-cabecera");
    const dudas = t.lista.map(creaPregunta);
    const sitios = creaNodo("div", "voidy-sitios");
    cabecera.append(creaNodo("strong", "", t.titulo), creaBoton(t.cierra, "voidy-texto", cierra));
    sitios.append(...t.enlaces.map(({ nombre, href }) => creaEnlace(href, nombre, "voidy-sitio")));
    for (const duda of dudas) duda.addEventListener("toggle", () => abierto === panel && coloca(panel));
    panel.setAttribute("aria-label", t.boton);
    panel.replaceChildren(
      cabecera,
      creaNodo("p", "voidy-que", t.que),
      creaNodo("p", "voidy-rotulo", t.preguntas),
      ...dudas,
      creaNodo("p", "voidy-rotulo", t.sitios),
      sitios,
      creaBoton(t.esconde, "voidy-texto", alEsconder),
    );
  }

  function abre() {
    cierra();
    llenaPanel();
    anotaEnEstaVisita(SALUDADO_KEY);
    abierto = panel;
    panel.hidden = false;
    toque.setAttribute("aria-expanded", "true");
    coloca(panel);
  }

  async function alTocar() {
    toques += 1;
    if (abierto === panel) cierra();
    else abre();
    if (conSombreros) return;
    if (toques % TOQUES_SOMBREROS) {
      vivo.saluda();
      return;
    }
    conSombreros = true;
    await vivo.luceSombreros();
    conSombreros = false;
  }

  function daLaBienvenida(quedan) {
    if (abierto || yaEnEstaVisita(SALUDADO_KEY)) return;
    saludo.textContent = textos().saludo;
    if (!document.hidden && caja.classList.contains("is-tocable") && aLaVista() && coloca(saludo, true)) {
      anotaEnEstaVisita(SALUDADO_KEY);
      abierto = saludo;
      saludo.classList.add("is-abierto");
      vivo.saluda();
      relojSaludo = setTimeout(cierra, DURA_SALUDO);
      return;
    }
    saludo.replaceChildren();
    if (quedan) relojSaludo = setTimeout(() => daLaBienvenida(quedan - 1), REINTENTO);
  }

  function rotula() {
    toque.setAttribute("aria-label", textos().boton);
    vivo.refresca();
    if (abierto === saludo) saludo.textContent = textos().saludo;
    if (abierto !== panel) return;
    llenaPanel();
    coloca(panel);
  }

  function alDesplazar(e) {
    if (!abierto || caja.contains(e.target)) return;
    if (!aLaVista() || (abierto === saludo && caja.classList.contains("is-fijo"))) cierra();
  }

  function alRedimensionar() {
    if (abierto === panel) coloca(panel);
    else if (abierto) cierra();
  }

  const escucha = (donde, evento, fn, capture = false) => donde.addEventListener(evento, fn, { signal: oyentes.signal, passive: true, capture });
  const vigilaIdioma = new MutationObserver(rotula);
  vigilaIdioma.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  escucha(document, "keydown", (e) => e.key === "Escape" && abierto && cierra());
  escucha(document, "pointerdown", (e) => abierto === panel && !caja.contains(e.target) && cierra());
  escucha(document, "scroll", alDesplazar, true);
  escucha(globalThis, "resize", alRedimensionar);
  saludo.addEventListener("click", cierra);
  rotula();
  vivo.empieza().then(() => {
    if (!oyentes.signal.aborted) daLaBienvenida(REINTENTOS);
  });

  return () => {
    cierra();
    oyentes.abort();
    vigilaIdioma.disconnect();
    vivo.apaga();
  };
}

function montaEntrada() {
  let apaga = null;
  const vuelve = creaBoton(textos().muestra, "voidy-texto voidy-vuelve", () => {
    guardaPref(ESCONDIDO_KEY, "1");
    enciende();
  });

  function enciende() {
    vuelve.hidden = true;
    apaga = creaEntrada(esconde);
  }

  function esconde() {
    guardaPref(ESCONDIDO_KEY, "0");
    apaga();
    vuelve.hidden = false;
    vuelve.focus({ preventScroll: true });
  }

  document.querySelector(".footer-links").append(vuelve);
  new MutationObserver(() => {
    vuelve.textContent = textos().muestra;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  if (leePref(ESCONDIDO_KEY) !== "0") enciende();
}

montaEntrada();
