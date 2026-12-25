import { RECORRIDO_TEXTS } from "../assets/recorrido_texts.js";
import { state } from "../state.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { PANELES, RECORRIDOS, creaRecorrido, seTocan, sitiosJunto } from "../utils/recorrido.js";
import { BARRAS, LADO, huecoLibre, sePuedeTocar, sitioDelBocadillo, sueloDe } from "../utils/voidy_paseo.js";
import { creaNodo } from "./ui_ventana.js";
import { creaActor, menosMovimiento, resalta } from "./ui_voidy.js";

const MARGEN = 8;
const REJILLA = 28;
const ESPERA_AJUSTE = 150;
const PAUSA_BIEN = 700;
const ESPERA_APARICION = 8000;
const DURA_ADIOS = 6000;
const PANELES_ABIERTOS = `:is(${Object.values(PANELES).map((p) => p.raiz).join(", ")}).open`;

let activa = null;
let pendiente = null;

const textos = () => RECORRIDO_TEXTS[state.currentLang] || RECORRIDO_TEXTS.es;
const estrecha = () => matchMedia("(max-width: 768px)").matches;
const tactil = () => matchMedia("(pointer: coarse)").matches;
const cajaEn = ({ x, y }, ancho, alto) => ({ left: x, top: y, right: x + ancho, bottom: y + alto, width: ancho });
const cumple = ({ de, es }) => Boolean(document.querySelector(de)?.matches(es));
const esPestana = (clave) => clave !== "buscador" && !PANELES[clave];
const raizDe = (clave) => (clave === "buscador" ? null : PANELES[clave]?.raiz || `#mode-${clave}`);
const enAncho = (el) => {
  const r = el?.getBoundingClientRect();
  return Boolean(r?.width && r.height && r.left >= -1 && r.right <= document.documentElement.clientWidth + 1);
};

function textoDelPaso(id) {
  const { pasos } = textos();
  return (tactil() && pasos[`${id}Tactil`]) || pasos[id];
}

function creaBoton(clase, alPulsar) {
  const boton = creaNodo("button", clase);
  boton.type = "button";
  boton.addEventListener("click", alPulsar);
  return boton;
}

function escucha({ hecho, pulsa }, alHacer) {
  const oyente = new AbortController();
  const el = hecho && document.querySelector(hecho.de);
  const vigia = new MutationObserver(() => cumple(hecho) && alHacer());
  if (el) vigia.observe(el, { attributes: true, attributeFilter: ["class", "style", "hidden"], childList: true });
  if (pulsa) document.addEventListener("click", (e) => e.target.closest?.(pulsa) && alHacer(), { capture: true, signal: oyente.signal });
  return () => {
    oyente.abort();
    vigia.disconnect();
  };
}

function aguarda(raiz, listo, alAcabar) {
  const reloj = setTimeout(alAcabar, ESPERA_APARICION);
  const vigia = new MutationObserver(() => listo() && alAcabar());
  if (raiz) vigia.observe(raiz, { attributes: true, attributeFilter: ["class", "style", "hidden"], childList: true, subtree: true });
  return () => {
    clearTimeout(reloj);
    vigia.disconnect();
  };
}

function creaGuia(clave) {
  const raizSel = raizDe(clave);
  const pestana = esPestana(clave) ? clave : state.activeTab;
  const oyentes = new AbortController();
  const caja = creaNodo("section", "voidy-guia");
  const globo = creaNodo("div", "voidy-globo");
  const texto = creaNodo("p", "voidy-globo-texto");
  const pie = creaNodo("div", "voidy-globo-pie");
  const cuenta = creaNodo("span", "voidy-globo-cuenta");
  const si = creaBoton("pregunta-boton is-principal", () => actual.alSi());
  const no = creaBoton("pregunta-boton", () => actual.alNo());
  const actor = creaActor(LADO);
  let actual = null;
  let senalado = null;
  let celebrando = false;
  let reloj = 0;
  let relojAdios = 0;
  let alCerrar = null;

  const debajo = (x, y) => document.elementsFromPoint(x, y).find((el) => !caja.contains(el));

  function encimaDe(el) {
    const r = el.getBoundingClientRect();
    return r.width && r.height ? debajo(r.left + r.width / 2, r.top + r.height / 2) : null;
  }

  function alcanza(el) {
    const encima = encimaDe(el);
    return Boolean(encima) && (el.contains(encima) || encima.contains(el));
  }

  function apartaPanel(el) {
    const r = el.getBoundingClientRect();
    const pila = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const tapan = new Set(pila.map((otro) => otro.closest(PANELES_ABIERTOS)).filter((panel) => panel && !panel.contains(el)));
    for (const panel of tapan) {
      oye(panel, "transitionend", ajusta);
      panel.classList.remove("open", "gp-open");
    }
    return tapan.size > 0;
  }

  function seVe(senal) {
    const el = document.querySelector(senal);
    if (!enAncho(el)) return false;
    if (!alcanza(el)) el.scrollIntoView({ block: "center" });
    return alcanza(el) || apartaPanel(el);
  }

  function blanco() {
    const el = actual.senal && document.querySelector(actual.senal);
    return el && alcanza(el) ? el : null;
  }

  function buscaSitio(el) {
    const { offsetWidth: ancho, offsetHeight: alto } = globo;
    const limites = { left: MARGEN, right: document.documentElement.clientWidth - MARGEN, top: MARGEN, bottom: sueloDe(BARRAS) - MARGEN };
    const esquina = { voidy: { x: MARGEN, y: limites.bottom - LADO }, bocadillo: { x: MARGEN + LADO + 4, y: limites.bottom - alto } };
    if (estrecha()) return esquina;
    const r = el?.getBoundingClientRect();
    const zona = r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom + (actual.hueco || 0) };
    const fuera = (p, w, h) => !zona || !seTocan(cajaEn(p, w, h), zona);
    const puestos = sitiosJunto(r, { ancho: document.documentElement.clientWidth, techo: MARGEN, suelo: limites.bottom }).filter((p) => fuera(p, LADO, LADO));
    for (const [junto, limpio] of [[true, true], [true, false], [false, true], [false, false]]) {
      const libre = (p) => fuera(p, ancho, alto) && (!limpio || huecoLibre(p, ancho, alto, debajo, REJILLA));
      for (const voidy of puestos) {
        if (voidy.junto !== junto || ((junto || limpio) && !sePuedeTocar(voidy, debajo))) continue;
        const bocadillo = sitioDelBocadillo({ voidy: cajaEn(voidy, LADO, LADO), ancho, alto, limites, libre });
        if (bocadillo) return { voidy, bocadillo };
      }
    }
    return esquina;
  }

  async function coloca() {
    const el = blanco();
    const { voidy, bocadillo } = buscaSitio(el);
    const aqui = actor.donde();
    globo.style.transform = `translate(${bocadillo.x}px, ${bocadillo.y}px)`;
    if (Math.hypot(voidy.x - aqui.x, voidy.y - aqui.y) > 2) {
      actor.corta();
      if (menosMovimiento()) actor.ponEn(voidy);
      else if (!(await actor.salta(voidy))) return;
    }
    if (!el) {
      if (actual.gesto) actor.gesto(actual.gesto, 2);
      return;
    }
    const r = el.getBoundingClientRect();
    actor.mira(r.left + r.width / 2 - voidy.x - LADO / 2);
    if (senalado === el) return;
    senalado = el;
    resalta(el);
    actor.gesto("point", 3);
  }

  function ajusta() {
    clearTimeout(reloj);
    reloj = setTimeout(() => celebrando || coloca(), ESPERA_AJUSTE);
  }

  const vigilaTamano = new ResizeObserver(ajusta);

  function escribe() {
    const t = textos();
    caja.setAttribute("aria-label", t.nombre);
    texto.textContent = actual.texto();
    pie.hidden = !actual.si;
    si.textContent = t[actual.si];
    no.textContent = t[actual.no];
    cuenta.textContent = actual.cuenta ? plantilla(t.cuenta, actual.cuenta) : "";
  }

  function dice(nuevo) {
    actual = nuevo;
    senalado = null;
    celebrando = false;
    clearTimeout(reloj);
    escribe();
    vigilaTamano.disconnect();
    const observado = [raizSel, actual.senal].filter(Boolean).join();
    if (observado) for (const el of document.querySelectorAll(observado)) vigilaTamano.observe(el);
    coloca();
    const el = estrecha() && blanco();
    if (el && seTocan(el.getBoundingClientRect(), globo.getBoundingClientRect())) el.scrollIntoView({ block: "center" });
  }

  async function celebra() {
    celebrando = true;
    actual = { ...actual, texto: () => textos().bien };
    escribe();
    actor.corta();
    if (!menosMovimiento() && !(await actor.salta(actor.donde()))) return;
    actor.anima("celebra");
    await actor.espera(PAUSA_BIEN);
  }

  function dondePasea() {
    const r = document.querySelector(".voidy-paseo")?.getBoundingClientRect();
    return r && r.top > 0 && r.bottom < innerHeight ? { x: r.left, y: r.top } : null;
  }

  async function cierra() {
    if (oyentes.signal.aborted) return;
    oyentes.abort();
    olvidaIdioma();
    vigilaTamano.disconnect();
    clearTimeout(reloj);
    clearTimeout(relojAdios);
    globo.remove();
    alCerrar?.();
    if (activa === guia) activa = null;
    actor.corta();
    const casa = dondePasea();
    if (actual && !menosMovimiento()) await actor.salta(casa || { x: actor.donde().x, y: innerHeight + LADO }, !casa, false);
    actor.quieto();
    actor.apaga();
    caja.remove();
    if (!activa) document.body.classList.remove("voidy-guiando");
  }

  function despide() {
    dice({ texto: () => textos().otroDia });
    relojAdios = setTimeout(cierra, DURA_ADIOS);
  }

  const olvidaIdioma = state.subscribe("currentLang", (idioma) => {
    actor.refresca(idioma);
    escribe();
    ajusta();
  });
  const oye = (donde, evento, fn, capture = false) => donde.addEventListener(evento, fn, { signal: oyentes.signal, passive: true, capture });
  oye(document, "vs:tab", (e) => e.detail.mode !== pestana && cierra());
  oye(document, "scroll", ajusta, true);
  oye(caja, "click", (e) => e.stopPropagation());
  oye(globalThis, "resize", ajusta);
  oye(globalThis, "keydown", (e) => e.key === "Escape" && !e.defaultPrevented && cierra());

  texto.setAttribute("aria-live", "polite");
  actor.nodo.setAttribute("aria-hidden", "true");
  pie.append(si, no, cuenta);
  globo.append(texto, pie);
  caja.append(actor.nodo, globo);
  actor.ponEn(dondePasea() || { x: MARGEN, y: innerHeight });
  document.body.append(caja);
  document.body.classList.add("voidy-guiando");

  const guia = {
    dice,
    celebra,
    cierra,
    despide,
    seVe,
    alCerrar(fn) {
      alCerrar = fn;
    },
  };
  return guia;
}

function recorre(guia, clave) {
  const raizSel = raizDe(clave);
  const recorrido = creaRecorrido(RECORRIDOS[clave], {
    seVe: guia.seVe,
    cumple,
    escucha,
    aguarda: (listo, alAcabar) => aguarda(raizSel && document.querySelector(raizSel), listo, alAcabar),
    celebra: guia.celebra,
    acaba: guia.cierra,
    pinta: ({ id, senal, hueco }, cuenta) => guia.dice({
      texto: () => textoDelPaso(id),
      senal,
      hueco,
      cuenta,
      si: "siguiente",
      no: "salir",
      alSi: recorrido.sigue,
      alNo: guia.cierra,
    }),
  });
  guia.alCerrar(recorrido.sale);
  recorrido.sigue();
}

function cancelaPendiente() {
  pendiente?.();
  pendiente = null;
}

function arranca(clave) {
  activa?.cierra();
  activa = creaGuia(clave);
  recorre(activa, clave);
}

function esperaYArranca(clave, tabEsperada) {
  const primero = RECORRIDOS[clave]?.[0];
  const listo = () => Boolean(primero && enAncho(document.querySelector(primero.senal)));
  if (!primero || listo()) {
    arranca(clave);
    return;
  }
  const oyente = new AbortController();
  const raizSel = raizDe(clave);
  let suelta = null;
  const para = () => {
    oyente.abort();
    suelta?.();
    suelta = null;
    if (pendiente === para) pendiente = null;
  };
  pendiente = para;
  document.addEventListener("vs:tab", (e) => e.detail.mode !== tabEsperada && para(), { signal: oyente.signal, passive: true });
  suelta = aguarda(raizSel && document.querySelector(raizSel), listo, () => {
    if (pendiente !== para) return;
    para();
    arranca(clave);
  });
}

async function abreYArranca(clave, panel) {
  const nodo = document.querySelector(panel.raiz);
  if (!nodo) return;
  const tabInicial = state.activeTab;
  const oyente = new AbortController();
  let vivo = true;
  const para = () => {
    vivo = false;
    oyente.abort();
    if (pendiente === para) pendiente = null;
  };
  pendiente = para;
  document.addEventListener("vs:tab", (e) => e.detail.mode !== tabInicial && para(), { signal: oyente.signal, passive: true });
  await new Promise((sigue) => setTimeout(sigue));
  if (!vivo) return;
  const animaciones = [];
  for (const otro of Object.values(PANELES)) {
    if (otro === panel || (otro.lado !== panel.lado && !estrecha())) continue;
    const el = document.querySelector(otro.raiz);
    if (!el?.matches(otro.abierto)) continue;
    el.classList.remove("open", "gp-open");
    animaciones.push(...(el.getAnimations?.() || []));
  }
  if (!nodo.matches(panel.abierto)) {
    document.querySelector(panel.boton)?.click();
    animaciones.push(...(nodo.getAnimations?.() || []));
  }
  if (animaciones.length) await Promise.allSettled(animaciones.map((a) => a.finished));
  if (!vivo || state.activeTab !== tabInicial) return;
  para();
  esperaYArranca(clave, tabInicial);
}

export function ensenaPestana(clave) {
  if (!RECORRIDOS[clave]) return;
  cancelaPendiente();
  activa?.cierra();
  const panel = PANELES[clave];
  if (panel) {
    abreYArranca(clave, panel);
    return;
  }
  if (esPestana(clave) && state.activeTab !== clave) {
    globalThis.navegarA?.({ tab: clave });
    esperaYArranca(clave, clave);
    return;
  }
  arranca(clave);
}

export function daBienvenida(tab, alResponder) {
  if (activa || pendiente) return;
  const guia = creaGuia(tab);
  activa = guia;
  guia.alCerrar(alResponder);
  guia.dice({
    texto: () => textos().hola,
    gesto: "wave",
    si: "si",
    no: "no",
    alSi() {
      alResponder();
      recorre(guia, tab);
    },
    alNo() {
      alResponder();
      guia.despide();
    },
  });
}
