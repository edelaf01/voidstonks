import { state } from "../../state.js";
import {
  AVAILABLE_MISSION_TYPES,
  ARBY_MISSION_TYPES,
  FISSURE_PLANETS,
  FISSURE_TIERS,
} from "../../assets/fissure_catalogs.js";
import { TEXTS } from "../../config.js";
import {
  saveFissurePrefs,
  getObservedMissionTypes,
  RAILJACK_MISSION_TYPES,
} from "../../services/farms/fissures.service.js";
import {
  getAlarmPrefs,
  notificationState,
  ARBY_TIER_ORDER,
} from "../../services/farms/alerts.service.js";
import { escapeHTML } from "../ui_components.js";

function mergeWithObserved(baseList, observed) {
  return [...new Set([...baseList, ...observed])].sort((a, b) => a.localeCompare(b));
}

export function renderFissureAlarmToggles(t) {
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
      <label class="lfg-checkbox-wrapper">
          <input type="checkbox" id="fissure-alarm-list-filter" ${prefs.fissureUseListFilter ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.fissureAlarms.useListFilter)}</span>
      </label>
      ${browserRow}`;
}

export function renderFissureFiltersPanel(prefs) {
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

export function renderFissureAlarmRules(t) {
  const rules = getAlarmPrefs().rules.filter((r) => r.kind === "fissure" || r.kind === "arbitration");
  if (rules.length === 0) {
    return `<div class="vs-empty alarm-no-rules">${escapeHTML(t.fissureAlarms.noRules)}</div>`;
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
            <button type="button" class="alarm-rule-del" title="${escapeHTML(t.fissureAlarms.delete)}" aria-label="${escapeHTML(t.fissureAlarms.delete)}">×</button>
        </div>`;
  }).join("");
}

export function readAndSaveFissurePrefsFromPanel(filtersPanel) {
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
