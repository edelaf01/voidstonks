import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { getSetName } from "../../utils/ui_utils.js";
import { llenaGruposDePrecio } from "./ui_prime_inventory_filas.js";
import { exposeGlobals } from "../../utils/global_registry.js";

let liveHooked = false;

const liveSeen = new Map();
const staleSeen = new Map();

let staleFilterOn = false;

let repainting = false;

function isPartsListVisible() {
  return state.currentInvView === "parts"
    && Boolean(document.getElementById("inventory-container")?.classList.contains("open"));
}

function buildBadgeIndex() {
  const index = new Map();
  for (const badge of document.querySelectorAll(".price-badge-small[data-item]")) {
    const slug = getSlug(badge.dataset.item);
    let list = index.get(slug);
    if (!list) {
      list = [];
      index.set(slug, list);
    }
    list.push(badge);
  }
  return index;
}

function buildSetIdIndex() {
  const index = new Map();
  for (const name of Object.keys(state.primeInventory || {})) {
    const slug = getSlug(name);
    if (!index.has(slug)) {
      index.set(slug, getSetName(name).replaceAll(/[^a-zA-Z0-9]/g, ""));
    }
  }
  return index;
}

function pulseFresh(el) {
  el.classList.remove("is-fresh");
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("is-fresh")));
  } else {
    el.classList.add("is-fresh");
  }
}

export async function initLivePrices() {
  if (liveHooked) return;
  liveHooked = true;

  try {
    const { startLivePrices, onLivePrice, onStalePrice } =
      await import("../../services/market/wfm_live_prices.service.js");

    onLivePrice(({ slug, plat }) => {
      liveSeen.set(slug, plat);
      if (isPartsListVisible()) paintLivePrice(slug, plat);
    });
    onStalePrice(({ slug, diff }) => {
      staleSeen.set(slug, diff);
      if (isPartsListVisible()) paintStale(slug, diff);
    });

    if (await startLivePrices()) {
      refreshStaleChip();
    } else {
      liveHooked = false;
    }
  } catch {
    liveHooked = false;
  }
}

function paintLivePrice(slug, plat, badgeIndex = null, setIdIndex = null) {
  liveSeen.set(slug, plat);
  const badges = badgeIndex
    ? (badgeIndex.get(slug) || [])
    : [...document.querySelectorAll(".price-badge-small[data-item]")].filter((b) => getSlug(b.dataset.item) === slug);
  let anyChanged = false;
  for (const badge of badges) {
    let tag = badge.parentElement?.querySelector(".price-live-tag");
    if (!tag) {
      tag = document.createElement("span");
      tag.className = "price-live-tag";
      badge.after(tag);
    }
    const nextText = `${plat} pl`;
    const changed = tag.textContent !== nextText;
    if (changed) anyChanged = true;
    tag.textContent = nextText;
    tag.title = TEXTS[state.currentLang].liveNowTitle || "";

    if (!repainting && changed) pulseFresh(tag);
  }

  paintLiveSetHeader(slug, setIdIndex, anyChanged);
}

function paintStale(slug, diff, badgeIndex = null) {
  staleSeen.set(slug, diff);
  if (staleFilterOn) llenaGruposDePrecio(slug);
  const t = TEXTS[state.currentLang];
  const up = diff > 0;
  const pct = Math.round(Math.abs(diff) * 100);
  const badges = badgeIndex
    ? (badgeIndex.get(slug) || [])
    : [...document.querySelectorAll(".price-badge-small[data-item]")].filter((b) => getSlug(b.dataset.item) === slug);

  for (const badge of badges) {
    const row = badge.closest(".inv-row-mini") || badge.parentElement;
    row?.classList.add("is-price-stale");

    let tag = row?.querySelector(".price-stale-tag");
    if (!tag) {
      tag = document.createElement("span");
      tag.className = "price-stale-tag";
      badge.after(tag);
    }
    tag.textContent = `${up ? "▲" : "▼"}${pct}%`;
    tag.classList.toggle("is-up", up);
    tag.title = (up ? t.staleUpTitle : t.staleDownTitle) || "";
  }

  if (!repainting) {
    if (staleFilterOn) applyStaleFilter();
    refreshStaleChip();
  }
}

export function toggleStaleFilter() {
  staleFilterOn = !staleFilterOn;
  if (staleFilterOn) {
    repaintLivePrices();
  } else {
    applyStaleFilter();
    refreshStaleChip();
  }
}

function applyStaleFilter() {
  const on = staleFilterOn;
  document.getElementById("inv-stale-chip")?.classList.toggle("is-active", on);

  for (const row of document.querySelectorAll(".inv-row-mini")) {
    row.style.display = (on && !row.classList.contains("is-price-stale")) ? "none" : "";
  }

  for (const group of document.querySelectorAll(".inv-set-group")) {
    const hasStale = group.querySelector(".is-price-stale");
    group.style.display = (on && !hasStale) ? "none" : "";
    if (on && hasStale) group.classList.remove("collapsed");
  }
}

export function repaintLivePrices() {
  if (!isPartsListVisible()) return;
  if (liveSeen.size === 0 && staleSeen.size === 0 && !staleFilterOn) {
    refreshStaleChip();
    return;
  }
  if (staleFilterOn) for (const slug of staleSeen.keys()) llenaGruposDePrecio(slug);
  const badgeIndex = buildBadgeIndex();
  const setIdIndex = buildSetIdIndex();
  repainting = true;
  try {
    for (const [slug, plat] of liveSeen) paintLivePrice(slug, plat, badgeIndex, setIdIndex);
    for (const [slug, diff] of staleSeen) paintStale(slug, diff, badgeIndex);
  } finally {
    repainting = false;
  }
  if (staleFilterOn) applyStaleFilter();
  refreshStaleChip();
}

function refreshStaleChip() {
  const chip = document.getElementById("inv-stale-chip");
  if (!chip) return;

  const t = TEXTS[state.currentLang];
  const staleRows = document.querySelectorAll(".is-price-stale");
  const seen = new Set();
  for (const row of staleRows) {
    const item = row.querySelector(".price-badge-small[data-item]")?.dataset.item;
    if (item) seen.add(getSlug(item));
  }
  const hidden = new Set();
  if (staleSeen.size) {
    for (const box of document.querySelectorAll(".inv-set-content:empty[data-slugs]")) {
      for (const s of (box.dataset.slugs || "").split(" ")) {
        if (staleSeen.has(s) && !seen.has(s)) hidden.add(s);
      }
    }
  }
  const n = staleRows.length + hidden.size;
  const vigilando = n === 0 && !staleFilterOn;

  chip.style.display = "";
  chip.classList.toggle("is-empty", vigilando);
  chip.disabled = vigilando;

  const count = chip.querySelector(".inv-chip-count");
  if (count) {
    count.textContent = vigilando ? "" : String(n);
    count.hidden = vigilando;
  }

  const label = document.getElementById("inv-stale-label");
  if (label) label.textContent = (vigilando ? t.staleChipWatching : t.staleChip) || label.textContent;

  chip.title = (vigilando ? t.staleChipWatchingTitle : t.staleChipTitle) || "";
}

function paintLiveSetHeader(slug, setIdIndex = null, changed = false) {
  let safeSetId = setIdIndex?.get(slug);
  if (!safeSetId && !setIdIndex) {
    const setName = Object.keys(state.primeInventory || {})
      .find(name => getSlug(name) === slug);
    if (!setName) return;
    safeSetId = getSetName(setName).replaceAll(/[^a-zA-Z0-9]/g, "");
  }
  if (!safeSetId) return;

  const header = document.getElementById(`set-price-${safeSetId}`)?.parentElement;
  if (!header) return;

  let dot = header.querySelector(".set-live-dot");
  if (!dot) {
    dot = document.createElement("span");
    dot.className = "set-live-dot";
    dot.title = TEXTS[state.currentLang].liveNowTitle || "";
    header.appendChild(dot);
  }
  if (!repainting && changed) pulseFresh(dot);
}

exposeGlobals({ toggleStaleFilter }, "ui.components/inventory/ui_inventory_live.js");
