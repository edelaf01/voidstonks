import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML } from "../ui_components.js";
import { fetchInvasions } from "../../services/farms/fissures.service.js";

let renderGen = 0;

function formatItems(items) {
  if (!Array.isArray(items) || !items.length) return "";
  return items
    .map((it) => {
      const count = Number(it?.count) || 1;
      const name = String(it?.name || "").trim();
      if (!name) return "";
      return count > 1 ? `${count}x ${name}` : name;
    })
    .filter(Boolean)
    .join(", ");
}

function renderSide(faction, items, hot, sideLabel) {
  const reward = formatItems(items);
  const label = faction || sideLabel;
  const cls = hot ? "invasions-side invasions-side--hot" : "invasions-side";
  if (!reward) {
    return label
      ? `<span class="${cls}" title="${escapeHTML(sideLabel)}"><span class="invasions-faction">${escapeHTML(label)}</span></span>`
      : "";
  }
  return `<span class="${cls}" title="${escapeHTML(sideLabel)}"><span class="invasions-faction">${escapeHTML(label)}</span><span>${escapeHTML(reward)}</span></span>`;
}

function renderRow(inv, t) {
  const sides = Array.isArray(inv.importantSides) ? inv.importantSides : [];
  const attHot = sides.includes("attacker");
  const defHot = sides.includes("defender");
  const attHtml = renderSide(inv.attackerFaction, inv.attackerItems, attHot, t.sideAttacker);
  const defHtml = renderSide(inv.defenderFaction, inv.defenderItems, defHot, t.sideDefender);
  const sidesHtml = attHtml && defHtml
    ? `${attHtml}<span class="invasions-vs">${escapeHTML(t.vs)}</span>${defHtml}`
    : (attHtml || defHtml);

  const rawPct = Number(inv.completion);
  const pct = Number.isFinite(rawPct) ? Math.round(Math.max(0, Math.min(100, rawPct)) * 10) / 10 : 0;
  const pctText = `${pct}%`;
  const etaHtml = inv.eta ? `<span class="invasions-eta">${escapeHTML(inv.eta)}</span>` : "";

  return `<div class="invasions-row">`
    + `<span class="invasions-node">${escapeHTML(inv.node)}</span>`
    + `<div class="invasions-sides">${sidesHtml}</div>`
    + `<div class="invasions-prog" title="${escapeHTML(t.progress)}: ${pctText}">`
    + `<div class="invasions-bar" role="progressbar" aria-label="${escapeHTML(t.progress)}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">`
    + `<div class="invasions-bar-fill" style="width:${pct}%"></div>`
    + `</div>`
    + `<span class="invasions-pct">${pctText}</span>`
    + etaHtml
    + `</div>`
    + `</div>`;
}

export async function renderInvasionsBanner() {
  const container = document.getElementById("invasions-banner");
  if (!container) return;

  const gen = ++renderGen;
  let list;
  try {
    list = await fetchInvasions();
  } catch {
    list = [];
  }
  if (gen !== renderGen) return;

  if (!Array.isArray(list) || list.length === 0) {
    container.classList.add("hidden");
    container.innerHTML = "";
    return;
  }

  const t = (TEXTS[state.currentLang] || TEXTS.es).invasions;
  const rows = list.map((inv) => renderRow(inv, t)).join("");
  container.innerHTML = `<div class="invasions-head"><span>${escapeHTML(t.title)}</span></div><div class="invasions-list">${rows}</div>`;
  container.classList.remove("hidden");
}
