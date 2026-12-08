import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { ensurePriceSnapshot, getSnapshotAge } from "../services/market/prices.service.js";
import { ensureArcanePricesUpdated, getArcanePricesAge } from "./ui_vosfor.js?v=3.0";
import { getTendenciasAge } from "../services/inventory/inventory.service.js";
import { formatDataAge } from "../utils/edad_datos.js";
import { exposeGlobals } from "../utils/global_registry.js";

const PRICES_WARN_MS = 12 * 60 * 60 * 1000;
const ARCANE_WARN_MS = 172800000;
const TENDENCIAS_WARN_MS = 36 * 60 * 60 * 1000;
const REFRESH_MS = 60 * 1000;

let initialized = false;

export function getFreshnessInfo() {
  const pricesAge = getSnapshotAge();
  const arcaneAge = getArcanePricesAge();
  const tendenciasAge = getTendenciasAge();
  const ages = [pricesAge, arcaneAge, tendenciasAge].filter((a) => a !== null);
  if (!ages.length) return null;
  const oldest = Math.max(...ages);
  const t = TEXTS[state.currentLang] || TEXTS.es;
  const text = (t.dataFresh || "Datos: hace {n}").replace("{n}", formatDataAge(oldest, t));
  const warn = (pricesAge !== null && pricesAge > PRICES_WARN_MS) || (arcaneAge !== null && arcaneAge > ARCANE_WARN_MS) || (tendenciasAge !== null && tendenciasAge > TENDENCIAS_WARN_MS);
  return { text, warn };
}

export function renderDataFreshness() {
  const chip = document.getElementById("data-freshness-chip");
  if (!chip) return;
  const info = getFreshnessInfo();
  if (!info) {
    chip.classList.add("hidden");
    chip.classList.remove("data-fresh-chip--warn");
    chip.textContent = "";
    return;
  }
  chip.textContent = info.text;
  chip.classList.toggle("data-fresh-chip--warn", info.warn);
  chip.classList.remove("hidden");
}

function onSourceUpdated() {
  renderDataFreshness();
  globalThis.renderHoy?.();
}

export function initDataFreshness() {
  if (initialized) return;
  initialized = true;
  renderDataFreshness();
  state.subscribe("currentLang", renderDataFreshness);
  ensurePriceSnapshot().then(onSourceUpdated).catch(() => {});
  ensureArcanePricesUpdated().then(onSourceUpdated).catch(() => {});
  setInterval(renderDataFreshness, REFRESH_MS);
}

exposeGlobals({ refreshDataFreshness: onSourceUpdated }, "ui.components/ui_data_freshness.js");
