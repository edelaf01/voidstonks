import { state, TABS } from "../state.js";
import { ARROZAL_AJUSTE_TEXTS } from "../assets/arrozal_ajuste_texts.js";
import { guardaPref, leePref } from "../services/ui_prefs.service.js";
import { showToast } from "./ui_components.js";
import { creaNubeArrozal } from "./ui_arrozal_nube.js";
import { initBackgroundRelicScanner } from "./ui_arrozal_relic_scanner.js";
import { reflowTabs } from "./ui_tab_fan.js";
import { creaNodo } from "./ui_ventana.js";

const MODO = "arrozal";
const CLAVE_ACTIVO = "vs_arrozal_activo";
const SVG = "http://www.w3.org/2000/svg";
const TRAZOS = ["M12 21V9", "M12 9c0-3 2-5 5-6 0 3-2 5-5 6z", "M12 13c-3 0-5-2-6-5 3 0 5 2 6 5z", "M12 17c3 0 5-2 6-5-3 0-5 2-6 5z", "M5 21h14"];

const ajuste = {};
let boton = null;
let zona = null;
let hoja = null;
let hojaLista = null;
let juego = null;
let montando = null;
let nube = null;

const textos = () => ARROZAL_AJUSTE_TEXTS[state.currentLang] ?? ARROZAL_AJUSTE_TEXTS.es;
const activo = () => TABS.includes(MODO);
const aLaVista = () => activo() && state.activeTab === MODO && !document.hidden;

function icono() {
  const svg = document.createElementNS(SVG, "svg");
  const atributos = { class: "tab-icon-img tab-icon-svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  for (const [k, v] of Object.entries(atributos)) svg.setAttribute(k, v);
  for (const d of TRAZOS) {
    const trazo = document.createElementNS(SVG, "path");
    trazo.setAttribute("d", d);
    svg.append(trazo);
  }
  return svg;
}

function rotula() {
  const t = textos();
  ajuste.titulo.textContent = t.titulo;
  ajuste.ayuda.textContent = t.ayuda;
  ajuste.cambia.textContent = activo() ? t.desactivar : t.activar;
  ajuste.abre.textContent = t.abrir;
  ajuste.abre.classList.toggle("hidden", !activo());
  nube?.rotula();
  if (!boton) return;
  boton.lastChild.textContent = t.pestana;
  boton.dataset.tooltip = t.pista;
}

function cargaHoja() {
  hojaLista ??= new Promise((bien, mal) => {
    hoja = creaNodo("link");
    hoja.rel = "stylesheet";
    hoja.href = "css/components/arrozal.css";
    hoja.onload = bien;
    hoja.onerror = () => mal(new Error("no carga arrozal.css"));
    document.head.append(hoja);
  });
  return hojaLista;
}

function sueltaHoja() {
  hoja?.remove();
  hoja = hojaLista = null;
}

export async function personalizaVoidy() {
  const t = textos();
  try {
    const [{ abreVestidor }] = await Promise.all([import("./ui_arrozal_vestidor.js"), cargaHoja()]);
    abreVestidor(t.personaliza, activo() ? "" : t.personalizaAyuda);
  } catch (error) {
    console.warn("[voidy]", error);
    if (!juego) sueltaHoja();
    showToast(t.personalizaFallo, "error");
  }
}

function monta() {
  const destino = zona;
  montando ??= Promise.all([import("./ui_arrozal.js"), cargaHoja()])
    .then(([{ montaArrozal }]) => {
      if (destino === zona) juego = montaArrozal(destino);
    })
    .catch((error) => {
      console.warn("[arrozal]", error);
      montando = null;
      sueltaHoja();
      if (activo()) showToast(textos().fallo, "error");
    });
  return montando;
}

async function atiende() {
  if (!aLaVista()) {
    nube?.atiendeVista(false);
    juego?.cierra();
    return;
  }
  await monta();
  if (aLaVista()) {
    juego?.abre();
    nube?.atiendeVista(true);
  }
}

function ponPestana() {
  TABS.push(MODO);
  boton = creaNodo("button", "tab-btn arrozal");
  boton.id = `btn-${MODO}`;
  boton.setAttribute("role", "tab");
  boton.setAttribute("aria-selected", "false");
  boton.addEventListener("click", () => globalThis.switchTab(MODO));
  const rotulo = creaNodo("span");
  rotulo.id = `tab-${MODO}-text`;
  boton.append(icono(), rotulo);
  document.getElementById("btn-tab-more").before(boton);
  zona = creaNodo("div", "hidden");
  zona.id = `mode-${MODO}`;
  document.getElementById("mode-tools").after(zona);
}

function quitaPestana() {
  nube?.atiendeVista(false);
  juego?.desmonta();
  TABS.splice(TABS.indexOf(MODO), 1);
  boton.remove();
  zona.remove();
  sueltaHoja();
  boton = zona = juego = montando = null;
}

function cambia() {
  const pone = !activo();
  guardaPref(CLAVE_ACTIVO, pone ? "1" : "0");
  if (pone) ponPestana();
  else {
    quitaPestana();
    showToast(textos().guardado, "success");
  }
  rotula();
  reflowTabs();
}

function creaAjuste() {
  const caja = creaNodo("section", "arz-ajuste");
  const texto = creaNodo("div", "arz-ajuste-texto");
  ajuste.titulo = creaNodo("h3", "arz-ajuste-titulo");
  ajuste.ayuda = creaNodo("p", "arz-ajuste-ayuda");
  ajuste.cambia = creaNodo("button", "vs-btn arz-ajuste-btn");
  ajuste.abre = creaNodo("button", "vs-btn arz-ajuste-btn");
  ajuste.cambia.type = ajuste.abre.type = "button";
  ajuste.cambia.addEventListener("click", cambia);
  ajuste.abre.addEventListener("click", () => globalThis.switchTab(MODO));
  texto.append(ajuste.titulo, ajuste.ayuda);
  caja.append(texto, ajuste.abre, ajuste.cambia, nube.creaBotonOtra());
  document.getElementById("tools-content").after(caja);
}

export function iniciaArrozal() {
  nube = creaNubeArrozal({ aLaVista, alCambiarPartida: () => juego?.recarga() });
  initBackgroundRelicScanner({ isEnabled: () => leePref(CLAVE_ACTIVO) === "1" });
  creaAjuste();
  if (leePref(CLAVE_ACTIVO) === "1") ponPestana();
  rotula();
  state.subscribe("currentLang", () => {
    rotula();
    juego?.traduce();
  });
  document.addEventListener("vs:tab", atiende);
  document.addEventListener("visibilitychange", atiende);
  globalThis.addEventListener("pagehide", () => juego?.cierra());
  globalThis.addEventListener("pageshow", atiende);
  globalThis.addEventListener("focus", atiende);
}
