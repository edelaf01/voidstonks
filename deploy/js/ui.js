import { ORDERS_TEXTS } from "./assets/orders_texts.js";
import { TEXTS } from "./config.js";
import {
  showToast,
  showCustomConfirm,
  closeUpdateModal,
  openUpdateHistory,
} from "./ui.components/ui_components.js";

import {
  manualRelicUpdate,
  updateRelicTotal,
  generateMessage,
  updateProfitLabel,
} from "./ui.components/inventory/ui_relics.js";
import { renderSetTracker } from "./ui.components/inventory/ui_set_tracker.js";
import {
  updateLFGUI,
  renderLFGPresets,
  renderTradePresets,
} from "./ui.components/ui_lfg.js";
import { initFissurePanel, updateRecommendedMissions } from "./ui.components/farms/ui_fissures.js?v=1.1";
import { exposeGlobals } from "./utils/global_registry.js";
import { readTabHash, writeTabHash, onTabHashChange } from "./utils/tab_hash.js";
import { updateGuideLink } from "./ui.components/ui_hints.js";
import { state, saveAppState, TABS } from "./state.js";
import { aplicarCtx, refreshDeeplinkTexts } from "./utils/deeplinks.js";
import { cargaCombatStats } from "./services/rivens/rivens.service.js";
import { carcasaActiva } from "./utils/shell.js";
import { getRelicStatus } from "./utils/ui_utils.js";
import { renderFarmRoutes } from "./ui.components/farms/ui_farm_routes.js";
import { renderInventory, updateInventoryPanelLabels } from "./ui.components/inventory/ui_inventory.js";
import { renderPrimeInventory } from "./ui.components/inventory/ui_prime_inventory.js";
import { setupPriceBadgeCopy } from "./ui.components/ui_price_badge_copy.js";
import { updateScannerLabels } from "./ui.components/ui_scanner_labels.js";
globalThis.TEXTS = TEXTS;

const iconPathCache = new Map();

export function finishLoading() {
  const loadEl = document.getElementById("loading");
  if (loadEl) loadEl.style.display = "none";

  const modeRelic = document.getElementById("mode-relic");
  if (modeRelic && state.activeTab === "relic") modeRelic.classList.remove("hidden");

  if (state.selectedRelic) manualRelicUpdate();
}

let rivensUI = null;

export function cargaRivens() {
  rivensUI ||= import("./ui.components/rivens/ui_rivens.js").then((m) => {
    m.populateRivenSelects();
    updateRivenSelects(TEXTS[state.currentLang]);
    cargaCombatStats().then(() => globalThis.refreshCurrentRivenMetaStats?.()).catch(console.error);
    return m;
  });
  return rivensUI;
}

function cargaUnaVez(pide) {
  let modulo = null;
  const carga = () => (modulo ||= pide().then((m) => (carga.valor = m)).catch((error) => { modulo = null; throw error; }));
  return carga;
}
const usa = (carga, fn) => {
  if (!carga.valor) return carga().then(fn).catch(console.error);
  try { return Promise.resolve(fn(carga.valor)).catch(console.error); } catch (e) { console.error(e); return Promise.resolve(); }
};

const cargaVosfor = cargaUnaVez(() => import("./ui.components/ui_vosfor.js?v=3.0"));
export const cargaOrdenes = cargaUnaVez(() => import("./ui.components/market/ui_orders.js?v=1.5"));
export const abreVosfor = () => usa(cargaVosfor, (m) => m.initVosforTab());
export const cargaGranjas = cargaUnaVez(() => import("./ui.components/farms/ui_farms.js"));
let setsUI = null;
let hudUI = null;
export const cargaSets = cargaUnaVez(() => import("./ui.components/inventory/ui_sets.js?v=2.0").then((m) => { setsUI = m; m.initSetSearchHelp(); return m; }));
export const cargaHud = cargaUnaVez(() => import("./ui.components/ui_scanner_hud.js").then((m) => { hudUI = m; repintaHud(); return m; }));
const trasCargar = (carga, nombre) => (...args) => carga().then(() => globalThis[nombre](...args), (error) => { console.error(error); showToast((TEXTS[state.currentLang] || TEXTS.es).errFetch); });
const abreHistorial = trasCargar(() => import("./ui.components/ui_scanner_modal.js"), "toggleScanHistoryDropdown");

function repintaHud() {
  if (!hudUI) return;
  hudUI.renderOcrEngine();
  const { ScannerHUD } = hudUI;
  if (ScannerHUD && (ScannerHUD._ultimoTipo || state.squadRun)) ScannerHUD.updateContext(ScannerHUD._ultimoTipo || "IDLE");
}

const renderFarmsTab = () => usa(cargaGranjas, (m) => m.renderFarmsTab());
const stopFarmsTimers = () => usa(cargaGranjas, (m) => m.stopFarmsTimers());

function initTabContent(mode) {
  if (mode === "tools") import("./ui.components/ui_tools.js").then((m) => m.renderToolsTab()).catch(console.error);
  if (mode === "riven") {
    cargaRivens().then((m) => m.initRivenMarketIndex()).catch(console.error);
  } else if (mode === "relic") {
    renderFarmRoutes().catch((e) => console.warn("[rutas] al abrir Reliquia:", e));
  } else if (mode === "set") {
    if (typeof globalThis.searchSet === "function") {
      globalThis.searchSet({ alEntrar: true });
    }
  } else if (mode === "vosfor") {
    abreVosfor();
  } else if (mode === "ducat") {
    if (typeof globalThis.renderDucanatorTab === "function") globalThis.renderDucanatorTab();
  } else if (mode === "orders") {
    usa(cargaOrdenes, (m) => m.initOrdersTab());
  } else if (mode === "bounties") {
    renderFarmsTab();
  } else if (mode === "inventory") {
    renderInventory();
    renderPrimeInventory();
  }
}

export function refreshActiveTab() {
  initTabContent(state.activeTab);
}

let navegandoPorHistorial = false;

export function tabFromUrl() {
  return readTabHash(TABS);
}

export function initTabRouting() {
  onTabHashChange(TABS, (mode, ctx) => {
    if (mode === state.activeTab && !ctx) return;
    navegandoPorHistorial = true;
    try {
      if (mode !== state.activeTab) switchTab(mode);
      aplicarCtx(mode, ctx);
    } finally {
      navegandoPorHistorial = false;
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const tab = e.target.closest?.('[role="tab"]');
    const lista = tab?.closest('[role="tablist"]');
    if (!lista) return;
    const tabs = Array.from(lista.querySelectorAll('[role="tab"]')).filter((t) => t.offsetParent !== null && !t.hidden);
    const i = tabs.indexOf(tab);
    if (i < 0) return;
    e.preventDefault();
    const n = tabs.length;
    const destino = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    tabs[destino].focus();
  });
}

export function switchTab(mode) {
  if (state.activeTab === "riven" && mode !== "riven") rivensUI?.then((m) => { m.stopRivenShowcase(); m.stopCuriosidades(); });
  if (state.activeTab === "bounties" && mode !== "bounties") stopFarmsTimers();
  const changed = state.activeTab !== mode;
  state.activeTab = mode;
  saveAppState();
  if (!navegandoPorHistorial) writeTabHash(mode);
  document.dispatchEvent(new CustomEvent("vs:tab", { detail: { mode, changed, fromHistory: navegandoPorHistorial } }));
  updateGuideLink(mode, state.currentLang);
  document
    .querySelectorAll(".tab-btn")
    .forEach((b) => {
      b.classList.remove("active");
      if (b.getAttribute("role") === "tab") b.setAttribute("aria-selected", "false");
    });
  const btn = document.getElementById("btn-" + mode);
  if (btn) {
    btn.classList.add("active");
    btn.setAttribute("aria-selected", "true");
  }

  const mainCard = document.getElementById("main-card");
  if (mainCard) {
    mainCard.className = "card";
    mainCard.classList.add(`theme-${mode}`);
  }

  document.body.className = document.body.className
    .replace(/\btheme-\S+/g, "")
    .trim();
  document.body.classList.add(`theme-${mode}`);

  if (mode === "bounties" && mainCard) mainCard.classList.add("theme-bounties");
  TABS.forEach((m) => {
    document.getElementById("mode-" + m)?.classList.add("hidden");
  });
  document.getElementById("mode-" + mode)?.classList.remove("hidden");

  initTabContent(mode);

  const footer = document.getElementById("footer-relic");
  const msgText = document.getElementById("finalMessage");

  if (footer) {
    document.getElementById("relic-missing")?.classList.toggle("hidden", mode !== "relic");
    footer.style.display = mode === "lfg" || mode === "relic" ? "block" : "none";
    footer.classList.toggle("footer-lfg", mode === "lfg");
    footer.classList.toggle("footer-relic-mode", mode === "relic");
    if (msgText) msgText.style.color = "";
  }
  syncInvToggle(mode);
  updateTabSubtitle(mode);
  if (mode === "bounties") {
    document.querySelector(".card")?.classList.add("theme-bounties");
  } else {
    const card = document.querySelector(".card");
    if (card) card.classList.remove("theme-bounties");
  }
  const resultsPanel = document.getElementById("scanned-results-panel");
  if (resultsPanel) {
    resultsPanel.classList.add("hidden");
  }
  if (mode === "lfg") updateLFGUI();
  else generateMessage();
}
export function changeLanguage(langCode) {
  if (langCode) state.currentLang = langCode;

  saveAppState();
}

const setText = (id, text) => {
  const el = document.getElementById(id);
  if (el && text) el.innerText = text;
};

const setTooltip = (id, text) => {
  const el = document.getElementById(id);
  if (el && text) el.dataset.tooltip = text;
};

const setTab = (id, text, tip) => {
  const el = document.getElementById(id);
  if (el) {
    const span = el.querySelector("span:not(.tab-wip-badge)");
    if (span) {
      span.textContent = text;
    } else {
      const img = el.querySelector("img");
      el.innerHTML = "";
      if (img) el.appendChild(img);
      el.appendChild(document.createTextNode(" " + text));
    }
    if (tip) el.dataset.tooltip = tip;
  }
};

const setPlaceholder = (id, text) => {
  const el = document.getElementById(id);
  if (!el || !text) return;
  el.placeholder = text;
  if (!el.labels?.length) el.setAttribute("aria-label", text);
};

function syncInvToggle(mode) {
  const invBtn = document.getElementById("inv-toggle-btn");
  if (!invBtn) return;
  const applies = carcasaActiva() || ["relic", "set", "bounties", "ducat"].includes(mode);
  invBtn.classList.remove("hidden");
  invBtn.style.display = "flex";
  invBtn.classList.toggle("is-not-here", !applies);
  invBtn.setAttribute("aria-disabled", String(!applies));
  const t = TEXTS[state.currentLang] || TEXTS.es;
  if (!applies) {
    invBtn.title = t.invNotHere;
    invBtn.dataset.tooltip = t.invNotHere;
  } else {
    delete invBtn.dataset.tooltip;
    const inv = t.inventory || {};
    const title = state.currentInvView === "parts" ? inv.togglePartsTitle : inv.toggleRelicsTitle;
    if (title) invBtn.title = title;
  }
}

function updateTabSubtitle(mode) {
  const el = document.getElementById("tab-subtitle");
  if (!el) return;
  const t = TEXTS[state.currentLang] || TEXTS.es;
  el.textContent = t.tabSubtitles?.[mode || state.activeTab] || "";
}

function updateNavTabs(t) {
  setTab("btn-relic", t.menuRelic || "Reliquia", t.tooltips.tabRelic);
  setTab("btn-set", t.menuSet || "Set", t.tooltips.tabSet);
  setTab("btn-riven", t.menuRiven || "Riven", t.tooltips.tabRiven);
  setTab("btn-lfg", t.menuLfg || "LFG", t.tooltips.tabLfg);
  setTab("btn-bounties", t.menuBounties || "Farms", t.tooltips.tabBounties);
  setTab("btn-vosfor", t.vosfor?.tabName || "Vosfor", t.vosfor?.tabTip);
  setTab("btn-ducat", t.ducanator?.tabTitle || "Ducanator", t.ducanator?.desc);
  setTab("btn-tools", t.tools.tabName, t.tools.tabTip);
  setText("tab-orders-text", t.menuOrders || "Órdenes");
  const ordersWip = ORDERS_TEXTS[state.currentLang === "es" ? "es" : "en"];
  const ordersBtn = document.getElementById("btn-orders");
  if (ordersBtn?.classList.contains("is-wip")) {
    ordersBtn.dataset.tooltip = ordersWip.wipTooltip;
    const wipBadge = ordersBtn.querySelector(".tab-wip-badge");
    if (wipBadge) {
      const nodoTexto = [...wipBadge.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
      if (nodoTexto) nodoTexto.textContent = ordersWip.wipBadge;
      else wipBadge.append(ordersWip.wipBadge);
    }
  }
  setText("tab-more-text", t.menuMore || "Más");
  document
    .getElementById("tab-fan")
    ?.setAttribute("aria-label", state.currentLang === "en" ? "More tabs" : "Más pestañas");
  updateTabSubtitle(state.activeTab);
  updateDucatFilterLabels(t);
}

function updateDucatFilterLabels(t) {
  const d = t.ducanator || {};
  setText("ducat-desc", d.desc);
  setPlaceholder("ducat-search", d.searchPlaceholder);
  document.getElementById("ducat-search-clear")?.setAttribute("aria-label", d.clearSearch || "Clear search");
  setText("ducat-owned-label", d.ownedOnly);
  setTooltip("ducat-owned-chip", d.ownedOnlyTitle);
  setText("ducat-sets-label", d.keepSets);
  setTooltip("ducat-sets-chip", d.keepSetsTitle);
}

function updateStaticTexts(t) {
  document.documentElement.lang = state.currentLang;
  document.body.dataset.lang = state.currentLang;

  setText("txt-header-title", t.headerTitle);
  setText("txt-header-sub", t.headerSub);
  setText("txt-footer-data", t.footerData);
  setText("btn-footer-updates", t.btnShowUpdates);
  setText("txt-privacy-link", t.privacyLink);
  setText("txt-guide-link", t.guideLink);
  setText("txt-about-link", t.aboutLink);
  setText("txt-releases-link", t.releasesLink);
  setText("txt-contact-page-link", t.contactPageLink);
  setText("txt-terms-link", t.termsLink);
  setText("lbl-update-title", t.updateModalTitle);
  setText("btn-update-gotit", t.updateModalGotIt);
  setText("orokin-confirm-title", t.confirmTitle);
  setText("loadingText", t.loading);
  setText("loadingSub", t.loadingSub);

  setText("lbl-relic-name", t.lblRelic);
  setText("lbl-missing", t.lblMiss);
  setText("lbl-squad", t.lblSquad);
  updateProfitLabel();
  setTooltip("lbl-squad", t.lblSquadHelp);
  setTooltip("lbl-missing", t.lblMissHelp);
  setText("lbl-search-item", t.lblItem);
  setsUI?.initSetSearchHelp();
  setText("lbl-riven-weapon", t.lblRivenW);
  const btnDir = document.getElementById("btn-index-sort-dir");
  if (btnDir) {
    const pintaDir = () => {
      const ri = TEXTS[state.currentLang]?.rivenIndex || {};
      const txt = btnDir.getAttribute("data-dir") === "asc" ? ri.sortAsc : ri.sortDesc;
      if (!txt) return;
      btnDir.title = txt;
      btnDir.setAttribute("aria-label", txt);
    };
    if (!btnDir.dataset.dirLabelWired) {
      btnDir.dataset.dirLabelWired = "1";
      btnDir.addEventListener("click", () => setTimeout(pintaDir, 0));
    }
    pintaDir();
  }

  setText("btn-riven-search", t.rivenSearch);
  setText("btn-riven-grade", t.rivenGradeBtn);
  setText("grading-modal-title", t.rivenGradeTitle);
  setText("riven-disclaimer", t.rivenDisclaimer);
  setText("riven-disclaimer-toggle", t.rivenDisclaimerToggle);
  setText("btn-add-pos", t.rivenAddPos);
  setText("btn-add-neg", t.rivenAddNeg);
  setText("lbl-grading-variants", t.rivenGradeVariants);
  setText("lbl-grading-weapon", t.lblGradingWeapon);
  setText("riven-web-orders-label", t.rivenWebOrders);

  setText("txt-mod-preview", t.lblModPreview);
  setText("gr-tab-similar", t.grTabSimilar);
  setText("gr-tab-guide", t.grTabGuide);
  setText("gr-tab-compare", t.grTabCompare);
  setText("gr-similar-empty", globalThis.activeGradingRolls ? t.grSimilarEmptyCompare : t.grSimilarEmpty);
  setText("gr-compare-empty", t.grCompareEmpty);
  setText("txt-variants-header", t.rivenIndex?.variantsLabel || "VARIANTS");
  setText("btn-history-all", t.rivenChartAll);

  setText("lbl-lfg-activity", t.lblLfgActivity);
  setText("lbl-lfg-players", t.lblLfgPlayers);
  setText("btn-copy", t.btnCopy);
  setText("lbl-lfg-extra", t.lblLfgExtra);
  setText("lbl-riven-rank", t.lblRivenRank);

  setText("txt-inv-title", t.inventory?.title);
  updateInventoryPanelLabels();
  setText("tracker-title", t.trackerTitle);
  setText("txt-fissure-title", t.lblFissures);
  setText("lbl-fast-farms-title", t.lblFastFarms || "Misiones Rápidas");

  const disclaimer = document.getElementById("txt-disclaimer");
  if (disclaimer) disclaimer.innerHTML = t.disclaimer;

  const guideText = document.getElementById("relic-add-guide");
  if (guideText) guideText.innerText = t.addGuide;

  const guideIcon = document.getElementById("relic-guide-icon");
  if (guideIcon) guideIcon.dataset.tooltip = t.addGuide;
}

function updateInputsAndContent(t) {
  setPlaceholder("relicInput", t.phRelic);
  setPlaceholder("setItemInput", t.phItem);
  setPlaceholder("rivenWeaponInput", t.phRivenW);
  setPlaceholder("lfgExtra", t.phLfgExtra);
  setPlaceholder("inv-search-input", t.inventory?.searchPlaceholder);
  setPlaceholder("prime-inv-search", t.inventory?.primeSearchPlaceholder);

  const elContents = document.getElementById("lbl-content");
  if (elContents) {
    elContents.innerText = t.lblContent;
    elContents.dataset.tooltip = t.tooltipContent;
    Object.assign(elContents.style, {
      cursor: "help", color: "#888", textTransform: "uppercase",
      letterSpacing: "1px", fontWeight: "800", fontSize: "0.75em",
      display: "inline-block", width: "max-content", marginBottom: "8px",
      borderBottom: "none", filter: "none"
    });
  }

  const refLabel = document.getElementById("lbl-refinement");
  if (refLabel) {
    refLabel.innerHTML = `${t.lblRef} <span data-tooltip="${t.tooltips.refinement}" style="cursor:help"> (?)</span>`;
  }

  const imgInv = document.getElementById("img-inv-toggle");
  if (imgInv) imgInv.alt = t.lblInventory;

  const imgFissure = document.getElementById("img-fissure-toggle");
  if (imgFissure) imgFissure.alt = t.lblFissures;
  setText("inv-toggle-label", t.lblInventory);
  setText("fissure-toggle-label", t.lblFissuresShort);
  globalThis.renderGoalsPanel?.();
}

function updateSelectDropdowns(t) {
  const updateOptions = (id, dict) => {
    const select = document.getElementById(id);
    if (!select || !dict) return;
    Array.from(select.options).forEach((opt) => {
      const key = opt.value.toLowerCase();
      if (dict[key]) opt.innerText = dict[key];
    });
  };

  updateOptions("refinement", t.refs);
  updateOptions("squadSize", t.squads);
  updateOptions("prime-inv-sort", t.inventory?.primeSort);
  updateOptions("g-rank", t.rivenRankOpts);

  document.querySelectorAll("#lfgDropdown .dropdown-item[data-lfg]").forEach((item) => {
    const label = t.lfgOpts?.[item.dataset.lfg];
    if (label) item.innerText = label;
  });

  const currentLfgVal = document.getElementById("lfgActivity")?.value;
  if (currentLfgVal && t.lfgOpts?.[currentLfgVal]) {
    setText("lfgSelectedText", t.lfgOpts[currentLfgVal]);
  }
}

function updateRivenSelects(t) {
  const phStat = t.lblRivenPos || "+ STAT";
  const phNeg = t.lblRivenNeg || "- NEGATIVA";

  document.querySelectorAll(".riven-stat-select").forEach((sel) => {
    const isNeg = sel.classList.contains("negative");
    const firstOpt = sel.options[0];
    if (firstOpt?.value === "") {
      if (isNeg) {
        firstOpt.innerText = phNeg;
      } else {
        const num = sel.id.match(/\d/)?.[0] || "";
        firstOpt.innerText = `${phStat} ${num}`.trim();
      }
    }
  });
}

function triggerSideEffects(t) {
  const modeLfg = document.getElementById("mode-lfg");
  if (modeLfg && !modeLfg.classList.contains("hidden")) updateLFGUI();

  renderSetTracker();
  if (state.activeTab === "bounties") renderFarmsTab();
  if (state.activeTab === "relic") renderFarmRoutes().catch(console.error);
  if (state.activeTab === "set" && Object.keys(state.itemsDatabase || {}).length) {
    globalThis.searchSet?.();
  }

  const relicInput = document.getElementById("relicInput");
  const tier = relicInput ? relicInput.value.split(" ")[0] : "";
  if (tier && state.selectedRelic) updateRecommendedMissions(tier);
  if (state.selectedRelic) manualRelicUpdate();

  generateMessage();

  if (typeof renderInventory === "function") renderInventory();
  if (typeof renderPrimeInventory === "function") renderPrimeInventory();

  repintaHud();

  const modal = document.getElementById("scan-success-modal");
  if (modal && !modal.classList.contains("hidden")) {
    import("./ui.components/ui_scanner_modal.js").then(({ ScannerModal }) => ScannerModal.localizeLabels(modal)).catch(console.error);
  }

  if (typeof initFissurePanel === "function") initFissurePanel().catch(console.error);
}

export function updateUILabels() {
  updateLangButtonVisuals(state.currentLang);

  const t = TEXTS[state.currentLang];
  if (!t) return;

  updateNavTabs(t);
  refreshDeeplinkTexts();
  syncInvToggle(state.activeTab);
  updateGuideLink(state.activeTab, state.currentLang);
  updateStaticTexts(t);
  updateInputsAndContent(t);
  updateSelectDropdowns(t);
  updateRivenSelects(t);
  updateScannerLabels(t);
  document.getElementById("btn-header-more")?.setAttribute("aria-label", t.headerMore);
  rivensUI?.then((m) => {
    m.populateRivenSelects(state.weaponMap?.[document.getElementById("rivenWeaponInput")?.value.trim()]?.t);
    updateRivenSelects(t);
    m.updateIndexTranslations();
    if (state.rivenIndexData) m.filterRivenIndex();
    globalThis.refreshCurrentRivenMetaStats?.();
  }).catch(console.error);
  renderLFGPresets();
  renderTradePresets();
  if (state.activeTab === "vosfor") usa(cargaVosfor, (m) => m.renderVosforTab());
  if (state.activeTab === "ducat" && typeof globalThis.renderDucanatorTab === "function") {
    globalThis.renderDucanatorTab();
  }
  triggerSideEffects(t);
}

state.subscribe("currentLang", updateUILabels);
updateUILabels();

function resetLoadingStyle(element) {
  if (!element) return;
  element.style.opacity = "1";
  element.style.pointerEvents = "auto";
}

export function toggleLangDropdown() {
  const list = document.getElementById("langOptionsList");
  if (!list) return;
  const abierto = !list.classList.toggle("hidden");
  document.getElementById("langTrigger")?.setAttribute("aria-expanded", String(abierto));
}

export function setLanguageManual(langCode) {
  changeLanguage(langCode);
  updateLangButtonVisuals(langCode);
  document.getElementById("langOptionsList").classList.add("hidden");
  document.getElementById("langTrigger")?.setAttribute("aria-expanded", "false");
}

function updateLangButtonVisuals(lang) {
  const img = document.getElementById("currentFlag");
  const txt = document.getElementById("currentLangText");

  if (lang === "es") {
    img.src = "https://flagcdn.com/24x18/es.png";
    txt.innerText = "ES";
  } else {
    img.src = "https://flagcdn.com/24x18/gb.png";
    txt.innerText = "EN";
  }
}

function abreMasOpciones(abre) {
  document.getElementById("header-extra")?.classList.toggle("extra-open", abre);
  document.getElementById("btn-header-more")?.setAttribute("aria-expanded", String(abre));
}

export function bindInputsToState() {
  const listen = (id, prop) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.value !== "") state[prop] = el.value;
    el.addEventListener("change", (e) => {
      state[prop] = e.target.value;
      saveAppState();
    });
    el.addEventListener("input", (e) => {
      state[prop] = e.target.value;
    });
  };

  listen("refinement", "refinement");
  listen("usernameInput", "username");
  listen("mrInput", "mr");
  listen("lfgActivity", "lfgActivity");
}

export function setupGlobalClickListeners() {
  bindInputsToState();

  setupPriceBadgeCopy();

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !document.getElementById("header-extra")?.classList.contains("extra-open")) return;
    abreMasOpciones(false);
    document.getElementById("btn-header-more")?.focus();
  });

  document.addEventListener("click", (e) => {
    const target = e.target;

    const extra = document.getElementById("header-extra");
    if (document.getElementById("btn-header-more")?.contains(target)) {
      abreMasOpciones(!extra?.classList.contains("extra-open"));
    } else if (extra && (!extra.contains(target) || target.closest("#btn-tutorial-trigger,.lang-option-item"))) {
      abreMasOpciones(false);
    }

    const langWrapper = document.getElementById("langSelectorWrapper");
    const langList = document.getElementById("langOptionsList");
    if (
      langWrapper &&
      !langWrapper.contains(target) &&
      langList &&
      !langList.classList.contains("hidden")
    ) {
      langList.classList.add("hidden");
    }

    const lfgList = document.getElementById("lfgDropdown");
    const lfgTrigger =
      target.closest("[onclick*='toggleLfgDropdown']") ||
      target.closest(".custom-select-wrapper");
    if (lfgList && !lfgList.classList.contains("hidden")) {
      if (!lfgList.contains(target) && !lfgTrigger) {
        lfgList.classList.add("hidden");
      }
    }

    if (globalThis.innerWidth <= 768) {
      const closeSidePanel = (panelId, btnId) => {
        const panel = document.getElementById(panelId);
        const btn = document.getElementById(btnId);
        if (panel?.classList.contains("open")) {
          if (!panel.contains(target) && !btn?.contains(target)) {
            panel.classList.remove("open", "gp-open");
          }
        }
      };
      closeSidePanel("best-missions-container", "mission-toggle-btn");
      closeSidePanel("cloud-sync-container", "sync-toggle-btn");
      closeSidePanel("inventory-container", "inv-toggle-btn");
      closeSidePanel("goals-panel-container", "goals-toggle-btn");
    }

    const actionTarget = target.closest("[data-action]");
    if (actionTarget) {
      const action = actionTarget.dataset.action;
      const data = actionTarget.dataset;
      console.log(`[UI ACTION]: ${action}`, data);

      switch (action) {
        case "find-relics-for-item":
          if (typeof globalThis.findRelicsForItem === "function") {
            globalThis.findRelicsForItem(data.item);
          }
          break;
        case "load-lfg-preset":
          if (typeof globalThis.loadLFGPreset === "function") {
            globalThis.loadLFGPreset(parseInt(data.index));
          }
          break;
        case "delete-lfg-preset":
          if (typeof globalThis.deleteLFGPreset === "function") {
            globalThis.deleteLFGPreset(parseInt(data.index));
          }
          break;
        case "save-lfg-preset":
          if (typeof globalThis.saveLFGPreset === "function") {
            globalThis.saveLFGPreset();
          }
          break;
        case "load-trade-preset":
          if (typeof globalThis.loadTradePreset === "function") {
            globalThis.loadTradePreset(parseInt(data.index));
          }
          break;
        case "delete-trade-preset":
          if (typeof globalThis.deleteTradePreset === "function") {
            globalThis.deleteTradePreset(parseInt(data.index));
          }
          break;
        case "save-trade-preset":
          if (typeof globalThis.saveTradePreset === "function") {
            globalThis.saveTradePreset();
          }
          break;
      }
    }
  });
}

export function updatePriceUI(element, price) {
  if (!element) return;
  element.classList.remove("loading");
  element.dataset.price = String(Number(price) || 0);
  if (element.classList.contains("price-badge") && element.dataset.item && (!element.title || element.dataset.copyTip)) {
    element.title = (TEXTS[state.currentLang] || TEXTS.es).priceBadgeCopyTitle || "";
    element.dataset.copyTip = "1";
  }
  element.innerHTML = `${price}<span class="plat-icon-inline"></span>`;
  if (document.getElementById("relic-profit-display")) updateRelicTotal();
}

function selectRelicFromPreview(relicName) {
  switchTab("relic");
  const input = document.getElementById("relicInput");
  if (input) {
    input.value = relicName;
    state.selectedRelic = relicName;
    manualRelicUpdate();
  }
  const clean = relicName.replace(/\s+Relic$/i, "");
  const hasStatus = Boolean(state.relicStatusDB?.[relicName] || state.relicStatusDB?.[clean]);
  const t = TEXTS[state.currentLang] || TEXTS.es;
  let msg = (t.navigatedToRelic || "Navigated to {name}").replace("{name}", relicName);
  if (hasStatus) msg += ` (${getRelicStatus(relicName).text})`;
  showToast(msg);
};

function findRelicsForItem(itemName) {
  const setInput = document.getElementById("setItemInput");
  if (setInput) {
    let searchTerm = itemName;
    if (itemName.includes("Prime"))
      searchTerm = itemName.split("Prime")[0].trim() + " Prime";
    else if (itemName.includes("Vandal"))
      searchTerm = itemName.split("Vandal")[0].trim() + " Vandal";
    else if (itemName.includes("Wraith"))
      searchTerm = itemName.split("Wraith")[0].trim() + " Wraith";
    else searchTerm = itemName.replaceAll("Blueprint", "").trim();

    setInput.value = searchTerm;
    switchTab("set");
    setInput.focus();
    // input, not keyup: the field listens to oninput
    setInput.dispatchEvent(new Event("input"));
  }
};

let invSearchTimer = null;
exposeGlobals({
  finishLoading,
  closeUpdateModal,
  showCustomConfirm,
  updatePriceUI,
  manualRelicUpdate,
  openUpdateHistory,
  switchFarmsSubview: (vista) => cargaGranjas().then((m) => m.switchFarmsSubview(vista)).catch(console.error),

  handleInvSearch: (val) => {
    state.invSearchVal = val.toLowerCase().trim();
    clearTimeout(invSearchTimer);
    invSearchTimer = setTimeout(() => { invSearchTimer = null; renderInventory(); }, 120);
  },
  selectRelicFromPreview,
  findRelicsForItem,
  toggleScanHistoryDropdown: (event) => { event?.stopPropagation(); return abreHistorial(); },
}, "ui.js");
exposeGlobals({
  handleSetTyping: trasCargar(cargaSets, "handleSetTyping"),
  searchSet: trasCargar(cargaSets, "searchSet"),
  trackSetFromPart: trasCargar(cargaSets, "trackSetFromPart"),
  openSetFromRelicReward: trasCargar(cargaSets, "openSetFromRelicReward"),
  renderSetTracker,
}, "ui.components/inventory/ui_sets.js");
exposeGlobals({
  setOcrEngine: trasCargar(cargaHud, "setOcrEngine"),
}, "ui.components/ui_scanner_hud.js");

export { checkUpdates, initGlobalTooltipSystem, initDisclaimerSystem, closeUpdateModal } from "./ui.components/ui_components.js";