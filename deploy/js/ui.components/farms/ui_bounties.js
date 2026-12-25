import { state, saveAppState } from "../../state.js";
import { TEXTS, VANIA_NAMES, CHALLENGE_MAP } from "../../config.js";
import { fetchActiveBounties } from "../../services/farms/bounties.service.js";
import { escapeHTML, showToast } from "../ui_components.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { fmtRestante } from "../../utils/formato.js";
import {
  getViewPrefs,
  saveViewPrefs,
  getOptimalOverrides,
  isEffectiveOptimal,
  toggleOptimalOverride,
} from "../../services/farms/farms_prefs.service.js";
import { serverNow, isClockSynced } from "../../services/server_clock.service.js";
import {
  getAlarmPrefs,
  saveAlarmPrefs,
  addAlarmRule,
  removeAlarmRule,
  restoreAlarmRule,
  notificationState,
  requestNotifyPermission,
  evaluateAlarms,
  sendBrowserNotification,
  startAlarmWatcher,
  ruleChallenges,
  SPECIAL_TIER_VALUE,
} from "../../services/farms/alerts.service.js";
import { errorHtml } from "../ui_error.js";
import {
  FACTION_CONFIG,
  factionName,
  challengeLabel,
  translateMode,
  formatBountyTitle,
  getBountyMissionHtml,
  getTauGroupHtml,
} from "./ui_bounty_cards.js";

let bountyInterval = null;
let alarmPanelOpen = false;
// module level on purpose: as a local it reset on every render and the retry looped every ~5 s
let rotationReloadAt = 0;
let renderToken = 0;

export function toggleBountyDrawer(btn, drawerId) {
  const drawer = document.getElementById(drawerId);
  if (!drawer) return;
  const open = drawer.classList.toggle("open");
  btn.classList.toggle("open", open);
  btn.setAttribute("aria-expanded", String(open));
}

const ALARM_MISSION_TYPES = [
  "Exterminate",
  "Capture",
  "Defense",
  "Mobile Defense",
  "Survival",
  "Assassination",
  "Void Cascade",
  "Void Armageddon",
  "Void Flood",
  "Alchemy",
  "Mirror Defense",
  "Rescue",
  "Mayhem",
  "Racket",
  "Spy",
];

const FACTION_ALARM_OPTIONS = {
  any: { types: ALARM_MISSION_TYPES, special: null },
  Ostrons: { types: ["Exterminate", "Capture", "Defense", "Mobile Defense", "Rescue"], special: "NARMER" },
  "Solaris United": { types: ["Exterminate", "Capture", "Defense", "Mobile Defense"], special: "NARMER" },
  Entrati: { types: ["Exterminate", "Capture", "Defense", "Mobile Defense"], special: false },
  "The Holdfasts": { types: ["Void Cascade", "Void Armageddon", "Void Flood", "Exterminate", "Mobile Defense"], special: false },
  Cavia: { types: ["Exterminate", "Survival", "Assassination", "Alchemy", "Mirror Defense"], special: false },
  "The Hex": { types: ["Exterminate", "Capture", "Defense", "Survival", "Assassination", "Alchemy", "Mobile Defense"], special: "CODA" },
  Tau: { types: ["Assassination", "Void Cascade", "Mayhem", "Racket", "Spy", "Survival"], special: false },
};

function buildTierOptionsHtml(factionKey, t, selected) {
  const opts = FACTION_ALARM_OPTIONS[factionKey] || FACTION_ALARM_OPTIONS.any;
  let html = [1, 2, 3, 4, 5].map(
    (n) => `<option value="${n}" ${n === (selected ?? 4) ? "selected" : ""}>T${n}+</option>`,
  ).join("");
  if (opts.special !== false) {
    const label = opts.special || t.farmAlarms.tierSpecial;
    html += `<option value="${SPECIAL_TIER_VALUE}" ${selected === SPECIAL_TIER_VALUE ? "selected" : ""}>${escapeHTML(label)}</option>`;
  }
  return html;
}

function typeLabel(factionKey, type, t) {
  if (factionKey === "The Hex" && VANIA_NAMES[type]) return translateMode(VANIA_NAMES[type], t);
  return t.modes?.[type.toLowerCase()] || type;
}

function buildTypeOptionsHtml(factionKey, t, selected) {
  const opts = FACTION_ALARM_OPTIONS[factionKey] || FACTION_ALARM_OPTIONS.any;
  return [`<option value="any">${escapeHTML(t.farmAlarms.anyType)}</option>`]
    .concat(opts.types.map((type) => {
      const label = typeLabel(factionKey, type, t);
      return `<option value="${escapeHTML(type)}" ${type === selected ? "selected" : ""}>${escapeHTML(label)}</option>`;
    })).join("");
}

const CHALLENGE_PREFIXES = {
  "The Holdfasts": ["Zariman"],
  Cavia: ["EntratiLab"],
  "The Hex": ["Vania", "LichVania"],
};

function challengesForFaction(factionKey) {
  const entries = Object.entries(CHALLENGE_MAP);
  let filtered;
  if (factionKey === "any") {
    filtered = entries;
  } else {
    const prefixes = CHALLENGE_PREFIXES[factionKey];
    if (!prefixes) return [];
    filtered = entries.filter(([k]) => prefixes.some((p) => k.startsWith(p)));
  }
  return [...new Set(filtered.map(([, label]) => label.trim()))].sort();
}

function buildChallengeBoxHtml(factionKey, t, selected = []) {
  const labels = challengesForFaction(factionKey);
  if (labels.length === 0) return "";
  const checkboxes = labels.map((label) => `
      <label class="lfg-checkbox-wrapper">
          <input type="checkbox" class="farm-alarm-chal" value="${escapeHTML(label)}" ${selected.includes(label) ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(challengeLabel(label, t))}</span>
      </label>`).join("");
  return `
      <div class="alarm-challenge-title">${escapeHTML(t.farmAlarms.challenges)}</div>
      <div class="alarm-challenge-list">${checkboxes}</div>`;
}

function tierRuleLabel(minTier, t, factionKey) {
  if (minTier < SPECIAL_TIER_VALUE) return `T${minTier}+`;
  const special = FACTION_ALARM_OPTIONS[factionKey]?.special;
  return special || t.farmAlarms.tierSpecial;
}

function renderAlarmPanel(t) {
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
    browserRow = `<button type="button" class="dashed-btn alarm-notif-btn" id="farm-alarm-notif-btn">${escapeHTML(t.farmAlarms.browserBtn)}</button>`;
  }

  const factionOptions = [`<option value="any">${escapeHTML(t.farmAlarms.anyFaction)}</option>`]
    .concat(Object.keys(FACTION_CONFIG).map(
      (key) => `<option value="${escapeHTML(key)}">${escapeHTML(factionName(key, t))}</option>`,
    )).join("");

  const tierOptions = buildTierOptionsHtml("any", t);
  const typeOptions = buildTypeOptionsHtml("any", t);
  const challengeBox = buildChallengeBoxHtml("any", t);

  const bountyRules = prefs.rules.filter((r) => (r.kind || "bounty") === "bounty");
  const rulesHtml = bountyRules.length === 0
    ? `<div class="vs-empty alarm-no-rules">${escapeHTML(t.farmAlarms.noRules)}</div>`
    : bountyRules.map((r) => {
      const facName = r.faction === "any"
        ? t.farmAlarms.anyFaction
        : factionName(r.faction, t);
      const color = FACTION_CONFIG[r.faction]?.color || "#888";
      const ruleType = r.type || "any";
      const typeTxt = ruleType === "any"
        ? ""
        : ` · ${typeLabel(r.faction, ruleType, t)}`;
      const chals = ruleChallenges(r);
      let chalTxt = "";
      if (chals.length > 0) {
        const shown = chals.slice(0, 2).map((c) => challengeLabel(c, t)).join(", ");
        chalTxt = ` · ${shown}${chals.length > 2 ? ` +${chals.length - 2}` : ""}`;
      }
      return `
          <div class="alarm-rule" data-rule-id="${escapeHTML(r.id)}">
              <span class="alarm-rule-dot" style="background:${color};"></span>
              <span class="alarm-rule-desc">${escapeHTML(facName)} · ${escapeHTML(tierRuleLabel(r.minTier, t, r.faction))}${escapeHTML(typeTxt)}${escapeHTML(chalTxt)}</span>
              <button type="button" class="alarm-rule-del" title="${escapeHTML(t.farmAlarms.delete)}" aria-label="${escapeHTML(t.farmAlarms.delete)}">×</button>
          </div>`;
    }).join("");

  return `
      <div class="alarm-panel-title">${escapeHTML(t.farmAlarms.title)}</div>
      <div class="alarm-toggles">
          <label class="lfg-checkbox-wrapper">
              <input type="checkbox" id="farm-alarm-enable" ${prefs.enabled ? "checked" : ""}>
              <span class="lfg-label">${escapeHTML(t.farmAlarms.enable)}</span>
          </label>
          <label class="lfg-checkbox-wrapper">
              <input type="checkbox" id="farm-alarm-sound" ${prefs.sound ? "checked" : ""}>
              <span class="lfg-label">${escapeHTML(t.farmAlarms.sound)}</span>
          </label>
          ${browserRow}
      </div>
      <div class="alarm-builder">
          <select id="farm-alarm-faction" class="alarm-select" aria-label="${escapeHTML(t.farmAlarms.faction)}">${factionOptions}</select>
          <select id="farm-alarm-tier" class="alarm-select" aria-label="${escapeHTML(t.farmAlarms.minTier)}">${tierOptions}</select>
          <select id="farm-alarm-type" class="alarm-select" aria-label="${escapeHTML(t.farmAlarms.missionType)}">${typeOptions}</select>
          <button type="button" class="dashed-btn alarm-add-btn" id="farm-alarm-add">+ ${escapeHTML(t.farmAlarms.addRule)}</button>
      </div>
      <div class="alarm-challenge-box" id="farm-alarm-challenge-box" ${challengeBox ? "" : 'style="display:none;"'}>
          ${challengeBox}
      </div>
      <div class="alarm-rules-list">${rulesHtml}</div>
      <div class="alarm-future-note">${escapeHTML(t.farmAlarms.futureNote)}</div>
  `;
}

function handleAlarmHits(hits) {
  const t = TEXTS[state.currentLang];
  if (!hits || hits.length === 0) return;
  const lines = hits.slice(0, 4).map(({ item }) => {
    const facName = factionName(item.factionKey, t);
    const tierTxt = typeof item.tier === "string" ? item.tier : `T${item.tier}`;
    return `${facName}: ${formatBountyTitle(item, t)} (${tierTxt})`;
  });
  const more = hits.length > 4 ? ` +${hits.length - 4}` : "";
  const body = lines.join("\n") + more;
  sendBrowserNotification(`${t.farmAlarms.firedTitle}`, body);
  showToast(`<b>${escapeHTML(t.farmAlarms.firedTitle)}</b><br>${lines.map(escapeHTML).join("<br>")}${more}`, {
    tag: "farm-alarm",
    type: "success",
    duration: 30000,
    html: true,
  });
}

function bindAlarmPanel(container, t) {
  const panel = container.querySelector("#farm-alarm-panel");
  if (!panel) return;

  const refreshPanel = () => {
    panel.innerHTML = renderAlarmPanel(t);
    bindPanelControls();
    const btn = container.querySelector("#farm-alarms-btn");
    const prefs = getAlarmPrefs();
    const nBounty = prefs.rules.filter((r) => (r.kind || "bounty") === "bounty").length;
    if (btn) {
      btn.classList.toggle("active-filter", prefs.enabled && nBounty > 0);
      const count = btn.querySelector(".alarm-count");
      if (count) count.textContent = nBounty > 0 ? String(nBounty) : "";
    }
  };

  function bindPanelControls() {
    panel.querySelector("#farm-alarm-enable")?.addEventListener("change", (e) => {
      const prefs = getAlarmPrefs();
      prefs.enabled = e.target.checked;
      saveAlarmPrefs(prefs);
      if (prefs.enabled) startAlarmWatcher(fetchActiveBounties, handleAlarmHits);
      refreshPanel();
    });

    panel.querySelector("#farm-alarm-sound")?.addEventListener("change", (e) => {
      const prefs = getAlarmPrefs();
      prefs.sound = e.target.checked;
      saveAlarmPrefs(prefs);
    });

    panel.querySelector("#farm-alarm-notif-btn")?.addEventListener("click", async () => {
      await requestNotifyPermission();
      refreshPanel();
    });

    panel.querySelector("#farm-alarm-faction")?.addEventListener("change", (e) => {
      const facKey = e.target.value;
      const tierSel = panel.querySelector("#farm-alarm-tier");
      const typeSel = panel.querySelector("#farm-alarm-type");
      if (tierSel) {
        const prevTier = Number(tierSel.value) || 4;
        tierSel.innerHTML = buildTierOptionsHtml(facKey, t, prevTier);
      }
      if (typeSel) {
        const prevType = typeSel.value;
        typeSel.innerHTML = buildTypeOptionsHtml(facKey, t, prevType);
      }
      const chalBox = panel.querySelector("#farm-alarm-challenge-box");
      if (chalBox) {
        const prevChecked = Array.from(chalBox.querySelectorAll(".farm-alarm-chal:checked")).map((el) => el.value);
        const html = buildChallengeBoxHtml(facKey, t, prevChecked);
        chalBox.innerHTML = html;
        chalBox.style.display = html ? "" : "none";
      }
    });

    panel.querySelector("#farm-alarm-add")?.addEventListener("click", () => {
      const faction = panel.querySelector("#farm-alarm-faction")?.value || "any";
      const minTier = Number(panel.querySelector("#farm-alarm-tier")?.value) || 1;
      const type = panel.querySelector("#farm-alarm-type")?.value || "any";
      const chalBox = panel.querySelector("#farm-alarm-challenge-box");
      const challenges = chalBox && chalBox.style.display !== "none"
        ? Array.from(chalBox.querySelectorAll(".farm-alarm-chal:checked")).map((el) => el.value)
        : [];
      const added = addAlarmRule({ kind: "bounty", faction, minTier, type, challenges });
      if (!added) {
        showToast(t.farmAlarms.dupRule, { tag: "farm-alarm-dup", duration: 4000 });
        return;
      }
      showToast(t.farmAlarms.added);
      const prefs = getAlarmPrefs();
      if (!prefs.enabled) {
        prefs.enabled = true;
        saveAlarmPrefs(prefs);
      }
      startAlarmWatcher(fetchActiveBounties, handleAlarmHits);
      refreshPanel();
    });

    panel.querySelectorAll(".alarm-rule-del").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.closest(".alarm-rule")?.dataset.ruleId;
        const removed = id ? removeAlarmRule(id) : null;
        refreshPanel();
        if (removed) {
          const u = TEXTS[state.currentLang].undo;
          showToast(u.alarmRemoved, {
            tag: "undo-alarm-rule",
            action: {
              label: u.label,
              onClick: () => {
                restoreAlarmRule(removed.rule, removed.index);
                refreshPanel();
              },
            },
          });
        }
      });
    });
  }

  bindPanelControls();

  container.querySelector("#farm-alarms-btn")?.addEventListener("click", () => {
    alarmPanelOpen = !alarmPanelOpen;
    panel.classList.toggle("collapsed", !alarmPanelOpen);
  });
}

function buildHeaderHtml(t) {
  const alarmPrefs = getAlarmPrefs();
  const nBounty = alarmPrefs.rules.filter((r) => (r.kind || "bounty") === "bounty").length;
  const alarmActive = alarmPrefs.enabled && nBounty > 0;

  return `
      <div class="farms-header">
          <div class="farms-title">
            <span id="lbl-fast-farms-title">${escapeHTML(t.lblFastFarms || "Active Farms")}</span>
            <span class="info-icon" id="bounties-guide-icon" tabindex="0" role="button" aria-label="${escapeHTML(t.controls.ayuda)}" data-key-click data-tooltip="${escapeHTML(t.fastFarmGuide || "")}">ℹ️</span>
          </div>
          <div class="farms-actions">
              <div class="farm-segment" role="group">
                <button type="button" class="farm-seg-btn ${state.showAllFarms ? "" : "active"}"
                  data-showall="0" aria-pressed="${state.showAllFarms ? "false" : "true"}">
                  ${escapeHTML(t.lblOptimalOnly || "Optimal")}
                </button>
                <button type="button" class="farm-seg-btn ${state.showAllFarms ? "active" : ""}"
                  data-showall="1" aria-pressed="${state.showAllFarms ? "true" : "false"}">
                  ${escapeHTML(t.lblShowAll || "All")}
                </button>
              </div>
              <button type="button" id="farm-alarms-btn" class="farm-action-btn ${alarmActive ? "active-filter" : ""}"
                aria-expanded="${alarmPanelOpen ? "true" : "false"}" title="${escapeHTML(t.farmAlarms.toggle)}">
                <span class="farm-btn-label">${escapeHTML(t.farmAlarms.toggle)}</span>
                <span class="alarm-count">${nBounty > 0 ? nBounty : ""}</span>
              </button>
          </div>
      </div>
      <div id="farm-alarm-panel" class="farm-alarm-panel ${alarmPanelOpen ? "" : "collapsed"}">
          ${renderAlarmPanel(t)}
      </div>
  `;
}

function buildChipbarHtml(groups, viewPrefs, t) {
  const chips = Object.keys(groups).map((key) => {
    const cfg = FACTION_CONFIG[key] || { name: key, color: "#fff" };
    const hidden = viewPrefs.hiddenFactions.includes(key);
    return `
        <button type="button" class="farm-chip ${hidden ? "off" : ""}" aria-pressed="${!hidden}" data-faction="${escapeHTML(key)}" style="--chip-color:${cfg.color};">
            ${escapeHTML(factionName(key, t))} <span class="chip-count">${groups[key].length}</span>
        </button>`;
  }).join("");
  return chips ? `<div class="farm-chipbar">${chips}</div>` : "";
}

const STALE_GRACE_MS = 2 * 60 * 1000;

function staleSince(bounties, expiry) {
  const margin = isClockSynced() ? 0 : 5 * 60 * 1000;
  const late = serverNow() - expiry - margin;
  if (!(late >= 0)) return 0;
  if (bounties.fromCache) return bounties.ts || expiry;
  return late > STALE_GRACE_MS ? expiry : 0;
}

function staleText(since, t) {
  const elapsed = Math.max(0, serverNow() - since);
  return elapsed < 3600000
    ? t.lichWeapons.staleMinutes.replace("{n}", String(Math.max(1, Math.floor(elapsed / 60000))))
    : t.lichWeapons.staleHours.replace("{n}", String(Math.floor(elapsed / 3600000)));
}

function staleNoticeHtml(bounties, t) {
  const since = staleSince(bounties, new Date(bounties[0]?.expiry).getTime());
  if (!since) return "";
  return `
      <div class="state-error">
        <span class="warning-icon">⚠</span>
        <div><strong>${escapeHTML(staleText(since, t))}</strong></div>
        <button type="button" class="state-retry" id="farm-stale-retry">${escapeHTML(t.btnRetry)}</button>
      </div>`;
}

export function stopBountyTimers() {
  if (bountyInterval) clearInterval(bountyInterval);
  bountyInterval = null;
}

export async function renderBountiesTab(force = false) {
  const container = document.getElementById("bounties-list-container");
  if (!container) return;

  const myTurn = ++renderToken;
  stopBountyTimers();

  const t = TEXTS[state.currentLang];
  const headerHTML = buildHeaderHtml(t);

  container.innerHTML = `
      ${headerHTML}
      <div class="farm-loading">
         <div class="spinner"></div>
         <div>${escapeHTML(t.loadingWorldstate || "Loading Worldstate...")}</div>
      </div>`;
  bindAlarmPanel(container, t);

  let allBounties;
  try {
    allBounties = await fetchActiveBounties(force);
  } catch (err) {
    if (myTurn !== renderToken) return;
    container.innerHTML = `${headerHTML}${errorHtml(t.msgBountiesError, t.btnRetry)}`;
    bindAlarmPanel(container, t);
    bindHeaderButtons(container);
    container.querySelector(".state-retry")?.addEventListener("click", () => renderBountiesTab(true));
    return;
  }
  if (myTurn !== renderToken) return;

  handleAlarmHits(evaluateAlarms("bounty", allBounties));
  if (getAlarmPrefs().enabled) startAlarmWatcher(fetchActiveBounties, handleAlarmHits);

  const staleHtml = staleNoticeHtml(allBounties, t);
  const optOverrides = getOptimalOverrides();
  const tauFornax = allBounties.find((b) => b.fornax);
  const visibleBounties = state.showAllFarms
    ? allBounties.filter((b) => !b.fornax)
    : allBounties.filter((b) => isEffectiveOptimal(b, optOverrides));

  const viewPrefs = getViewPrefs();
  const hasVisibleTau = !viewPrefs.hiddenFactions.includes("Tau") && Boolean(tauFornax?.fornax.length);

  let emptyPickerHtml = "";
  if (!visibleBounties || visibleBounties.length === 0) {
    if (!state.showAllFarms && allBounties.length > 0) {
      emptyPickerHtml = `
          <div class="vs-empty optimal-empty">
            <div class="optimal-empty-title">${escapeHTML(t.optimalPicker.emptyTitle)}</div>
            <div class="optimal-empty-desc">${escapeHTML(t.optimalPicker.emptyDesc)}</div>
            <button type="button" class="dashed-btn optimal-empty-btn" id="farm-goto-all">${escapeHTML(t.optimalPicker.btnShowAll)}</button>
          </div>`;
    } else if (!hasVisibleTau) {
      emptyPickerHtml = `
          <div class="vs-empty no-fissures-msg">
            <span class="warning-icon">ℹ</span>
            <div>
              <strong>${escapeHTML(state.showAllFarms ? (t.msgNoBountiesAllTitle || t.msgNoBountiesTitle) : (t.msgNoBountiesTitle || "No optimal missions active."))}</strong><br>
              <small>${escapeHTML(t.msgNoBountiesEmpty)}</small>
            </div>
          </div>`;
    }
  }

  const groups = {};
  visibleBounties.forEach((b) => {
    if (!groups[b.factionKey]) groups[b.factionKey] = [];
    groups[b.factionKey].push(b);
  });

  const expiryTimes = [];
  let html = headerHTML + staleHtml + emptyPickerHtml + buildChipbarHtml(groups, viewPrefs, t);

  for (const [key, missions] of Object.entries(groups)) {
    if (viewPrefs.hiddenFactions.includes(key)) continue;
    const config = FACTION_CONFIG[key] || { name: key, color: "#fff" };
    missions.sort((a, b) => {
      if (b.standing !== a.standing) return b.standing - a.standing;
      if (typeof b.tier === "number" && typeof a.tier === "number")
        return b.tier - a.tier;
      return 0;
    });

    const expiryId = `timer-${key.replaceAll(/\s+/g, "")}`;
    if (missions[0]?.expiry) {
      expiryTimes.push({ id: expiryId, at: new Date(missions[0].expiry).getTime() });
    }

    const isCollapsed = viewPrefs.collapsed.includes(key);
    const topStanding = missions[0]?.standing || 0;

    html += `
        <div class="faction-group ${isCollapsed ? "collapsed" : ""}" data-faction="${escapeHTML(key)}">
            <div class="faction-header faction-header-btn" style="border-left-color: ${config.color};" role="button" tabindex="0">
                <span class="faction-name" style="color: ${config.color};">${escapeHTML(factionName(key, t))}
                  <span class="faction-count">${missions.length}</span>
                  <span class="faction-top-standing">+${topStanding}</span>
                </span>
                <span class="faction-header-right">
                  <span id="${expiryId}" class="faction-timer">--:--:--</span>
                  <span class="arrow-icon">▼</span>
                </span>
            </div>
            <div class="faction-body">`;

    if (key === "Ostrons") {
      html += `
        <div class="farm-tip">
          <strong class="farm-tip-title">${escapeHTML(t.ayaStrategyTitle || "AYA STRATEGY (TEAM)")}</strong>
          <span>${escapeHTML(t.ayaStrategyBody || "")}</span>
        </div>`;
    }
    missions.forEach((m, index) => {
      html += getBountyMissionHtml(m, index, key, config.color, isEffectiveOptimal(m, optOverrides), t);
    });
    html += `</div></div>`;
  }

  if (!groups.Tau && !viewPrefs.hiddenFactions.includes("Tau") && tauFornax?.fornax.length) {
    expiryTimes.push({ id: "timer-Tau", at: new Date(tauFornax.expiry).getTime() });
    html += getTauGroupHtml(tauFornax.fornax, viewPrefs.collapsed.includes("Tau"), t);
  } else if (!groups.Tau && !viewPrefs.hiddenFactions.includes("Tau")) {
    const tauConfig = FACTION_CONFIG.Tau;
    html += `
        <div class="faction-group" data-faction="Tau">
            <div class="faction-header" style="border-left-color: ${tauConfig.color};">
                <span class="faction-name" style="color: ${tauConfig.color};">${escapeHTML(factionName("Tau", t))}</span>
            </div>
            <div class="faction-body">
                <div class="farm-tip">${escapeHTML(t.bountiesTauPending || "")}</div>
            </div>
        </div>`;
  }

  container.innerHTML = html;
  bindAlarmPanel(container, t);
  bindHeaderButtons(container);
  container.querySelector("#farm-goto-all")?.addEventListener("click", () => {
    state.showAllFarms = true;
    saveAppState();
    renderBountiesTab();
  });

  container.querySelectorAll(".optimal-star").forEach((star) => {
    star.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleOptimalOverride(star.dataset.optkey, star.dataset.opt === "1");
      renderBountiesTab();
    });
  });

  container.querySelectorAll(".farm-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.faction;
      const prefs = getViewPrefs();
      const idx = prefs.hiddenFactions.indexOf(key);
      if (idx === -1) prefs.hiddenFactions.push(key);
      else prefs.hiddenFactions.splice(idx, 1);
      saveViewPrefs(prefs);
      renderBountiesTab();
    });
  });

  container.querySelectorAll(".faction-header-btn").forEach((header) => {
    const toggle = () => {
      const group = header.closest(".faction-group");
      const key = group?.dataset.faction;
      if (!group || !key) return;
      group.classList.toggle("collapsed");
      const prefs = getViewPrefs();
      const idx = prefs.collapsed.indexOf(key);
      if (group.classList.contains("collapsed") && idx === -1) prefs.collapsed.push(key);
      else if (!group.classList.contains("collapsed") && idx !== -1) prefs.collapsed.splice(idx, 1);
      saveViewPrefs(prefs);
    };
    header.addEventListener("click", toggle);
    header.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
    });
  });

  // at zero it must refetch: 5 s margin waits for the worldstate to publish the new rotation
  const updateTimers = () => {
    const now = serverNow();
    let anyExpired = false;

    const margin = isClockSynced() ? 0 : 5 * 60 * 1000;

    expiryTimes.forEach((item) => {
      const el = document.getElementById(item.id);
      if (!el) return;
      const diff = item.at - now;
      if (diff <= -margin) {
        anyExpired = true;
        const since = staleSince(allBounties, item.at);
        el.textContent = since ? staleText(since, t) : (t.lblRotating || "ROTATING...");
        el.classList.add("expired");
        return;
      }
      el.classList.remove("expired");
      el.classList.toggle("urgent", diff < 3600000);
      el.textContent = `${t.lblEndsIn || "Ends:"} ${fmtRestante(diff, { dias: false, desde: "h" })}`;
    });

    if (!anyExpired) return;
    const ts = Date.now();
    if (ts < rotationReloadAt) return;
    rotationReloadAt = ts + 30000;
    setTimeout(() => {
      if (myTurn !== renderToken) return;
      if (state.activeTab === "bounties") renderBountiesTab(true);
    }, 5000);
  };

  updateTimers();
  bountyInterval = setInterval(updateTimers, 1000);
}

function bindHeaderButtons(container) {
  container.querySelector("#farm-stale-retry")?.addEventListener("click", () => renderBountiesTab(true));
  container.querySelectorAll(".farm-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.showall === "1";
      if (next === state.showAllFarms) return;
      state.showAllFarms = next;
      saveAppState();
      renderBountiesTab();
    });
  });
}

exposeGlobals({
  toggleFarmsFilter: () => {
    state.showAllFarms = !state.showAllFarms;
    saveAppState();
    renderBountiesTab();
  },
  toggleBountyDrawer,
}, "ui.components/farms/ui_bounties.js");

setTimeout(() => {
  const prefs = getAlarmPrefs();
  if (prefs.enabled && prefs.rules.length > 0) {
    startAlarmWatcher(fetchActiveBounties, handleAlarmHits);
  }
}, 8000);
