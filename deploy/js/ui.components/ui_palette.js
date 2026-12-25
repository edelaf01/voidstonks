import { state, TABS } from "../state.js";
import { TEXTS } from "../config.js";
import { buildSearchIndex, searchIndex } from "../utils/fuzzy_search.js";
import { leePref, guardaPref } from "../services/ui_prefs.service.js";
import { ARROZAL_AJUSTE_TEXTS } from "../assets/arrozal_ajuste_texts.js";
import { RECORRIDO_TEXTS } from "../assets/recorrido_texts.js";
import { iconoObjeto } from "../utils/iconos_items.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { autocompleta } from "../utils/preguntas/autocompletar.js";
import { leeSoloH } from "../utils/preguntas/lfg_jerga.js";
import { RECORRIDOS, completaRecorrido, destinoRecorrido, pideRecorrido, pideRopa } from "../utils/recorrido.js";
import { iconoReliquia, preparaPreguntas, textosPreguntas } from "../services/preguntas.service.js";
import { creaNodo, rotulaBoton } from "./ui_ventana.js";
import { aplicaDatosLFG } from "./ui_lfg.js";
import { creaFicha, creaMiniatura, grupoMontadas, gruposDePregunta } from "./ui_preguntas.js";
import { creaVoidy, menosMovimiento } from "./ui_voidy.js";

const MAX_PER_KIND = 6;
const NOMBRES_DELANTE = 3;
const EMPTY_TABS_SHOWN = 9;
const THRESHOLD = 0.5;
const RECENTS_KEY = "vs:palette:recientes";
const MAX_RECENTS = 6;
const VALID_KINDS = new Set(["tab", "relic", "set", "riven"]);
const PASEO_KEY = "vs:voidy:paseo";
const LADO_VOIDY = 48;
const TOQUES_SORPRESA = 5;
const ESPERA_HUMOR = 600;

let veil = null;
let input = null;
let sombra = null;
let list = null;
let hint = null;
let trigger = null;
let results = [];
let active = 0;
let lastFocus = null;
let indexes = { relic: null, set: null, riven: null };
let signatures = {};
let motor = null;
let motorPedido = false;
let sinMotor = false;
let ficha = null;
let voidy = null;
let toquesVoidy = 0;
let relojHumor = 0;
let recorridoBoton = null;
let ropaBoton = null;
let paseoBoton = null;
let paseoAviso = null;

const t =() => (TEXTS[state.currentLang] || TEXTS.es).palette || TEXTS.es.palette;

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

export function esEditable(el) {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return Boolean(el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
}

export function hayModalAbierto() {
  if (document.body.classList.contains("tutorial-open")) return true;
  for (const el of document.querySelectorAll(BLOCKING_MODAL)) {
    if (veil?.contains(el)) continue;
    if (el.closest(".hidden, [hidden], .closed")) continue;
    if (getComputedStyle(el).display === "none") continue;
    return true;
  }
  return false;
}

function buildThumb(r) {
  if (r.kind === "tab") return creaMiniatura(document.getElementById(`btn-${r.id}`)?.querySelector("img.tab-icon-img")?.getAttribute("src"));
  if (r.kind === "relic") return creaMiniatura(iconoReliquia(r.id), "assets/relic.webp");
  if (r.kind === "set") return creaMiniatura(iconoObjeto(r.id));
  if (r.kind === "riven") return creaMiniatura(iconoObjeto(r.id), "assets/riven.webp");
  return creaMiniatura(r.img);
}

function tabLabel(id) {
  const btn = document.getElementById(`btn-${id}`);
  if (!btn || btn.closest("[hidden]")) return null;
  const clone = btn.cloneNode(true);
  clone.querySelectorAll(".tab-wip-badge").forEach((n) => n.remove());
  return clone.textContent.replace(/\s+/g, " ").trim() || null;
}

function tabItems() {
  const out = [];
  for (const id of TABS) {
    const label = tabLabel(id);
    if (label) out.push({ kind: "tab", id, label });
  }
  return out;
}

function cached(kind, signature, build) {
  if (signatures[kind] !== signature || !indexes[kind]) {
    signatures[kind] = signature;
    indexes[kind] = buildSearchIndex(build(), { key: "label" });
  }
  return indexes[kind];
}

function relicIndex() {
  const names = state.allRelicNames || [];
  return cached("relic", `${names.length}`, () => names.map((n) => ({ kind: "relic", id: n, label: n })));
}

function setIndex() {
  const map = state.setDePieza;
  const names = map ? [...new Set(Object.values(map).map((n) => String(n).replace(/\s+Set$/, "")))] : [];
  return cached("set", `${names.length}`, () => names.map((n) => ({ kind: "set", id: n, label: n })));
}

function rivenIndex() {
  const names = state.allRivenNames || [];
  return cached("riven", `${names.length}`, () => names.map((n) => ({ kind: "riven", id: n, label: n })));
}

function readRecents() {
  try {
    const raw = leePref(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const { kind, id, label } = item;
      if (!VALID_KINDS.has(kind) || typeof id !== "string" || !id || typeof label !== "string" || !label) continue;
      const key = `${kind}\0${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind, id, label });
      if (out.length >= MAX_RECENTS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function recordRecent(r) {
  if (!r || !VALID_KINDS.has(r.kind) || !r.id || !r.label) return;
  const entry = { kind: r.kind, id: String(r.id), label: String(r.label) };
  const next = [entry, ...readRecents().filter((x) => !(x.kind === entry.kind && x.id === entry.id))].slice(0, MAX_RECENTS);
  guardaPref(RECENTS_KEY, JSON.stringify(next));
}

const textosRecorrido = () => RECORRIDO_TEXTS[state.currentLang] || RECORRIDO_TEXTS.es;

function recorridoItem(id) {
  const { pide, pideOtra, pidePanel, paneles, clase } = textosRecorrido();
  let label;
  if (paneles[id]) {
    label = plantilla(pidePanel, { n: paneles[id] });
  } else {
    const nombre = tabLabel(id);
    if (!nombre) return null;
    label = id === state.activeTab ? pide : plantilla(pideOtra, { n: nombre });
  }
  return { kind: "recorrido", id, label, clase };
}

function recorridoItems(palabra) {
  const pestanas = TABS.filter((id) => RECORRIDOS[id]);
  const paneles = Object.keys(RECORRIDOS).filter((id) => !TABS.includes(id));
  const orden = [
    ...(pestanas.includes(state.activeTab) ? [state.activeTab] : []),
    ...pestanas.filter((id) => id !== state.activeTab),
    ...paneles,
  ];
  return orden.map(recorridoItem).filter(Boolean).map((item, i) => (i === 0 && palabra ? { ...item, texto: palabra } : item));
}

const textosRopa = () => ARROZAL_AJUSTE_TEXTS[state.currentLang] || ARROZAL_AJUSTE_TEXTS.es;

function ropaItem() {
  const { personaliza, personalizaClase } = textosRopa();
  return { kind: "ropa", id: "voidy", label: personaliza, clase: personalizaClase };
}

async function abreRopa() {
  close();
  try {
    const { personalizaVoidy } = await import("./ui_arrozal_ajuste.js");
    await personalizaVoidy();
  } catch (error) {
    console.warn("[voidy]", error);
  }
}

async function empiezaRecorrido(id) {
  close();
  try {
    const { ensenaPestana } = await import("./ui_voidy_guia.js");
    ensenaPestana(id);
  } catch (error) {
    console.warn("[voidy]", error);
  }
}

function compute(query) {
  const q = query.trim();
  const tabs = tabItems();
  if (!q) {
    const tabMap = new Map(tabs.map((tab) => [tab.id, tab]));
    const recents = readRecents().map((r) => ({
      ...r,
      label: r.kind === "tab" && tabMap.has(r.id) ? tabMap.get(r.id).label : r.label,
      recent: true,
    }));
    const recentTabs = new Set(recents.filter((r) => r.kind === "tab").map((r) => r.id));
    const restTabs = tabs.filter((tab) => !recentTabs.has(tab.id)).slice(0, EMPTY_TABS_SHOWN);
    return {
      grupos: [
        grupoMontadas(),
        { rotulo: t().recents, items: recents },
        { rotulo: t().tabs, items: restTabs },
      ],
    };
  }
  const take = (index) => searchIndex(q, index, { limit: MAX_PER_KIND, threshold: THRESHOLD }).map((h) => h.item);
  const hoy = [
    ...take(buildSearchIndex(tabs, { key: "label" })),
    ...take(relicIndex()),
    ...take(setIndex()),
    ...take(rivenIndex()),
  ];
  const destino = destinoRecorrido(q);
  if (destino) {
    const item = recorridoItem(destino);
    if (item) return { grupos: [{ items: [item] }, { items: hoy }] };
  }
  const palabra = completaRecorrido(q);
  if (palabra || pideRecorrido(q)) {
    const items = recorridoItems(palabra);
    if (items.length) return { grupos: [{ items }, { items: hoy }] };
  }
  if (pideRopa(q)) return { grupos: [{ items: [ropaItem()] }, { items: hoy }] };
  const { pregunta, humor, grupos, reserva } = motor || leeSoloH(q) ? gruposDePregunta(motor, q) : { pregunta: false, grupos: [] };
  const primeros = pregunta ? 0 : NOMBRES_DELANTE;
  if (grupos.length) return { humor, grupos: [{ items: hoy.slice(0, primeros) }, ...grupos, { rotulo: textosPreguntas().buscador, items: hoy.slice(primeros) }] };
  return { grupos: hoy.length || !reserva ? [{ items: hoy }] : [reserva] };
}

function pideMotor() {
  if (motorPedido) return;
  motorPedido = true;
  preparaPreguntas()
    .catch((error) => {
      console.warn("[preguntas]", error);
      return null;
    })
    .then((nuevo) => {
      motor = nuevo;
      sinMotor = !nuevo;
      if (!nuevo) motorPedido = false;
      if (estaAbierta() && listaVisible() && input.value.trim()) refresh(true);
    });
}

const estaAbierta = () => Boolean(veil && !veil.classList.contains("hidden"));
const listaVisible = () => !list.classList.contains("hidden");

function kindLabel(kind) {
  const p = t();
  return { tab: p.kindTab, relic: p.kindRelic, set: p.kindSet, riven: p.kindRiven }[kind];
}

function sectionHeader(label, dePreguntas) {
  const li = document.createElement("li");
  li.className = dePreguntas ? "palette-section is-pregunta" : "palette-section";
  li.setAttribute("role", "presentation");
  li.textContent = label;
  return li;
}

function buildOption(r, i) {
  const chip = r.kind === "montada";
  const opt = creaNodo(chip ? "span" : "li", chip ? "palette-opt palette-chip" : "palette-opt");
  opt.id = `palette-opt-${i}`;
  opt.setAttribute("role", "option");
  opt.setAttribute("aria-selected", String(i === active));
  if (chip) {
    opt.textContent = r.label;
  } else {
    const name = creaNodo("span", r.kind === "pregunta" ? "palette-opt-name is-pregunta" : "palette-opt-name", r.label);
    const tag = creaNodo("span", `palette-opt-kind palette-kind-${r.kind}`, r.clase || kindLabel(r.kind));
    opt.append(buildThumb(r), name, tag);
  }
  opt.addEventListener("pointermove", () => { if (active !== i) setActive(i, false); });
  opt.addEventListener("click", () => choose(i));
  return opt;
}

function filaAviso(lineas) {
  const aviso = creaNodo("li", "palette-aviso");
  aviso.setAttribute("role", "presentation");
  aviso.append(...lineas.map((linea) => creaNodo("p", "", linea)));
  return aviso;
}

function render(grupos) {
  list.textContent = "";
  let i = 0;
  for (const g of grupos) {
    if (g.aviso) list.appendChild(filaAviso(g.aviso));
    if (!g.items.length) continue;
    if (g.rotulo) list.appendChild(sectionHeader(g.rotulo, g.items[0].kind === "pregunta"));
    const opciones = g.items.map((r) => buildOption(r, i++));
    if (g.chips) {
      const fila = creaNodo("li", "palette-chips");
      fila.setAttribute("role", "presentation");
      fila.append(...opciones);
      list.appendChild(fila);
    } else {
      list.append(...opciones);
    }
  }
  if (!results.length) {
    if (!grupos.some((g) => g.aviso)) list.appendChild(filaAviso(sinMotor ? [textosPreguntas().sinDatos] : [t().empty, textosPreguntas().puedo]));
    input.removeAttribute("aria-activedescendant");
    return;
  }
  input.setAttribute("aria-activedescendant", `palette-opt-${active}`);
}

function setActive(i, scroll = true) {
  if (!results.length) return;
  active = (i + results.length) % results.length;
  list.querySelectorAll(".palette-opt").forEach((el, idx) => el.setAttribute("aria-selected", String(idx === active)));
  input.setAttribute("aria-activedescendant", `palette-opt-${active}`);
  pintaSombra();
  if (scroll) document.getElementById(`palette-opt-${active}`)?.scrollIntoView({ block: "nearest" });
}

const restoSombra = () => (listaVisible() ? autocompleta(input.value, [results[active], ...results].filter(Boolean)) : "");

function pintaSombra() {
  const resto = restoSombra();
  sombra.replaceChildren(creaNodo("span", "palette-escrito", input.value), resto);
  sombra.classList.toggle("hidden", !resto || input.scrollWidth > input.clientWidth);
}

const primeraActiva = () => Math.max(0, results.findIndex((r) => r.kind !== "montada"));

function refresh(conservaActiva = false) {
  const { grupos, humor } = compute(input.value);
  const previa = conservaActiva ? results[active]?.label : null;
  results = grupos.flatMap((g) => g.items);
  const misma = previa ? results.findIndex((r) => r.label === previa) : -1;
  active = misma >= 0 ? misma : primeraActiva();
  render(grupos);
  pintaSombra();
  clearTimeout(relojHumor);
  voidy.quieto();
  if (humor) relojHumor = setTimeout(() => voidy.anima(humor, 2), ESPERA_HUMOR);
}

function alEscribir() {
  if (!listaVisible()) muestraLista();
  if (input.value.trim()) pideMotor();
  refresh();
  list.scrollTop = 0;
}

function muestraLista() {
  ficha.cierra();
  list.classList.remove("hidden");
  input.setAttribute("aria-expanded", "true");
}

function escondeLista() {
  clearTimeout(relojHumor);
  list.classList.add("hidden");
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  active = primeraActiva();
  pintaSombra();
}

function abreFicha(r, copia) {
  escondeLista();
  ficha.abre(r.q, r.o, copia);
}

function completaTexto(e) {
  if (e.shiftKey || e.target !== input || !input.value.trim() || !listaVisible()) return false;
  const resto = restoSombra();
  if (resto) {
    e.preventDefault();
    input.value += resto;
    alEscribir();
    input.scrollLeft = input.scrollWidth;
    return true;
  }
  const elegida = results[active];
  if (elegida?.q === "lfg") return false;
  const texto = elegida?.texto || elegida?.label;
  if (!texto || texto === input.value) return false;
  e.preventDefault();
  input.value = texto;
  alEscribir();
  const misma = results.findIndex((r) => r.label === texto);
  if (misma >= 0) setActive(misma);
  return true;
}

function tocaVoidy() {
  toquesVoidy += 1;
  if (toquesVoidy % TOQUES_SORPRESA) voidy.anima("wave", 1);
  else voidy.anima("tf2_hats", 3);
}

function cambiaPaseo() {
  const encendido = leePref(PASEO_KEY) !== "1";
  guardaPref(PASEO_KEY, encendido ? "1" : "0");
  pintaPaseo();
  aplicaPaseo(encendido);
}

function pintaPaseo() {
  const encendido = leePref(PASEO_KEY) === "1";
  const p = textosPreguntas();
  paseoBoton.setAttribute("aria-checked", String(encendido));
  paseoBoton.textContent = p.paseo;
  paseoAviso.textContent = p.paseoQuieto;
  paseoAviso.classList.toggle("hidden", !encendido || !menosMovimiento());
}

async function aplicaPaseo(encendido) {
  try {
    const paseo = await import("./ui_voidy_paseo.js");
    if (encendido) paseo.enciendePaseo(hayModalAbierto);
    else paseo.apagaPaseo();
  } catch (error) {
    console.warn("[voidy]", error);
  }
}

function build() {
  veil = document.createElement("div");
  veil.className = "palette-veil hidden";
  veil.innerHTML = `
    <div class="palette" role="dialog" aria-modal="true">
      <div class="palette-cabecera">
        <div class="palette-campo">
          <span class="palette-nombre" aria-hidden="true"></span>
          <div class="palette-linea">
            <div class="palette-sombra hidden" aria-hidden="true"></div>
            <input class="palette-input" type="text" role="combobox" aria-expanded="true" aria-controls="palette-list"
              aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" />
          </div>
        </div>
      </div>
      <ul id="palette-list" class="palette-list" role="listbox" tabindex="-1"></ul>
      <div class="palette-pie">
        <div class="palette-hint"></div>
        <button type="button" class="pregunta-boton palette-recorrido"></button>
        <button type="button" class="pregunta-boton palette-ropa"></button>
        <button type="button" class="palette-paseo" role="switch"></button>
        <p class="palette-paseo-aviso hidden"></p>
      </div>
    </div>`;
  document.body.appendChild(veil);
  input = veil.querySelector(".palette-input");
  sombra = veil.querySelector(".palette-sombra");
  list = veil.querySelector(".palette-list");
  hint = veil.querySelector(".palette-hint");
  recorridoBoton = veil.querySelector(".palette-recorrido");
  ropaBoton = veil.querySelector(".palette-ropa");
  paseoBoton = veil.querySelector(".palette-paseo");
  paseoAviso = veil.querySelector(".palette-paseo-aviso");
  voidy = creaVoidy(LADO_VOIDY);
  voidy.nodo.addEventListener("pointerdown", (e) => e.preventDefault());
  voidy.nodo.addEventListener("click", tocaVoidy);
  veil.querySelector(".palette-cabecera").prepend(voidy.nodo);
  ficha = creaFicha({ voidy, alVolver, alAbrir });
  list.after(ficha.nodo);
  veil.addEventListener("pointerdown", (e) => { if (e.target === veil) close(); });
  input.addEventListener("input", alEscribir);
  paseoBoton.addEventListener("click", cambiaPaseo);
  ropaBoton.addEventListener("click", abreRopa);
  recorridoBoton.addEventListener("click", () => empiezaRecorrido(state.activeTab));
  veil.addEventListener("keydown", onKeydown);
}

function alVolver() {
  muestraLista();
  refresh();
  input.focus();
}

function alAbrir(destino) {
  const contexto = VALID_KINDS.has(destino.tab);
  const r = contexto ? { kind: destino.tab, id: destino.ctx, label: destino.ctx } : { kind: "tab", id: destino.tab, label: tabLabel(destino.tab) };
  vete(r, destino);
  if (destino.fisuras) document.getElementById("best-missions-container")?.classList.add("open");
  if (destino.lfg) {
    aplicaDatosLFG(destino.lfg);
    if (destino.lfg.activity === "radshare" && !destino.lfg.extra) document.getElementById("lfgExtra")?.focus();
  }
  document.dispatchEvent(new CustomEvent("vs:voidy", { detail: destino }));
}

function applyTexts() {
  const p = t();
  veil.querySelector(".palette").setAttribute("aria-label", p.title);
  veil.querySelector(".palette-nombre").textContent = p.title;
  input.placeholder = p.placeholder;
  input.setAttribute("aria-label", p.title);
  list.setAttribute("aria-label", p.title);
  hint.replaceChildren(...p.atajos.map(({ tecla, hace }) => {
    const atajo = creaNodo("span", "palette-atajo");
    atajo.append(creaNodo("kbd", "palette-tecla", tecla), ` ${hace}`);
    return atajo;
  }));
  recorridoBoton.textContent = textosRecorrido().pide;
  recorridoBoton.classList.toggle("hidden", !RECORRIDOS[state.activeTab]);
  ropaBoton.textContent = textosRopa().personaliza;
  pintaPaseo();
}

function atrapaTab(e) {
  const focos = [...veil.querySelectorAll("input, button")].filter((el) => el.offsetParent);
  const borde = e.shiftKey ? focos[0] : focos.at(-1);
  if (document.activeElement !== borde && veil.contains(document.activeElement)) return;
  e.preventDefault();
  (e.shiftKey ? focos.at(-1) : focos[0]).focus();
}

function onKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    if (ficha.abierta()) ficha.vuelve();
    else if (input.value.trim() && listaVisible()) escondeLista();
    else close();
  } else if (e.key === "Tab") {
    if (!completaTexto(e)) atrapaTab(e);
  } else if (ficha.abierta() || e.target !== input) {
    return;
  } else if (!listaVisible() && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    muestraLista();
    refresh();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    setActive(active + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    setActive(active - 1);
  } else if (e.key === "Home" && results.length) {
    e.preventDefault();
    setActive(0);
  } else if (e.key === "End" && results.length) {
    e.preventDefault();
    setActive(results.length - 1);
  } else if (e.key === "Enter") {
    if (e.isComposing) return;
    e.preventDefault();
    choose(active, true);
  }
}

export function openPalette() {
  if (!veil) build();
  if (!veil.classList.contains("hidden")) return;
  lastFocus = document.activeElement;
  motorPedido = false;
  sinMotor = false;
  toquesVoidy = 0;
  applyTexts();
  input.value = "";
  veil.classList.remove("hidden");
  document.body.classList.add("palette-open");
  refresh();
  list.scrollTop = 0;
  input.focus();
}

function close(restore = true) {
  if (!veil || veil.classList.contains("hidden")) return;
  if (veil.contains(document.activeElement)) document.activeElement.blur?.();
  clearTimeout(relojHumor);
  muestraLista();
  veil.classList.add("hidden");
  document.body.classList.remove("palette-open");
  if (restore && lastFocus?.isConnected) lastFocus.focus?.();
  lastFocus = null;
}

function resolverFocoDestino(r, previo) {
  const esVisible = (el) => el?.isConnected && !el.closest?.(".hidden, [hidden]");
  const inputId =
    r.kind === "relic"
      ? "relicInput"
      : r.kind === "set"
        ? "setItemInput"
        : r.kind === "riven"
          ? "rivenWeaponInput"
          : null;
  const inputDestino = inputId ? document.getElementById(inputId) : null;
  if (esVisible(inputDestino)) return inputDestino;
  if (previo !== document.body && esVisible(previo)) return previo;
  const btnId =
    r.kind === "tab"
      ? `btn-${r.id}`
      : r.kind === "relic" || r.kind === "set" || r.kind === "riven"
        ? `btn-${r.kind}`
        : null;
  const destino = btnId ? document.getElementById(btnId) : null;
  if (esVisible(destino)) return destino;
  if (previo?.isConnected) return previo;
  return document.body;
}

function choose(i, copia = false) {
  const r = results[i];
  if (!r) return;
  if (r.kind === "pregunta") {
    abreFicha(r, copia);
  } else if (r.kind === "montada") {
    input.value = r.texto;
    alEscribir();
    input.focus();
  } else if (r.kind === "recorrido") {
    empiezaRecorrido(r.id);
  } else if (r.kind === "ropa") {
    abreRopa();
  } else {
    vete(r, r.kind === "tab" ? { tab: r.id } : { tab: r.kind, ctx: r.id });
  }
}

function vete(r, destino) {
  const previo = lastFocus;
  recordRecent(r);
  close(false);
  globalThis.navegarA?.(destino);
  resolverFocoDestino(r, previo)?.focus?.();
}

export function initPalette() {
  trigger = document.getElementById("btn-palette-trigger");
  if (trigger) {
    rotulaBoton(trigger, t());
    trigger.addEventListener("click", () => openPalette());
  }
  state.subscribe("currentLang", () => {
    rotulaBoton(trigger, t());
    if (!estaAbierta()) return;
    applyTexts();
    if (listaVisible()) refresh();
    ficha.repinta();
  });
  if (leePref(PASEO_KEY) === "1") aplicaPaseo(true);
  document.addEventListener("keydown", (e) => {
    const abierta = estaAbierta();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      if (!abierta && hayModalAbierto()) return;
      e.preventDefault();
      if (abierta) close();
      else openPalette();
      return;
    }
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.defaultPrevented) {
      if (abierta || hayModalAbierto() || esEditable(e.target) || esEditable(document.activeElement)) return;
      e.preventDefault();
      openPalette();
    }
  });
}
