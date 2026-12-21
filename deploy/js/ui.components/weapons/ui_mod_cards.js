import { escapeHTML } from "../../utils/escape_html.js";

function dataAttrs(attrs) {
  if (!attrs) return "";
  return Object.entries(attrs)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => ` data-${escapeHTML(k)}="${escapeHTML(String(v))}"`)
    .join("");
}

export function renderModCard({
  name,
  img,
  active,
  locked = false,
  cardData,
  rankKey,
  rankMod,
  rank,
  maxRank,
  rankText,
  downAria,
  upAria,
  badge = "",
  badgeAccent = false,
}) {
  const isActive = Boolean(active);
  const cardCls = `br-mod-card${isActive ? " is-active" : ""}${locked ? " is-locked" : ""}`;
  const badgeHtml = badge
    ? `<span class="br-mod-badge${badgeAccent ? " is-accent" : ""}">${escapeHTML(badge)}</span>`
    : "";
  const downDisabled = !isActive || rank <= 0 ? " disabled" : "";
  const upDisabled = !isActive || rank >= maxRank ? " disabled" : "";
  const rankBase = dataAttrs({ "br-rank": rankKey, "br-mod": rankMod });

  return `<div class="${cardCls}"><button type="button" class="br-mod-card-btn" aria-pressed="${isActive ? "true" : "false"}"${dataAttrs(cardData)}${locked ? " disabled" : ""}><img class="br-mod-img" src="${escapeHTML(img)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='assets/mod.svg'"><span class="br-mod-name">${escapeHTML(name)}</span>${badgeHtml}</button><div class="br-mod-rank"><button type="button" class="br-rank-btn"${rankBase} data-br-step="-1" aria-label="${escapeHTML(downAria)}"${downDisabled}>&#8722;</button><span class="br-mod-rank-val">${escapeHTML(rankText)}</span><button type="button" class="br-rank-btn"${rankBase} data-br-step="1" aria-label="${escapeHTML(upAria)}"${upDisabled}>+</button></div></div>`;
}

export function renderModGroup({ label, ariaLabel, cards, single = false, extraHtml = "" }) {
  const headHtml = label ? `<span class="br-label">${escapeHTML(label)}</span>` : "";
  const gridCls = single ? "br-mod-single" : "br-mod-grid";
  const groupLabel = ariaLabel || label || "";
  const roleAttr = groupLabel ? ` role="group" aria-label="${escapeHTML(groupLabel)}"` : "";
  const bodyHtml = cards.map(renderModCard).join("");
  return `<div class="br-mod-block">${headHtml}<div class="${gridCls}"${roleAttr}>${bodyHtml}</div>${extraHtml}</div>`;
}
