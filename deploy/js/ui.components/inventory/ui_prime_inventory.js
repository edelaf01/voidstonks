import { state, saveAppState } from "../../state.js";
import { TEXTS } from "../../config.js";
import { addToQueue, getPriceValue } from "../../services/market/prices.service.js";
import { warmupPrices, momentoSets, momentoListo } from "../../services/inventory/inventory.service.js";
import { invCardHtml, wireInvCard } from "./ui_inventory_card.js";
import { iniciaMomento, momentoSlotsHtml } from "./ui_momento.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { fmtNumero } from "../../utils/formato.js";
import { emptyStateHtml, showCustomConfirm, showToast } from "../ui_components.js";
import {
  getItemIcon,
  getSetName,
  getRequiredCount,
  calculateTotalFullSets,
} from "../../utils/ui_utils.js";
import { generateDotsHtml } from "../ui_tooltips.js";
import { renderFarmRoutes } from "../farms/ui_farm_routes.js";
import { getPartDucats, formatDucatRatio } from "./ui_ducanator.js";
import { calculateGroupSubtotal, arbitrajeSet } from "../../services/inventory/inventory_value.service.js";
import { initLivePrices, repaintLivePrices } from "./ui_inventory_live.js";
import { esPiezaGuardable } from "../../utils/inventory/pieza_guardable.js";
import { preparaDeshacer } from "../../utils/inventory/cambios_inventario.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { avisa } from "../../utils/ganchos.js";

const TARGET_SVG_INLINE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="22" height="22" style="filter:drop-shadow(0 0 2px rgba(0,204,204,0.5));">
  <defs>
    <linearGradient id="miniGold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fdf4df"/> <stop offset="100%" stop-color="#c09131"/> </linearGradient>
    <radialGradient id="miniVoid" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#66ffff"/> <stop offset="100%" stop-color="#00cccc"/> </radialGradient>
  </defs>
  <circle cx="18" cy="18" r="17" fill="#010410" stroke="#c09131" stroke-width="0.5"/>
  <circle cx="18" cy="18" r="14" fill="none" stroke="url(#miniGold)" stroke-width="1.5" opacity="0.7"/>
  <circle cx="18" cy="18" r="8" fill="none" stroke="#00cccc" stroke-width="1" opacity="0.8"/>
  <circle cx="18" cy="18" r="2.5" fill="url(#miniVoid)" stroke="#fdf4df" stroke-width="0.5"/>
  <g stroke="#c09131" stroke-width="0.25" opacity="0.5">
    <line x1="18" y1="4" x2="18" y2="32"/>
    <line x1="4" y1="18" x2="32" y2="18"/>
  </g>
  <g transform="translate(19,17) rotate(-45)">
    <path d="M0,2 L-1.5,-2 L0,-1 L1.5,-2 Z" fill="#000" opacity="0.5" transform="translate(1,1)"/>
    <path d="M0,1 L-1,-2 L1,-2 Z" fill="#999"/>
    <rect x="-0.75" y="-7" width="1.5" height="6" rx="0.3" fill="url(#miniGold)"/>
    <path d="M0,-7 L-3,-11 L0,-10 L3,-11 Z" fill="#66ffff" stroke="#fdf4df" stroke-width="0.2"/>
  </g>
</svg>`;

function etiquetaGrupo(setName) {
  return setName === "Otros" ? (TEXTS[state.currentLang]?.inventory?.sinSet || setName) : setName;
}

export function modifyPrimePart(name, amount) {
  const current = state.primeInventory[name] || 0;
  const newQty = Math.max(0, current + amount);

  state.primeInventory[name] = newQty;

  if (amount > 0 && current === 0) {
    const setName = getSetName(name);
    const sourceList =
      state.ocrReferenceList || Object.keys(state.itemsDatabase);

    if (setName && sourceList.length > 0) {
      sourceList.forEach((itemName) => {
        if (itemName.startsWith(setName) && !itemName.endsWith(" Set")) {
          if (state.primeInventory[itemName] === undefined) {
            state.primeInventory[itemName] = 0;
          }
        }
      });
    }
  }

  saveAppState();
  if (state.activeTab === "ducat") globalThis.renderDucanatorTab?.();
  avisa("inventario-cambiado");

  const safePart = CSS.escape(name);

  if (current === 0 || newQty === 0) {
    renderPrimeInventory();
  } else {
    lastRenderedHash = "";
    const qtySpans = document.querySelectorAll(
      `.inv-btn-small[data-part="${safePart}"] ~ .qty-num, .qty-num[data-part="${safePart}"]`
    );
    qtySpans.forEach(span => {
      span.textContent = newQty;
      span.classList.remove("pulse-anim");
      span.classList.add("pulse-anim");
    });

    const safeId = name.replaceAll(/[^a-zA-Z0-9]/g, "");
    const badge = document.getElementById(`price-p-${safeId}`);
    if (badge) badge.dataset.qty = newQty;

    setTimeout(updatePrimeTotalValue, 10);
    if (newQty > 0) {
      const slug = getSlug(name);
      getPriceValue(name, slug).then(() => {
        updatePrimeTotalValue();
      });
    }
  }
  requestAnimationFrame(() => {
    const trackers = document.querySelectorAll(`.live-tracker[data-part="${safePart}"]`);
    trackers.forEach(t => {
      const required = Number.parseInt(t.dataset.req) || 1;
      t.innerHTML = generateDotsHtml(newQty, required);
    });
    const setName = getSetName(name);
    if (setName && setName !== "Otros") {
      const safeSetNameId = setName.replaceAll(/[^a-zA-Z0-9]/g, "");

      if (typeof calculateTotalFullSets === "function") {
        const fullSets = calculateTotalFullSets(setName);
        const setBadge = document.querySelector(`#set-group-${safeSetNameId} .set-count-badge`);
        if (setBadge) {
          const invT = TEXTS[state.currentLang].inventory;
          const badgeTip = fullSets === 1 ? invT.setTipCompletosUno : (invT.setTipCompletos || "").replace("{n}", fullSets);
          setBadge.innerHTML = `${fullSets} ${fullSets === 1 ? 'SET' : 'SETS'}`;
          setBadge.style.display = fullSets > 0 ? "inline-block" : "none";
          setBadge.dataset.tooltip = badgeTip;
          setBadge.setAttribute("aria-label", badgeTip);
        }
      }

      if (state.activeTab === "set" && typeof globalThis.updateMacroTracker === "function") {
        globalThis.updateMacroTracker(setName);
      }

      if (state.currentActiveSet === setName && typeof globalThis.renderSetTracker === "function") {
        globalThis.renderSetTracker();
      }

      if (state.activeTab === "relic") {
        renderFarmRoutes().catch((e) => console.warn("[INVENTORY] Error renderizando rutas:", e));
      }

      if (state.activeTab === "bounties") {
        globalThis.scheduleGoalsRefresh?.();
      }
    }

    const rewardCounts = document.querySelectorAll(`.app-owned-val[data-part="${safePart}"]`);
    rewardCounts.forEach(span => {
      const lbl = TEXTS[state.currentLang].inventory.partOwnedLabel;
      span.textContent = `${lbl}: ${newQty}`;
    });
  });
}

export function deletePrimeSet(setName) {
  const t = TEXTS[state.currentLang].inventory;
  showCustomConfirm(`${t.confirmDeleteSet || "Delete entire set?"} (${etiquetaGrupo(setName)})`, () => {
    const antes = { ...state.primeInventory };
    let borradas = 0;
    Object.keys(state.primeInventory).forEach((name) => {
      if (getSetName(name) === setName) {
        borradas++;
        delete state.primeInventory[name];
      }
    });

    saveAppState();
    globalThis.inventarioCambiado?.();
    if (borradas > 0) {
      const revierte = preparaDeshacer(antes, state.primeInventory);
      const u = TEXTS[state.currentLang].undo;
      showToast(u.setDeleted, {
        tag: "undo-prime-set",
        action: {
          label: u.label,
          onClick: () => {
            state.primeInventory = revierte(state.primeInventory);
            saveAppState();
            globalThis.inventarioCambiado?.();
          },
        },
      });
    }
  });
}

export function decrementPrimeSet(setName) {
  let allPossibleParts = [];
  if (state.setsDatabase?.[setName]) {
    allPossibleParts = state.setsDatabase[setName];
  } else {
    allPossibleParts = globalThis.setPartsCache?.get(setName) || [];
  }

  if (allPossibleParts.length === 0) return;

  const antes = { ...state.primeInventory };
  let anyRemoved = false;
  allPossibleParts.forEach(p => {
    const partName = p.replace(/\s*\d+x$/, "").trim();
    const requiredCount = getRequiredCount(setName, partName);

    if (state.primeInventory[partName]) {
      state.primeInventory[partName] = Math.max(0, state.primeInventory[partName] - requiredCount);
      anyRemoved = true;
      if (state.primeInventory[partName] === 0) {
        delete state.primeInventory[partName];
      }
    }
  });

  if (anyRemoved) {
    const revierte = preparaDeshacer(antes, state.primeInventory);
    saveAppState();
    globalThis.inventarioCambiado?.();
    const u = TEXTS[state.currentLang].undo;
    showToast(u.setDecremented, {
      tag: "undo-prime-set",
      action: {
        label: u.label,
        onClick: () => {
          state.primeInventory = revierte(state.primeInventory);
          saveAppState();
          globalThis.inventarioCambiado?.();
        },
      },
    });
  }
}

// openSetGroups in memory: rebuilding innerHTML closed the set being filled
const openSetGroups = new Set();

export function toggleInvSet(safeSetId) {
  const el = document.getElementById(`set-group-${safeSetId}`);
  if (!el) return;
  if (el.classList.toggle("collapsed")) openSetGroups.delete(safeSetId);
  else openSetGroups.add(safeSetId);
}

export function openSetDetail(setName) {
  globalThis.navegarA({ tab: "set", ctx: setName });
}

let lastRenderedHash = "";

function sellTagHtml(setName, numSets) {
  if (setName === "Otros" || numSets < 1) return "";

  const t = TEXTS[state.currentLang];
  if (globalThis.isSetListed?.(getSlug(setName + " Set"))) {
    return `<span class="set-listed-tag" tabindex="0" data-tooltip="${escapeHTML(t.setListedTitle)}" aria-label="${escapeHTML(t.setListedTitle)}">${escapeHTML(t.setListed)}</span>`;
  }

  if (!globalThis.canPublishToWfm?.()) return "";

  return `<button type="button" class="set-sell-btn" data-action="go-sell-set" data-setname="${escapeHTML(setName)}" data-tooltip="${escapeHTML(t.sellSetTitle)}" aria-label="${escapeHTML(t.sellSetTitle)}">${escapeHTML(t.sellSet)}</button>`;
}

export function listaInventarioALaVista(view) {
  return state.currentInvView === view
    && !!document.getElementById("inventory-container")?.classList.contains("open");
}

export function renderPrimeInventory() {
  const list = document.getElementById("inventory-list-parts");
  if (!list) return;
  if (!listaInventarioALaVista("parts")) {
    lastRenderedHash = "";
    return;
  }

  const searchInput = (document.getElementById("prime-inv-search")?.value || "").toLowerCase();
  const sortMode = document.getElementById("prime-inv-sort")?.value || "alpha";

  // showEmptyPrime is part of the hash, or toggling it repainted nothing
  const baseHash = JSON.stringify(state.primeInventory) + state.currentLang + searchInput + sortMode
    + (state.settings?.showEmptyPrime ? "|0s" : "")
    + "|" + Object.keys(state.setsDatabase || {}).length;
  const newHash = baseHash + (momentoListo() ? "|m" : "");
  if (newHash === lastRenderedHash && list.children.length > 0) {
    setTimeout(updatePrimeTotalValue, 10);
    return;
  }
  lastRenderedHash = newHash;

  const entries = Object.entries(state.primeInventory).filter(([name]) => esPiezaGuardable(name));
  const groups = {};
  entries.forEach(([name, qty]) => {
    if (!(qty > 0 || state.settings?.showEmptyPrime)) return;
    const setName = getSetName(name);
    if (!groups[setName]) groups[setName] = [];
    groups[setName].push({ name, qty });
  });

  let setNames = Object.keys(groups);

  if (searchInput) {
    setNames = setNames.filter(n => {
      if (etiquetaGrupo(n).toLowerCase().includes(searchInput)) return true;
      const parts = groups[n] || [];
      return parts.some(p => p.name.toLowerCase().includes(searchInput));
    });
  }

  const setMetrics = new Map();
  setNames.forEach(setName => {
    if (setName === "Otros") {
      setMetrics.set(setName, { numSets: 0, setTotalPlat: 0 });
      return;
    }

    let allPossibleParts = [];
    if (state.setsDatabase?.[setName]) {
      allPossibleParts = state.setsDatabase[setName];
    } else {
      if (!globalThis.setPartsCache) globalThis.setPartsCache = new Map();
      if (!globalThis.setPartsCache.has(setName) || globalThis.setPartsCache.get(setName).length === 0) {
        const parts = Object.keys(state.itemsDatabase || {}).filter(
          (name) => (name === setName || name.startsWith(setName + " ")) && !name.endsWith(" Set")
        );
        globalThis.setPartsCache.set(setName, parts);
      }
      allPossibleParts = globalThis.setPartsCache.get(setName);
    }

    let numSets = 999;
    let setTotalPlat = 0;
    let piecesOwned = 0;

    allPossibleParts.forEach(p => {
      const owned = state.primeInventory[p] || 0;
      const required = getRequiredCount(setName, p);
      if (owned >= required) piecesOwned++;

      const possible = Math.floor(owned / required);
      if (possible < numSets) numSets = possible;

      const cachedRaw = globalThis.MEMORY_CACHE?.get(getSlug(p));
      const plat = cachedRaw ? (Number.parseInt(cachedRaw, 10) || 0) : 0;
      setTotalPlat += plat * owned;
    });

    let farmablePieces = 0;
    const ownedRelics = new Set((state.inventory || []).map(r => (typeof r === "string" ? r : r.name).replace(/\s+Relic$/i, "").toUpperCase()));
    allPossibleParts.forEach(p => {
      const owned = state.primeInventory[p] || 0;
      const required = getRequiredCount(setName, p);
      if (owned < required) {
        const relicsForPart = state.itemsDatabase?.[p] || [];
        if (relicsForPart.some(r => ownedRelics.has(r.relic.replace(/\s+Relic$/i, "").toUpperCase()))) farmablePieces++;
      }
    });

    const potentialScore = (piecesOwned / allPossibleParts.length) + (farmablePieces * 0.5);

    if (numSets === 999) numSets = 0;
    const piecesMissing = allPossibleParts.length - piecesOwned;
    setMetrics.set(setName, { numSets, setTotalPlat, piecesOwned, piecesMissing, potentialScore });
  });

  setNames.sort((a, b) => {
    if (a === "Otros") return 1;
    if (b === "Otros") return -1;

    const metricA = setMetrics.get(a);
    const metricB = setMetrics.get(b);

    if (sortMode === "sets_desc") {
      if (metricA.numSets !== metricB.numSets) return metricB.numSets - metricA.numSets;
      return metricB.setTotalPlat - metricA.setTotalPlat;
    } else if (sortMode === "sets_asc") {
      const doneA = metricA.piecesMissing === 0;
      const doneB = metricB.piecesMissing === 0;
      if (doneA !== doneB) return doneA ? 1 : -1;
      if (metricA.piecesMissing !== metricB.piecesMissing) return metricA.piecesMissing - metricB.piecesMissing;
      return metricB.setTotalPlat - metricA.setTotalPlat;
    } else if (sortMode === "plat_desc") {
      return metricB.setTotalPlat - metricA.setTotalPlat;
    } else if (sortMode === "relic_potential") {
      if (metricA.potentialScore !== metricB.potentialScore) return metricB.potentialScore - metricA.potentialScore;
      return metricB.setTotalPlat - metricA.setTotalPlat;
    } else {
      return a.localeCompare(b, undefined, { sensitivity: 'base' });
    }
  });

  if (setNames.length === 0) {
    const inv = TEXTS[state.currentLang]?.inventory;
    list.innerHTML = Object.keys(groups).length > 0
      ? emptyStateHtml(inv?.emptyFilter || "No matches for these filters.")
      : emptyStateHtml(
          inv?.emptyParts || "No prime parts saved yet.",
          inv?.emptyScannerHint,
          inv?.emptyScannerHintMobile,
        );
    return;
  }

  globalThis.primeRenderId = (globalThis.primeRenderId || 0) + 1;
  const currentRenderId = globalThis.primeRenderId;

  setTimeout(() => {
    if (globalThis.primeRenderId !== currentRenderId) return;

    const headerHtml = `
      <div class="inventory-total-header">
         <div class="total-label">${TEXTS[state.currentLang].inventory.lblTotalValue || "ESTIMATED TOTAL VALUE"}</div>
         <div class="total-value"><span id="total-prime-value">...</span> <span class="plat-icon-inline"></span></div>
      </div>${invCardHtml()}`;

    if (list.querySelector(".inventory-total-header")) {
      const oldTotal = document.getElementById("total-prime-value")?.textContent;
      list.innerHTML = headerHtml;
      if (oldTotal) document.getElementById("total-prime-value").textContent = oldTotal;
    } else {
      list.innerHTML = headerHtml;
    }
    const vigente = () => globalThis.primeRenderId === currentRenderId;
    const promesaMomento = momentoSets();
    promesaMomento.then(() => {
      if (vigente() && lastRenderedHash === baseHash && momentoListo()) lastRenderedHash = baseHash + "|m";
    }, () => {});
    wireInvCard(list, promesaMomento, vigente);
    const pintaMomento = iniciaMomento(list, vigente, promesaMomento);
    const momentoSlots = momentoSlotsHtml();

    let currentIndex = 0;
    const renderChunk = () => {
      if (globalThis.primeRenderId !== currentRenderId) return;

      const fragment = document.createDocumentFragment();
      const chunkSize = 5;
      const end = Math.min(currentIndex + chunkSize, setNames.length);

      for (; currentIndex < end; currentIndex++) {
        const setName = setNames[currentIndex];
        const safeSetId = setName.replaceAll(/[^a-zA-Z0-9]/g, "");

        groups[setName].sort((a, b) => a.name.length - b.name.length);

        let numSets = 0;
        let allPossibleParts = [];
        if (setName !== "Otros") {
          if (state.setsDatabase?.[setName]) {
            allPossibleParts = state.setsDatabase[setName];
          } else {
            allPossibleParts = globalThis.setPartsCache?.get(setName) || [];
          }
          numSets = setMetrics.get(setName).numSets;
        }
        const rowParts = setName === "Otros" ? groups[setName].map(p => p.name) : allPossibleParts;
        const maxRequired = rowParts.reduce((m, p) => Math.max(m, getRequiredCount(setName, p)), 1);
        const dotsPlaceholder = `<div class="inv-dots-ph" aria-hidden="true">${generateDotsHtml(0, maxRequired)}</div><div class="inv-dots-ph inv-qty-ph" aria-hidden="true">${generateDotsHtml(88, 1)}</div>`;

        const invT = TEXTS[state.currentLang].inventory;
        const badgeTip = numSets === 1 ? invT.setTipCompletosUno : (invT.setTipCompletos || "").replace("{n}", numSets);
        const trackerAria = (invT.cardTipTrackerSet || "").replace("{set}", setName);
        const marketAria = (invT.cardTipMarketSet || "").replace("{set}", setName);

        let groupHtml = `
      <div class="inv-set-group${openSetGroups.has(safeSetId) ? "" : " collapsed"}" id="set-group-${safeSetId}" data-set="${escapeHTML(setName)}">
        <div class="inv-set-header" data-action="toggle-inv-set" data-setid="${safeSetId}" style="cursor:pointer;">
          <div class="header-controls">
            <div style="display:flex; gap:4px;">
              ${numSets >= 1 ? `<button type="button" class="delete-set-btn" data-action="decrement-prime-set" data-setname="${escapeHTML(setName)}" data-tooltip="${escapeHTML(invT.setTipDecrement)}" aria-label="${escapeHTML(invT.setTipDecrement)}" style="font-size:0.75em; padding: 2px 4px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.2); color: #fff; border-radius: 3px; cursor: pointer; transition: all 0.2s; line-height: 1;">-1</button>` : ''}
              <button type="button" class="delete-set-btn" data-action="delete-prime-set" data-setname="${escapeHTML(setName)}" data-tooltip="${escapeHTML(invT.setTipDelete)}" aria-label="${escapeHTML(invT.setTipDelete)}">×</button>
            </div>
            <span class="toggle-icon" data-tooltip="${escapeHTML(invT.setTipToggle)}">▼</span>
          </div>
          
          <div class="header-main">
            ${(() => {
            const setIcon = getItemIcon(setName);
            return setIcon
              ? `<img src="${setIcon}" class="item-icon-small" loading="lazy" onerror="this.style.display='none'">`
              : "";
          })()}
            <span class="set-title">${escapeHTML(etiquetaGrupo(setName))}</span>
            ${setName === "Otros" ? "" : `<button type="button" class="tracker-link-icon inv-card-btn" data-action="open-set-detail" data-setname="${escapeHTML(setName)}" data-tooltip="${escapeHTML(invT.cardTipTracker)}" aria-label="${escapeHTML(trackerAria)}">
              ${TARGET_SVG_INLINE}
            </button>
            <a href="https://warframe.market/items/${getSlug(setName + " Set")}" target="_blank" rel="noopener noreferrer" class="market-link-icon" data-tooltip="${escapeHTML(invT.cardTipMarket)}" aria-label="${escapeHTML(marketAria)}" style="margin-left:6px; flex-shrink:0; font-size:1.1em;">↗</a>`}
          </div>

          ${momentoSlots.spark}

          <div class="header-info">
             ${momentoSlots.slot}
             <span class="set-count-badge" tabindex="0" data-tooltip="${escapeHTML(badgeTip)}" aria-label="${escapeHTML(badgeTip)}" style="display:${numSets > 0 ? "inline-block" : "none"};">${numSets} ${numSets === 1 ? 'SET' : 'SETS'}</span>
             ${sellTagHtml(setName, numSets)}
             <span class="set-total-price" id="set-price-${safeSetId}" tabindex="0">0 <span class="plat-icon-inline"></span></span>
             <span id="set-mkt-${safeSetId}" class="set-price-marker" tabindex="0" style="display:none;">...</span>
          </div>
          ${momentoSlots.fase}
        </div>
        <div class="inv-set-content">
          ${rowParts
            .map((partName) => {
              const qty = Number.parseInt(state.primeInventory[partName], 10) || 0;
              const safeId = partName.replaceAll(/[^a-zA-Z0-9]/g, "");
              const shortName = partName.replace(setName, "").trim() || (TEXTS[state.currentLang].lblBlueprint || "Blueprint");
              const requiredCount = getRequiredCount(setName, partName);
              const dotsHtml = generateDotsHtml(qty, requiredCount);

              return `
              <div class="inv-row-mini">
                <div class="row-main"${setName === "Otros" ? "" : ` data-action="open-set-detail" data-setname="${escapeHTML(setName)}" style="cursor:pointer;"`}>
                  ${(() => {
                  const partIcon = getItemIcon(partName);
                  return partIcon
                    ? `<img src="${partIcon}" class="item-icon-mini" loading="lazy" onerror="this.style.visibility='hidden'">`
                    : `<span class="item-icon-mini" style="visibility:hidden;" aria-hidden="true"></span>`;
                })()}
                   <div class="name-column">
                     <span class="part-name">${escapeHTML(shortName)}</span>
                     <div class="inv-dots-row">
                     ${dotsPlaceholder}
                     <div class="live-tracker" data-part="${escapeHTML(partName)}" data-req="${requiredCount}">
                        ${dotsHtml}
                     </div>
                     </div>
                  </div>
                </div>

                <div class="row-info">
                   <a href="https://warframe.market/items/${getSlug(partName)}" target="_blank" rel="noopener noreferrer" class="market-link-icon-mini" data-tooltip="${escapeHTML(invT.setTipMarketParte)}" aria-label="${escapeHTML((invT.cardTipMarketSet || "").replace("{set}", partName))}" onclick="event.stopPropagation()">↗</a>
                   <span class="ratio-tag" id="ratio-p-${safeId}" data-tooltip="${escapeHTML((TEXTS[state.currentLang].ducanator || {}).effTitle || "Ducados por platino")}">${(() => {
                  const dv = getPartDucats(partName);
                  const cached = globalThis.MEMORY_CACHE?.get(getSlug(partName));
                  const p = (cached !== undefined && !Number.isNaN(Number.parseInt(cached, 10))) ? Number.parseInt(cached, 10) : null;
                  return p !== null ? formatDucatRatio(dv, p) : "";
                })()}</span>
                   <span class="price-badge-small" id="price-p-${safeId}" data-qty="${qty}" data-item="${escapeHTML(partName)}">${(() => {
                  const cached = globalThis.MEMORY_CACHE?.get(getSlug(partName));
                  if (cached !== undefined && !Number.isNaN(Number.parseInt(cached, 10))) return Number.parseInt(cached, 10);
                  const slug = getSlug(partName);
                  getPriceValue(partName, slug).then((price) => {
                    const badgeEl = document.getElementById(`price-p-${safeId}`);
                    if (badgeEl) {
                      badgeEl.innerHTML = `${price} <span class="plat-icon-inline"></span>`;
                      badgeEl.classList.remove("price-loading-blink");
                      updatePrimeTotalValue();
                    }
                    const ratioEl = document.getElementById(`ratio-p-${safeId}`);
                    if (ratioEl) ratioEl.innerHTML = formatDucatRatio(getPartDucats(partName), price);
                  });
                  return "...";
                })()} <span class="plat-icon-inline"></span></span>
                </div>

                <div class="inv-qty-controls-mini">
                  <button class="inv-btn-small" data-action="modify-prime-part" data-part="${escapeHTML(partName)}" data-amount="-1" aria-label="${escapeHTML((invT.btnDecPart || "Remove 1 {part}").replace("{part}", partName))}">−</button>
                  <span class="qty-num" data-part="${escapeHTML(partName)}">${qty}</span>
                  <button class="inv-btn-small" data-action="modify-prime-part" data-part="${escapeHTML(partName)}" data-amount="1" aria-label="${escapeHTML((invT.btnIncPart || "Add 1 {part}").replace("{part}", partName))}">+</button>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      </div>`;

        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = groupHtml;
        fragment.appendChild(tempDiv.firstElementChild);
      }

      const nuevos = [...fragment.children];
      list.appendChild(fragment);
      nuevos.forEach(pintaMomento);
      updatePrimeTotalValue();

      if (currentIndex < setNames.length) {
        requestAnimationFrame(renderChunk);
      } else {
        setNames.forEach((setName) => {
          if (setName === "Otros") return;
          const safeSetId = setName.replaceAll(/[^a-zA-Z0-9]/g, "");
          const el = document.getElementById(`set-mkt-${safeSetId}`);
          if (el) addToQueue(setName + " Set", el);
        });
        if (typeof warmupPrices === "function") {
          warmupPrices();
        }

        setTimeout(updatePrimeTotalValue, 100);
      }
    };

    requestAnimationFrame(renderChunk);

    if (globalThis.invTotalSyncInterval) clearInterval(globalThis.invTotalSyncInterval);
    let syncCount = 0;
    globalThis.invTotalSyncInterval = setInterval(() => {
      syncCount++;
      updatePrimeTotalValue();
      if (syncCount > 40 || !document.getElementById("inventory-list-parts")) {
        clearInterval(globalThis.invTotalSyncInterval);
      }
    }, 500);
  }, 10);
}

export async function updatePrimeTotalValue() {
  let totalGlobal = 0;
  const entries = Object.entries(state.primeInventory).filter(([name]) => esPiezaGuardable(name));
  const invGroups = {};

  entries.forEach(([itemName, qty]) => {
    if (qty > 0) {
      const setNameRaw = getSetName(itemName);
      if (!invGroups[setNameRaw]) {
        invGroups[setNameRaw] = { parts: {}, setPrice: 0 };
      }

      const itemSlug = getSlug(itemName);
      let price = 0;

      const safeId = itemName.replaceAll(/[^a-zA-Z0-9]/g, "");
      const badge = document.getElementById(`price-p-${safeId}`);

      const cachedRaw = globalThis.MEMORY_CACHE?.get(itemSlug);
      if (cachedRaw !== undefined) {
        price = Number.parseInt(cachedRaw, 10);
        if (badge) {
          badge.classList.remove("price-loading-blink");
          if (badge.textContent.includes("...") || badge.textContent.trim() === "") {
            badge.innerHTML = `${price} <span class="plat-icon-inline"></span>`;
          }
        }
      } else if (badge) {
        badge.classList.add("price-loading-blink");
      }
      if (Number.isNaN(price)) price = 0;

      invGroups[setNameRaw].parts[itemName] = { qty, price };
    }
  });

  Object.keys(invGroups).forEach((setNameRaw) => {
    if (setNameRaw === "Otros") return;
    const safeSetId = setNameRaw.replaceAll(/[^a-zA-Z0-9]/g, "");
    const mktEl = document.getElementById(`set-mkt-${safeSetId}`);

    const cachedRaw = globalThis.MEMORY_CACHE?.get(getSlug(setNameRaw + " Set"));
    const price = cachedRaw === undefined ? 0 : Number.parseInt(cachedRaw, 10);

    if (cachedRaw !== undefined) {
      if (!Number.isNaN(price) && mktEl) {
        const mktTip = (TEXTS[state.currentLang].inventory.cardTipPrecio || "").replace("{p}", price);
        mktEl.classList.remove("price-loading-blink");
        if (mktEl.dataset.tooltip !== mktTip || mktEl.firstElementChild?.tagName !== "DIV") mktEl.innerHTML = `
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:0; margin-top:2px;">
            <span style="font-size:0.55em; opacity:0.5; line-height:1; letter-spacing:0.5px;">${escapeHTML(TEXTS[state.currentLang]?.inventory?.marketSetLabel || "MARKET SET")}</span>
            <span style="font-size:0.85em;">${price} <span class="plat-icon-inline"></span></span>
          </div>
        `;
        mktEl.dataset.tooltip = mktTip;
        mktEl.setAttribute("aria-label", mktTip);
        mktEl.style.display = "inline-block";
      }
    } else if (mktEl) {
      mktEl.classList.add("price-loading-blink");
      if (mktEl.textContent === "") mktEl.textContent = "...";
      delete mktEl.dataset.tooltip;
      mktEl.removeAttribute("aria-label");
      mktEl.style.display = "inline-block";
    }

    invGroups[setNameRaw].setPrice = Number.isNaN(price) ? 0 : price;
    invGroups[setNameRaw].setPriceLoaded = (cachedRaw !== undefined);
  });

  const invT = TEXTS[state.currentLang].inventory;
  Object.keys(invGroups).forEach((setName) => {
    const subtotal = calculateGroupSubtotal(setName, invGroups[setName]);
    const safeSetId = setName.replaceAll(/[^a-zA-Z0-9]/g, "");

    const el = document.getElementById(`set-price-${safeSetId}`);
    if (el) {
      const formatted = fmtNumero(subtotal);
      const valTip = (invT.setTipValor || "").replace("{p}", formatted);
      const posibles = state.setsDatabase?.[setName] || [];
      const arb = posibles.length && setName !== "Otros" ? arbitrajeSet(setName, invGroups[setName], posibles) : null;
      const tip = arb
        ? `${valTip}. ${(arb.mejor === "set" ? invT.setTipArbitrajeSet : invT.setTipArbitrajePiezas).replace("{d}", arb.diff)}`
        : valTip;
      if (el.textContent.trim() !== formatted) el.innerHTML = `${formatted} <span class="plat-icon-inline"></span>`;
      el.dataset.tooltip = tip;
      el.setAttribute("aria-label", tip);
      if (arb) el.dataset.arbitraje = arb.mejor;
      else delete el.dataset.arbitraje;
    }
    totalGlobal += subtotal;
  });

  const totalEl = document.getElementById("total-prime-value");
  if (totalEl) {
    const total = fmtNumero(totalGlobal);
    if (totalEl.textContent !== total) totalEl.textContent = total;
    totalEl.classList.remove("loading-blink");
  }

  initLivePrices();
  repaintLivePrices();
}

let searchDebounce;
export function handlePrimeInvSearch() {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(renderPrimeInventory, 120);
}

export function toggleShowEmptyPrime(checked) {
  state.settings = { ...state.settings, showEmptyPrime: !!checked };
  saveAppState();
  renderPrimeInventory();
}

exposeGlobals({
  renderPrimeInventory,
  toggleShowEmptyPrime,
  handlePrimeInvSearch,
  modifyPrimePart,
  deletePrimeSet,
  decrementPrimeSet,
  toggleInvSet,
  openSetDetail,
}, "ui.components/inventory/ui_prime_inventory.js");
