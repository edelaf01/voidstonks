import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { getRelicStatus } from "../../utils/ui_utils.js";
import { goalMetaHtml } from "./ui_inventory_goals.js";

let cacheFilas = null;

export function nombreDe(item) {
  return typeof item === "string" ? item : (typeof item?.name === "string" ? item.name : "");
}

export function idSeguro(nombre) {
  return nombre.replaceAll(/[^a-zA-Z0-9]/g, "");
}

export async function porTandas(items, vigente, trabaja, entrega) {
  let i = 0;
  while (vigente()) {
    const tope = performance.now() + 8;
    let hechos = 0;
    while (i < items.length && (hechos === 0 || performance.now() < tope)) {
      trabaja(items[i++]);
      hechos++;
    }
    entrega?.();
    if (i >= items.length) return true;
    await new Promise((r) => requestAnimationFrame(r));
  }
  return false;
}

export function filasGuardadas(clave) {
  const bases = [state.relicStatusDB, state.relicsDatabase, state.setsDatabase];
  if (
    cacheFilas
    && cacheFilas.clave === clave
    && cacheFilas.bases[0] === bases[0]
    && cacheFilas.bases[1] === bases[1]
    && cacheFilas.bases[2] === bases[2]
  ) {
    return cacheFilas;
  }
  cacheFilas = { clave, bases, runs: new Map(), filas: new Map() };
  return cacheFilas;
}

export function forgetRow(name) {
  cacheFilas?.filas.delete(name);
  cacheFilas?.runs.delete(name);
}

export function creaPintorDeFilas(goal, filas, runs = null) {
  const textos = TEXTS[state.currentLang];
  const tituloRatio = escapeHTML((textos.ducanator || {}).effTitle || "Ducados por platino");
  const btnDecPart = escapeHTML(textos.inventory.btnDecPart);
  const btnIncPart = escapeHTML(textos.inventory.btnIncPart);
  const esSets = goal === "sets";

  return (item) => {
    const itemName = nombreDe(item);
    const count = Math.max(1, Number.parseInt(item?.count, 10) || 1);
    const guardada = filas.get(itemName);
    if (guardada && !guardada.parentNode && guardada.dataset.count === String(count)) return guardada;

    const status = getRelicStatus(itemName);
    const safeId = idSeguro(itemName);
    const safeName = escapeHTML(itemName);

    const row = document.createElement("div");
    row.className = "inv-row";
    row.dataset.relic = itemName;
    row.dataset.count = String(count);

    const runEntry = esSets ? runs?.get(itemName) : null;
    const precomputed = runEntry?.count === count ? runEntry.val : null;

    row.innerHTML = `
            <div class="inv-name-group" data-action="select-relic-from-inv" data-relic="${safeName}">
                <div class="inv-name">${safeName}</div>
                <div class="inv-meta">
                   <span class="relic-status-tag ${status.key}"${status.title ? ` title="${escapeHTML(status.title)}"` : ""}>${escapeHTML(status.text)}</span>
                   <span id="duc-${safeId}" class="ducat-tag">... <span class="ducat-icon-inline"></span></span>
                   <span id="ratio-${safeId}" class="ratio-tag" title="${tituloRatio}">...</span>
                </div>
                ${esSets ? `<div class="inv-goal-line">${goalMetaHtml(itemName, count, precomputed)}</div>` : ""}
            </div>
            <div class="inv-price-tag">
                <span id="price-${safeId}" class="price-val">...<span class="plat-icon"></span></span>
                <span class="qty-label">x${count}</span>
            </div>
            <div class="inv-qty-controls">
                <button class="inv-btn minus" data-action="modify-inv" data-relic="${safeName}" data-amount="-1" aria-label="${btnDecPart.replace("{part}", () => safeName)}">−</button>
                <button class="inv-btn plus" data-action="modify-inv" data-relic="${safeName}" data-amount="1" aria-label="${btnIncPart.replace("{part}", () => safeName)}">+</button>
            </div>
      `;
    filas.set(itemName, row);
    return row;
  };
}
