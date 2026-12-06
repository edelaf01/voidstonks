import { state } from "../../state.js";
import { GOALS_TEXTS } from "../../assets/goals_texts.js";
import { getGoals, addGoal, removeGoal, GOALS_CHANGED_EVENT } from "../../services/farms/goals.service.js";
import { fetchAllFissures } from "../../services/farms/fissures.service.js";
import { buildGoalsPlans } from "../../utils/inventory/goal_plan.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getRequiredCount } from "../../utils/ui_utils.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { shortPartName, primeSetsList, resolvePrimeSet } from "./ui_goals.js";

const PANEL_ID = "goals-panel-container";
const FISSURE_PANEL_ID = "best-missions-container";

let renderToken = 0;
let refreshTimer = null;
let wired = false;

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
  if (badge) badge.classList.toggle("is-zero", count === 0);
  const searchInput = document.getElementById("gp-search-input");
  if (searchInput) {
    searchInput.placeholder = t.panelSearchPlaceholder;
    searchInput.setAttribute("aria-label", t.panelSearchAria);
  }
}

function relicHtml(r, t) {
  const eraCls = escapeHTML(String(r.era || r.relic.split(" ")[0]).toLowerCase());
  const active = Boolean(r.fissure);
  const title = active ? ` title="${escapeHTML(t.eraActive.replace("{era}", r.era || ""))}"` : "";
  return `<button type="button" class="gp-relic${active ? " is-active" : ""}"`
    + ` data-action="select-relic-from-inv" data-relic="${escapeHTML(`${r.relic} Relic`)}"`
    + ` data-tooltip-relic="${escapeHTML(r.relic)}"${title}>`
    + `<span class="relic-era-icon ${eraCls}"></span>${escapeHTML(r.relic)}</button>`;
}

function rowHtml(plan, t) {
  const frac = `${plan.ownedParts}/${plan.totalParts}`;
  const nextProgress = plan.ownedSets > 0
    ? `${plan.ownedSets === 1 ? t.ownedSetsOne : t.ownedSetsMany.replace("{n}", String(plan.ownedSets))} · ${frac}`
    : frac;
  const progress = plan.complete ? t.complete : nextProgress;
  const label = escapeHTML(t.removeAria.replace("{set}", plan.setName));
  const missing = plan.complete
    ? ""
    : `<ul class="gp-missing">${plan.missing.map((m) => {
        const best = m.relics?.[0];
        const count = m.needed > 1 ? ` x${m.needed}` : "";
        return `<li class="gp-part"><span class="gp-part-name">${escapeHTML(shortPartName(m.part, plan.setName, t))}${count}</span>`
          + `${best ? relicHtml(best, t) : ""}</li>`;
      }).join("")}</ul>`;
  return `<li class="gp-row${plan.complete ? " is-complete" : ""}">`
    + `<div class="gp-head"><span class="gp-name">${escapeHTML(plan.setName)}</span>`
    + `<span class="gp-progress">${escapeHTML(progress)}</span>`
    + `<button type="button" class="gp-remove" data-gp-remove="${escapeHTML(plan.setName)}" aria-label="${label}" title="${label}">×</button></div>`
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
    list.innerHTML = `<p class="gp-empty">${escapeHTML(t.panelEmpty)}</p>`;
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

export function toggleGoalsPanel() {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  const opening = !panel.classList.contains("open");
  panel.classList.toggle("open", opening);
  if (!opening) return;
  document.getElementById(FISSURE_PANEL_ID)?.classList.remove("open");
  renderGoalsPanel().catch((e) => console.warn("[goals-panel] open:", e));
}

function openFullView() {
  document.getElementById(PANEL_ID)?.classList.remove("open");
  globalThis.switchTab?.("bounties");
  globalThis.switchFarmsSubview?.("goals");
}

function wireSearch(input, listEl) {
  let activeIndex = -1;
  let filteredCandidates = [];
  let shown = [];

  const hideList = () => {
    listEl.hidden = true;
    listEl.innerHTML = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    activeIndex = -1;
    filteredCandidates = [];
    shown = [];
  };

  const setActive = (index) => {
    activeIndex = index;
    const opts = listEl.querySelectorAll(".gp-search-opt");
    opts.forEach((opt, i) => {
      const active = i === activeIndex;
      opt.classList.toggle("is-active", active);
      opt.setAttribute("aria-selected", active ? "true" : "false");
    });
    const current = opts[activeIndex];
    if (current) {
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  };

  const choose = (name) => {
    if (addGoal(name)) {
      globalThis.showToast?.(texts().pinToast.replace("{set}", name));
    }
    input.value = "";
    hideList();
    input.focus();
  };

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      hideList();
      return;
    }
    const pinned = new Set(getGoals(state.setsDatabase).map((g) => g.set));
    const starts = [];
    const contains = [];
    for (const name of primeSetsList()) {
      if (pinned.has(name)) continue;
      const lower = name.toLowerCase();
      if (lower.startsWith(q)) starts.push(name);
      else if (lower.includes(q)) contains.push(name);
    }
    filteredCandidates = starts.concat(contains);
    shown = filteredCandidates.slice(0, 6);
    activeIndex = -1;
    input.removeAttribute("aria-activedescendant");
    if (shown.length > 0) {
      listEl.innerHTML = shown
        .map((name, i) => `<li role="option" id="gp-opt-${i}" class="gp-search-opt" data-set="${escapeHTML(name)}" aria-selected="false">${escapeHTML(name)}</li>`)
        .join("");
    } else {
      listEl.innerHTML = `<li class="gp-search-empty" role="option" aria-disabled="true">${escapeHTML(texts().panelNoMatches)}</li>`;
    }
    listEl.hidden = false;
    input.setAttribute("aria-expanded", "true");
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (listEl.hidden || shown.length === 0) return;
      e.preventDefault();
      const next = e.key === "ArrowDown"
        ? (activeIndex + 1) % shown.length
        : (activeIndex <= 0 ? shown.length - 1 : activeIndex - 1);
      setActive(next);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      let chosen = activeIndex >= 0 ? shown[activeIndex] : "";
      if (!chosen) chosen = resolvePrimeSet(input.value, filteredCandidates);
      if (!chosen && shown.length === 1) chosen = shown[0];
      if (chosen) choose(chosen);
      return;
    }
    if (e.key === "Escape") {
      if (!listEl.hidden) {
        e.preventDefault();
        e.stopPropagation();
        hideList();
      } else {
        input.blur();
      }
    }
  });

  listEl.addEventListener("mousedown", (e) => {
    const opt = e.target?.closest?.(".gp-search-opt");
    if (!opt) return;
    e.preventDefault();
    if (opt.dataset.set) choose(opt.dataset.set);
  });

  input.addEventListener("blur", () => {
    setTimeout(hideList, 0);
  });
}

function wire() {
  if (wired) return;
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;
  wired = true;
  document.getElementById("goals-panel-viewall")?.addEventListener("click", openFullView);
  const list = document.getElementById("goals-panel-list");
  if (list) {
    list.addEventListener("click", (e) => {
      const btn = e.target?.closest?.("[data-gp-remove]");
      if (!btn) return;
      e.stopPropagation();
      if (btn.dataset.gpRemove) removeGoal(btn.dataset.gpRemove);
    });
    if (!document.getElementById("gp-search-input")) {
      const search = document.createElement("div");
      search.className = "gp-search";
      search.innerHTML = `<input type="text" id="gp-search-input" class="gp-search-input" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="gp-search-list" autocomplete="off" spellcheck="false">`
        + `<ul id="gp-search-list" class="gp-search-list" role="listbox" hidden></ul>`;
      list.parentNode.insertBefore(search, list);
      wireSearch(
        search.querySelector("#gp-search-input"),
        search.querySelector("#gp-search-list"),
      );
    }
  }
  const fissurePanel = document.getElementById(FISSURE_PANEL_ID);
  if (fissurePanel) {
    new MutationObserver(() => {
      if (fissurePanel.classList.contains("open")) panel.classList.remove("open");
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
