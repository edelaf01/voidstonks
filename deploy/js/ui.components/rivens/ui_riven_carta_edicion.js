import { state } from "../../state.js";
import { TEXTS } from "../../config.js";

export let restaurandoFocoCarta = false;
const GR_TAB_IDS = ["gr-tab-similar", "gr-tab-guide", "gr-tab-compare"];

export function ajustarAnchoInput(inp) {
  if (!inp?.style) return;
  inp.style.width = `${Math.max((inp.value || "").length, 2) + 0.4}ch`;
}

export function parsearValorCarta(texto) {
  const limpio = String(texto ?? "").trim().replaceAll(",", ".");
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(limpio)) return null;
  const num = Number(limpio);
  if (!Number.isFinite(num) || num <= 0) return null;
  return limpio.startsWith(".") ? `0${limpio}` : limpio;
}

export function sincronizarFilaDesdeCarta(valId, valor) {
  const valIn = document.getElementById(valId);
  if (!valIn) return;
  valIn.value = valor;
  valIn.dispatchEvent(new Event("input", { bubbles: true }));
}

export function activarConTeclado(el) {
  if (!el) return;
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (typeof MouseEvent === "function") {
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: e.shiftKey }));
      } else {
        el.click();
      }
    }
  });
}

export function capturarFocoCarta(container) {
  const el = document.activeElement;
  if (!container || !el || !container.contains?.(el)) return null;
  const slot = el.closest?.("#modal-card-rollL, #modal-card-rollR");
  const scope = slot ? `#${slot.id} ` : "";
  if (el.classList?.contains("riven-stat-input") && el.dataset?.valId) {
    return {
      tipo: "input",
      scope,
      valId: el.dataset.valId,
      texto: el.value,
      selectionStart: el.selectionStart,
      selectionEnd: el.selectionEnd,
      focusVal: el.dataset.focusVal ?? null,
    };
  }
  let selector = null;
  if (el.classList?.contains("rank-dot")) selector = '.rank-dot[tabindex="0"]';
  else if (el.classList?.contains("riven-polarity")) selector = ".riven-polarity";
  else if (el.classList?.contains("riven-card-variant-selector")) selector = ".riven-card-variant-selector";
  else if (el.classList?.contains("riven-card-rolls")) selector = ".riven-card-rolls";
  else if (el.classList?.contains("riven-card-mr")) selector = ".riven-card-mr";
  return selector ? { tipo: "control", selector: `${scope}${selector}` } : null;
}

export function restaurarFocoCarta(container, estado) {
  if (!container || !estado) return;
  if (estado.tipo === "input") {
    const inp = container.querySelector?.(`${estado.scope}.riven-stat-input[data-val-id="${estado.valId}"]`);
    if (!inp) return;
    inp.value = estado.texto;
    if (estado.focusVal != null) inp.dataset.focusVal = estado.focusVal;
    ajustarAnchoInput(inp);
    restaurandoFocoCarta = true;
    try {
      inp.focus({ preventScroll: true });
    } finally {
      restaurandoFocoCarta = false;
    }
    if (estado.selectionStart != null && estado.selectionEnd != null && typeof inp.setSelectionRange === "function") {
      inp.setSelectionRange(estado.selectionStart, estado.selectionEnd);
    }
    return;
  }
  const target = container.querySelector?.(estado.selector);
  target?.focus?.({ preventScroll: true });
}

export function activarPestanaTasador(id, { focus = false } = {}) {
  const tablist = document.querySelector?.("#grading-modal .gr-tabs");
  if (!tablist) return;
  const tabs = Array.from(tablist.querySelectorAll('.gr-tab[role="tab"]'));
  if (!tabs.length) return;
  const targetId = tabs.some((t) => t.id === id)
    ? id
    : tabs.find((t) => t.getAttribute("aria-controls") === id || t.id === `gr-tab-${id}`)?.id || GR_TAB_IDS[1];
  tabs.forEach((tab) => {
    const active = tab.id === targetId;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    const panelId = tab.getAttribute("aria-controls");
    const panel = panelId ? document.getElementById(panelId) : null;
    if (panel) panel.hidden = !active;
    if (active && focus) tab.focus({ preventScroll: true });
  });
}

export function engancharPestanasTasador() {
  const tablist = document.querySelector?.("#grading-modal .gr-tabs");
  if (!tablist || tablist.dataset.tabsWired) return;
  tablist.dataset.tabsWired = "1";
  tablist.addEventListener("click", (e) => {
    const tab = e.target.closest?.('.gr-tab[role="tab"]');
    if (tab && tablist.contains(tab)) {
      activarPestanaTasador(tab.id);
    }
  });
  tablist.addEventListener("keydown", (e) => {
    const tab = e.target.closest?.('.gr-tab[role="tab"]');
    if (!tab || !tablist.contains(tab)) return;
    const tabs = Array.from(tablist.querySelectorAll('.gr-tab[role="tab"]'));
    const idx = tabs.indexOf(tab);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      activarPestanaTasador(tabs[nextIdx].id, { focus: true });
    }
  });
}

export function limpiarHuecoComparables(enComparacion = !!globalThis.activeGradingRolls) {
  const slot = document.getElementById("gr-similar-slot");
  slot?.replaceChildren?.();
  const vacio = document.getElementById("gr-similar-empty");
  if (vacio) {
    const t = TEXTS[state.currentLang] || TEXTS.en;
    vacio.textContent = enComparacion ? t.grSimilarEmptyCompare : t.grSimilarEmpty;
    vacio.hidden = false;
  }
}

export function moverComparablesAlHueco(resultsDiv) {
  const slot = document.getElementById("gr-similar-slot");
  if (!slot || !resultsDiv?.querySelector) return;
  const btn = resultsDiv.querySelector("#btn-search-similar-rivens");
  const cont = resultsDiv.querySelector("#similar-rivens-container");
  const nodos = [btn, cont].filter(Boolean);
  if (!nodos.length) {
    limpiarHuecoComparables();
    return;
  }
  slot.replaceChildren(...nodos);
  const vacio = document.getElementById("gr-similar-empty");
  if (vacio) vacio.hidden = true;
}

export function ordenarBloquesCarta(esComparacion) {
  const preview = document.getElementById("modal-riven-preview-container");
  const results = document.getElementById("grading-modal-results");
  const panel = preview?.parentElement;
  if (!panel || !results || results.parentElement !== panel) return;
  if (esComparacion) {
    panel.insertBefore(preview, results);
  } else {
    panel.insertBefore(results, preview);
  }
}
