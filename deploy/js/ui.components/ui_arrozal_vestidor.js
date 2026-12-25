import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import { cargaArrozal } from "../services/arrozal.service.js";
import { cambiaRopaVoidy, leeFiestaVoidy, leeRopaVoidy, ponFiestaVoidy } from "../services/voidy_ropa.service.js";
import { state } from "../state.js";
import { subscribe } from "../store/state.store.js";
import { progresoRopa } from "../utils/arrozal/motor.js";
import { DESBLOQUEOS_ROPA, ORDEN_ROPA } from "../utils/arrozal/reglas.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { HUECOS_ROPA, PIEZAS_ROPA } from "../utils/voidy_ropa.js";
import { barra, boton, escribe, llena, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";
import { creaActor } from "./ui_voidy.js";

const RUTA_ROPA = new URL("../../assets/voidy_ropa/", import.meta.url).href;
const SVG = "http://www.w3.org/2000/svg";
const LADO_PREVIA = 48;
const POR_HUECO = Object.fromEntries(HUECOS_ROPA.map((h) => [h, ORDEN_ROPA.filter((id) => PIEZAS_ROPA[id]?.hueco === h)]));

export function iconoPieza(id) {
  const img = creaNodo("img", "arz-pieza-icono");
  img.src = RUTA_ROPA + PIEZAS_ROPA[id].icono;
  img.alt = "";
  img.width = 16;
  img.height = 16;
  img.decoding = "async";
  img.setAttribute("aria-hidden", "true");
  return img;
}

function iconoNada() {
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ class: "arz-pieza-nada", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "aria-hidden": "true" })) {
    svg.setAttribute(k, v);
  }
  const circulo = document.createElementNS(SVG, "circle");
  for (const [k, v] of Object.entries({ cx: "12", cy: "12", r: "8" })) circulo.setAttribute(k, v);
  const linea = document.createElementNS(SVG, "line");
  for (const [k, v] of Object.entries({ x1: "6.5", y1: "17.5", x2: "17.5", y2: "6.5" })) linea.setAttribute(k, v);
  svg.append(circulo, linea);
  return svg;
}

function condicionDe(e, id, t) {
  const regla = DESBLOQUEOS_ROPA[id];
  if (!regla || regla.tipo === "inicio") return "";
  const { lleva, meta } = progresoRopa(e, id);
  const n = fmtNumero(Math.min(lleva, meta), { maximumFractionDigits: 0 });
  const m = fmtNumero(meta, { maximumFractionDigits: 0 });
  if (regla.tipo === "cosecha") return plantilla(t.ropaCondicion.cosecha, { c: t.cultivos[regla.c], n, m });
  return plantilla(t.ropaCondicion[regla.tipo], { n, m });
}

export function creaVestidor({ lee, textos, arrozal = true }) {
  let hueco = HUECOS_ROPA[0];
  let firma = "";
  let cartas = [];
  let animado = false;

  const nodo = creaNodo("div", "arz-vestidor");
  const cabecera = creaNodo("div", "arz-vestidor-cabecera");
  const previa = creaNodo("div", "arz-vestidor-previa");
  previa.setAttribute("aria-hidden", "true");
  const actor = creaActor(LADO_PREVIA, { arrozal, sinFiesta: true });
  previa.append(actor.nodo);

  const info = creaNodo("div", "arz-vestidor-info");
  const tituloFila = creaNodo("div", "arz-vestidor-titulo");
  const titulo = creaNodo("strong");
  const cuenta = creaNodo("span", "arz-nivel");
  tituloFila.append(titulo, cuenta);
  const puestos = Object.fromEntries(HUECOS_ROPA.map((h) => [h, creaNodo("span", "arz-vestidor-puesto")]));
  info.append(tituloFila, ...Object.values(puestos));
  cabecera.append(previa, info);

  const huecos = creaNodo("div", "arz-grupos");
  huecos.setAttribute("role", "group");
  const botonesHueco = HUECOS_ROPA.map((h) => {
    const b = boton("arz-grupo", `hueco-${h}`, () => {
      hueco = h;
      actualiza();
    });
    return { h, b };
  });
  huecos.append(...botonesHueco.map(({ b }) => b));

  const lista = creaNodo("div", "arz-vestidor-lista");
  const fiesta = boton("palette-paseo", "traje-festivo", () => {
    ponFiestaVoidy(!leeFiestaVoidy());
    actualiza();
  });
  fiesta.setAttribute("role", "switch");
  nodo.append(cabecera, fiesta, huecos, lista);

  function elige(id) {
    const e = lee();
    if (!e || (id !== null && !progresoRopa(e, id).ganada)) return;
    const actual = leeRopaVoidy({ arrozal });
    cambiaRopaVoidy({ ...actual, [hueco]: id });
    actualiza();
  }

  function creaCarta(id) {
    const b = boton("arz-mejora arz-pieza", id ? `pieza-${id}` : "pieza-nada", () => elige(id));
    const dibujo = creaNodo("span", "arz-dibujo");
    dibujo.append(id ? iconoPieza(id) : iconoNada());
    const letras = creaNodo("span", "arz-mejora-letras");
    const nombre = creaNodo("strong");
    const detalle = creaNodo("span");
    letras.append(nombre, detalle);
    const estado = creaNodo("span", "arz-nivel");
    const avance = id && DESBLOQUEOS_ROPA[id].tipo !== "inicio" ? barra() : null;
    b.append(dibujo, letras, estado);
    if (avance) b.append(avance);
    return { id, b, nombre, detalle, estado, avance };
  }

  function actualiza() {
    const e = lee();
    if (!e) return;
    const t = textos();
    const ropa = leeRopaVoidy({ arrozal });
    const ganadas = ORDEN_ROPA.filter((id) => progresoRopa(e, id).ganada).length;
    escribe(titulo, t.vestidor);
    escribe(cuenta, plantilla(t.ropaCuenta, { n: fmtNumero(ganadas), m: fmtNumero(ORDEN_ROPA.length) }));
    escribe(fiesta, t.trajeFestivo);
    fiesta.setAttribute("aria-checked", String(leeFiestaVoidy()));
    huecos.setAttribute("aria-label", t.vestidor);
    for (const h of HUECOS_ROPA) {
      const puesta = ropa[h];
      escribe(puestos[h], `${t.huecosRopa[h]}: ${puesta ? t.piezas[puesta] : t.sinPieza}`);
    }
    for (const { h, b } of botonesHueco) {
      escribe(b, t.huecosRopa[h]);
      b.setAttribute("aria-pressed", String(h === hueco));
    }
    if (firma !== hueco) {
      firma = hueco;
      cartas = [creaCarta(null), ...POR_HUECO[hueco].map(creaCarta)];
      rehaz(lista, ...cartas.map(({ b }) => b));
    }
    const puesta = ropa[hueco];
    for (const carta of cartas) {
      const { id, b, nombre, detalle, estado, avance } = carta;
      const { lleva, meta, ganada } = id ? progresoRopa(e, id) : { lleva: 0, meta: 0, ganada: true };
      const activa = puesta === id;
      const rotulo = id ? t.piezas[id] : t.sinPieza;
      const falta = ganada ? "" : condicionDe(e, id, t);
      escribe(nombre, rotulo);
      escribe(detalle, falta);
      escribe(estado, activa ? t.ropaPuesta : "");
      b.classList.toggle("arz-puesta", activa);
      b.classList.toggle("arz-puede", ganada && !activa);
      b.classList.toggle("arz-bloqueada", !ganada);
      b.setAttribute("aria-disabled", String(!ganada));
      if (ganada) b.setAttribute("aria-pressed", String(activa));
      else b.removeAttribute("aria-pressed");
      b.setAttribute("aria-label", [rotulo, activa ? t.ropaPuesta : falta].filter(Boolean).join(". "));
      if (avance) {
        avance.classList.toggle("hidden", ganada);
        if (!ganada && meta) llena(avance, lleva / meta);
      }
    }
  }

  const olvida = subscribe("voidyRopa", () => {
    if (nodo.isConnected) actualiza();
  });

  function anima() {
    if (animado) return;
    animado = true;
    actor.anima("idle", Infinity);
  }

  function pausa() {
    if (!animado) return;
    animado = false;
    actor.quieto("idle");
  }

  function desmonta() {
    pausa();
    olvida();
    actor.apaga();
  }

  return { nodo, actualiza, traduce: actualiza, anima, pausa, desmonta };
}

export function abreVestidor(titulo, ayuda) {
  const { partida } = cargaArrozal();
  const textos = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
  const vestidor = creaVestidor({ lee: () => partida, textos, arrozal: false });
  const { caja, mostrar } = creaVentana(titulo, textos().cerrar, "arz-ventana", vestidor.desmonta);
  if (ayuda) caja.append(creaNodo("p", "arz-ajuste-ayuda", ayuda));
  caja.append(vestidor.nodo);
  vestidor.actualiza();
  mostrar();
  vestidor.anima();
}
