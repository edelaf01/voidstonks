import { VANIA_NAMES } from "../../config.js";
import { escapeHTML } from "../ui_components.js";
import { farmLinkHtml } from "../../utils/farm_links.js";
import { optimalKey } from "../../services/farms/farms_prefs.service.js";

const TIER_COLORS = {
  NARMER: "#ffaa00",
  CODA: "#ff4d4d",
  6: "#ff4d4d",
  5: "#ffcc00",
};

export const FACTION_CONFIG = {
  "The Holdfasts": { name: "Zariman (Ten Zero)", color: "#d4af37" },
  Cavia: { name: "Sanctum Anatomica (Cavia)", color: "#a545e0" },
  "The Hex": { name: "Höllvania (1999)", color: "#42f56c" },
  Ostrons: { name: "Cetus (Aya Farm)", color: "#d6b07c" },
  "Solaris United": { name: "Fortuna (Solaris)", color: "#00e5ff" },
  Entrati: { name: "Necralisk (Entrati)", color: "#ffaa00" },
  Tau: { name: "Tau (Fornax)", color: "#9fb4ff" },
};

export function factionName(key, t) {
  return t?.bountyFactions?.[key] || FACTION_CONFIG[key]?.name || key;
}

export function challengeLabel(label, t) {
  return t?.bountyChallenges?.[label] || label;
}

export function translateMode(raw, t) {
  return t?.vaniaModes?.[raw] || t?.modes?.[String(raw || "").toLowerCase()] || raw;
}

function formatTechType(m, t) {
  const raw = m.factionKey === "The Hex"
    ? (VANIA_NAMES[m.technicalType] || m.technicalType)
    : m.technicalType;
  return translateMode(raw, t);
}

export function formatBountyTitle(m, t) {
  const raw = String(m.type || "");
  const bl = t?.bountyLabels || {};
  if (/^coda bounty\s*\/\s*antivirus$/i.test(raw)) return bl.codaAntivirus || raw;
  if (/^capture antivirus$/i.test(raw)) return bl.captureAntivirus || raw;
  const allyMatch = /^(.+?)'s Bounty \((.+)\)$/.exec(raw);
  if (allyMatch) {
    const tpl = bl.allyBounty || "{ally}'s Bounty ({type})";
    return tpl.replace("{ally}", allyMatch[1]).replace("{type}", translateMode(allyMatch[2], t));
  }
  const tierMatch = /^Bounty Tier (.+)$/.exec(raw);
  if (tierMatch) {
    const tpl = bl.bountyTier || "Bounty Tier {tier}";
    return tpl.replace("{tier}", tierMatch[1]);
  }
  const nodeMatch = /^(.+?) \((.+)\)$/.exec(raw);
  if (nodeMatch) {
    const translated = translateMode(nodeMatch[1], t);
    if (translated !== nodeMatch[1]) return `${translated} (${nodeMatch[2]})`;
  }
  return translateMode(raw, t);
}

function getTierColor(tier) {
  return TIER_COLORS[tier] ?? (tier >= 3 ? "#00ccff" : "#888");
}

function getLevelDisplay(m, t) {
  const bl = t?.bountyLabels || {};
  const lvl = bl.lvl || "Lvl";
  if (m.isDual) {
    return `
      <div class="bounty-levels">
        <span class="bounty-lvl">${escapeHTML(lvl)} ${m.level}<b class="bounty-standing">+${m.standing}</b></span>
        <span class="bounty-lvl-sep">|</span>
        <span class="bounty-lvl is-sp">SP ${m.levelSP}<b class="bounty-standing">+${m.standingSP}</b></span>
      </div>`;
  }
  const tag = m.isSP ? (bl.steelPath || "STEEL PATH") : (bl.normalPath || "NORMAL PATH");
  return `
      <div class="bounty-levels">
        <span class="bounty-lvl ${m.isSP ? "is-sp" : ""}">${escapeHTML(tag)} · ${escapeHTML(lvl)} ${m.level}<b class="bounty-standing">+${m.standing}</b></span>
      </div>`;
}

function getRewardsContent(m, t) {
  if (!m.detailedRewards) {
    const rewardListHtml = m.rewards.map((r) => `<li class="drop-item">${farmLinkHtml(r)}</li>`).join("");
    return `<ul class="drop-list">${rewardListHtml}</ul>`;
  }
  const stageLbl = t?.bountyLabels?.stage || "STAGE";
  return m.detailedRewards.map((stage) => {
    const rows = stage.drops.map((d) => {
      const ayaClass = d.name.includes("Aya") ? "drop-aya" : "";
      return `<div class="drop-row"><span class="drop-name ${ayaClass}">${farmLinkHtml(d.name)}</span><span class="drop-chance">${d.chance.toFixed(2)}%</span></div>`;
    }).join("");
    return `<div class="stage-container"><div class="stage-header">${escapeHTML(stageLbl)} ${stage.stage}</div><div class="stage-content">${rows}</div></div>`;
  }).join("");
}

function getTierBadgeHtml(m, tierColor, t) {
  if (m.hideTier) return "";
  const tierLabel = m.tier;
  const special = m.tier === 6 || m.tier === "NARMER";
  const tierLbl = t?.bountyLabels?.tier || "TIER";
  const label = typeof tierLabel === "string" ? tierLabel : `${tierLbl} ${tierLabel}`;
  return `<span class="tier-badge ${special ? "relic-special" : ""}" style="--tier-color:${tierColor};">${escapeHTML(label)}</span>`;
}

export function getBountyMissionHtml(m, index, key, color, isOpt, t) {
  const uniqueId = `drops-${key}-${index}`.replaceAll(/\s+/g, "");
  const tierColor = getTierColor(m.tier);
  const levelDisplay = getLevelDisplay(m, t);
  const rewardsContent = getRewardsContent(m, t);
  const tierBadgeHtml = getTierBadgeHtml(m, tierColor, t);
  const spClass = m.isSP || m.isDual ? "is-sp" : "";
  const optimalClass = isOpt ? "optimal-farm" : "";
  const starTip = isOpt ? t.optimalPicker.unmarkTip : t.optimalPicker.markTip;
  const starHtml = `
      <button type="button" class="optimal-star ${isOpt ? "on" : ""}"
        data-optkey="${escapeHTML(optimalKey(m))}" data-opt="${isOpt ? "1" : "0"}"
        title="${escapeHTML(starTip)}" aria-label="${escapeHTML(starTip)}">${isOpt ? "★" : "☆"}</button>`;
  const conditionHtml = m.condition
    ? `<div class="bounty-condition"><span class="bounty-condition-tag">${escapeHTML(t.lblChallenge || "CHALLENGE")}</span>${escapeHTML(challengeLabel(m.condition, t))}</div>`
    : "";
  const techType = formatTechType(m, t);
  const bountyTitle = formatBountyTitle(m, t);

  return `
    <div class="bounty-wrapper ${spClass} ${optimalClass}">
        <div class="bounty-header-row">
            <div class="bounty-info">
               <div class="bounty-type">
                  <span class="bounty-tech">${escapeHTML(techType)}</span>
                  ${tierBadgeHtml}
                  <span class="bounty-name">${escapeHTML(bountyTitle)}</span>
                </div>
                ${levelDisplay}
                ${conditionHtml}
            </div>
            <div class="bounty-side-actions">
                ${starHtml}
                <button type="button" class="bounty-rewards-btn" style="--reward-color:${color};" aria-expanded="false" onclick="globalThis.toggleBountyDrawer(this, '${uniqueId}')">
                    ${escapeHTML(t.lblViewRewards || "REWARDS")}
                </button>
            </div>
        </div>
        <div id="${uniqueId}" class="bounty-drops-drawer">${rewardsContent}</div>
    </div>`;
}

const TAU_ZONES = ["casino", "docks", "junkyard"];

function tauChallengeText(raw, t) {
  let key = String(raw || "").replace(/^Tau/, "");
  for (const cut of ["Easy", "VeryHard", "Hard", "Challenge"]) {
    const i = key.indexOf(cut);
    if (i > 0) {
      key = key.slice(0, i);
      break;
    }
  }
  return t?.tauChallenges?.[key] || key.replaceAll(/([a-z])([A-Z])/g, "$1 $2");
}

function getTauRowHtml(b, t) {
  const unconfirmed = b.tier == null;
  const tierHtml = unconfirmed ? "" : getTierBadgeHtml({ tier: b.tier }, getTierColor(b.tier), t);
  const detailHtml = unconfirmed
    ? `<div class="alarm-future-note">${escapeHTML(t.tauChallengeUnconfirmed || "")}</div>`
    : `<div class="bounty-condition"><span class="bounty-condition-tag">${escapeHTML(t.lblChallenge || "CHALLENGE")}</span>${escapeHTML(tauChallengeText(b.challenge, t))}</div>`;
  return `
    <div class="bounty-wrapper">
        <div class="bounty-header-row">
            <div class="bounty-info">
                <div class="bounty-type">
                  <span class="bounty-tech">${escapeHTML(translateMode(b.missionType, t))}</span>
                  ${tierHtml}
                </div>
                ${detailHtml}
            </div>
        </div>
    </div>`;
}

export function getTauGroupHtml(fornax, isCollapsed, t) {
  const cfg = FACTION_CONFIG.Tau;
  const zonesHtml = TAU_ZONES.map((zone) => {
    const rows = fornax.filter((b) => b.zone === zone);
    if (rows.length === 0) return "";
    return `<div class="stage-header">${escapeHTML(t.tauZones?.[zone] || zone)}</div>${rows.map((b) => getTauRowHtml(b, t)).join("")}`;
  }).join("");
  return `
        <div class="faction-group ${isCollapsed ? "collapsed" : ""}" data-faction="Tau">
            <div class="faction-header faction-header-btn" style="border-left-color: ${cfg.color};" role="button" tabindex="0">
                <span class="faction-name" style="color: ${cfg.color};">${escapeHTML(factionName("Tau", t))}
                  <span class="faction-count">${fornax.length}</span>
                </span>
                <span class="faction-header-right">
                  <span id="timer-Tau" class="faction-timer">--:--:--</span>
                  <span class="arrow-icon">▼</span>
                </span>
            </div>
            <div class="faction-body">${zonesHtml}</div>
        </div>`;
}
