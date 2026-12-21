import { escapeHTML } from "../../utils/escape_html.js";

const BASE = "assets/mod_frame";

const RAREZAS = {
  common: "bronze",
  bronze: "bronze",
  uncommon: "silver",
  silver: "silver",
  rare: "gold",
  gold: "gold",
  legendary: "legendary",
  primed: "legendary",
  riven: "riven",
  omega: "riven",
};

const POLARIDADES = {
  ap_attack: "madurai",
  madurai: "madurai",
  ap_defense: "vazarin",
  vazarin: "vazarin",
  ap_tactic: "naramon",
  naramon: "naramon",
  ap_power: "zenurik",
  zenurik: "zenurik",
  ap_ward: "unairu",
  unairu: "unairu",
  ap_precept: "penjaga",
  penjaga: "penjaga",
  ap_umbra: "umbra",
  umbra: "umbra",
  ap_universal: "universal",
  ap_any: "universal",
  universal: "universal",
  any: "universal",
  aura: "universal",
  koneski: "koneski",
  koneksi: "koneski",
};

function capaImg(cls, src) {
  return `<img class="${cls}" src="${src}" alt="" loading="lazy">`;
}

export function cartaModHtml({
  nombre = "",
  img,
  rareza,
  polaridad,
  drenaje,
  rango = 0,
  rangoMax = 0,
  copias,
  riven = false,
} = {}) {
  const esRiven = Boolean(riven);
  const tier = esRiven ? "riven" : RAREZAS[String(rareza || "").trim().toLowerCase()] || "bronze";
  const bgTier = tier === "riven" ? "silver" : tier;
  const nombreEsc = escapeHTML(nombre);
  const imgEsc = img ? escapeHTML(img) : "";

  const rRaw = Math.max(0, Math.floor(Number(rango) || 0));
  const rMax = esRiven ? 0 : Math.max(0, Math.min(10, Math.floor(Number(rangoMax) || 0)));
  const rPip = Math.min(rRaw, rMax);

  const tieneDrenaje = drenaje !== undefined && drenaje !== null && drenaje !== "" && Number.isFinite(Number(drenaje));
  const base = tieneDrenaje ? Number(drenaje) : null;
  const drenajeTexto = base === null ? "" : base < 0 ? `+${Math.abs(base) + rRaw}` : String(base + rRaw);
  const polKey = esRiven ? "" : POLARIDADES[String(polaridad || "").trim().toLowerCase()] || "";

  let backerHtml = "";
  if (esRiven) {
    backerHtml = `<div class="carta-mod__backer">${capaImg("carta-mod__backer-bg", `${BASE}/${tier}_top_right_backer.webp`)}<span class="carta-mod__coste"><span class="carta-mod__drenaje">?</span><span class="carta-mod__pol-texto">?</span></span></div>`;
  } else if (drenajeTexto || polKey) {
    const drenajeEl = drenajeTexto ? `<span class="carta-mod__drenaje">${drenajeTexto}</span>` : "";
    const polEl = polKey ? capaImg("carta-mod__polaridad", `${BASE}/polarity_${polKey}.webp`) : "";
    backerHtml = `<div class="carta-mod__backer">${capaImg("carta-mod__backer-bg", `${BASE}/${tier}_top_right_backer.webp`)}<span class="carta-mod__coste">${drenajeEl}${polEl}</span></div>`;
  }

  const nCopias = Math.floor(Number(copias) || 0);
  const copiasHtml = nCopias > 1 ? `<span class="carta-mod__copias">x${nCopias}</span>` : "";

  let pipsHtml = "";
  if (rMax > 0) {
    let items = "";
    for (let i = 0; i < rMax; i += 1) {
      const pipSrc = i < rPip ? `${BASE}/rank_slot_active.webp` : `${BASE}/rank_slot_empty.webp`;
      items += capaImg("carta-mod__pip", pipSrc);
    }
    pipsHtml = `<div class="carta-mod__pips">${items}</div>`;
  }

  const artHtml = imgEsc ? capaImg("carta-mod__capa carta-mod__art", imgEsc) : "";

  return `<div class="carta-mod carta-mod--${tier}" title="${nombreEsc}">`
    + capaImg("carta-mod__capa carta-mod__bg", `${BASE}/${bgTier}_background.webp`)
    + artHtml
    + capaImg("carta-mod__capa carta-mod__frame-top", `${BASE}/${tier}_frame_top.webp`)
    + capaImg("carta-mod__capa carta-mod__frame-bottom", `${BASE}/${tier}_frame_bottom.webp`)
    + capaImg("carta-mod__capa carta-mod__side-light carta-mod__side-light--izq", `${BASE}/${tier}_side_light.webp`)
    + capaImg("carta-mod__capa carta-mod__side-light carta-mod__side-light--der", `${BASE}/${tier}_side_light.webp`)
    + capaImg("carta-mod__capa carta-mod__corner-light carta-mod__corner-light--izq", `${BASE}/${tier}_corner_lights.webp`)
    + capaImg("carta-mod__capa carta-mod__corner-light carta-mod__corner-light--der", `${BASE}/${tier}_corner_lights.webp`)
    + `<div class="carta-mod__tab">${capaImg("carta-mod__tab-bg", `${BASE}/${tier}_lower_tab.webp`)}<span class="carta-mod__nombre">${nombreEsc}</span></div>`
    + backerHtml
    + copiasHtml
    + pipsHtml
    + `</div>`;
}
