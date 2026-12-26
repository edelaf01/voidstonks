import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { leePref } from "../services/ui_prefs.service.js";
import { showToast } from "./ui_components.js";
import { rotulaBoton } from "./ui_ventana.js";

export const PASEO_KEY = "vs:voidy:paseo";

const BLOCKING_MODAL = [
  ".tutorial-veil:not(.hidden)",
  "#scan-success-modal:not(.hidden)",
  "#grading-modal:not(.hidden)",
  "#update-modal:not(.hidden)",
  "#calibration-modal:not(.hidden)",
  "#orokin-confirm-modal:not(.hidden)",
  "#orokin-prompt-modal:not(.hidden)",
  "#ds-permisos:not(.hidden)",
  ".orders-modal-backdrop:not(.hidden)",
  '[role="dialog"]',
  '[aria-modal="true"]',
].join(",");

let paleta = null;

const t = () => (TEXTS[state.currentLang] || TEXTS.es).palette || TEXTS.es.palette;

export function esEditable(el) {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return Boolean(el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

export function hayModalAbierto() {
  if (document.body.classList.contains("tutorial-open")) return true;
  for (const el of document.querySelectorAll(BLOCKING_MODAL)) {
    if (el.closest(".palette-veil, .hidden, [hidden], .closed")) continue;
    if (getComputedStyle(el).display === "none") continue;
    return true;
  }
  return false;
}

function cargaPaleta() {
  paleta ||= import("./ui_palette.js").catch((error) => {
    paleta = null;
    throw error;
  });
  return paleta;
}

const conPaleta = (hace) => cargaPaleta().then(hace).catch((error) => console.warn("[buscador]", error));

export const openPalette = () => cargaPaleta().then((m) => m.abrePaleta()).catch((error) => {
  console.warn("[buscador]", error);
  showToast((TEXTS[state.currentLang] || TEXTS.es).errFetch);
});

export async function aplicaPaseo(encendido) {
  try {
    const paseo = await import("./ui_voidy_paseo.js");
    if (encendido) paseo.enciendePaseo(hayModalAbierto);
    else paseo.apagaPaseo();
  } catch (error) {
    console.warn("[voidy]", error);
  }
}

function alPulsarTecla(e) {
  const abierta = document.body.classList.contains("palette-open");
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
    if (!abierta && hayModalAbierto()) return;
    e.preventDefault();
    if (abierta) conPaleta((m) => m.closePalette());
    else openPalette();
    return;
  }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.defaultPrevented) {
    if (abierta || hayModalAbierto() || esEditable(e.target) || esEditable(document.activeElement)) return;
    e.preventDefault();
    openPalette();
  }
}

export function initPalette() {
  const trigger = document.getElementById("btn-palette-trigger");
  if (trigger) {
    rotulaBoton(trigger, t());
    trigger.addEventListener("click", openPalette);
  }
  state.subscribe("currentLang", () => rotulaBoton(trigger, t()));
  if (leePref(PASEO_KEY) === "1") aplicaPaseo(true);
  document.addEventListener("keydown", alPulsarTecla);
  for (const gesto of ["pointerdown", "keydown"]) {
    document.addEventListener(gesto, () => conPaleta(() => {}), { once: true, capture: true });
  }
}
