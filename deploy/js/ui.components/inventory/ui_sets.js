import { state } from "../../state.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { TEXTS } from "../../config.js";
import { GOALS_TEXTS } from "../../assets/goals_texts.js";
import { addToQueue } from "../../services/market/prices.service.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { escapeHTML, showToast } from "../ui_components.js";

import {
  getItemIcon,
  getSetName,
  getRequiredCount,
  calculateTotalFullSets,
  getRelicStatus,
  DEFAULT_WEAPON_SVG,
} from "../../utils/ui_utils.js";
import { isTouchPointer } from "../../utils/tap.js";
import {
  generateDotsHtml,
} from "../ui_tooltips.js";
import { getPartRarity, calculatePartExpectedRuns, DROP_RATES_BY_RARITY } from "../../utils/inventory/relic_drop_odds.utils.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { fetchAllFissures } from "../../services/farms/fissures.service.js";
import {
  getFissureSetRecommendations,
  attachSetPrices,
  filterSetRecommendations,
  getSetRecsPrefs,
  saveSetRecsPrefs,
} from "../../services/inventory/set_recommendations.service.js";
import { buildSearchIndex, searchIndex } from "../../utils/fuzzy_search.js";
import { setInputLoading, showLoadingIn } from "../ui_loader.js";
import { createTip } from "../ui_hints.js";
import { renderEmptySetsShowcase } from "./ui_sets_showcase.js";
import { renderSetsBridge, bridgeTargetFrom } from "./ui_sets_bridge.js";
import { renderSetTracker, updateMacroTracker } from "./ui_set_tracker.js";
import { setHistoryBlock } from "./ui_set_history.js";
import { huellaDatos, mismaHuella } from "../../utils/inventory/huella_datos.js";
import { getSetsBridgePrefs } from "../../services/inventory/farm_routes.service.js";
import { getGoals } from "../../services/farms/goals.service.js";
import { syncCtxHash } from "../../utils/deeplinks.js";
let debounceTimer;
let pintado = null;
let ultimoCtx = "";
globalThis.DEFAULT_WEAPON_SVG = DEFAULT_WEAPON_SVG;
globalThis.DEFAULT_WEAPON_DATA_URL = DEFAULT_WEAPON_SVG;


function selectShowcaseSet(setName) {
  const input = document.getElementById("setItemInput");
  if (input) {
    input.value = setName;
    searchSet();
  }
}
exposeGlobals({ selectShowcaseSet }, "ui.components/inventory/ui_sets.js");

export const SET_SEARCH_SYNONYMS = {
  chasis: "chassis",
  sistema: "systems",
  sistemas: "systems",
  neuroptica: "neuroptics",
  neuropticas: "neuroptics",
  casco: "neuroptics",
  plano: "blueprint",
  planos: "blueprint",
  proyecto: "blueprint",
  bp: "blueprint",
  canon: "barrel",
  receptor: "receiver",
  culata: "stock",
  hoja: "blade",
  hojas: "blade",
  cuchilla: "blade",
  mango: "handle",
  empunadura: "hilt",
  guarda: "guard",
  cabeza: "head",
  disco: "disc",
  cuerda: "string",
  agarre: "grip",
  extremidad: "limb",
  inferior: "lower",
  superior: "upper",
  caparazon: "carapace",
  cerebro: "cerebrum",
  bolsa: "pouch",
  arnes: "harness",
  alas: "wings",
  cadena: "chain",
  estrella: "star",
  ornamento: "ornament",
  adorno: "ornament",
  guantelete: "gauntlet",
};

// under ~500 each key fires another price batch against the API
const SEARCH_DEBOUNCE_MS = 600;

const MAX_EDAD_MS = 120000;
const MAX_SET_CARDS = 12;
const MAX_SINGLE_CARDS = 10;

let _searchIndex = null;
let _searchIndexKeyCount = -1;

function getSetSearchIndex() {
  const keys = Object.keys(state.itemsDatabase || {});
  if (!_searchIndex || _searchIndexKeyCount !== keys.length) {
    _searchIndex = buildSearchIndex(keys);
    _searchIndexKeyCount = keys.length;
  }
  return _searchIndex;
}

function baseSetNameOf(itemName) {
  for (const variant of ["Prime", "Vandal", "Wraith"]) {
    const idx = itemName.indexOf(variant);
    if (idx !== -1) return `${itemName.slice(0, idx).trim()} ${variant}`.trim();
  }
  return null;
}

function partsOfSet(setName) {
  return Object.keys(state.itemsDatabase)
    .filter((k) => (k === setName || k.startsWith(`${setName} `)) && !k.endsWith(" Set"))
    .sort((a, b) => {
      if (a === setName) return -1;
      if (b === setName) return 1;
      return a.localeCompare(b);
    });
}

export function handleSetTyping() {
  clearTimeout(debounceTimer);
  pintado = null;

  const input = document.getElementById("setItemInput");
  const container = document.getElementById("setResults");
  const query = input?.value.trim() || "";

  if (query.length < 2) {
    setInputLoading(input, false);
    debounceTimer = setTimeout(searchSet, 120);
    return;
  }

  setInputLoading(input, true);
  if (container) showLoadingIn(container, { skeleton: 3 });

  debounceTimer = setTimeout(searchSet, SEARCH_DEBOUNCE_MS);
}

const huellaSet = (query) => huellaDatos(
  query,
  JSON.stringify([getSetsBridgePrefs(), getGoals()]),
  Math.floor(Date.now() / MAX_EDAD_MS),
);

function anotaCtx(ctx) {
  ultimoCtx = ctx;
  syncCtxHash("set", ctx);
}

export function searchSet({ alEntrar = false } = {}) {
  const input = document.getElementById("setItemInput");
  const container = document.getElementById("setResults");
  if (!container) return;

  const query = (input?.value || "").trim();
  const huella = huellaSet(query);
  if (alEntrar && container.childElementCount && mismaHuella(pintado, huella)) {
    syncCtxHash("set", ultimoCtx);
    return;
  }
  pintado = null;
  setInputLoading(input, false);
  container.innerHTML = "";

  if (query.length < 2) {
    anotaCtx("");
    renderSetsBridge(container);
    renderEmptySetsShowcase(container, { append: true });
    pintado = huella;
    return;
  }

  const t = TEXTS[state.currentLang];

  const hits = searchIndex(query, getSetSearchIndex(), {
    synonyms: SET_SEARCH_SYNONYMS,
    threshold: 0.5,
  });

  const groups = new Map();
  const singles = [];

  for (const hit of hits) {
    const base = baseSetNameOf(hit.item);
    if (base) {
      const prev = groups.get(base);
      if (prev === undefined || hit.score > prev) groups.set(base, hit.score);
    } else if (singles.length < MAX_SINGLE_CARDS) {
      singles.push(hit.item);
    }
  }

  if (groups.size === 0 && singles.length === 0) {
    anotaCtx("");
    const empty = document.createElement("div");
    empty.className = "vs-empty set-search-empty";
    empty.textContent = t.setTab?.noResults || t.notFound;
    container.appendChild(empty);
    renderEmptySetsShowcase(container, { append: true });
    pintado = huella;
    return;
  }

  const rankedSets = [...groups.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, MAX_SET_CARDS);

  anotaCtx(rankedSets.length === 1 && singles.length === 0 ? rankedSets[0][0] : query);

  renderSetsBridge(container);

  rankedSets.forEach(([setName]) => {
    const parts = partsOfSet(setName);
    createSetCard(setName, parts.length > 0 ? parts : [setName], container, false);
  });

  singles.forEach((itemName) => createSetCard(itemName, [itemName], container, true));

  if (groups.size > rankedSets.length) {
    const more = document.createElement("div");
    more.className = "set-search-more";
    more.textContent = state.currentLang === "es"
      ? `Mostrando ${rankedSets.length} de ${groups.size} sets. Afina la búsqueda para ver el resto.`
      : `Showing ${rankedSets.length} of ${groups.size} sets. Narrow the search to see the rest.`;
    container.appendChild(more);
  }

  insertRelicTip(container, t);
  pintado = huella;
}

// own tip, not data-tooltip: styles.css hides the global tooltip below 768px
function insertRelicTip(container, t) {
  const firstGrid = container.querySelector(".relic-grid");
  if (!firstGrid) return;

  const tip = createTip({
    text: t.setTab?.relicTip || "Pulsa la reliquia que quieras abrir.",
    storageKey: "vs_tip_set_relics",
  });
  if (tip) firstGrid.parentNode.insertBefore(tip, firstGrid);
}

function initSetsBridgeDelegation() {
  const container = document.getElementById("setResults");
  if (!container || container.dataset.bridgeWired) return;
  container.dataset.bridgeWired = "1";
  container.addEventListener("click", (e) => {
    const setName = bridgeTargetFrom(e.target);
    if (!setName) return;
    const input = document.getElementById("setItemInput");
    if (!input) return;
    input.value = setName;
    searchSet();
  });
}

export function initSetSearchHelp() {
  initSetsBridgeDelegation();
  const slot = document.getElementById("set-search-help");
  if (!slot) return;

  const t = TEXTS[state.currentLang]?.setTab || {};
  const icon = document.createElement("span");
  icon.className = "info-icon";
  icon.textContent = "ℹ";
  icon.setAttribute("role", "button");
  icon.setAttribute("tabindex", "0");
  icon.setAttribute("aria-label", t.helpAria || t.helpTitle || "");
  icon.dataset.tooltip = [t.helpTitle, t.helpIntro, t.helpResults, t.helpRelics].filter(Boolean).join("\n\n");
  slot.replaceChildren(icon);
}

function createSetCard(title, itemNames, parent, isSingle = false) {
  const setContainer = document.createElement("div");
  setContainer.className = "set-container";
  const header = document.createElement("div");
  header.className = "set-header";

  let titleHTML = isSingle
    ? `<span>${escapeHTML(title)}</span>`
    : `<a href="https://warframe.market/items/${getSlug(title + " Set")}" target="_blank" class="market-link">${escapeHTML(title)} SET<span class="link-icon">↗</span></a>`;

  const setIcon = getItemIcon(title);
  const setIconHtml = setIcon
    ? `<img src="${setIcon}" class="item-icon-set-header" loading="lazy" onerror="this.style.display='none'">`
    : "";

  header.innerHTML = `<div style="display:flex; align-items:center;">${setIconHtml} ${titleHTML}</div>`;
  const headerProgressHtml = isSingle ? "" : `<div class="macro-tracker" data-set="${escapeHTML(title)}" style="display:flex; align-items:center;"></div>`;

  const rightWrapper = document.createElement("div");
  rightWrapper.style.display = "flex";
  rightWrapper.style.alignItems = "center";
  rightWrapper.style.flexWrap = "wrap";
  rightWrapper.style.gap = "12px";

  if (headerProgressHtml) {
    const progressDiv = document.createElement("div");
    progressDiv.innerHTML = headerProgressHtml;
    progressDiv.style.display = "flex";
    progressDiv.style.alignItems = "center";
    rightWrapper.appendChild(progressDiv);
  }

  if (!isSingle) {
    const setPrice = document.createElement("span");
    setPrice.className = "price-badge loading";
    setPrice.innerText = "...";
    rightWrapper.appendChild(setPrice);
    addToQueue(title + " Set", setPrice);

    if (state.setsDatabase?.[title] && /\bPrime\b/.test(title)) {
      const gt = GOALS_TEXTS[state.currentLang === "es" ? "es" : "en"];
      const pinned = Boolean(globalThis.hasGoal?.(title));
      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = pinned ? "gl-pin-btn gl-pin-done" : "gl-pin-btn";
      pinBtn.textContent = pinned ? gt.pinnedBtn : gt.pinBtn;
      pinBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const added = globalThis.addGoal?.(title);
        if (added) {
          pinBtn.textContent = gt.pinnedBtn;
          pinBtn.classList.add("gl-pin-done");
          showToast(gt.pinToast.replace("{set}", title));
        } else if (globalThis.hasGoal?.(title)) {
          showToast(gt.alreadyPinnedToast.replace("{set}", title));
        }
      });
      rightWrapper.appendChild(pinBtn);
    }
  }

  header.appendChild(rightWrapper);
  setContainer.appendChild(header);
  if (!isSingle) setContainer.appendChild(setHistoryBlock(title));

  const owned = getRelicCounts();

  itemNames.forEach((itemName) => {
    if (!isSingle && !itemName.includes(title)) return;
    const relicsInfo = state.itemsDatabase[itemName] || [];
    const itemWrapper = document.createElement("div");
    if (relicsInfo.length > 0) itemWrapper.style.paddingBottom = "10px";

    const row = document.createElement("div");
    row.className = "component-row";
    let dispName =
      !isSingle && itemName.startsWith(title)
        ? itemName.replaceAll(title, "").trim()
        : itemName;

    const priceSpan = document.createElement("span");
    priceSpan.className = "price-badge loading";
    priceSpan.innerText = "...";
    addToQueue(itemName, priceSpan);

    const requiredCount = getRequiredCount(title, itemName);
    const partIcon = getItemIcon(itemName);
    const ducatVal = relicsInfo.length > 0 ? relicsInfo[0].ducats : 0;

    row.innerHTML = `
  <div class="component-header">
    <div class="name-row-content">
      ${partIcon ? `<img src="${partIcon}" class="item-icon-mini" loading="lazy" onerror="this.style.display='none'">` : ""}
      <div class="name-column">
        <span class="component-name">${escapeHTML(dispName)}${requiredCount > 1 ? ` <span class="required-count">x${requiredCount}</span>` : ""}</span>
        <div class="live-tracker" data-part="${escapeHTML(itemName)}" data-req="${requiredCount}">
           ${generateDotsHtml(state.primeInventory[itemName] || 0, requiredCount)}
        </div>
      </div>
      <div class="actions-col-wrapper">
        <a href="https://warframe.market/items/${getSlug(itemName)}" target="_blank" class="market-btn-mini" title="Warframe Market">
          ${escapeHTML(TEXTS[state.currentLang]?.inventory?.marketPriceBtn || "MARKET PRICE")}
        </a>
        <button class="mini-action-btn" data-action="modify-prime-part" data-part="${escapeHTML(itemName)}" data-amount="1" aria-label="${escapeHTML((TEXTS[state.currentLang].inventory.btnIncPart).replace("{part}", itemName))}">
          +1
        </button>
      </div>
    </div>
  </div>
  <div style="display:flex; align-items:center; gap:8px; margin-top:4px;">
    ${ducatVal > 0 ? `<span class="ducat-val" style="color:var(--wf-gold-text); font-size:0.85em; font-weight:bold;">${ducatVal} <img src="assets/Ducats.webp" class="ducat-icon"></span>` : ''}
    <div class="price-badge-wrapper" style="min-width:45px; display:flex; justify-content:flex-end;"></div>
  </div>`;

    row.querySelector(".price-badge-wrapper").appendChild(priceSpan);
    itemWrapper.appendChild(row);

    if (relicsInfo.length > 0) {
      const grid = document.createElement("div");
      grid.className = "relic-grid";
      grid.style.padding = "0 10px";

      relicsInfo.sort((a, b) => a.relic.localeCompare(b.relic));
      const abbr = TEXTS[state.currentLang].rarityAbbr;
      const setTabTexts = TEXTS[state.currentLang].setTab || {};

      relicsInfo.forEach((info) => {
        const btn = document.createElement("div");
        let rc = "common",
          rl = abbr.common;

        if (info.chance <= 5) {
          rc = "rare";
          rl = abbr.rare;
        } else if (info.chance <= 22) {
          rc = "uncommon";
          rl = abbr.uncommon;
        }

        const tier = info.tier || info.relic.split(" ")[0];
        const { key: stKey, text: stTxt, title: stTitle } = getRelicStatus(info.relic);

        let tooltipAttr = `data-tooltip-relic="${info.relic}"`;


        btn.className = `relic-chip ${rc}`;

        const qty = owned[info.relic] || 0;
        const ownedHtml = qty > 0
            ? ` <span class="relic-owned" title="${escapeHTML((setTabTexts.relicOwned || "You own {n}").replace("{n}", qty))}">×${qty}</span>`
            : "";

        btn.innerHTML = `
            <div class="relic-chip-header">
                <span class="relic-name">${escapeHTML(info.relic)}${ownedHtml}</span>
                <span class="relic-era-icon ${tier.toLowerCase()}"></span>
            </div>
            <div class="chip-footer">
                <span class="rarity-text ${rc}">${escapeHTML(rl)}</span>
                <span class="status-badge ${["aya", "catulast", "palladino"].includes(stKey) ? `status-${stKey}` : stKey}" ${tooltipAttr}${stTitle ? ` title="${escapeHTML(stTitle)}"` : ""}>${escapeHTML(
          stTxt,
        )}</span>
            </div>`;

        btn.onclick = (e) => {
          e.stopPropagation();
          if (!isSingle) {
            const allParts = Object.keys(state.itemsDatabase).filter(
              (n) => (n === title || n.startsWith(title + " ")) && !n.endsWith(" Set")
            );
            activateSetTracker(title, allParts.length > 0 ? allParts : itemNames);
          }
          state.selectedRelic = info.relic;
          document.getElementById("relicInput").value = info.relic;

          globalThis.setRefinement?.(rc === "rare" || rc === "uncommon" ? "Rad" : "Intact");

          globalThis.navegarA({ tab: "relic", ctx: info.relic });
        };
        grid.appendChild(btn);
      });
      itemWrapper.appendChild(grid);
    }
    setContainer.appendChild(itemWrapper);
  });
  parent.appendChild(setContainer);

  if (!isSingle) {
    requestAnimationFrame(() => updateMacroTracker(title));
  }
}

export function activateSetTracker(setName, itemsInSet) {
  state.currentActiveSet = setName;
  state.activeSetParts = itemsInSet;
  renderSetTracker();
}

export function trackSetFromPart(itemName) {
  const st = TEXTS[state.currentLang]?.setTab || {};
  const setName = getSetName(itemName);

  if (setName === "Otros") {
    showToast((st.dropNoSet || "{part} does not belong to any set").replace("{part}", itemName));
    return false;
  }

  const allParts = Object.keys(state.itemsDatabase).filter(
    (n) => (n === setName || n.startsWith(setName + " ")) && !n.endsWith(" Set"),
  );
  activateSetTracker(setName, allParts);
  showToast((st.trackingToast || "Tracking {set}").replace("{set}", setName));
  return true;
}

function openSetFromRelicReward(partName) {
    const setName = getSetName(partName);
    if (setName === "Otros") return;
    globalThis.navegarA({ tab: "set", ctx: setName });
    const allParts = Object.keys(state.itemsDatabase).filter(
      (n) =>
        (n === setName || n.startsWith(setName + " ")) && !n.endsWith(" Set"),
    );
    if (allParts.length > 0) {
      activateSetTracker(setName, allParts);
      import("../ui_components.js").then((m) => m.showToast(
      (TEXTS[state.currentLang]?.setTab?.trackingToast || "Tracking {set}").replace("{set}", setName)));
    }
}

exposeGlobals({
  handleSetTyping,
  searchSet,
  updateMacroTracker,
  renderSetTracker,
  activateSetTracker,
  trackSetFromPart,
  openSetFromRelicReward,
}, "ui.components/inventory/ui_sets.js");

setTimeout(() => {
  const trackerContainer = document.getElementById("set-tracker");
  if (trackerContainer && !trackerContainer.dataset.dndInit) {
    trackerContainer.dataset.dndInit = "true";
    const setHint = (key) => {
      const el = trackerContainer.querySelector(".tracker-dropzone-text");
      const txt = TEXTS[state.currentLang]?.setTab?.[key];
      if (el && txt) el.textContent = txt;
    };
    trackerContainer.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      trackerContainer.classList.add("drag-hover");
      setHint("dropActive");
    });
    // without checking relatedTarget, hovering any child fires dragleave and flickers
    trackerContainer.addEventListener("dragleave", (e) => {
      if (trackerContainer.contains(e.relatedTarget)) return;
      trackerContainer.classList.remove("drag-hover");
      setHint(isTouchPointer() ? "dropHintTouch" : "dropHint");
    });
    trackerContainer.addEventListener("drop", (e) => {
      e.preventDefault();
      trackerContainer.classList.remove("drag-hover");
      setHint(isTouchPointer() ? "dropHintTouch" : "dropHint");
      const itemName = e.dataTransfer.getData("text/plain");
      if (itemName) trackSetFromPart(itemName);
    });
  }
}, 500);
