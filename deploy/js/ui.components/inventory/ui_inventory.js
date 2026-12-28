import { state, saveAppState, updateInventoryCount } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML, showToast, showCustomConfirm, emptyStateHtml, qtyToast } from "../ui_components.js";
import { showLoadingIn } from "../ui_loader.js";
import { generateDotsHtml } from "../ui_tooltips.js";

import { renderRelicInvCounter } from "./ui_relics.js";
import { trackBestSetForRelic } from "./ui_set_tracker.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { ducatRatio, formatDucatRatio } from "./ui_ducanator.js";
import { separaReliquias } from "../../utils/inventory/pieza_guardable.js";
import { preparaDeshacer } from "../../utils/inventory/cambios_inventario.js";
import { inventorySignature } from "../../utils/inventory/inventory_signature.js";
import { renderInvGoalChips, relicRuns, compareByGoalSets } from "./ui_inventory_goals.js";
import { calculateRelicValue } from "../../services/inventory/relics.service.js";
import { carcasaActiva } from "../../utils/shell.js";
import { isRelicVaulted } from "../../utils/ui_utils.js";
import { avisa } from "../../utils/ganchos.js";
import {
  nombreDe,
  idSeguro,
  porTandas,
  filasGuardadas,
  forgetRow,
  creaPintorDeFilas,
} from "./ui_inventory_filas.js";
import {
  listaInventarioALaVista,
  renderPrimeInventory,
  modifyPrimePart,
  deletePrimeSet,
  decrementPrimeSet,
  toggleInvSet,
  openSetDetail,
} from "./ui_prime_inventory.js";
import { validaArcanos } from "../../utils/inventory/arcanos_inventario.js";
import { validateRankedArcanes, flattenRankedArcanes, unflattenRankedArcanes } from "../../utils/inventory/ranked_arcanes.js";
import { renderArcaneInventory, modifyArcane, modifyRankedArcane, updateArcaneInvLabels, sellArcaneRow } from "./ui_arcane_inventory.js";

export function toggleInventoryPanel(forceOpen = false) {
  const panel = document.getElementById("inventory-container");
  if (forceOpen) panel.classList.add("open");
  else panel.classList.toggle("open");
  if (panel.classList.contains("open")) {
    if (state.currentInvView === "parts") renderPrimeInventory();
    else if (state.currentInvView === "arcanes") renderArcaneInventory();
    else renderInventory();
  }
}

export function inventarioCambiado() {
  renderRelicInvCounter();
  renderInventory();
  renderPrimeInventory();
  renderArcaneInventory();
  if (state.activeTab === "ducat") globalThis.renderDucanatorTab?.();
  if (state.currentActiveSet) globalThis.renderSetTracker?.();
  if (state.activeTab === "set") globalThis.searchSet?.();
  globalThis.scheduleFarmRoutesRefresh?.();
  globalThis.scheduleGoalsRefresh?.();
  document.querySelectorAll(".live-tracker[data-part]").forEach((el) => {
    const html = generateDotsHtml(state.primeInventory[el.dataset.part] || 0, Number.parseInt(el.dataset.req, 10) || 1);
    if (el.innerHTML !== html) el.innerHTML = html;
  });
  avisa("inventario-cambiado");
}

for (const base of ["relicsDatabase", "setsDatabase"]) {
  state.subscribe(base, () => queueMicrotask(() => {
    renderInventory().catch((e) => console.warn("[INVENTORY] datos cargados:", e));
  }));
}

state.subscribe("activeResurgenceList", () => {
  renderInventory();
  if (state.currentActiveSet) globalThis.renderSetTracker?.();
  if (state.activeTab === "set") globalThis.searchSet?.();
  globalThis.scheduleGoalsRefresh?.();
});

export function clearInventory() {
  const vista = state.currentInvView;
  const isParts = vista === "parts";
  const isArcanes = vista === "arcanes";
  const t = TEXTS[state.currentLang];
  const confirmMsg = isArcanes
    ? (t.inventory?.purgeArcanesConfirm || "Delete ALL saved Arcanes?")
    : isParts
      ? t.purgeConfirmParts || "OROKIN PURGE: Delete ALL Prime Inventory?"
      : t.purgeConfirmRelics || "OROKIN PURGE: Delete ALL saved Relics?";

  showCustomConfirm(confirmMsg, () => {
    const revierte = isArcanes
      ? preparaDeshacer(state.arcaneInventory, {})
      : isParts
        ? preparaDeshacer(state.primeInventory, {})
        : preparaDeshacer(state.inventory, []);
    const revierteRanked = isArcanes ? preparaDeshacer(flattenRankedArcanes(state.rankedArcanes), {}) : null;
    if (isArcanes) { state.arcaneInventory = {}; state.rankedArcanes = {}; }
    else if (isParts) state.primeInventory = {};
    else state.inventory = [];
    inventarioCambiado();
    saveAppState();
    const u = TEXTS[state.currentLang].undo;
    showToast(u.inventoryCleared, {
      tag: "undo-clear-inventory",
      action: {
        label: u.label,
        onClick: () => {
          if (isArcanes) {
            state.arcaneInventory = revierte(state.arcaneInventory);
            state.rankedArcanes = unflattenRankedArcanes(revierteRanked(flattenRankedArcanes(state.rankedArcanes)));
          } else if (isParts) state.primeInventory = revierte(state.primeInventory);
          else state.inventory = revierte(state.inventory);
          saveAppState();
          inventarioCambiado();
        },
      },
    });
  });
}

let lastInventoryHash = "";
let vistaPintada = "";
let alturaPendiente = 0;
let pintadoAMedias = () => false;

function empiezaPintado() {
  const id = (globalThis.relicRenderId || 0) + 1;
  globalThis.relicRenderId = id;
  return () => globalThis.relicRenderId === id;
}

export async function renderInventory() {
  const list = document.getElementById("inventory-list");
  if (!list) return;

  list.classList.remove("inventory-loading");
  if (!listaInventarioALaVista("relics")) {
    lastInventoryHash = "";
    empiezaPintado();
    return;
  }
  renderInvGoalChips();
  syncInvTierChips();

  const goal = state.invGoal || "sets";
  const rowCacheKey = [
    goal,
    state.currentLang,
    state.refinement || "",
    state.squadSize || 4,
    JSON.stringify(state.primeInventory),
    Object.keys(state.relicStatusDB || {}).length,
    [...(state.activeResurgenceList || [])].join(),
    Object.keys(state.relicsDatabase || {}).length,
    Object.keys(state.setsDatabase || {}).length,
  ].join("|");
  const newHash = `${inventorySignature(state.inventory)}|${rowCacheKey}|${state.invSearchVal}|${state.invFilterTier}|${state.invOnlyActive}`;
  if (newHash === lastInventoryHash && list.children.length > 0) {
    if (alturaPendiente > 0) {
      list.scrollTop = alturaPendiente;
      alturaPendiente = 0;
    }
    return;
  }
  lastInventoryHash = newHash;
  const vista = [goal, state.invSearchVal, state.invFilterTier, state.invOnlyActive].join("|");
  alturaPendiente = vista === vistaPintada ? alturaPendiente || list.scrollTop : 0;
  vistaPintada = vista;
  if (!alturaPendiente) list.scrollTop = 0;

  if (!state.inventory || state.inventory.length === 0) {
    alturaPendiente = 0;
    empiezaPintado();
    const inv = TEXTS[state.currentLang]?.inventory;
    list.innerHTML = emptyStateHtml(
      inv?.emptyRelics || "No relics saved yet.",
      inv?.emptyScannerHint,
      inv?.emptyScannerHintMobile,
    );
    return;
  }

  if (list.children.length === 0) {
    showLoadingIn(list, { label: TEXTS[state.currentLang]?.inventory?.loading || "LOADING INVENTORY..." });
  }

  const vigente = empiezaPintado();
  pintadoAMedias = vigente;
  const guardadas = filasGuardadas(rowCacheKey);

  setTimeout(async () => {
    if (!vigente()) return;

    const busqueda = state.invSearchVal ? state.invSearchVal.toUpperCase() : "";
    const filtered = state.inventory.filter((item) => {
      const raw = nombreDe(item);
      const name = raw.toUpperCase();
      if (busqueda && !name.includes(busqueda)) return false;
      if (state.invFilterTier !== "ALL") {
        let tier = name.split(" ")[0];
        if (tier === "VANGUARD") tier = "AXI";
        if (tier !== state.invFilterTier) return false;
      }
      if (state.invOnlyActive && isRelicVaulted(raw)) return false;
      return true;
    });

    if (filtered.length === 0) {
      alturaPendiente = 0;
      list.innerHTML = `<div class="vs-empty">${escapeHTML(TEXTS[state.currentLang]?.inventory?.emptyFilter || "No matches for these filters.")}</div>`;
      pintadoAMedias = () => false;
      return;
    }

    let valueMap = null;
    if (goal === "recent") {
      filtered.reverse();
    } else if (goal === "sets") {
      const setStatCache = new Map();
      const runValues = new Map();
      const ok = await porTandas(filtered, vigente, (item) => {
        const name = nombreDe(item);
        const count = Math.max(1, Number.parseInt(item?.count, 10) || 1);
        const cachedRun = guardadas.runs.get(name);
        const val = cachedRun && cachedRun.count === count
          ? cachedRun.val
          : relicRuns(name, count, setStatCache);
        if (!cachedRun || cachedRun.count !== count) {
          guardadas.runs.set(name, { count, val });
        }
        runValues.set(name, val);
      });
      if (!ok) return;
      filtered.sort((a, b) => compareByGoalSets(
        runValues.get(nombreDe(a)),
        runValues.get(nombreDe(b)),
      ));
    } else {
      valueMap = new Map();

      // in chunks: each relic asks ~6 drop prices, and a Promise.all blocked the thread
      const ok = await forEachRelicChunk(filtered, vigente, async (name) => {
        valueMap.set(name, await calculateRelicValue(name));
      });
      if (!ok) return;

      filtered.sort((a, b) => {
        const valA = valueMap.get(nombreDe(a));
        const valB = valueMap.get(nombreDe(b));

        if (!valA) return 1;
        if (!valB) return -1;

        if (goal === "plat") return valB.plat - valA.plat;
        if (goal === "ducats") return valB.ducats - valA.ducats;
        if (goal === "ratio") return ducatRatio(valB.ducats, valB.plat) - ducatRatio(valA.ducats, valA.plat);
        return 0;
      });
    }

    if (!listaInventarioALaVista("relics")) {
      lastInventoryHash = "";
      empiezaPintado();
      pintadoAMedias = () => false;
      return;
    }
    list.innerHTML = "";
    const pintaFila = creaPintorDeFilas(goal, guardadas.filas, guardadas.runs);
    let fragmento = document.createDocumentFragment();

    const ok = await porTandas(
      filtered,
      vigente,
      (item) => {
        fragmento.appendChild(pintaFila(item));
      },
      () => {
        if (!listaInventarioALaVista("relics")) {
          lastInventoryHash = "";
          empiezaPintado();
          pintadoAMedias = () => false;
          return;
        }
        list.appendChild(fragmento);
        fragmento = document.createDocumentFragment();
        if (alturaPendiente > 0 && listaInventarioALaVista("relics")) {
          list.scrollTop = alturaPendiente;
          if (list.scrollTop >= alturaPendiente - 1) alturaPendiente = 0;
        }
      },
    );
    if (!ok) return;

    if (listaInventarioALaVista("relics")) alturaPendiente = 0;
    pintadoAMedias = () => false;
    triggerPriceFetch(filtered, valueMap);
  }, 10);
}

async function forEachRelicChunk(relicList, vigente, fn) {
  const CHUNK = 25;
  for (let i = 0; i < relicList.length; i += CHUNK) {
    if (!vigente()) return false;
    await Promise.all(relicList.slice(i, i + CHUNK).map((item) => fn(nombreDe(item))));
    await new Promise((r) => setTimeout(r, 0));
  }
  return vigente();
}

async function triggerPriceFetch(relicList, precomputedValues = null) {
  const renderId = globalThis.relicRenderId;
  await forEachRelicChunk(relicList, () => globalThis.relicRenderId === renderId, async (rName) => {
    const stats = precomputedValues?.get(rName) || await calculateRelicValue(rName);
    const safeId = idSeguro(rName);
    const priceEl = document.getElementById(`price-${safeId}`);
    if (!priceEl) return;
    priceEl.innerHTML = `${stats.plat}<span class="plat-icon-inline"></span>`;
    priceEl.classList.remove("price-loading");
    const ducEl = document.getElementById(`duc-${safeId}`);
    const ratioEl = document.getElementById(`ratio-${safeId}`);
    if (ducEl) ducEl.innerHTML = `${stats.ducats} <span class="ducat-icon-inline"></span>`;
    if (ratioEl) ratioEl.innerHTML = formatDucatRatio(stats.ducats, stats.plat);
  });
}

export function modifyInv(name, amount) {
  const oldLength = state.inventory ? state.inventory.length : 0;
  updateInventoryCount(name, amount);
  lastInventoryHash = "";
  forgetRow(name);
  saveAppState();
  renderRelicInvCounter();
  showToast(qtyToast(name, amount));
  globalThis.scheduleFarmRoutesRefresh?.();
  globalThis.scheduleGoalsRefresh?.();
  if (state.activeTab === "set") globalThis.searchSet?.();
  avisa("inventario-cambiado");

  const safeNameHtml = escapeHTML(name);
  const row = document.querySelector(`.inv-row[data-relic="${safeNameHtml}"]`);

  if (state.inventory.length < oldLength) {
    if (row) row.remove();
    if (!state.inventory.length || !document.getElementById("inventory-list")?.children.length || pintadoAMedias()) {
      renderInventory();
    }
    return;
  }

  const itemMatch = state.inventory.find((i) => nombreDe(i) === name);

  if (!itemMatch) {
    renderInventory();
    return;
  }

  const newQty = typeof itemMatch === "string" ? 1 : Math.max(1, Number.parseInt(itemMatch.count ?? itemMatch.qty, 10) || 1);

  if (row) {
    const qtySpan = row.querySelector(".qty-label");
    if (qtySpan) qtySpan.textContent = `x${newQty}`;
    if (pintadoAMedias()) renderInventory();
  } else {
    renderInventory();
  }
}

export function selectRelicFromInv(name) {
  state.selectedRelic = name;
  const input = document.getElementById("relicInput");
  if (input) input.value = name;

  globalThis.navegarA({ tab: "relic", ctx: name });
  // close directly, not toggle: relic chips also show in routes panel with inventory closed
  if (!carcasaActiva()) document.getElementById("inventory-container")?.classList.remove("open");
  input?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  trackBestSetForRelic(name);
}

function syncInvTierChips() {
  const tier = state.invFilterTier || "ALL";
  document.querySelectorAll(".inv-tier-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tier === tier);
  });
}

export function filterInvTier(tier) {
  state.invFilterTier = tier;
  saveAppState();
  syncInvTierChips();
  renderInventory();
}

export function addCurrentToInv() {
  if (!state.selectedRelic) return;
  if (!Object.keys(state.relicsDatabase || {}).length) {
    showToast(TEXTS[state.currentLang]?.inventory?.relicInvLoading || "");
    return;
  }
  if (!state.relicsDatabase[state.selectedRelic]) {
    showToast((TEXTS[state.currentLang]?.inventory?.relicInvUnknown || "").replace("{relic}", state.selectedRelic));
    return;
  }

  updateInventoryCount(state.selectedRelic, 1);
  saveAppState();
  globalThis.scheduleFarmRoutesRefresh?.();
  globalThis.scheduleGoalsRefresh?.();
  if (state.activeTab === "set") globalThis.searchSet?.();
  avisa("inventario-cambiado");

  const msg =
    state.currentLang === "es"
      ? `${state.selectedRelic} añadida al inventario.`
      : `${state.selectedRelic} added to inventory.`;

  showToast(msg);
  renderRelicInvCounter();

  renderInventory();
}
export function updateInventoryPanelLabels() {
  const t = TEXTS[state.currentLang]?.inventory || {};
  renderRelicInvCounter();
  const isParts = state.currentInvView === "parts";
  const isArcanes = state.currentInvView === "arcanes";

  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el && text) el.textContent = text;
  };
  set("inv-tab-relics", t.viewRelics);
  set("inv-tab-parts", t.viewParts);
  set("inv-tab-arcanes", t.viewArcanes);
  updateArcaneInvLabels();

  const label = (sel, text) => {
    const el = document.querySelector(sel);
    if (el && text) el.textContent = text;
  };
  label(".export-btn .btn-text", t.btnExport);
  label(".import-btn .btn-text", t.btnImport);
  label('.inv-tier-btn[data-tier="ALL"]', t.tierAll);
  label('.inv-tier-btn[data-tier="REQUIEM"]', t.tierReq);

  const title = (sel, text) => {
    const el = document.querySelector(sel);
    if (el && text) el.title = text;
  };
  title(".export-btn", t.exportTitle);
  title(".import-btn", t.importTitle);

  const purge = document.querySelector(".orokin-clear-btn");
  const purgeTitle = isArcanes ? t.purgeArcanesTitle : isParts ? t.purgePartsTitle : t.purgeRelicsTitle;
  if (purge && purgeTitle) {
    purge.title = purgeTitle;
    purge.setAttribute("aria-label", purgeTitle);
  }
  const purgeLbl = purge?.querySelector(".orokin-clear-label");
  if (purgeLbl && t.purgeLabel) purgeLbl.textContent = t.purgeLabel;

  const showEmpty = document.getElementById("prime-show-empty");
  if (showEmpty) showEmpty.checked = !!state.settings?.showEmptyPrime;
  const showEmptyLbl = document.getElementById("prime-show-empty-label");
  if (showEmptyLbl && t.showEmpty) {
    showEmptyLbl.textContent = t.showEmpty;
    showEmptyLbl.parentElement.dataset.tooltip = t.showEmptyHelp || "";
  }

  const toggle = document.getElementById("inv-toggle-btn");
  const toggleTitle = isArcanes ? t.toggleArcanesTitle : isParts ? t.togglePartsTitle : t.toggleRelicsTitle;
  if (toggle && toggleTitle && !toggle.classList.contains("is-not-here")) {
    toggle.title = toggleTitle;
    toggle.setAttribute("aria-label", toggleTitle);
  }
}

export function switchInvView(view) {
  const listId = view === "relics" ? "inventory-list" : view === "parts" ? "inventory-list-parts" : "inventory-list-arcanes";
  const lista = document.getElementById(listId);
  if (state.currentInvView === view && lista && lista.style.display !== "none" && !lista.classList?.contains?.("inv-hidden") && lista.innerHTML.length > 50) return;
  state.currentInvView = view;
  saveAppState();
  const relicControls = document.getElementById("relic-inv-controls");
  const primeControls = document.getElementById("prime-inv-controls");
  const arcaneControls = document.getElementById("arcane-inv-controls");
  const tabRelics = document.getElementById("inv-tab-relics");
  const tabParts = document.getElementById("inv-tab-parts");
  const tabArcanes = document.getElementById("inv-tab-arcanes");
  const listRelics = document.getElementById("inventory-list");
  const listParts = document.getElementById("inventory-list-parts");
  const listArcanes = document.getElementById("inventory-list-arcanes");

  updateInventoryPanelLabels();
  if (view !== "relics" && pintadoAMedias()) {
    lastInventoryHash = "";
    empiezaPintado();
    pintadoAMedias = () => false;
  }
  const setHidden = (el, hidden) => { if (el) el.classList[hidden ? "add" : "remove"]("inv-hidden"); };
  const setActive = (el, active) => { if (el) el.classList[active ? "add" : "remove"]("active"); };
  if (relicControls) relicControls.style.display = view === "relics" ? "flex" : "none";
  if (primeControls) primeControls.style.display = view === "parts" ? "flex" : "none";
  setHidden(arcaneControls, view !== "arcanes");
  setActive(tabRelics, view === "relics");
  setActive(tabParts, view === "parts");
  setActive(tabArcanes, view === "arcanes");
  if (listRelics) listRelics.style.display = view === "relics" ? "" : "none";
  if (listParts) listParts.style.display = view === "parts" ? "" : "none";
  setHidden(listArcanes, view !== "arcanes");

  if (view === "relics") renderInventory();
  else if (view === "parts") renderPrimeInventory();
  else renderArcaneInventory();
}

export function exportInventory() {
  const t = TEXTS[state.currentLang]?.inventory || {};
  if (
    (!state.inventory || state.inventory.length === 0) &&
    Object.keys(state.primeInventory || {}).length === 0 &&
    Object.keys(state.arcaneInventory || {}).length === 0 &&
    Object.keys(state.rankedArcanes || {}).length === 0
  ) {
    return showToast(t.toastNothingToExport || "Nothing to export yet.");
  }

  try {
    const exportData = {
      relics: state.inventory || [],
      parts: state.primeInventory || {},
      arcanes: state.arcaneInventory || {},
      rankedArcanes: state.rankedArcanes || {},
    };
    const dataStr = JSON.stringify(exportData, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voidstonks_inv_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(t.toastDownloaded || "Inventory downloaded");
  } catch (e) {
    console.error("Error exportando:", e);
    showToast(t.toastExportError || "Could not build the file.");
  }
}

export function importInventory() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json";

  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const t = TEXTS[state.currentLang]?.inventory || {};

    if (file.size > 5 * 1024 * 1024) {
      showToast(
        state.currentLang === "es"
          ? "El archivo supera el límite de 5 MB."
          : "The file exceeds the 5 MB limit.",
      );
      return;
    }

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      const VALID_NAME_RE = /^[a-zA-Z0-9 &().-]{1,100}$/;
      const isValidName = (s) => typeof s === "string" && VALID_NAME_RE.test(s);
      let discarded = 0;

      const notifyDiscarded = () => {
        if (discarded > 0) {
          showToast(
            state.currentLang === "es"
              ? `Se descartaron ${discarded} elemento(s) no válidos.`
              : `${discarded} invalid item(s) were discarded.`,
          );
        }
      };

      if (data && typeof data === "object" && !Array.isArray(data) && data.relics !== undefined && data.parts !== undefined) {
        const acc = new Map();
        if (Array.isArray(data.relics)) {
          for (const item of data.relics) {
            const name = typeof item === "string" ? item : item?.name;
            const count = typeof item === "string" ? 1 : item?.count;
            if (isValidName(name) && Number.isInteger(count) && count >= 1 && count <= 99999) {
              acc.set(name, (acc.get(name) || 0) + count);
            } else {
              discarded++;
            }
          }
        } else {
          discarded++;
        }
        const cleanRelics = Array.from(acc, ([name, count]) => ({ name, count }));

        const cleanParts = {};
        if (data.parts && typeof data.parts === "object" && !Array.isArray(data.parts)) {
          for (const [partName, count] of Object.entries(data.parts)) {
            if (isValidName(partName) && Number.isInteger(count) && count >= 0 && count <= 99999) {
              cleanParts[partName] = count;
            } else {
              discarded++;
            }
          }
        } else {
          discarded++;
        }

        const separadas = separaReliquias(cleanParts, cleanRelics);
        discarded += separadas.ignoradas;

        if (separadas.reliquias.length === 0 && Object.keys(separadas.piezas).length === 0 && discarded > 0) {
          showToast(t.toastBadFormat || "That file is not in the expected format.");
          notifyDiscarded();
          return;
        }

        const cleanArcanes = data.arcanes !== undefined ? validaArcanos(data.arcanes) : null;
        if (data.arcanes !== undefined && !cleanArcanes) discarded++;
        const cleanRanked = data.rankedArcanes !== undefined ? validateRankedArcanes(data.rankedArcanes) : null;
        if (data.rankedArcanes !== undefined && !cleanRanked) discarded++;

        showCustomConfirm(t.confirmImportAll, () => {
          const revierteInv = preparaDeshacer(state.inventory, separadas.reliquias);
          const reviertePrime = preparaDeshacer(state.primeInventory, separadas.piezas);
          const revierteArcanes = cleanArcanes ? preparaDeshacer(state.arcaneInventory, cleanArcanes) : null;
          const revierteRanked = cleanRanked ? preparaDeshacer(flattenRankedArcanes(state.rankedArcanes), flattenRankedArcanes(cleanRanked)) : null;
          state.inventory = separadas.reliquias;
          state.primeInventory = separadas.piezas;
          if (cleanArcanes) state.arcaneInventory = cleanArcanes;
          if (cleanRanked) state.rankedArcanes = cleanRanked;
          saveAppState();
          inventarioCambiado();
          const u = TEXTS[state.currentLang].undo;
          showToast(u.inventoryImported, {
            tag: "undo-import-inventory",
            action: {
              label: u.label,
              onClick: () => {
                state.inventory = revierteInv(state.inventory);
                state.primeInventory = reviertePrime(state.primeInventory);
                if (revierteArcanes) state.arcaneInventory = revierteArcanes(state.arcaneInventory);
                if (revierteRanked) state.rankedArcanes = unflattenRankedArcanes(revierteRanked(flattenRankedArcanes(state.rankedArcanes)));
                saveAppState();
                inventarioCambiado();
              },
            },
          });
          notifyDiscarded();
        });
      } else if (Array.isArray(data)) {
        const acc = new Map();
        for (const item of data) {
          const name = typeof item === "string" ? item : item?.name;
          const count = typeof item === "string" ? 1 : item?.count;
          if (isValidName(name) && Number.isInteger(count) && count >= 1 && count <= 99999) {
            acc.set(name, (acc.get(name) || 0) + count);
          } else {
            discarded++;
          }
        }
        const cleanRelics = Array.from(acc, ([name, count]) => ({ name, count }));

        if (cleanRelics.length === 0 && discarded > 0) {
          showToast(t.toastBadFormat || "That file is not in the expected format.");
          notifyDiscarded();
          return;
        }

        showCustomConfirm((t.confirmImportRelics || "").replace("{n}", cleanRelics.length), () => {
          const revierteInv = preparaDeshacer(state.inventory, cleanRelics);
          state.inventory = cleanRelics;
          saveAppState();
          inventarioCambiado();
          const u = TEXTS[state.currentLang].undo;
          showToast(u.inventoryImported, {
            tag: "undo-import-inventory",
            action: {
              label: u.label,
              onClick: () => {
                state.inventory = revierteInv(state.inventory);
                saveAppState();
                inventarioCambiado();
              },
            },
          });
          notifyDiscarded();
        });
      } else {
        showToast(t.toastBadFormat || "That file is not in the expected format.");
      }
    } catch (err) {
      console.error(err);
      showToast(t.toastReadError || "Could not read the JSON file.");
    }
  };
  input.click();
}

exposeGlobals({
  modifyInv,
  selectRelicFromInv,
  filterInvTier,
  addCurrentToInv,
  switchInvView,
  renderInventory,
  inventarioCambiado,
  clearInventory,
  toggleInventoryPanel,
  exportInventory,
  importInventory,
}, "ui.components/inventory/ui_inventory.js");

document.addEventListener("click", (e) => {
  const actionTarget = e.target.closest("[data-action]");
  if (!actionTarget) return;

  const action = actionTarget.dataset.action;
  const data = actionTarget.dataset;

  switch (action) {
    case "select-relic-from-inv":
      selectRelicFromInv(data.relic);
      break;
    case "modify-inv":
      requestAnimationFrame(() => modifyInv(data.relic, Number.parseInt(data.amount)));
      break;
    case "add-current-to-inv":
      requestAnimationFrame(() => addCurrentToInv());
      break;
    case "toggle-inv-set":
      if (e.target.closest(".momento-pill, .momento-spark, a[href]")) return;
      requestAnimationFrame(() => toggleInvSet(data.setid));
      break;
    case "delete-prime-set":
      requestAnimationFrame(() => deletePrimeSet(data.setname));
      break;
    case "decrement-prime-set":
      requestAnimationFrame(() => decrementPrimeSet(data.setname));
      break;
    case "modify-prime-part":
      requestAnimationFrame(() => modifyPrimePart(data.part, Number.parseInt(data.amount)));
      break;
    case "modify-arcane":
      requestAnimationFrame(() => modifyArcane(data.slug, Number.parseInt(data.amount, 10)));
      break;
    case "modify-ranked-arcane":
      requestAnimationFrame(() => modifyRankedArcane(data.slug, data.rank, Number.parseInt(data.amount, 10)));
      break;
    case "go-sell-set":
      e.stopPropagation();
      globalThis.sellSetFromInventory?.(data.setname);
      break;
    case "go-sell-arcane":
      e.stopPropagation();
      sellArcaneRow(data.slug, data.rank);
      break;
    case "open-set-detail":
      openSetDetail(data.setname);
      break;
  }
});
