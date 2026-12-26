import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { ensurePriceSnapshot, getSnapshotAge } from "../services/market/prices.service.js";
import { ensureArcanePricesUpdated, getArcanePricesAge } from "../services/market/precios_arcanos.service.js";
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
  const fuentes = [
    { nombre: "prices", edad: pricesAge, tope: PRICES_WARN_MS },
    { nombre: "arcanes", edad: arcaneAge, tope: ARCANE_WARN_MS },
    { nombre: "trends", edad: tendenciasAge, tope: TENDENCIAS_WARN_MS },
  ].filter((f) => f.edad !== null);
  if (!fuentes.length) return null;
  const pasadas = fuentes.filter((f) => f.edad > f.tope);
  const peor = (pasadas.length ? pasadas : fuentes).reduce((a, b) => (b.edad > a.edad ? b : a));
  const t = TEXTS[state.currentLang] || TEXTS.es;
  const rotulo = (f) => t.dataFresh.replace("{f}", t.dataFreshSource[f.nombre]).replace("{n}", formatDataAge(f.edad, t));
  return { text: rotulo(peor), detail: fuentes.map(rotulo).join(" · "), warn: pasadas.length > 0 };
}

export function renderDataFreshness() {
  const chip = document.getElementById("data-freshness-chip");
  if (!chip) return;
  const info = getFreshnessInfo();
  if (!info) {
    chip.classList.add("hidden");
    chip.classList.remove("data-fresh-chip--warn");
    chip.textContent = "";
    chip.removeAttribute("title");
    return;
  }
  chip.textContent = info.text;
  chip.title = info.detail;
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
