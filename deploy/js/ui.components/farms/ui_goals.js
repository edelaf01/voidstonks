import { state } from "../../state.js";
import { GOALS_TEXTS } from "../../assets/goals_texts.js";
import { FARM_ROUTES_TEXTS } from "../../assets/farm_routes_texts.js";
import {
  getGoals,
  addGoal,
  removeGoal,
  GOALS_CHANGED_EVENT,
} from "../../services/farms/goals.service.js";
import { fetchAllFissures, fissuresUnavailable } from "../../services/farms/fissures.service.js";
import { buildGoalsPlans } from "../../utils/inventory/goal_plan.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getRequiredCount } from "../../utils/ui_utils.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { seEstaMirando } from "../../utils/shell.js";

const CONTAINER_ID = "goals-container";
const DATALIST_ID = "goals-set-datalist";
const MAX_SOURCES = 3;

const openGoals = new Set();
const openRelics = new Set();

let renderToken = 0;
let retryTimer = null;
let refreshInterval = null;
let debounceTimer = null;
let eventsWired = false;

const langKey = () => (state.currentLang === "es" ? "es" : "en");
const texts = () => GOALS_TEXTS[langKey()];
const routeTexts = () => FARM_ROUTES_TEXTS[langKey()];

export function primeSetsList() {
  return Object.keys(state.setsDatabase || {})
    .filter((name) => /\bPrime\b/.test(name))
    .sort((a, b) => a.localeCompare(b));
}

export function resolvePrimeSet(raw, candidates) {
  const q = String(raw || "").trim().toLowerCase();
  if (!q) return "";
  const exact = candidates.find((s) => s.toLowerCase() === q);
  if (exact) return exact;
  const starts = candidates.filter((s) => s.toLowerCase().startsWith(q));
  if (starts.length === 1) return starts[0];
  const contains = candidates.filter((s) => s.toLowerCase().includes(q));
  if (contains.length === 1) return contains[0];
  return "";
}

export function shortPartName(partName, setName, t) {
  if (!partName) return "";
  if (partName === setName) return t.blueprint;
  if (setName && partName.startsWith(setName)) {
    return partName.slice(setName.length).trim() || t.blueprint;
  }
  return partName;
}

function formatPct(chance) {
  const n = Number(chance);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n < 1 ? `${n.toFixed(1)}%` : `${Math.round(n)}%`;
}

function dotHtml(status, t) {
  if (status === "complete") {
    const label = escapeHTML(t.dotComplete);
    return `<span class="fr-state" role="img" aria-label="${label}" data-tooltip="${label}"></span>`;
  }
  if (status === "ready") {
    const label = escapeHTML(t.dotReady);
    return `<span class="fr-state" role="img" aria-label="${label}" data-tooltip="${label}"></span>`;
  }
  if (status === "owned") {
    const label = escapeHTML(t.dotOwned);
    return `<span class="fr-state wait" role="img" aria-label="${label}" data-tooltip="${label}"></span>`;
  }
  const label = escapeHTML(t.dotNone);
  return `<span class="fr-state gl-dot-none" role="img" aria-label="${label}" data-tooltip="${label}"></span>`;
}

function relicBtnHtml(r) {
  const cls = r.status === "ready" ? "ready" : r.status === "owned" ? "wait" : "gl-go-none";
  const eraCls = escapeHTML(String(r.era || r.relic.split(" ")[0]).toLowerCase());
  return `<button type="button" class="fr-go ${cls}"`
    + ` data-action="select-relic-from-inv" data-relic="${escapeHTML(`${r.relic} Relic`)}"`
    + ` data-tooltip-relic="${escapeHTML(r.relic)}">`
    + `<span class="relic-era-icon ${eraCls}"></span>${escapeHTML(r.relic)}</button>`;
}

function formatSourceLine(s, t, ft) {
  const details = [];
  if (s.mission) details.push(s.mission);
  if (s.rotation && s.rotation !== "default") details.push(`${ft.rot} ${s.rotation}`);
  const pct = formatPct(s.chance);
  if (pct) details.push(pct);
  const meta = details.length ? ` (${details.join(", ")})` : "";
  const time = Number.isFinite(s.minutes) ? ` ${ft.approx}${s.minutes} ${ft.mins}` : "";
  return `<div class="gl-more-line"><span class="gl-more-k">${escapeHTML(t.getLabel)}</span> `
    + `${escapeHTML(`${s.location || ""}${meta}`)}<span class="fr-dim">${escapeHTML(time)}</span></div>`;
}

function formatOpenLine(r, t) {
  if (r.fissure) {
    const parts = [
      t.eraActive.replace("{era}", r.era),
      r.fissure.type,
      r.fissure.node,
      r.fissure.eta,
    ].filter(Boolean);
    return `<div class="gl-more-line"><span class="gl-more-k">${escapeHTML(t.openLabel)}</span> `
      + `<span class="gl-open-live">${escapeHTML(parts.join(" · "))}</span></div>`;
  }
  return `<div class="gl-more-line"><span class="gl-more-k">${escapeHTML(t.openLabel)}</span> `
    + `<span class="fr-dim">${escapeHTML(t.noEraFissure.replace("{era}", r.era))}</span></div>`;
}

function relicRowHtml(setName, partName, r, t, ft) {
  const rarityLabel = t.rarity?.[r.rarity] || r.rarity;
  const pct = formatPct(r.chance);
  const oddsText = pct ? `${rarityLabel} ${pct}` : rarityLabel;
  const oddsHtml = `<span class="gl-rarity gl-rarity-${escapeHTML(r.rarity)}">${escapeHTML(oddsText)}</span>`;
  const availTag = r.availability === "varzia"
    ? `<span class="gl-tag-aya">${escapeHTML(t.varzia)}</span>`
    : r.availability === "vaulted"
      ? `<span class="gl-tag-vaulted">${escapeHTML(t.vaulted)}</span>`
      : "";
  const ownedHtml = (r.owned > 0 || !r.vaulted)
    ? `<span class="fr-dim gl-owned">${escapeHTML(t.owned.replace("{n}", String(r.owned)))}</span>`
    : "";

  let actionHtml = "";
  if (r.status === "ready" && r.fissure) {
    const f = r.fissure;
    const where = [f.type, f.node, f.eta].filter(Boolean).join(" · ");
    actionHtml = `<span class="fr-where gl-fissure-now">${escapeHTML(where)}</span>`;
  } else if (r.status === "owned") {
    actionHtml = `<span class="fr-where fr-dim">${escapeHTML(t.noEraFissure.replace("{era}", r.era))}</span>`;
  } else {
    const relicKey = `${setName}::${partName}::${r.relic}`;
    const isOpen = openRelics.has(relicKey);
    let summaryText = t.howToGet;
    let bodyHtml = "";
    if (r.availability === "varzia") {
      summaryText = t.varzia;
      bodyHtml = `<div class="gl-more-line">${escapeHTML(t.varziaHint)}</div>${formatOpenLine(r, t)}`;
    } else if (r.availability === "vaulted") {
      summaryText = t.buyVarzia;
      bodyHtml = `<div class="gl-more-line">${escapeHTML(t.buyVarziaHint)}</div>${formatOpenLine(r, t)}`;
    } else {
      const top = r.sources.slice(0, MAX_SOURCES);
      const getHtml = top.length
        ? top.map((s) => formatSourceLine(s, t, ft)).join("")
        : `<div class="gl-more-line fr-dim">${escapeHTML(t.noSources)}</div>`;
      bodyHtml = `${getHtml}${formatOpenLine(r, t)}`;
    }
    actionHtml = `<details class="gl-relic-more" data-gl-relic="${escapeHTML(relicKey)}"${isOpen ? " open" : ""}>`
      + `<summary class="gl-more-btn">${escapeHTML(summaryText)}</summary>`
      + `<div class="gl-more-body">${bodyHtml}</div>`
      + `</details>`;
  }

  const rowCls = r.status === "ready" ? "gl-relic-ready" : r.status === "owned" ? "gl-relic-owned" : "gl-relic-none";
  return `<li class="gl-relic ${rowCls}">`
    + `<div class="gl-relic-main">${relicBtnHtml(r)}${oddsHtml}${availTag}${ownedHtml}</div>`
    + `<div class="gl-relic-act">${actionHtml}</div>`
    + `</li>`;
}

function fissuresBarHtml(fissuresByEra, sinFisuras, t) {
  if (sinFisuras) return "";
  const active = Object.entries(fissuresByEra || {}).filter(([, count]) => count > 0);
  const content = active.length
    ? active.map(([era, count]) => `${escapeHTML(era)} ${count}`).join(" · ")
    : escapeHTML(t.noFissuresNow);
  return `<span class="gl-fissures-sum"><span class="fr-dim">${escapeHTML(t.fissuresLabel)}</span> ${content}</span>`;
}

function goalSummaryStatusHtml(plan, t) {
  if (plan.complete) {
    return `${dotHtml("complete", t)}<span class="fr-badge gl-complete-badge">${escapeHTML(t.complete)}</span>`;
  }
  const text = plan.readyRelicCount === 1
    ? t.openNowOne
    : plan.readyRelicCount > 1
      ? t.openNowMany.replace("{n}", String(plan.readyRelicCount))
      : t.openNowZero;
  const cls = plan.readyRelicCount > 0 ? "gl-ready-txt" : "fr-dim";
  return `${dotHtml(plan.status, t)}<span class="${cls}">${escapeHTML(text)}</span>`;
}

function goalCardHtml(plan, sinFisuras, t, ft) {
  const isOpen = openGoals.has(plan.setName);
  const removeLabel = escapeHTML(t.removeAria.replace("{set}", plan.setName));
  const detailBody = plan.complete
    ? `<p class="fr-dim gl-done-msg">${escapeHTML(t.completeDetail)}</p>`
    : `<div class="gl-detail-head">`
      + `<span class="gl-detail-name">${escapeHTML(plan.setName)}</span>`
      + fissuresBarHtml(plan.fissuresByEra, sinFisuras, t)
      + `</div>`
      + plan.missing.map((m) => {
        const shortName = shortPartName(m.part, plan.setName, t);
        const relicsHtml = m.relics.length
          ? `<ul class="gl-relics">${m.relics.map((r) => relicRowHtml(plan.setName, m.part, r, t, ft)).join("")}</ul>`
          : `<div class="fr-dim gl-no-relics">${escapeHTML(t.noRelics)}</div>`;
        return `<div class="gl-part">`
          + `<div class="gl-part-head">${dotHtml(m.status, t)}`
          + `<span class="gl-part-name">${escapeHTML(shortName)}</span>`
          + `<span class="fr-need">×${m.needed}</span></div>`
          + relicsHtml
          + `</div>`;
      }).join("");

  const frac = `${plan.ownedParts}/${plan.totalParts}`;
  const progress = plan.ownedSets > 0
    ? `${plan.ownedSets === 1 ? t.ownedSetsOne : t.ownedSetsMany.replace("{n}", String(plan.ownedSets))} · ${frac}`
    : frac;

  return `<details class="gl-goal${plan.complete ? " gl-goal-complete" : ""}" data-gl-set="${escapeHTML(plan.setName)}"${isOpen ? " open" : ""}>`
    + `<summary class="gl-goal-head">`
    + `<span class="fr-set-name gl-goal-name">${escapeHTML(plan.setName)}</span>`
    + `<span class="fr-set-prog gl-goal-prog">${escapeHTML(progress)}</span>`
    + `<span class="gl-goal-status">${goalSummaryStatusHtml(plan, t)}</span>`
    + `<button type="button" class="gl-remove" data-gl-remove="${escapeHTML(plan.setName)}" aria-label="${removeLabel}" title="${removeLabel}">×</button>`
    + `</summary>`
    + `<div class="gl-goal-body">${detailBody}</div>`
    + `</details>`;
}

function ensureShell(container, t) {
  if (container.querySelector('[data-gl="shell"]')) {
    const title = container.querySelector('[data-gl="title"]');
    const sub = container.querySelector('[data-gl="subtitle"]');
    const input = container.querySelector('[data-gl="input"]');
    const addBtn = container.querySelector('[data-gl="add-btn"]');
    if (title) title.textContent = t.title;
    if (sub) sub.textContent = t.subtitle;
    if (input) {
      input.placeholder = t.addPlaceholder;
      input.setAttribute("aria-label", t.addAria);
    }
    if (addBtn) addBtn.textContent = t.addBtn;
    return;
  }

  container.innerHTML = `<div class="gl-root" data-gl="shell">`
    + `<div class="gl-header">`
    + `<div class="gl-title" data-gl="title">${escapeHTML(t.title)}</div>`
    + `<p class="gl-subtitle" data-gl="subtitle">${escapeHTML(t.subtitle)}</p>`
    + `</div>`
    + `<form class="gl-add-form" data-gl="form">`
    + `<input type="text" class="wf-input gl-input" data-gl="input" list="${DATALIST_ID}" autocomplete="off"`
    + ` placeholder="${escapeHTML(t.addPlaceholder)}" aria-label="${escapeHTML(t.addAria)}" />`
    + `<datalist id="${DATALIST_ID}"></datalist>`
    + `<button type="submit" class="gl-add-btn" data-gl="add-btn">${escapeHTML(t.addBtn)}</button>`
    + `</form>`
    + `<div data-gl="banner"></div>`
    + `<div class="gl-list" data-gl="list"></div>`
    + `</div>`;

  const submitAdd = (input) => {
    const ct = texts();
    const candidates = primeSetsList();
    const match = resolvePrimeSet(input.value, candidates);
    if (!match) {
      if (input.value.trim()) globalThis.showToast?.(ct.notFoundToast);
      return;
    }
    const wasOpen = openGoals.has(match);
    openGoals.add(match);
    const added = addGoal(match);
    input.value = "";
    if (added) {
      globalThis.showToast?.(ct.pinToast.replace("{set}", match));
    } else {
      if (!wasOpen) openGoals.delete(match);
      globalThis.showToast?.(ct.alreadyPinnedToast.replace("{set}", match));
    }
  };

  const form = container.querySelector('[data-gl="form"]');
  const input = container.querySelector('[data-gl="input"]');
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    if (input) submitAdd(input);
  });
  input?.addEventListener("change", () => {
    const candidates = primeSetsList();
    const exact = candidates.find((s) => s.toLowerCase() === input.value.trim().toLowerCase());
    if (exact) submitAdd(input);
  });

  const list = container.querySelector('[data-gl="list"]');
  list?.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("[data-gl-remove]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const setName = btn.dataset.glRemove;
    if (!setName) return;
    openGoals.delete(setName);
    if (removeGoal(setName)) {
      globalThis.showToast?.(texts().removedToast.replace("{set}", setName));
    }
  });
  list?.addEventListener("toggle", (e) => {
    const el = e.target;
    if (el?.dataset?.glSet) {
      if (el.open) openGoals.add(el.dataset.glSet);
      else openGoals.delete(el.dataset.glSet);
    } else if (el?.dataset?.glRelic) {
      if (el.open) openRelics.add(el.dataset.glRelic);
      else openRelics.delete(el.dataset.glRelic);
    }
  }, true);
}

function updateDatalist(container, pinnedSet) {
  const datalist = container.querySelector(`#${DATALIST_ID}`);
  if (!datalist) return;
  const opts = primeSetsList()
    .filter((name) => !pinnedSet.has(name))
    .map((name) => `<option value="${escapeHTML(name)}"></option>`)
    .join("");
  datalist.innerHTML = opts;
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    const container = document.getElementById(CONTAINER_ID);
    if (!container || container.classList.contains("hidden")) return;
    renderGoalsTab().catch((e) => console.warn("[goals] retry:", e));
  }, 12 * 1000);
}

function startGoalsRefresh() {
  if (refreshInterval) return;
  refreshInterval = setInterval(() => {
    if (!seEstaMirando()) return;
    const container = document.getElementById(CONTAINER_ID);
    if (!container || container.classList.contains("hidden")) return;
    renderGoalsTab().catch((e) => console.warn("[goals] refresh:", e));
  }, 150 * 1000);
}

export function stopGoalsTimers() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (refreshInterval) clearInterval(refreshInterval);
  refreshInterval = null;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = null;
}

export function scheduleGoalsRefresh() {
  globalThis.scheduleGoalsPanelRefresh?.();
  const container = document.getElementById(CONTAINER_ID);
  if (!container || container.classList.contains("hidden")) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    renderGoalsTab().catch((e) => console.warn("[goals] schedule:", e));
  }, 300);
}

function wireEvents() {
  if (eventsWired) return;
  eventsWired = true;
  globalThis.addEventListener?.(GOALS_CHANGED_EVENT, () => {
    const container = document.getElementById(CONTAINER_ID);
    if (!container || container.classList.contains("hidden")) return;
    renderGoalsTab().catch((e) => console.warn("[goals] changed:", e));
  });
}

export async function renderGoalsTab() {
  wireEvents();
  const container = document.getElementById(CONTAINER_ID);
  if (!container) return;

  const t = texts();
  const ft = routeTexts();
  ensureShell(container, t);

  const list = container.querySelector('[data-gl="list"]');
  const banner = container.querySelector('[data-gl="banner"]');
  if (!list || !banner) return;

  const dbLoaded = Boolean(state.setsDatabase && Object.keys(state.setsDatabase).length > 0);
  if (!dbLoaded) {
    banner.innerHTML = "";
    list.innerHTML = `<div class="fr-empty gl-empty">${escapeHTML(t.loading)}</div>`;
    return;
  }

  const token = ++renderToken;
  let fissures = [];
  try {
    fissures = await fetchAllFissures();
  } catch (e) {
    console.warn("[goals] fissures:", e);
  }
  if (token !== renderToken) return;

  const sinFisuras = fissuresUnavailable();
  if (sinFisuras) scheduleRetry();

  const goals = getGoals(state.setsDatabase);
  updateDatalist(container, new Set(goals.map((g) => g.set)));

  banner.innerHTML = sinFisuras
    ? `<p class="fr-nofis">${escapeHTML(ft.fissuresDown)}</p>`
    : "";

  if (goals.length === 0) {
    list.innerHTML = `<div class="fr-empty gl-empty">${escapeHTML(t.empty)}`
      + `<br><span class="fr-dim">${escapeHTML(t.emptyHint)}</span></div>`;
    startGoalsRefresh();
    return;
  }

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

  if (plans.length === 0) {
    list.innerHTML = `<div class="fr-empty gl-empty">${escapeHTML(t.empty)}`
      + `<br><span class="fr-dim">${escapeHTML(t.emptyHint)}</span></div>`;
  } else {
    list.innerHTML = plans.map((p) => goalCardHtml(p, sinFisuras, t, ft)).join("");
  }

  startGoalsRefresh();
}

wireEvents();

exposeGlobals({ renderGoalsTab, stopGoalsTimers, scheduleGoalsRefresh }, "ui.components/farms/ui_goals.js");
