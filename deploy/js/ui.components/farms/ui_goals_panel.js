import { state } from "../../state.js";
import { GOALS_TEXTS } from "../../assets/goals_texts.js";
import { getGoals, removeGoal, GOALS_CHANGED_EVENT } from "../../services/farms/goals.service.js";
import { fetchAllFissures } from "../../services/farms/fissures.service.js";
import { buildGoalsPlans } from "../../utils/inventory/goal_plan.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getRequiredCount } from "../../utils/ui_utils.js";
import { onTap } from "../../utils/tap.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { shortPartName, itemIconHtml, goalProgressHtml, wirePrimeSetPicker } from "./ui_goals.js";

const PANEL_ID = "goals-panel-container";
const FISSURE_PANEL_ID = "best-missions-container";
const MOVIL = "(max-width: 768px), (hover: none) and (max-height: 500px)";

let renderToken = 0;
let refreshTimer = null;
let wired = false;
let devuelveFisuras = false;

function texts() {
  return GOALS_TEXTS[state.currentLang] || GOALS_TEXTS.es;
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function updateChrome(t, count) {
  setText("goals-toggle-count", String(count));
  setText("goals-toggle-label", t.tab);
  setText("txt-goals-panel-title", t.panelTitle);
  setText("goals-panel-viewall", t.viewAll);
  const btn = document.getElementById("goals-toggle-btn");
  if (btn) btn.setAttribute("aria-label", t.toggleAria);
  const img = document.getElementById("img-goals-toggle");
  if (img) img.alt = t.tab;
  const badge = document.getElementById("goals-toggle-count");
  if (badge) badge.classList.toggle("gp-zero", count === 0);
  const searchInput = document.getElementById("gp-search-input");
  if (searchInput) {
    searchInput.placeholder = t.panelSearchPlaceholder;
    searchInput.setAttribute("aria-label", t.panelSearchAria);
  }
}

function relicHtml(r, t) {
  const eraCls = escapeHTML(String(r.era || r.relic.split(" ")[0]).toLowerCase());
  const active = Boolean(r.fissure);
  const none = r.status === "none";
  const title = active ? ` title="${escapeHTML(t.eraActive.replace("{era}", r.era || ""))}"` : "";
  return `<button type="button" class="gp-relic${active ? " is-active" : ""}${none ? " is-none" : ""}"`
    + ` data-action="select-relic-from-inv" data-relic="${escapeHTML(`${r.relic} Relic`)}"`
    + ` data-tooltip-relic="${escapeHTML(r.relic)}"${title}>`
    + `<span class="relic-era-icon gp-era-icon ${eraCls}"></span>${escapeHTML(r.relic)}</button>`;
}

function rowHtml(plan, t) {
  const label = escapeHTML(t.removeAria.replace("{set}", plan.setName));
  const meta = plan.complete
    ? `<span class="gp-complete">${escapeHTML(t.complete)}</span>`
    : goalProgressHtml(plan, t);
  const missing = plan.complete
    ? ""
    : `<ul class="gp-missing">${plan.missing.map((m) => {
        const best = m.relics?.[0];
        const count = ` ×${m.needed}`;
        return `<li class="gp-part">`
          + `<span class="gp-part-label">${itemIconHtml(m.part, "gp-part-icon")}<span class="gp-part-name">${escapeHTML(shortPartName(m.part, plan.setName, t))}${count}</span></span>`
          + `${best ? relicHtml(best, t) : ""}</li>`;
      }).join("")}</ul>`;
  return `<li class="gp-row${plan.complete ? " is-complete" : ""}">`
    + `<div class="gp-head">`
    + `<span class="gp-title">${itemIconHtml(plan.setName, "gp-set-icon")}<span class="gp-name">${escapeHTML(plan.setName)}</span></span>`
    + `<button type="button" class="gp-remove" data-gp-remove="${escapeHTML(plan.setName)}" aria-label="${label}" title="${label}">×</button>`
    + `</div>`
    + `<div class="gp-meta">${meta}</div>`
    + `${missing}</li>`;
}

export async function renderGoalsPanel() {
  wire();
  const list = document.getElementById("goals-panel-list");
  const t = texts();
  const goals = getGoals(state.setsDatabase);
  updateChrome(t, goals.length);
  if (!list) return;

  const token = ++renderToken;
  if (goals.length === 0) {
    list.innerHTML = `<p class="vs-empty gp-empty">${escapeHTML(t.panelEmpty)}</p>`;
    return;
  }
  if (!state.setsDatabase || Object.keys(state.setsDatabase).length === 0) return;

  let fissures = [];
  try {
    fissures = await fetchAllFissures();
  } catch (e) {
    console.warn("[goals-panel] fissures:", e);
  }
  if (token !== renderToken) return;

  const plans = buildGoalsPlans(goals, {
    setsDatabase: state.setsDatabase,
    primeInventory: state.primeInventory,
    itemsDatabase: state.itemsDatabase,
    relicCounts: getRelicCounts(),
    relicSources: state.relicSourcesDatabase,
    relicStatusDB: state.relicStatusDB,
    fissures,
    getRequiredCount,
  });
  list.innerHTML = `<ul class="gp-rows">${plans.map((p) => rowHtml(p, t)).join("")}</ul>`;
}

export function scheduleGoalsPanelRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    renderGoalsPanel().catch((e) => console.warn("[goals-panel] refresh:", e));
  }, 300);
}

function setPanelOpen(panel, open) {
  if (!panel) return;
  panel.classList.toggle("open", open);
  panel.classList.toggle("gp-open", open);
}

export function toggleGoalsPanel() {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const opening = !panel.classList.contains("open");
  const fisuras = document.getElementById(FISSURE_PANEL_ID);
  setPanelOpen(panel, opening);
  if (!opening) {
    if (devuelveFisuras) fisuras?.classList.add("open");
    return;
  }
  devuelveFisuras = Boolean(fisuras?.classList.contains("open"));
  fisuras?.classList.remove("open");
  renderGoalsPanel().catch((e) => console.warn("[goals-panel] open:", e));
}

const esMovil = () => globalThis.matchMedia?.(MOVIL).matches ?? false;

function openFullView() {
  setPanelOpen(document.getElementById(PANEL_ID), false);
  globalThis.switchTab?.("bounties");
  globalThis.switchFarmsSubview?.("goals");
}

function wire() {
  if (wired) return;
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  wired = true;
  document.getElementById("goals-panel-viewall")?.addEventListener("click", openFullView);
  onTap(document, (e) => {
    if (!panel.classList.contains("open") || !esMovil()) return;
    if (!e.composedPath().includes(panel)) setPanelOpen(panel, false);
  });
  const list = document.getElementById("goals-panel-list");
  if (list) {
    list.addEventListener("click", (e) => {
      if (e.target?.closest?.(".gp-relic") && esMovil()) setPanelOpen(panel, false);
      const btn = e.target?.closest?.("[data-gp-remove]");
      if (!btn) return;
      e.stopPropagation();
      const setName = btn.dataset.gpRemove;
      if (!setName) return;
      if (removeGoal(setName)) {
        globalThis.showToast?.(texts().removedToast.replace("{set}", setName));
      }
    });
    if (!document.getElementById("gp-search-input")) {
      const search = document.createElement("div");
      search.className = "gp-search";
      search.innerHTML = `<div class="custom-dropdown-container gp-dd-wrap">`
        + `<input type="text" id="gp-search-input" class="wf-input gp-search-input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="gp-search-list" autocomplete="off" spellcheck="false" />`
        + `<div id="gp-search-list" class="custom-dropdown gl-dropdown gp-dropdown hidden" role="listbox"></div>`
        + `</div>`;
      list.parentNode.insertBefore(search, list);
      wirePrimeSetPicker({
        wrap: search.querySelector(".gp-dd-wrap"),
        input: search.querySelector("#gp-search-input"),
        dropdown: search.querySelector("#gp-search-list"),
        optPrefix: "gp-opt",
      });
    }
  }
  const fissurePanel = document.getElementById(FISSURE_PANEL_ID);
  if (fissurePanel) {
    new MutationObserver(() => {
      if (fissurePanel.classList.contains("open")) setPanelOpen(panel, false);
    }).observe(fissurePanel, { attributes: true, attributeFilter: ["class"] });
  }
}

window.addEventListener(GOALS_CHANGED_EVENT, scheduleGoalsPanelRefresh);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    renderGoalsPanel().catch((e) => console.warn("[goals-panel] init:", e));
  });
} else {
  renderGoalsPanel().catch((e) => console.warn("[goals-panel] init:", e));
}

exposeGlobals({
  renderGoalsPanel,
  scheduleGoalsPanelRefresh,
  toggleGoalsPanel,
}, "ui.components/farms/ui_goals_panel.js");
