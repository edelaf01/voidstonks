import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { getPriceValue, MEMORY_CACHE } from "../../services/market/prices.service.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { getItemIcon, getRequiredCount, getSetName } from "../../utils/ui_utils.js";
import { esPiezaGuardable } from "../../utils/inventory/pieza_guardable.js";
import { generateDotsHtml } from "../ui_tooltips.js";
import { getPartDucats, formatDucatRatio } from "./ui_ducanator.js";
import { avisa } from "../../utils/ganchos.js";

function piezasDelGrupo(setName) {
  if (setName !== "Otros") {
    return state.setsDatabase?.[setName] || globalThis.setPartsCache?.get(setName) || [];
  }
  return Object.entries(state.primeInventory)
    .filter(([name, qty]) => (qty > 0 || state.settings?.showEmptyPrime) && esPiezaGuardable(name) && getSetName(name) === "Otros")
    .map(([name]) => name)
    .sort((a, b) => a.length - b.length);
}

function pidePrecioPieza(partName) {
  const safeId = partName.replaceAll(/[^a-zA-Z0-9]/g, "");
  getPriceValue(partName, getSlug(partName)).then((price) => {
    const badgeEl = document.getElementById(`price-p-${safeId}`);
    if (badgeEl) {
      badgeEl.innerHTML = `${price} <span class="plat-icon-inline"></span>`;
      badgeEl.classList.remove("price-loading-blink");
    }
    const ratioEl = document.getElementById(`ratio-p-${safeId}`);
    if (ratioEl) ratioEl.innerHTML = formatDucatRatio(getPartDucats(partName), price);
    avisa("precio-pieza");
  });
}

function filaHtml(setName, partName, dotsPlaceholder) {
  const invT = TEXTS[state.currentLang].inventory;
  const qty = Number.parseInt(state.primeInventory[partName], 10) || 0;
  const safeId = partName.replaceAll(/[^a-zA-Z0-9]/g, "");
  const shortName = partName.replace(setName, "").trim() || (TEXTS[state.currentLang].lblBlueprint || "Blueprint");
  const requiredCount = getRequiredCount(setName, partName);
  const dotsHtml = generateDotsHtml(qty, requiredCount);

  return `
  <div class="inv-row-mini">
    <div class="row-main"${setName === "Otros" ? "" : ` data-action="open-set-detail" data-setname="${escapeHTML(setName)}" style="cursor:pointer;"`}>
      ${(() => {
      const partIcon = getItemIcon(partName);
      return partIcon
        ? `<img src="${partIcon}" class="item-icon-mini" loading="lazy" onerror="this.style.visibility='hidden'">`
        : `<span class="item-icon-mini" style="visibility:hidden;" aria-hidden="true"></span>`;
    })()}
       <div class="name-column">
         <span class="part-name">${escapeHTML(shortName)}</span>
         <div class="inv-dots-row">
         ${dotsPlaceholder}
         <div class="live-tracker" data-part="${escapeHTML(partName)}" data-req="${requiredCount}">
            ${dotsHtml}
         </div>
         </div>
      </div>
    </div>

    <div class="row-info">
       <a href="https://warframe.market/items/${getSlug(partName)}" target="_blank" rel="noopener noreferrer" class="market-link-icon-mini" data-tooltip="${escapeHTML(invT.setTipMarketParte)}" aria-label="${escapeHTML((invT.cardTipMarketSet || "").replace("{set}", partName))}" onclick="event.stopPropagation()">↗</a>
       <span class="ratio-tag" id="ratio-p-${safeId}" data-tooltip="${escapeHTML((TEXTS[state.currentLang].ducanator || {}).effTitle || "Ducados por platino")}">${(() => {
      const dv = getPartDucats(partName);
      const cached = globalThis.MEMORY_CACHE?.get(getSlug(partName));
      const p = (cached !== undefined && !Number.isNaN(Number.parseInt(cached, 10))) ? Number.parseInt(cached, 10) : null;
      return p !== null ? formatDucatRatio(dv, p) : "";
    })()}</span>
       <span class="price-badge-small" id="price-p-${safeId}" data-qty="${qty}" data-item="${escapeHTML(partName)}">${(() => {
      const cached = globalThis.MEMORY_CACHE?.get(getSlug(partName));
      if (cached !== undefined && !Number.isNaN(Number.parseInt(cached, 10))) return Number.parseInt(cached, 10);
      pidePrecioPieza(partName);
      return "...";
    })()} <span class="plat-icon-inline"></span></span>
    </div>

    <div class="inv-qty-controls-mini">
      <button class="inv-btn-small" data-action="modify-prime-part" data-part="${escapeHTML(partName)}" data-amount="-1" aria-label="${escapeHTML((invT.btnDecPart || "Remove 1 {part}").replace("{part}", partName))}">−</button>
      <span class="qty-num" data-part="${escapeHTML(partName)}">${qty}</span>
      <button class="inv-btn-small" data-action="modify-prime-part" data-part="${escapeHTML(partName)}" data-amount="1" aria-label="${escapeHTML((invT.btnIncPart || "Add 1 {part}").replace("{part}", partName))}">+</button>
    </div>
  </div>`;
}

function filasGrupoHtml(setName) {
  const piezas = piezasDelGrupo(setName);
  const maxRequired = piezas.reduce((m, p) => Math.max(m, getRequiredCount(setName, p)), 1);
  const dotsPlaceholder = `<div class="inv-dots-ph" aria-hidden="true">${generateDotsHtml(0, maxRequired)}</div><div class="inv-dots-ph inv-qty-ph" aria-hidden="true">${generateDotsHtml(88, 1)}</div>`;
  return piezas.map((p) => filaHtml(setName, p, dotsPlaceholder)).join("");
}

export function contenidoGrupoHtml(setName, abierto) {
  if (abierto) return `<div class="inv-set-content">${filasGrupoHtml(setName)}</div>`;
  const slugs = piezasDelGrupo(setName).map((p) => {
    const slug = getSlug(p);
    if (state.primeInventory[p] > 0 && MEMORY_CACHE.get(slug) === undefined) pidePrecioPieza(p);
    return slug;
  });
  return `<div class="inv-set-content" data-slugs="${escapeHTML(slugs.join(" "))}"></div>`;
}

export function llenaGrupo(grupo) {
  const contenido = grupo?.querySelector(".inv-set-content:empty");
  if (!contenido) return false;
  contenido.innerHTML = filasGrupoHtml(grupo.dataset.set);
  return true;
}

export function llenaGruposDePrecio(slug) {
  for (const contenido of document.querySelectorAll(`.inv-set-content:empty[data-slugs~="${CSS.escape(slug)}"]`)) {
    llenaGrupo(contenido.closest(".inv-set-group"));
  }
}
