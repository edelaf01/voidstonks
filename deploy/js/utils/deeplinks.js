import { state, TABS } from "../state.js";
import { TEXTS } from "../config.js";
import { exposeGlobals } from "./global_registry.js";
import { writeTabHash, readHashState } from "./tab_hash.js";
import { esEscritorio } from "./shell.js";
import { portapapeles } from "./portapapeles.js";
import { parseRivenCtx, encodeRivenHash } from "./riven_link.js";

const WEB_BASE_URL = "https://voidstonks.com/";

const MAX_PILA = 8;
const SUBVISTAS = ["goals", "bounties", "weapons", "traders", "weekly"];
const SHARE_TABS = new Set(["relic", "set", "riven"]);
const SHARE_ICON_SVG = '<svg class="deeplink-share-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
const pila = [];
const ctxPorTab = {};
let chip = null;
let chipTab = "";
let shareRow = null;
let shareBtn = null;
let shareLabel = null;
let saltando = false;
let inicialPendiente = Boolean(readHashState(TABS)?.ctx);

const textos = () => TEXTS[state.currentLang]?.deeplinks || TEXTS.en.deeplinks;

function etiqueta(tab) {
  const btn = document.getElementById("btn-" + tab);
  if (!btn) return tab;
  const copia = btn.cloneNode(true);
  copia.querySelectorAll(".tab-wip-badge").forEach((n) => n.remove());
  return copia.textContent.trim() || tab;
}

function ctxActual(tab) {
  const h = readHashState(TABS);
  return h && h.tab === tab ? h.ctx : "";
}

function ctxCompartible() {
  const tab = state.activeTab;
  if (!SHARE_TABS.has(tab)) return "";
  return ctxActual(tab);
}

function aplicarTextosCompartir() {
  const t = textos();
  if (shareBtn && shareLabel) {
    shareLabel.textContent = t.share;
    shareBtn.setAttribute("aria-label", t.share);
    shareBtn.title = t.share;
  }
  const gradingBtn = document.getElementById("btn-grading-share");
  const gradingLabel = document.getElementById("txt-grading-share");
  if (gradingBtn && gradingLabel && t.copyRoll) {
    gradingLabel.textContent = t.copyRoll;
    gradingBtn.setAttribute("aria-label", t.copyRoll);
    gradingBtn.title = t.copyRoll;
  }
  const imageBtn = document.getElementById("btn-grading-image");
  const imageLabel = document.getElementById("txt-grading-image");
  if (imageBtn && imageLabel && t.copyImage) {
    imageLabel.textContent = t.copyImage;
    imageBtn.setAttribute("aria-label", t.copyImage);
    imageBtn.title = imageBtn.disabled
      ? (imageBtn.dataset?.disabledReason === "pending" ? t.copyImagePending : t.copyImageNeedStats) || t.copyImage
      : t.copyImage;
  }
}

export function urlCompartible(hash) {
  const base = globalThis.document?.documentElement && esEscritorio()
    ? WEB_BASE_URL
    : globalThis.location.href;
  const url = new URL(base);
  url.hash = hash;
  return url.href;
}

export async function copiarEnlaceHash(hash, { mensajeOk, tipoOk = "success", duracionOk = 2500 } = {}) {
  if (!hash) return false;
  const via = await portapapeles.copia(urlCompartible(hash));
  if (via === "queued") {
    globalThis.showToast?.(TEXTS[state.currentLang]?.clipboard?.queued, { type: "info", tag: "deeplink-share" });
    return true;
  }
  const ok = via !== "failed";
  const t = textos();
  globalThis.showToast?.(ok ? (mensajeOk || t.copied) : t.copyError, {
    type: ok ? tipoOk : "error",
    duration: ok ? duracionOk : 3500,
    tag: "deeplink-share",
  });
  return ok;
}

export async function copiarEnlaceRiven(roll, opciones) {
  const hash = roll ? encodeRivenHash(roll) : null;
  if (!hash) return false;
  return copiarEnlaceHash(hash, opciones);
}

async function copiarEnlaceActual() {
  const ctx = ctxCompartible();
  if (!ctx) return;
  await copiarEnlaceHash(`#${state.activeTab}/${encodeURIComponent(ctx)}`);
}

function ensureShareBtn() {
  if (shareRow) return shareRow;
  const area = document.querySelector(".content-area");
  if (!area) return null;
  shareRow = document.createElement("div");
  shareRow.className = "deeplink-share-row";
  shareRow.hidden = true;
  shareBtn = document.createElement("button");
  shareBtn.type = "button";
  shareBtn.className = "deeplink-share";
  shareBtn.disabled = true;
  shareBtn.innerHTML = SHARE_ICON_SVG;
  shareLabel = document.createElement("span");
  shareBtn.appendChild(shareLabel);
  shareBtn.addEventListener("click", copiarEnlaceActual);
  shareRow.appendChild(shareBtn);
  const subtitle = document.getElementById("tab-subtitle");
  if (subtitle && subtitle.parentNode === area) {
    subtitle.insertAdjacentElement("afterend", shareRow);
  } else {
    area.prepend(shareRow);
  }
  aplicarTextosCompartir();
  return shareRow;
}

function syncShareBtn() {
  const ctx = ctxCompartible();
  if (!ctx) {
    if (shareRow) shareRow.hidden = true;
    if (shareBtn) shareBtn.disabled = true;
    return;
  }
  if (!ensureShareBtn()) return;
  shareRow.hidden = false;
  shareBtn.disabled = false;
}

export function syncCtxHash(tab, ctx = "") {
  if (!TABS.includes(tab)) return;
  const clean = String(ctx || "").trim();
  ctxPorTab[tab] = clean;
  if (inicialPendiente || state.activeTab !== tab) return;
  writeTabHash(tab, clean, { clear: !clean });
  syncShareBtn();
}

function ctxParaHash(tab, ctx) {
  if (tab !== "riven" || !ctx) return ctx;
  return parseRivenCtx(ctx)?.weapon || "";
}

export function aplicarCtx(tab, ctx) {
  if (!ctx) return;
  if (tab === "relic") {
    state.selectedRelic = ctx;
    const input = document.getElementById("relicInput");
    if (input) input.value = ctx;
    globalThis.manualRelicUpdate?.();
  } else if (tab === "set") {
    const input = document.getElementById("setItemInput");
    if (input) input.value = ctx;
    globalThis.searchSet?.();
  } else if (tab === "riven") {
    const parsed = parseRivenCtx(ctx);
    if (!parsed) return;
    const { weapon, roll } = parsed;
    ctxPorTab.riven = weapon;
    if (state.activeTab === "riven" && !inicialPendiente) {
      writeTabHash("riven", weapon);
      syncShareBtn();
    }
    Promise.resolve(globalThis.selectRivenWeapon?.(weapon))
      .then(() => {
        if (!roll) return;
        if (globalThis.activeGradingRolls) globalThis.closeGradingModal?.();
        return Promise.resolve(globalThis.openGradingModal?.())
          .then(() => globalThis.loadRivenRollFromLink?.(roll));
      })
      .catch(console.error);
  } else if (tab === "bounties" && SUBVISTAS.includes(ctx)) {
    globalThis.switchFarmsSubview?.(ctx);
  }
}

export function aplicarHashInicial() {
  const aplicar = inicialPendiente;
  inicialPendiente = false;
  if (!aplicar) {
    syncShareBtn();
    return;
  }
  const h = readHashState(TABS);
  if (h?.ctx && h.tab === state.activeTab) aplicarCtx(h.tab, h.ctx);
  syncShareBtn();
}

function ocultarChip() {
  pila.length = 0;
  chipTab = "";
  chip?.classList.add("hidden");
}

function mostrarChip(actual) {
  const previo = pila[pila.length - 1];
  if (!previo) return ocultarChip();
  if (!chip) {
    chip = document.createElement("button");
    chip.type = "button";
    chip.className = "deeplink-back hidden";
    chip.addEventListener("click", volver);
    document.body.appendChild(chip);
  }
  chipTab = actual;
  chip.textContent = textos().back.replace("{tab}", etiqueta(previo.tab));
  chip.classList.remove("hidden");
}

function irA(tab, ctx) {
  const hashCtx = ctxParaHash(tab, ctx);
  saltando = true;
  try {
    globalThis.switchTab(tab);
    aplicarCtx(tab, ctx);
    writeTabHash(tab, hashCtx || ctxPorTab[tab] || "");
  } finally {
    saltando = false;
  }
  syncShareBtn();
}

function subeAlTitulo(tab) {
  const contenido = document.getElementById(`mode-${tab}`);
  if (contenido?.getBoundingClientRect().top < 0) document.getElementById("tab-subtitle")?.scrollIntoView({ behavior: "instant", block: "start" });
}

function volver() {
  const destino = pila.pop();
  if (!destino) return ocultarChip();
  irA(destino.tab, destino.ctx);
  globalThis.scrollTo?.({ top: destino.y, behavior: "instant" });
  mostrarChip(destino.tab);
}

export function navegarA({ tab, ctx = "" }) {
  if (!TABS.includes(tab)) return;
  const origen = state.activeTab;
  const previo = { tab: origen, ctx: ctxActual(origen), y: globalThis.scrollY };
  irA(tab, ctx);
  if (origen === tab) return;
  subeAlTitulo(tab);
  pila.push(previo);
  if (pila.length > MAX_PILA) pila.shift();
  mostrarChip(tab);
}

document.addEventListener("vs:tab", (e) => {
  const mode = e.detail?.mode;
  if (!saltando && chipTab && mode !== chipTab) ocultarChip();
  if (inicialPendiente) {
    const h = readHashState(TABS);
    if (!h?.ctx || h.tab !== mode) inicialPendiente = false;
  }
  if (!saltando && !inicialPendiente && !e.detail?.fromHistory && SHARE_TABS.has(mode) && ctxPorTab[mode]) {
    writeTabHash(mode, ctxPorTab[mode]);
  }
  syncShareBtn();
});

globalThis.addEventListener?.("popstate", syncShareBtn);
globalThis.addEventListener?.("hashchange", syncShareBtn);

export function refreshDeeplinkTexts() {
  aplicarTextosCompartir();
  if (chip && !chip.classList.contains("hidden") && pila.length) {
    chip.textContent = textos().back.replace("{tab}", etiqueta(pila[pila.length - 1].tab));
  }
}

state.subscribe("currentLang", refreshDeeplinkTexts);

exposeGlobals({ navegarA }, "utils/deeplinks.js");
