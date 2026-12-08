import { state } from "../../state.js";
import {
  AVAILABLE_MISSION_TYPES,
  ARBY_MISSION_TYPES,
  FISSURE_PLANETS,
  FISSURE_TIERS,
} from "../../assets/fissure_catalogs.js";
import { TEXTS } from "../../config.js";
import {
  startFissureAlarmWatcher,
  startArbitrationAlarmWatcher,
} from "./ui_fissure_alarms.js";

let fissureLoadPromise = null;

globalThis._serverTimeOffset = globalThis._serverTimeOffset || 0;
import {
  fetchBestFissures,
  countHiddenFissures,
  fetchArbitration,
  getFissurePrefs,
  saveFissurePrefs,
  getObservedMissionTypes,
  DEFAULT_MISSION_TYPES,
  RAILJACK_MISSION_TYPES,
} from "../../services/farms/fissures.service.js";
import {
  getAlarmPrefs,
  saveAlarmPrefs,
  addAlarmRule,
  removeAlarmRule,
  restoreAlarmRule,
  notificationState,
  requestNotifyPermission,
  ARBY_TIER_ORDER,
} from "../../services/farms/alerts.service.js";
import { escapeHTML, showToast } from "../ui_components.js";
import { setIntervalVisible } from "../../utils/intervalo_visible.js";
export async function updateRecommendedMissions(tier) {
  const listArea = document.getElementById("fissures-list-area");

  if (!listArea || listArea.children.length === 0) {
    if (!fissureLoadPromise) {
      fissureLoadPromise = initFissurePanel().then(() => {
        fissureLoadPromise = null;
      });
    }
    await fissureLoadPromise;
  }

  highlightFissureTier(tier);
}

export function renderMissionRow(m) {
  const t = TEXTS[state.currentLang];

  const rawType = m.type.toLowerCase();

  const translatedType =
    t.modes[rawType] || m.type.charAt(0).toUpperCase() + m.type.slice(1);

  const omniaTag = m.isOmnia
    ? `<span class="omnia-tag big" data-tooltip="${t.tooltips.omnia}">OMNIA</span>`
    : "";

  const spTag = m.isSP
    ? `<span class="sp-icon" data-tooltip="${t.tooltips.steelPath}">SP</span>`
    : "";

  const rjTag = m.isStorm
    ? `<span class="rj-tag" data-tooltip="${t.tooltips.railjack}">RJ</span>`
    : "";

  return `
        <div class="mission-item ${m.isSP ? "sp-row" : ""}">
            <div class="m-info">
                <span class="m-type">
                    <span class="m-type-name">${escapeHTML(translatedType)}</span>
                    ${omniaTag}
                    ${spTag}
                    ${rjTag}
                </span>
                <span class="m-node">${escapeHTML(m.node)}</span>
            </div>
            <div class="m-timer-box">
                <span class="m-eta" data-expiry="${m.expiry}">${escapeHTML(m.eta)}</span>
            </div>
        </div>
    `;
}

function mergeWithObserved(baseList, observed) {
  return [...new Set([...baseList, ...observed])].sort((a, b) => a.localeCompare(b));
}

function updateFissurePanelTexts() {
  const t = TEXTS[state.currentLang];

  const headerSpan = document.querySelector("#fissure-panel-header span");
  if (headerSpan) {
    headerSpan.textContent = t.lblFissures;
  }

  // only the text node: the button also holds an icon, and textContent wiped it
  const filtersToggleText = document.querySelector("#fissure-filters-toggle .fissure-filters-text");
  if (filtersToggleText) {
    filtersToggleText.textContent = t.fissurePrefs.toggle;
  }

  const fPanel = document.getElementById("fissure-filters-panel");
  if (fPanel && !fPanel.contains(document.activeElement)) {
    fPanel.innerHTML = renderFissureFiltersPanel(getFissurePrefs());
  }
}

function renderFissureAlarmToggles(t) {
  const prefs = getAlarmPrefs();
  const notif = notificationState();
  let browserRow;
  if (notif === "granted") {
    browserRow = `<span class="alarm-notif-status ok">✓ ${escapeHTML(t.farmAlarms.browserOn)}</span>`;
  } else if (notif === "denied") {
    browserRow = `<span class="alarm-notif-status bad">${escapeHTML(t.farmAlarms.browserBlocked)}</span>`;
  } else if (notif === "unsupported") {
    browserRow = `<span class="alarm-notif-status bad">${escapeHTML(t.farmAlarms.browserUnsupported)}</span>`;
  } else {
    browserRow = `<button type="button" class="dashed-btn alarm-notif-btn" id="fissure-alarm-notif-btn">${escapeHTML(t.farmAlarms.browserBtn)}</button>`;
  }
  return `
      <label class="lfg-checkbox-wrapper">
          <input type="checkbox" id="fissure-alarm-enable" ${prefs.enabled ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.farmAlarms.enable)}</span>
      </label>
      <label class="lfg-checkbox-wrapper">
          <input type="checkbox" id="fissure-alarm-sound" ${prefs.sound ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.farmAlarms.sound)}</span>
      </label>
      ${browserRow}`;
}

function renderFissureFiltersPanel(prefs) {
  const t = TEXTS[state.currentLang];
  const observed = getObservedMissionTypes();

  const typeCheckboxes = mergeWithObserved(AVAILABLE_MISSION_TYPES, observed.normal).map((type) => {
    const label = t.modes[type.toLowerCase()] || type;
    const checked = prefs.missionTypes.includes(type) ? "checked" : "";
    return `
        <label class="lfg-checkbox-wrapper">
            <input type="checkbox" class="fissure-pref-type" value="${escapeHTML(type)}" ${checked}>
            <span class="lfg-label">${escapeHTML(label)}</span>
        </label>`;
  }).join("");

  const rjTypeCheckboxes = mergeWithObserved(RAILJACK_MISSION_TYPES, observed.railjack).map((type) => {
    const label = t.modes[type.toLowerCase()] || type;
    const checked = prefs.railjackTypes.includes(type) ? "checked" : "";
    return `
        <label class="lfg-checkbox-wrapper">
            <input type="checkbox" class="fissure-pref-rjtype" value="${escapeHTML(type)}" ${checked}>
            <span class="lfg-label">${escapeHTML(label)}</span>
        </label>`;
  }).join("");

  return `
        <div class="fissure-filters-section">
            <span class="fissure-filters-title">${escapeHTML(t.fissurePrefs.missionTypes)}</span>
            <div class="fissure-filters-grid">${typeCheckboxes}</div>
        </div>
        <div class="fissure-filters-section">
            <label class="lfg-checkbox-wrapper">
                <input type="checkbox" id="fissure-pref-omnia" ${prefs.includeOmnia ? "checked" : ""}>
                <span class="lfg-label">${escapeHTML(t.fissurePrefs.omnia)}</span>
            </label>
            <label class="lfg-checkbox-wrapper">
                <input type="checkbox" id="fissure-pref-railjack" ${prefs.includeRailjack ? "checked" : ""}>
                <span class="lfg-label">${escapeHTML(t.fissurePrefs.railjack)}</span>
            </label>
        </div>
        <div class="fissure-filters-section" id="fissure-rj-types-section" ${prefs.includeRailjack ? "" : 'style="display:none;"'}>
            <span class="fissure-filters-title">${escapeHTML(t.fissurePrefs.railjackTypes)}</span>
            <div class="fissure-filters-grid">${rjTypeCheckboxes}</div>
        </div>
        <div class="fissure-filters-section fissure-alarm-section">
            <span class="fissure-filters-title">🔔 ${escapeHTML(t.fissureAlarms.title)}</span>
            <div class="alarm-toggles" id="fissure-alarm-toggles">${renderFissureAlarmToggles(t)}</div>
            <div class="alarm-builder">
                <select id="fissure-alarm-tier" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.tier)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.anyTier)}</option>
                    ${FISSURE_TIERS.map((tier) => `<option value="${tier}">${tier}</option>`).join("")}
                </select>
                <select id="fissure-alarm-type" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.missionType)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.anyType)}</option>
                    ${[...new Set([...AVAILABLE_MISSION_TYPES, ...RAILJACK_MISSION_TYPES])].map(
                      (type) => `<option value="${escapeHTML(type)}">${escapeHTML(t.modes[type.toLowerCase()] || type)}</option>`,
                    ).join("")}
                </select>
                <select id="fissure-alarm-planet" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.planet)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.anyPlanet)}</option>
                    ${FISSURE_PLANETS.map((p) => `<option value="${escapeHTML(p)}">${escapeHTML(t.planets?.[p] || p)}</option>`).join("")}
                </select>
                <select id="fissure-alarm-source" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.source)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.srcAny)}</option>
                    <option value="normal">${escapeHTML(t.fissureAlarms.srcNormal)}</option>
                    <option value="railjack">${escapeHTML(t.fissureAlarms.srcRailjack)}</option>
                </select>
                <select id="fissure-alarm-sp" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.spLabel)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.spAny)}</option>
                    <option value="sp">${escapeHTML(t.fissureAlarms.spOnly)}</option>
                    <option value="normal">${escapeHTML(t.fissureAlarms.spNo)}</option>
                </select>
                <button type="button" class="dashed-btn alarm-add-btn" id="fissure-alarm-add">+ ${escapeHTML(t.fissureAlarms.addRule)}</button>
            </div>
            <span class="fissure-filters-title">🔔 ${escapeHTML(t.arbyAlarms.title)}</span>
            <div class="alarm-builder">
                <select id="arby-alarm-tier" class="alarm-select" aria-label="${escapeHTML(t.arbyAlarms.minTier)}">
                    <option value="any">${escapeHTML(t.arbyAlarms.anyTier)}</option>
                    ${[...ARBY_TIER_ORDER].reverse().map((tier) => `<option value="${tier}">${escapeHTML(t.arbyAlarms.tierAtLeast)} ${escapeHTML(tier === "Special" ? `${t.arbitration.tierSpecial} (${t.arbitration.tierSpecialHint})` : tier)}</option>`).join("")}
                </select>
                <select id="arby-alarm-type" class="alarm-select" aria-label="${escapeHTML(t.fissureAlarms.missionType)}">
                    <option value="any">${escapeHTML(t.fissureAlarms.anyType)}</option>
                    ${ARBY_MISSION_TYPES.map(
                      (type) => `<option value="${escapeHTML(type)}">${escapeHTML(t.modes[type.toLowerCase()] || type)}</option>`,
                    ).join("")}
                </select>
                <button type="button" class="dashed-btn alarm-add-btn" id="arby-alarm-add">+ ${escapeHTML(t.fissureAlarms.addRule)}</button>
            </div>
            <div class="alarm-rules-list" id="fissure-alarm-rules">${renderFissureAlarmRules(t)}</div>
        </div>
        <button type="button" class="fissure-filters-reset" id="fissure-filters-reset">${escapeHTML(t.fissurePrefs.reset)}</button>
    `;
}

function renderFissureAlarmRules(t) {
  const rules = getAlarmPrefs().rules.filter((r) => r.kind === "fissure" || r.kind === "arbitration");
  if (rules.length === 0) {
    return `<div class="alarm-no-rules">${escapeHTML(t.fissureAlarms.noRules)}</div>`;
  }
  return rules.map((r) => {
    let parts;
    let dotColor;
    if (r.kind === "arbitration") {
      dotColor = "#ffb86c";
      parts = [
        t.arbyAlarms.tag,
        (r.minTier || "any") === "any" ? t.arbyAlarms.anyTier : `${t.arbyAlarms.tierAtLeast} ${r.minTier === "Special" ? `${t.arbitration.tierSpecial} (${t.arbitration.tierSpecialHint})` : r.minTier}`,
        (r.type || "any") === "any" ? t.fissureAlarms.anyType : (t.modes[r.type.toLowerCase()] || r.type),
      ];
    } else {
      dotColor = "#8be9fd";
      parts = [
        (r.tier || "any") === "any" ? t.fissureAlarms.anyTier : r.tier,
        (r.type || "any") === "any" ? t.fissureAlarms.anyType : (t.modes[r.type.toLowerCase()] || r.type),
        (r.planet || "any") === "any" ? t.fissureAlarms.anyPlanet : (t.planets?.[r.planet] || r.planet),
      ];
      const source = r.source || "any";
      if (source !== "any") parts.push(source === "railjack" ? t.fissureAlarms.srcRailjack : t.fissureAlarms.srcNormal);
      const sp = r.sp || "any";
      if (sp !== "any") parts.push(sp === "sp" ? t.fissureAlarms.spOnly : t.fissureAlarms.spNo);
    }
    return `
        <div class="alarm-rule" data-rule-id="${escapeHTML(r.id)}">
            <span class="alarm-rule-dot" style="background:${dotColor};"></span>
            <span class="alarm-rule-desc">${escapeHTML(parts.join(" · "))}</span>
            <button type="button" class="alarm-rule-del" title="${escapeHTML(t.fissureAlarms.delete)}">×</button>
        </div>`;
  }).join("");
}

function readAndSaveFissurePrefsFromPanel(filtersPanel) {
  const selectedTypes = Array.from(
    filtersPanel.querySelectorAll(".fissure-pref-type:checked"),
  ).map((el) => el.value);

  const selectedRjTypes = Array.from(
    filtersPanel.querySelectorAll(".fissure-pref-rjtype:checked"),
  ).map((el) => el.value);

  const newPrefs = {
    missionTypes: selectedTypes,
    includeOmnia: document.getElementById("fissure-pref-omnia")?.checked ?? true,
    includeRailjack: document.getElementById("fissure-pref-railjack")?.checked ?? false,
    railjackTypes: selectedRjTypes,
  };

  saveFissurePrefs(newPrefs);
  return newPrefs;
}

export function toggleTierGroup(element) {
  if (element) {
    element.classList.toggle("collapsed");
    if (element.classList.contains("collapsed")) {
      element.classList.remove("active");
    }
  }
}

export function highlightFissureTier(tier) {
  if (!tier) return;
  const tierKey = tier.toLowerCase();

  const normalizedTier = tierKey === "vanguard" ? "axi" : tierKey;

  document.querySelectorAll(".fissure-group").forEach((group) => {
    const groupTier = group.dataset.tier;

    if (groupTier === "arbitration") return;

    if (groupTier === normalizedTier || groupTier === "omnia") {
      group.classList.remove("collapsed");
      group.classList.add("active");

      if (groupTier === normalizedTier) {
        setTimeout(() => {
          group.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 300);
      }
    } else {
      group.classList.remove("active");
      group.classList.add("collapsed");
    }
  });
}

function buildFissurePanelShell(missionDiv) {
  const t = TEXTS[state.currentLang];
  const fissurePrefs = getFissurePrefs();

  if (!missionDiv) {
    missionDiv = document.createElement("div");
    missionDiv.id = "best-missions-container";
    document.body.appendChild(missionDiv);
  }

  missionDiv.innerHTML = `
      <div id="mission-toggle-btn" class="mission-toggle-btn" role="button" title="${t.lblFissures || "Fisuras Activas"}" aria-label="${t.lblFissures || "Fisuras Activas"}">
         <img id="img-fissure-toggle" src="assets/fissureicon.webp" class="toggle-img" alt="${t.lblFissures || "Fisuras Activas"}">
         <span id="fissure-toggle-label" class="toggle-label">${t.lblFissuresShort || "Fisuras"}</span>
      </div>

      <div class="panel-main-header" id="fissure-panel-header" style="cursor:pointer;">
          <svg class="gauss-icon" id="gauss-runner" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.5,5.5 C18.5,5.5 14,8 12,10 C10,12 5,11 2,12 C5,13 9,14 11,16 C13,18 16,19 18.5,19 C16,17 14,14 14,12 C14,10 16,7 18.5,5.5 Z M22,2 L20,4 C20,4 17,7 17,12 C17,17 20,20 20,20 L22,22" fill="currentColor"/>
          </svg>
          <span>${t.lblFissures}</span>
      </div>

      <div class="fissure-filters-bar">
          <button type="button" class="fissure-filters-toggle" id="fissure-filters-toggle" aria-expanded="false">
            <span class="fissure-filters-icon">⚙</span>
            <span class="fissure-filters-text">${escapeHTML(t.fissurePrefs.toggle)}</span>
          </button>
      </div>
      <div class="fissure-filters-panel collapsed" id="fissure-filters-panel">
          ${renderFissureFiltersPanel(fissurePrefs)}
      </div>

      <div class="fissure-arby-bar" id="fissure-arby-bar" style="display:none;"></div>

      <div class="fissures-scroll-area" id="fissures-list-area">
         <div class="fissure-loading"><div class="spinner"></div><span>${escapeHTML(t.fissurePrefs.loading)}</span></div>
      </div>
    `;

  const header = document.getElementById("fissure-panel-header");
  const runner = document.getElementById("gauss-runner");
  const toggleBtn = document.getElementById("mission-toggle-btn");

  if (toggleBtn) {
    toggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const panel = document.getElementById("best-missions-container");
      if (panel) {
        const isOpening = !panel.classList.contains("open");
        panel.classList.toggle("open");
        if (isOpening) {
           renderMissionList(true);
           renderArbitrationBar();
        }
      }
    });
  }

  let runTimeout;
  if (header && runner) {
    header.onmouseenter = () => {
      runTimeout = setTimeout(() => {
        runner.classList.add("is-running");
        setTimeout(() => {
          runner.classList.remove("is-running");
        }, 3000);
      }, 2000);
    };
    header.onmouseleave = () => clearTimeout(runTimeout);
    header.addEventListener("click", () => initFissurePanel(true));
  }

  const filtersToggleBtn = document.getElementById("fissure-filters-toggle");
  const filtersPanel = document.getElementById("fissure-filters-panel");
  if (filtersToggleBtn && filtersPanel) {
    filtersToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = !filtersPanel.classList.toggle("collapsed");
      filtersToggleBtn.classList.toggle("open", open);
      filtersToggleBtn.setAttribute("aria-expanded", String(open));
    });
    filtersPanel.addEventListener("click", (e) => e.stopPropagation());

    filtersPanel.addEventListener("click", (e) => {
      const tt = TEXTS[state.currentLang];
      const rulesBox = document.getElementById("fissure-alarm-rules");
      const refreshToggles = () => {
        const togglesBox = document.getElementById("fissure-alarm-toggles");
        if (togglesBox) togglesBox.innerHTML = renderFissureAlarmToggles(TEXTS[state.currentLang]);
      };

      if (e.target.id === "fissure-alarm-notif-btn") {
        requestNotifyPermission().then(refreshToggles);
        return;
      }

      if (e.target.id === "fissure-alarm-add") {
        const added = addAlarmRule({
          kind: "fissure",
          tier: document.getElementById("fissure-alarm-tier")?.value || "any",
          type: document.getElementById("fissure-alarm-type")?.value || "any",
          planet: document.getElementById("fissure-alarm-planet")?.value || "any",
          source: document.getElementById("fissure-alarm-source")?.value || "any",
          sp: document.getElementById("fissure-alarm-sp")?.value || "any",
        });
        if (!added) {
          showToast(tt.fissureAlarms.dupRule, { tag: "fissure-alarm-dup", duration: 4000 });
          return;
        }
        showToast(tt.fissureAlarms.added);
        const prefs = getAlarmPrefs();
        if (!prefs.enabled) {
          prefs.enabled = true;
          saveAlarmPrefs(prefs);
        }
        startFissureAlarmWatcher();
        if (rulesBox) rulesBox.innerHTML = renderFissureAlarmRules(tt);
        refreshToggles();
        return;
      }

      if (e.target.id === "arby-alarm-add") {
        const added = addAlarmRule({
          kind: "arbitration",
          minTier: document.getElementById("arby-alarm-tier")?.value || "any",
          type: document.getElementById("arby-alarm-type")?.value || "any",
        });
        if (!added) {
          showToast(tt.fissureAlarms.dupRule, { tag: "fissure-alarm-dup", duration: 4000 });
          return;
        }
        showToast(tt.fissureAlarms.added);
        const prefs = getAlarmPrefs();
        if (!prefs.enabled) {
          prefs.enabled = true;
          saveAlarmPrefs(prefs);
        }
        startArbitrationAlarmWatcher();
        if (rulesBox) rulesBox.innerHTML = renderFissureAlarmRules(tt);
        refreshToggles();
        return;
      }

      const delBtn = e.target.closest(".alarm-rule-del");
      if (delBtn && delBtn.closest("#fissure-alarm-rules")) {
        const id = delBtn.closest(".alarm-rule")?.dataset.ruleId;
        const removed = id ? removeAlarmRule(id) : null;
        if (rulesBox) rulesBox.innerHTML = renderFissureAlarmRules(tt);
        if (removed) {
          const u = tt.undo;
          showToast(u.alarmRemoved, {
            tag: "undo-alarm-rule",
            action: {
              label: u.label,
              onClick: () => {
                restoreAlarmRule(removed.rule, removed.index);
                const box = document.getElementById("fissure-alarm-rules");
                if (box) box.innerHTML = renderFissureAlarmRules(TEXTS[state.currentLang]);
              },
            },
          });
        }
        return;
      }

      if (e.target.id === "fissure-filters-reset") {
        const prev = structuredClone(getFissurePrefs());
        saveFissurePrefs({
          missionTypes: [...DEFAULT_MISSION_TYPES],
          includeOmnia: true,
          includeRailjack: false,
          railjackTypes: [...RAILJACK_MISSION_TYPES],
        });
        filtersPanel.innerHTML = renderFissureFiltersPanel(getFissurePrefs());
        initFissurePanel();
        const u = tt.undo;
        showToast(u.fissureFiltersReset, {
          tag: "undo-fissure-filters",
          action: {
            label: u.label,
            onClick: () => {
              saveFissurePrefs(prev);
              const fPanel = document.getElementById("fissure-filters-panel");
              if (fPanel) fPanel.innerHTML = renderFissureFiltersPanel(getFissurePrefs());
              initFissurePanel();
            },
          },
        });
      }
    });
    filtersPanel.addEventListener("change", (e) => {
      if (!e.target.matches("input[type=checkbox]")) return;
      if (e.target.id === "fissure-alarm-enable") {
        const prefs = getAlarmPrefs();
        prefs.enabled = e.target.checked;
        saveAlarmPrefs(prefs);
        if (prefs.enabled) {
          startFissureAlarmWatcher();
          startArbitrationAlarmWatcher();
        }
        return;
      }
      if (e.target.id === "fissure-alarm-sound") {
        const prefs = getAlarmPrefs();
        prefs.sound = e.target.checked;
        saveAlarmPrefs(prefs);
        return;
      }
      if (e.target.id === "fissure-pref-railjack") {
        const rjSection = document.getElementById("fissure-rj-types-section");
        if (rjSection) rjSection.style.display = e.target.checked ? "" : "none";
      }
      readAndSaveFissurePrefsFromPanel(filtersPanel);
      renderMissionList();
    });
  }

  if (!globalThis._fissureRefreshInterval) {
    globalThis._fissureRefreshInterval = setIntervalVisible(() => {
      const panel = document.getElementById("best-missions-container");
      const hasMissions = document.querySelectorAll(".mission-item").length > 0;
      if (panel?.classList.contains("open") || !hasMissions) {
        console.log("[FISSURES]: Auto-refreshing missions...");
        initFissurePanel(true);
      }
    }, 150 * 1000);
  }

  if (!globalThis._fissureCountdownInterval) {
    globalThis._fissureCountdownInterval = setInterval(() => {
      if (!document.getElementById("best-missions-container")?.classList.contains("open")) return;
      let expiredFound = false;
      const syncedNow = Date.now() - (globalThis._serverTimeOffset || 0);
      document.querySelectorAll(".m-eta[data-expiry]").forEach((el) => {
        const expiryStr = el.getAttribute("data-expiry");
        if (!expiryStr) return;
        const expiry = new Date(expiryStr);
        const now = new Date(syncedNow);
        const diffMs = expiry - now;
        if (diffMs <= 0) {
          el.textContent = TEXTS[state.currentLang].fissurePrefs.expired;
          el.classList.add("expired");
          expiredFound = true;
          const row = el.closest(".mission-item");
          if (row) setTimeout(() => row.style.display = "none", 1000);
        } else {
          const totalSecs = Math.floor(diffMs / 1000), hrs = Math.floor(totalSecs / 3600), mins = Math.floor((totalSecs % 3600) / 60), secs = totalSecs % 60;

          el.classList.toggle("urgent", diffMs < 300000);

          if (hrs > 0) {
            el.textContent = `${hrs}h ${mins}m ${secs}s`;
          } else if (mins > 0) {
            el.textContent = `${mins}m ${secs}s`;
          } else {
            el.textContent = `${secs}s`;
          }
        }
      });
      const startsIn = TEXTS[state.currentLang]?.arbitration?.startsIn || "en";
      document.querySelectorAll(".arby-next-time[data-starts]").forEach((el) => {
        const diffMins = Math.max(0, Math.round((new Date(el.getAttribute("data-starts")) - syncedNow) / 60000));
        const rel = diffMins >= 60
          ? `${Math.floor(diffMins / 60)}h ${String(diffMins % 60).padStart(2, "0")}m`
          : `${diffMins}m`;
        el.textContent = `${startsIn} ${rel}`;
      });

      if (expiredFound) {
        if (!globalThis._fissureRefreshPending) {
          globalThis._fissureRefreshPending = true;
          console.log("[FISSURES]: Fissure expired, waiting 65s for API cache to clear before refreshing...");
          setTimeout(() => {
            globalThis._fissureRefreshPending = false;
            initFissurePanel(true);
          }, 65000);
        }
      }
    }, 1000);
  }

  missionDiv.dataset.shellBuilt = "1";
  return missionDiv;
}

export async function initFissurePanel(forceRefetch = false) {
  let missionDiv = document.getElementById("best-missions-container");

  if (!missionDiv || !missionDiv.dataset.shellBuilt) {
    missionDiv = buildFissurePanelShell(missionDiv);
  }

  await renderMissionList(forceRefetch);
  renderArbitrationBar();

  updateFissurePanelTexts();

  const alarmPrefs = getAlarmPrefs();
  if (alarmPrefs.enabled && alarmPrefs.rules.some((r) => r.kind === "fissure")) {
    startFissureAlarmWatcher();
  }
  if (alarmPrefs.enabled && alarmPrefs.rules.some((r) => r.kind === "arbitration")) {
    startArbitrationAlarmWatcher();
  }
}

async function renderArbitrationBar() {
  const box = document.getElementById("fissure-arby-bar");
  if (!box) return;
  try {
    const arby = await fetchArbitration(true);
    let cur = arby?.current;
    let upcoming = arby?.upcoming || [];
    const syncedNow = new Date(Date.now() - (globalThis._serverTimeOffset || 0));

    if (cur && new Date(cur.expiry) <= syncedNow) {
      const activeIdx = upcoming.findIndex(m => new Date(m.activation) <= syncedNow && new Date(m.expiry) > syncedNow);
      if (activeIdx !== -1) {
        cur = upcoming[activeIdx];
        upcoming = upcoming.slice(activeIdx + 1);
      } else {
        cur = null;
      }
    }

    if (!cur || new Date(cur.expiry) <= syncedNow) {
      box.style.display = "none";
      return;
    }
    const t = TEXTS[state.currentLang];
    const typeOf = (m) => t.modes[(m.type || "").toLowerCase()] || m.type || "";
    const tierTag = (m, big) => m.tier
      ? `<span class="arby-tier${big ? " big" : ""}${m.tier === "Special" ? " special" : ""}" ${m.tier === "Special" ? `title="${escapeHTML(t.arbitration.tierSpecialHint)}" style="font-weight:900;font-size:1.3em;"` : `data-tooltip="${escapeHTML(t.arbitration.tierTooltip)}"`}>${escapeHTML(m.tier === "Special" ? t.arbitration.tierSpecial : m.tier)}</span>`
      : "";

    const relTo = (activation) => {
      const diffMins = Math.max(0, Math.round((new Date(activation) - (Date.now() - (globalThis._serverTimeOffset || 0))) / 60000));
      return diffMins >= 60
        ? `${Math.floor(diffMins / 60)}h ${String(diffMins % 60).padStart(2, "0")}m`
        : `${diffMins}m`;
    };

    let nextSLine;
    if ((cur.tier || "").toUpperCase() === "S") {
      nextSLine = `<div class="arby-next-s">⭐ ${escapeHTML(t.arbitration.sActiveNow)}</div>`;
    } else {
      const nextS = upcoming.find((m) => (m.tier || "").toUpperCase() === "S" && new Date(m.activation) > syncedNow);
      nextSLine = nextS
        ? `<div class="arby-next-s">⭐ ${escapeHTML(t.arbitration.nextS)}: ${escapeHTML(typeOf(nextS))} · ${escapeHTML(nextS.node)} · <span class="arby-next-time" data-starts="${nextS.activation}">${escapeHTML(t.arbitration.startsIn)} ${relTo(nextS.activation)}</span></div>`
        : `<div class="arby-next-s arby-next-s-none">${escapeHTML(t.arbitration.noNextS)}</div>`;
    }

    const upcomingRows = upcoming.slice(0, 3).map((m) => {
      const rel = relTo(m.activation);
      const tier = m.tier
        ? tierTag(m)
        : `<span class="arby-tier arby-tier-empty">–</span>`;
      return `
          <div class="arby-next-row">
              <span class="arby-next-time" data-starts="${m.activation}">${escapeHTML(t.arbitration.startsIn)} ${rel}</span>
              <span class="arby-next-info">${escapeHTML(typeOf(m))} · ${escapeHTML(m.node)}</span>
              ${tier}
          </div>`;
    }).join("");

    box.style.display = "";
    box.innerHTML = `
        <div class="fissure-group arby-group" data-tier="arbitration">
            <button class="tier-header-btn" type="button">
                <span>${escapeHTML(t.arbitration.title)}</span> <span class="arrow-icon">▼</span>
            </button>
            <div class="tier-content">
                <div class="mission-item arby-current">
                    <div class="m-info">
                        <span class="m-type">${escapeHTML(typeOf(cur))} ${tierTag(cur, true)}</span>
                        <span class="m-node">${escapeHTML(cur.node)} · ${escapeHTML(cur.enemy)}</span>
                    </div>
                    <div class="m-timer-box">
                        <span class="m-eta" data-expiry="${cur.expiry}"></span>
                    </div>
                </div>
                ${nextSLine}
                ${upcomingRows ? `<div class="arby-next-title">${escapeHTML(t.arbitration.next)}</div>${upcomingRows}` : ""}
                <div class="arby-note">${escapeHTML(t.arbitration.tierNote)}</div>
            </div>
        </div>`;

    const group = box.querySelector(".arby-group");
    box.querySelector(".tier-header-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTierGroup(group);
    });
  } catch {
    box.style.display = "none";
  }
}

async function renderMissionList(forceRefetch = false) {
  const listArea = document.getElementById("fissures-list-area");
  if (!listArea) return;

  const t = TEXTS[state.currentLang];
  let allMissions = await fetchBestFissures(forceRefetch);
  const syncedNow = Date.now() - (globalThis._serverTimeOffset || 0);

  let validMissions = allMissions.filter(m => !m.expiry || (new Date(m.expiry) - syncedNow) > 0);

  if (validMissions.length === 0 && !forceRefetch) {
      allMissions = await fetchBestFissures(true);
      validMissions = allMissions.filter(m => !m.expiry || (new Date(m.expiry) - syncedNow) > 0);
  }

  allMissions = validMissions;

  const ocultas = await countHiddenFissures(syncedNow);
  const fBtn = document.getElementById("fissure-filters-toggle");
  if (fBtn) Object.assign(fBtn.dataset, { hidden: ocultas > 0 ? String(ocultas) : "",
    tooltip: ocultas > 0 ? (t.fissurePrefs?.hiddenCount || "{n}").replace("{n}", String(ocultas)) : "" });

  const tiersOrder = ["Lith", "Meso", "Neo", "Axi", "Requiem", "Omnia"];
  const tiersData = {
    Lith: [],
    Meso: [],
    Neo: [],
    Axi: [],
    Requiem: [],
    Omnia: [],
  };

  allMissions.forEach((m) => {
    let tName = m.tier;
    if (tName === "Vanguard") tName = "Axi";
    if (tiersData[tName]) tiersData[tName].push(m);
  });

  listArea.innerHTML = "";

  tiersOrder.forEach((tierName) => {
    const efficientMissions = tiersData[tierName];

    const groupDiv = document.createElement("div");
    groupDiv.className = `fissure-group collapsed${efficientMissions.length === 0 ? " is-empty" : ""}`;
    groupDiv.id = `group-${tierName.toLowerCase()}`;
    groupDiv.dataset.tier = tierName.toLowerCase();

    const headerBtn = document.createElement("button");
    headerBtn.className = "tier-header-btn";
    headerBtn.type = "button";
    headerBtn.innerHTML =
      `<span class="tier-name">${tierName}</span>` +
      `<span class="tier-count">${efficientMissions.length}</span>` +
      `<span class="arrow-icon">▼</span>`;
    headerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTierGroup(groupDiv);
    });

    const contentDiv = document.createElement("div");
    contentDiv.className = "tier-content";

    if (efficientMissions.length === 0) {
      contentDiv.innerHTML = `
            <div class="no-fissures-msg">
                <span class="warning-icon">⚠</span> ${escapeHTML(t.fissurePrefs.noneInTier)}
            </div>
        `;
    } else {
      let html = "";
      const normal = efficientMissions.filter((m) => !m.isSP);
      const sp = efficientMissions.filter((m) => m.isSP);

      const needSep = normal.length > 0 && sp.length > 0;
      if (normal.length > 0) {
        if (needSep) html += `<div class="path-sep">${escapeHTML(t.fissurePrefs.pathNormal)}</div>`;
        normal.forEach((m) => (html += renderMissionRow(m)));
      }
      if (sp.length > 0) {
        if (needSep) html += `<div class="path-sep is-sp">${escapeHTML(t.fissurePrefs.pathSteel)}</div>`;
        sp.forEach((m) => (html += renderMissionRow(m)));
      }
      contentDiv.innerHTML = html;
    }

    groupDiv.appendChild(headerBtn);
    groupDiv.appendChild(contentDiv);
    listArea.appendChild(groupDiv);
  });

  if (state.selectedRelic) {
    const tier = state.selectedRelic.split(" ")[0];
    highlightFissureTier(tier);
  }
}
