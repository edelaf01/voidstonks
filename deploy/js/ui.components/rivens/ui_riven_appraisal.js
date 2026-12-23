import { state } from "../../state.js";
import { RIVEN_STATS, TEXTS } from "../../config.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { getRivenSlug } from "../../utils/slugs.utils.js";
import { onTap } from "../../utils/tap.js";
import { normalizeStatName, generateRivenName } from "../../utils/rivens/riven_naming.js";
import {
  getRivenStatRange,
  calculateAdvancedPredictivePrice,
  calculateHybridTiers,
  gradeWeaponStats,
} from "../../utils/rivens/riven_logic.js";
import { getLocalizedStatName, valorDelStat } from "../../utils/rivens/riven_stat_display.js";
import { tipoDeArma, esFusionado } from "../../utils/rivens/riven_cycling.js";
import {
  posicionTirada,
  calidadStatEnArma,
  posicionEnBanda,
  nivelConfianza,
  textoConfianzaTasacion,
  tierDeScore,
  precioBaseDeArma,
  demandaDeArma,
  precioJusto,
  nivelDeLetra,
  nivelDeCorte,
} from "../../utils/rivens/riven_tasacion_visual.js";
import { fechaWfmRivens, rotuloBanda, rotuloConfianza } from "../../utils/rivens/riven_tooltips.js";
import { getMetaStats, fetchSimilarRivens } from "../../services/rivens/riven_market.service.js?v=1.9";
import { computeDesirabilityMultiplier, statsBuscadosDelArma, plusPorCiclar } from "../../services/rivens/riven_appraisal.service.js";
import { metaConPesosDeFamilia, statsSinDatoPropio } from "../../utils/rivens/riven_weights.js";
import { nivelesDeStats } from "./ui_riven_meta_stats.js";
import { cicloRivenHtml } from "./ui_riven_cycling.js";

const PLAT = '<span class="plat-icon-inline" aria-hidden="true"></span>';
const PLAT_HERO = '<span class="plat-icon-inline tas-plat" aria-hidden="true"></span>';
let _hayFueraDeRango = false;

const AVISO_BANDA = {
    trash: {
        es: "Roll de gama baja: precio orientativo (usa la banda, no el valor único).",
        en: "Low-end roll: ballpark price (use the band, not the single value).",
    },
    pocosDatos: {
        es: "Pocos datos del arma: precio orientativo.",
        en: "Little data for this weapon: ballpark price.",
    },
};

function htmlBanda(low, fair, high, isEs) {
  if (!Number.isFinite(low) || !Number.isFinite(fair) || !Number.isFinite(high)) return "";
  const pos = posicionEnBanda({ low, fair, high });
  const anclaJusto = pos === null ? "" : ` style="--tas-pos:${(pos * 100).toFixed(1)}%"`;
  const cifras = `<div class="tas-banda-cifras"${anclaJusto}>`
    + `<span><small>${isEs ? "Venta rápida" : "Quick sale"}</small><b>${low}${PLAT}</b></span>`
    + `<span><small>${isEs ? "Justo" : "Fair"}</small><b>${fair}${PLAT}</b></span>`
    + `<span><small>${isEs ? "Alto" : "High"}</small><b>${high}${PLAT}</b></span>`
    + `</div>`;
  if (pos === null) return cifras;
  return `${cifras}<div class="tas-banda-pista"><span class="tas-banda-marca" style="left:${(pos * 100).toFixed(1)}%"></span></div>`;
}

function aplicarProvisional(estCard, isEs) {
  if (!estCard?.querySelector?.("[data-fuera-rango]")) return;
  const pv = estCard.querySelector(".gsc-price-value");
  if (!pv) return;
  pv.classList?.add("gsc-price-provisional");
  if (pv.querySelector?.("[data-provisional]")) return;
  const doc = estCard.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc?.createElement || !pv.appendChild) return;
  const span = doc.createElement("span");
  span.className = "gsc-provisional-tag";
  span.setAttribute("data-provisional", "");
  span.textContent = TEXTS[isEs ? "es" : "en"].rivenProvisional;
  pv.appendChild(span);
}

function pintarSinEstimacion(estCard, isEs) {
  if (!estCard?.querySelector) return;
  const lang = isEs ? "es" : "en";
  const fp = estCard.querySelector("[data-fair-price]");
  if (fp) {
    fp.textContent = TEXTS[lang].deeplinks.cardNoEstimate;
    fp.setAttribute("data-sin-cifra", "");
  }
  const fr = estCard.querySelector("[data-fair-range]");
  if (fr) fr.innerHTML = "";
  const ml = estCard.querySelector("[data-ml-line]");
  if (ml) {
    ml.innerHTML = "";
    if (ml.style) ml.style.display = "none";
  }
  const pv = estCard.querySelector(".gsc-price-value");
  pv?.classList?.remove("gsc-price-provisional");
  estCard.querySelector("[data-provisional]")?.remove?.();
  estCard.querySelector("[data-aviso-platino]")?.remove?.();
}

function tipicoEsDeMercado(meta, precioTipico) {
  if (precioTipico == null || !meta) return false;
  if (meta.official_median > 0 || meta.official_avg_price > 0) return true;
  const m = meta.de_unrolled?.median;
  return m > 0 && Math.round(m) === precioTipico;
}

function textoNivelStat(pos, isEs) {
  if (!pos || pos.fuera) return textoNivelTirada(pos, false, null, false, isEs);
  return TEXTS[isEs ? "es" : "en"].rivenNivelM[nivelDeCorte(pos.bondad, pos.cortes)];
}

function htmlAvisoPlatino(isEs) {
  const riskTitle = isEs
    ? "Riesgo de platino ilícito o fraudulento"
    : "Risk of dirty or fraudulent platinum";
  const riskDesc = isEs
    ? "Los trades de rivens por encima de 8.000 de platino tienen mucho riesgo en el juego. Precios tan altos suelen ser traspasos fraudulentos o blanqueo de platino. Si haces tratos en este rango, es bajo tu propia responsabilidad: es muy probable recibir platino sucio o falso y acabar con la cuenta suspendida."
    : "Riven trades over 8,000 platinum are very risky in-game. Prices this high often come from fraudulent transfers or platinum laundering. Trade in this range at your own risk: there is a high chance of getting dirty or fake platinum, which can get your account suspended.";
  return `<details class="gsc-flag red" data-aviso-platino><summary>${riskTitle}</summary><div>${riskDesc}</div></details>`;
}

function aplicarAvisoPlatino(estCard, fair, isEs) {
  const previo = estCard.querySelector("[data-aviso-platino]");
  if (Number(fair) >= 8000) {
    if (!previo) estCard.querySelector(".gsc-flags")?.insertAdjacentHTML?.("beforeend", htmlAvisoPlatino(isEs));
  } else {
    previo?.remove?.();
  }
}

function pintarPrecio(estCard, low, fair, high, isEs) {
  if (!estCard?.querySelector) return;
  const fp = estCard.querySelector("[data-fair-price]");
  const fr = estCard.querySelector("[data-fair-range]");
  if (fp) {
    fp.textContent = `~${fair}`;
    fp.removeAttribute("data-sin-cifra");
  }
  if (fr) fr.innerHTML = htmlBanda(low, fair, high, isEs);
  aplicarProvisional(estCard, isEs);
  aplicarAvisoPlatino(estCard, fair, isEs);
}

function pipsConfianza(nivel) {
  const n = nivel === "alta" ? 3 : nivel === "media" ? 2 : nivel === "baja" ? 1 : 0;
  let html = `<span class="tas-pips tas-conf-${nivel || "nula"}" aria-hidden="true">`;
  for (let i = 0; i < 3; i++) {
    html += `<span class="tas-pip${i < n ? " lleno" : ""}"></span>`;
  }
  return `${html}</span>`;
}

function marcarChipsSinDato(estCard) {
  if (!estCard?.querySelector) return;
  for (const sel of ["[data-stat-score] b", "[data-roll-score] b"]) {
    const b = estCard.querySelector(sel);
    if (b && b.textContent === "…") {
      b.textContent = "—";
      if (b.style) b.style.opacity = 1;
    }
  }
}

export function nivelesDelArma(meta, weaponName, tipo, typeIdx) {
  if (!meta) return { niveles: null, pesos: null, generico: false };
  const copia = { ...metaConPesosDeFamilia(meta, weaponName) };
  const niveles = nivelesDeStats(copia, weaponName, tipo);
  const grado = gradeWeaponStats(copia, state.rivenStatBaseline?.stat_weights ?? state.rivenStatPrior ?? null, tipo ?? copia.t, weaponName || copia.name);
  return { niveles, pesos: grado?.pesos ?? null, generico: !!copia._genericRecs };
}

export function etiquetaDeCalidad(nivel, isEs) {
  if (nivel === "top") return "TOP";
  if (nivel === "medio") return isEs ? "MEDIO" : "MID";
  if (nivel === "flojo") return isEs ? "FLOJO" : "WEAK";
  if (nivel === "inofensiva") return isEs ? "INOFENSIVA" : "HARMLESS";
  if (nivel === "media") return isEs ? "MEDIA" : "MODERATE";
  if (nivel === "ruinosa") return isEs ? "RUINOSA" : "RUINOUS";
  return isEs ? "SIN DATOS" : "NO DATA";
}

export function textoNivelTirada(pos, isNeg, calidadNivel, fusionado, isEs) {
  if (!pos) return isEs ? "Sin rango conocido" : "No known range";
  if (pos.fuera) {
    return isEs
      ? "Fuera de rango: revisa el valor, el rango del mod y los stats"
      : "Out of range: check the value, mod rank and stats";
  }
  if (isNeg && calidadNivel === "inofensiva") {
    return isEs ? "La tirada apenas importa" : "Roll barely matters";
  }
  if (isNeg) {
    if (pos.nivel === "alta") return isEs ? "PENALIZACIÓN LEVE" : "MILD PENALTY";
    if (pos.nivel === "media") return isEs ? "PENALIZACIÓN MEDIA" : "MODERATE PENALTY";
    return isEs ? "PENALIZACIÓN FUERTE" : "HEAVY PENALTY";
  }
  const base = pos.nivel === "alta"
    ? (isEs ? "TIRADA ALTA" : "HIGH ROLL")
    : pos.nivel === "media"
      ? (isEs ? "TIRADA MEDIA" : "MID ROLL")
      : (isEs ? "TIRADA BAJA" : "LOW ROLL");
  return fusionado ? base : `${base} · ${Math.round(pos.bondad * 100)}%`;
}

export function buildAppraisalWarningsHtml({ appraisal, desirabilityMultiplier, stats, isEs }) {
  let warningHtml = "";
  if (appraisal.comboName) {
    const title = isEs
      ? `Sinergia elemental (${appraisal.comboName})`
      : `Elemental synergy (${appraisal.comboName})`;
    const desc = isEs
      ? `Esta combinación de elementos sube el precio porque libera un slot de mod.`
      : `This element combo raises the price because it frees up a mod slot.`;
    warningHtml = `<details class="gsc-flag green"><summary>${title}</summary><div>${desc}</div></details>`;
  } else if (desirabilityMultiplier < 0.5) {
    const _sinNeg = !stats.some(s => s.value < 0);
    warningHtml = _sinNeg
      ? `<div class="gsc-flag-line amber">${isEs ? "Sin negativa: stats más débiles (no godroll)" : "No negative: weaker stats (not a godroll)"}</div>`
      : `<div class="gsc-flag-line red">${isEs ? "Penalización fuerte: stats poco buscados" : "Heavy penalty: unpopular stats"}</div>`;
  } else if (desirabilityMultiplier > 0.8) {
    warningHtml = `<div class="gsc-flag-line green">${isEs ? "Coincide con stats meta" : "Matches meta stats"}</div>`;
  }
  return warningHtml;
}

// the data-* hooks are the contract for the async ML patch and must always exist here
export function buildAppraisalCardHTML({ demanda, precioTipico, warningHtml, isEs, withSimilarButton, histLoading, fueraDeRango = _hayFueraDeRango }) {
  const txt = TEXTS[isEs ? "es" : "en"];
  const histHint = histLoading
    ? `<span class="tas-hist"><span class="gsc-hist-loading"></span>${isEs ? "actualizando historial…" : "updating history…"}</span>`
    : "";
  const similarHtml = withSimilarButton ? `
    <button id="btn-search-similar-rivens" class="btn btn-secondary" style="margin-top: 10px; width: 100%; font-size: 11px; padding: 6px 12px; border-radius: 4px; display: flex; align-items: center; justify-content: center; gap: 6px; background: rgba(155, 89, 182, 0.2); border: 1px solid rgba(155, 89, 182, 0.4); color: #dcb3ff; cursor: pointer; transition: all 0.2s;" onmouseover="this.style.background='rgba(155, 89, 182, 0.4)'" onmouseout="this.style.background='rgba(155, 89, 182, 0.2)'">
      <img src="assets/dmg/DmgVoidSmall64.webp" style="width:16px; height:16px; object-fit:contain;"> ${isEs ? "Buscar Rivens Similares" : "Search Similar Rivens"}
    </button>
    <div id="similar-rivens-container" style="margin-top: 12px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 10px; display: none;"></div>
  ` : "";
  const pendiente = '<b style="opacity:.5;">…</b>';
  const precioHero = `<span data-fair-price data-sin-cifra>…</span>${PLAT_HERO}`;
  const confHero = `${pipsConfianza(null)}<span>${isEs ? "Calculando confianza…" : "Computing confidence…"}</span>`;
  const demandaTxt = demanda == null ? (isEs ? "sin datos" : "no data") : txt.rivenNivelF[nivelDeCorte(demanda, [8, 25])];
  const fueraHtml = fueraDeRango ? `<div class="gsc-out-of-range" data-fuera-rango>${txt.rivenFueraDeRangoAviso}</div>` : "";

  return `
    ${fueraHtml}
    <div class="gsc-section-label">${txt.rivenSiLoVendes}</div>
    <div class="gsc-hero tas-hero">
      <div class="gsc-price">
        <span class="gsc-price-label">${isEs ? "Valor Estimado" : "Estimated Value"}${histHint}</span>
        <span class="gsc-price-value">${precioHero}</span>
      </div>
      <div class="tas-banda" data-fair-range data-tooltip="${isEs ? "Del precio de venta rápida (abajo) al techo si esperas al comprador adecuado (arriba)." : "From quick-sale price (low) to the ceiling if you wait for the right buyer (high)."}"></div>
      <div class="tas-confianza" data-ml-line>${confHero}</div>
    </div>

    <div class="gsc-chips">
      <span class="gsc-chip" data-tooltip="${isEs ? "Cuánto se negocia esta arma. Indica interés, no garantiza venta ni precio." : "How much this weapon is traded. It shows interest; it doesn't guarantee a sale or a price."}" style="cursor: help;">${isEs ? "Demanda" : "Demand"}: <b>${demandaTxt}</b> <span class="gsc-info">i</span></span>
      <span class="gsc-chip" data-tipico-line data-tooltip="${isEs ? "Lo que se paga de verdad por un riven cualquiera de esta arma: la mediana de las ventas reales del juego, sin timos ni gangas. Es el punto de partida antes de valorar tus stats." : "What people actually pay for any riven of this weapon: the median of real in-game sales, excluding scams and fire sales. The starting point before your stats are valued."}" style="cursor: help;">${isEs ? "Precio típico" : "Typical price"}: <b>${precioTipico == null ? (isEs ? "sin datos" : "no data") : `${precioTipico}${PLAT}`}</b> <span class="gsc-info">i</span></span>
      <span class="gsc-chip" data-market-line style="display:none;"></span>
      <span class="gsc-chip" data-wfm-line style="display:none;"></span>
      <span class="gsc-chip" data-comp-line style="display:none;"></span>
    </div>

    <div class="gsc-section-label">${txt.rivenSiTeLoQuedas}</div>
    <div class="gsc-chips">
      <span class="gsc-chip" data-stat-score data-tooltip="${isEs ? "¿Son estos los stats que los compradores buscan en esta arma? Solo mira QUÉ stats son, no sus números." : "Are these the stats buyers want on this weapon? Only looks at WHICH stats, not their numbers."}" style="cursor: help;">${isEs ? "Stats buscados" : "Wanted stats"}: ${pendiente} <span class="gsc-info">i</span></span>
      <span class="gsc-chip" data-roll-score data-tooltip="${isEs ? "¿Cómo de altos salieron los números dentro de lo posible para cada stat? No mira si los stats son buenos, solo lo altos que han salido." : "How high did the numbers land within what's possible for each stat? Ignores whether the stats are good, only how well they rolled."}" style="cursor: help;">${isEs ? "Nivel del roll" : "Roll strength"}: ${pendiente} <span class="gsc-info">i</span></span>
      <span class="gsc-chip" data-ciclar-line style="display:none;"></span>
    </div>

    <div class="gsc-flags">${warningHtml}</div>
    ${similarHtml}
  `;
}

export function nombreStatVisible(name, tipo, isEs = state.currentLang === "es") {
  const internalName = normalizeStatName(name, tipo);
  const def = RIVEN_STATS.find((s) => s.name_en === name || normalizeStatName(s.name_en, tipo) === internalName || normalizeStatName(s.name_en) === internalName);
  return def ? (isEs ? def.name_es : def.label_en || def.name_en) : getLocalizedStatName(internalName);
}

export function buildStatsTable(stats, weaponData, buffCount, hasNeg, isEs, { meta = null, weaponName = "", escala = 1 } = {}) {
  _hayFueraDeRango = false;
  const table = document.createElement("div");
  table.className = "stats-table tas-tabla";
  const tipo = weaponData?.t || meta?.t;
  const typeIdx = tipoDeArma(tipo);
  const { niveles, pesos, generico } = nivelesDelArma(meta, weaponName, tipo, typeIdx);
  const sinDatoPos = statsSinDatoPropio(weaponName, "pos");
  const sinDatoNeg = statsSinDatoPropio(weaponName, "neg");
  let hayEstimadaGenerica = false;
  let hayFusionado = false;

  stats.forEach((stat) => {
    const internalName = normalizeStatName(stat.name, weaponData?.t);
    const isNeg = stat.value < 0;
    const fusionado = esFusionado(internalName, typeIdx);
    if (fusionado) hayFusionado = true;

    const rango = getRivenStatRange(weaponData, internalName, isNeg, buffCount, hasNeg);
    let min = NaN, max = NaN;
    if (rango) {
      const a = Math.abs(rango.min), b = Math.abs(rango.max);
      min = Math.min(a, b);
      max = Math.max(a, b);
    }
    const pos = posicionTirada({ valor: Math.abs(stat.projected), min, max, isNeg, fusionado, escala });
    if (pos?.fuera) _hayFueraDeRango = true;
    const calidad = calidadStatEnArma({
      nombre: internalName,
      isPositive: !isNeg,
      typeIdx,
      niveles,
      pesos,
      sinDato: isNeg ? sinDatoNeg : sinDatoPos,
      generico,
    });
    if (calidad.estimada && generico) hayEstimadaGenerica = true;

    const nombre = nombreStatVisible(stat.name, weaponData?.t, isEs);
    const valorTxt = valorDelStat({ name: internalName, value: Math.abs(stat.value), isPositive: !isNeg }, typeIdx);
    const etiqueta = etiquetaDeCalidad(calidad.nivel, isEs);
    const nivelTxt = textoNivelStat(pos, isEs);

    const row = document.createElement("div");
    const claseNivel = pos?.fuera ? "fuera" : ({ bajo: "baja", medio: "media", alto: "alta" })[nivelDeCorte(pos?.bondad, pos?.cortes)] || "nula";
    const atenuado = isNeg && calidad.nivel === "inofensiva" && pos !== null && !pos.fuera ? " tas-atenuado" : "";
    row.className = `tas-fila tas-${isNeg ? "neg" : "pos"} tas-cal-${calidad.nivel} tas-nivel-${claseNivel}${atenuado}`;

    const tagHtml = fusionado ? `<span class="tas-tag">${isEs ? "fusionado" : "spliced"}</span>` : "";
    const claveNota = !isNeg || pos?.fuera ? null : calidad.nivel === "ruinosa" || calidad.nivel === "media" ? "rivenNotaPenalizacion" : null;
    const notaHtml = claveNota ? `<span class="tas-nota">${escapeHTML(TEXTS[isEs ? "es" : "en"][claveNota])}</span>` : "";
    const cabHtml = `<div class="tas-fila-cab"><span class="tas-nombre">${escapeHTML(nombre)}</span>${tagHtml}${notaHtml}<span class="tas-valor">${escapeHTML(valorTxt)}</span><span class="tas-calidad">${calidad.estimada && calidad.nivel !== "sindato" ? "~" : ""}${escapeHTML(etiqueta)}</span></div>`;

    let medidorHtml = "";
    let pieHtml;
    if (pos !== null) {
      medidorHtml = `<div class="tas-medidor" role="img" aria-label="${escapeHTML(nivelTxt)}" style="--pos:${(pos.bondad * 100).toFixed(1)}%;--c1:${(pos.cortes[0] * 100).toFixed(1)}%;--c2:${(pos.cortes[1] * 100).toFixed(1)}%"><span class="tas-relleno"></span><span class="tas-corte tas-corte-1"></span><span class="tas-corte tas-corte-2"></span><span class="tas-marca"></span></div>`;
      const ext = (v) => valorDelStat({ name: internalName, value: Number((v / escala).toFixed(1)), isPositive: !isNeg }, typeIdx);
      const izq = ext(isNeg ? max : min);
      const der = ext(isNeg ? min : max);
      pieHtml = `<div class="tas-pie"><span class="tas-extremo">${escapeHTML(izq)}</span><span class="tas-nivel">${escapeHTML(nivelTxt)}</span><span class="tas-extremo">${escapeHTML(der)}</span></div>`;
    } else {
      pieHtml = `<div class="tas-pie"><span class="tas-nivel">${escapeHTML(nivelTxt)}</span></div>`;
    }

    row.innerHTML = `${cabHtml}${medidorHtml}${pieHtml}`;
    table.appendChild(row);
  });

  const leyenda = document.createElement("div");
  leyenda.className = "tas-leyenda";
  let leyendaHtml = `<span>${isEs ? "Barra: derecha = mejor para ti" : "Bar: right = better for you"}</span>`;
  if (hayEstimadaGenerica) {
    leyendaHtml += `<span>${isEs ? "~ Calidad estimada por tipo de arma, sin datos propios" : "~ Quality estimated from weapon type, no data for this weapon"}</span>`;
  }
  if (hayFusionado) {
    leyendaHtml += `<span>${isEs ? "Fusionado: calidad y tramos provisionales" : "Spliced: quality and roll bands are provisional"}</span>`;
  }
  leyenda.innerHTML = leyendaHtml;
  table.appendChild(leyenda);

  return table;
}

export function computeFairHigh(appraisal, bandQ, fair) {
  const statQ = Number.isFinite(appraisal?.statScore?.score) ? appraisal.statScore.score
    : (Number.isFinite(appraisal?.adjustedScore) ? appraisal.adjustedScore : null);
  let cap;
  if (statQ == null || statQ >= 75) cap = bandQ.p95;
  else if (statQ >= 55) cap = bandQ.p90;
  else if (statQ >= 35) cap = bandQ.p80;
  else cap = Math.round((bandQ.p50 || fair) * 1.5);
  const rawHigh = Math.max(bandQ.p95 || 0, appraisal.suggestedMax || 0, fair);
  return Math.max(fair, Math.min(rawHigh, Math.max(cap, Math.round(fair * 1.3))));
}

export function renderMlChip(estCard, prec, bandQ, isEs, tasacion = null) {
  const el = estCard.querySelector("[data-ml-line]");
  if (!el) return;
  const fuente = tasacion?.fuente ?? bandQ.fuente;
  const nivel = tasacion ? tasacion.confianza : nivelConfianza({ mape: prec?.mape, confianza: bandQ.confianza });
  const aviso = bandQ.aviso;
  const texto = textoConfianzaTasacion(nivel, isEs);
  const rotulo = rotuloBanda(fuente, isEs);
  const alerta = (tasacion ? tasacion.confianza : bandQ.confianza) === "baja" ? ' <b class="tas-alerta">!</b>' : "";
  const avisoHtml = AVISO_BANDA[aviso]
    ? `<span class="tas-aviso">${AVISO_BANDA[aviso][isEs ? "es" : "en"]}</span>`
    : "";
  const rangoDetalle = tasacion
    ? (isEs
      ? `${rotulo.largo}: venta rápida ~${tasacion.horquilla[0]} platino · precio justo ~${tasacion.precio} platino · alto ~${tasacion.horquilla[1]} platino · ${rotuloConfianza(tasacion.confianza, tasacion.n, tasacion.fecha, true)}`
      : `${rotulo.largo}: quick sale ~${tasacion.horquilla[0]} platinum · fair price ~${tasacion.precio} platinum · high ~${tasacion.horquilla[1]} platinum · ${rotuloConfianza(tasacion.confianza, tasacion.n, tasacion.fecha, false)}`)
    : (isEs
      ? `${rotulo.largo}: venta rápida ~${bandQ.p25} platino · precio justo ~${bandQ.p50} platino · buen roll ~${bandQ.p80} platino · godroll ~${bandQ.p95} platino`
      : `${rotulo.largo}: quick sale ~${bandQ.p25} platinum · fair price ~${bandQ.p50} platinum · good roll ~${bandQ.p80} platinum · godroll ~${bandQ.p95} platinum`);
  const detalle = rangoDetalle + (AVISO_BANDA[aviso] ? ` · ${AVISO_BANDA[aviso][isEs ? "es" : "en"]}` : "");
  el.setAttribute?.("data-tooltip", detalle);
  el.innerHTML = `${rotulo.corto}: ${pipsConfianza(nivel)}<b>${texto}</b>${alerta}${avisoHtml}`;
}

export function renderMarketChip(estCard, mk, isEs, wfmFecha = mk?.wfm_fecha) {
  const el = estCard.querySelector("[data-market-line]");
  if (!el || !mk) return;
  const col = { meta: "#4ade80", bubble: "#f87171", illiquid: "#60a5fa", mid: "#cbd5e1", nodata: "#9ca3af" }[mk.flag] || "#cbd5e1";
  el.style.display = "inline-flex"; el.style.color = col;
  el.dataset.tooltip = mk.advice;
  const fechaWfm = fechaWfmRivens(isEs, wfmFecha);
  const extras = [
    mk.vol ? `${mk.vol} ${isEs ? "anuncios/día" : "listings/day"}` : null,
    (mk.refFiable && mk.ratio >= 2)
      ? (isEs ? `piden ${mk.ratio}× lo que se paga` : `asking ${mk.ratio}× what gets paid`) + (fechaWfm ? ` (${fechaWfm})` : "") : null,
  ].filter(Boolean).join(" · ");
  el.innerHTML = `<span class="gsc-dot" style="background:${col}; box-shadow:0 0 6px ${col};"></span> <b>${mk.label}</b>${extras ? ` <span style="opacity:.85;">· ${extras}</span>` : ""}`;
}

export function parchearTasacion({ estCard, appraisal, weaponName, weaponData, meta, basePrice, precioTipico, itemAttributes, isEs, conComparables, rolls, onResult = null }) {
  if (precioTipico != null && !tipicoEsDeMercado(meta, precioTipico)) {
    const tipEl = estCard?.querySelector?.("[data-tipico-line]");
    if (tipEl?.style) tipEl.style.display = "none";
  }
  const _w = meta || { name: weaponName, official_median: basePrice, wfm_avg: basePrice };
  let precioModeloPintado = false;
  return import("../../utils/rivens/riven_ml.js")
    .then(async (M) => {
      const t = await M.tasarRiven(_w, itemAttributes, weaponData, rolls ?? 0, appraisal.adjustedScore);
      const sinEstimacion = !(t?.precio > 0) || t?.fuente === "curva";
      const bandQ = t.banda;
      const mk = await M.getWeaponMarket(weaponName, _w);
      appraisal.mlEstimate = t.precio;
      appraisal.mlBand = bandQ;
      appraisal.tasacion = t;
      try {
        const sc = await M.rivenScores(weaponName, itemAttributes);
        appraisal.statScore = sc.stat; appraisal.rollScore = sc.roll;
        const txt = TEXTS[isEs ? "es" : "en"];
        const _ss = estCard.querySelector("[data-stat-score] b");
        const _rs = estCard.querySelector("[data-roll-score] b");
        if (_ss) { _ss.textContent = meta ? txt.rivenNivelMP[nivelDeLetra(sc.stat.grade)] : "—"; _ss.style.opacity = 1; }
        if (_rs) { _rs.textContent = txt.rivenNivelM[nivelDeLetra(sc.roll.grade)]; _rs.style.opacity = 1; }
      } catch (_e) {
        marcarChipsSinDato(estCard);
      }
      const _prec = (typeof M.weaponPrecision === "function") ? await M.weaponPrecision(weaponName) : null;
      const _h = appraisal.estimatedValue || 0, _m = t.precio || 0;
      const _ovr = Number.isFinite(appraisal.adjustedScore) ? appraisal.adjustedScore : (appraisal?.statScore?.score || 0);
      const { pesoMl: _wMl } = precioJusto({
        heuristico: _h,
        ml: _m,
        mape: _prec?.mape,
        confianza: bandQ.confianza,
        puntuacion: _ovr,
        tipico: precioTipico != null ? basePrice : null,
      });
      const _fair = sinEstimacion ? null : _m;
      const _low = sinEstimacion ? null : Math.min(t.horquilla[0], _fair);
      const _high = sinEstimacion ? null : Math.max(t.horquilla[1], _fair);
      appraisal.fairPrice = _fair; appraisal.fairLow = _low; appraisal.fairHigh = _high;
      const _confNivel = sinEstimacion ? "unavailable" : (t ? t.confianza : nivelConfianza({ mape: _prec?.mape, confianza: bandQ.confianza }));
      const _confFuente = sinEstimacion ? null : (t?.fuente ?? bandQ.fuente);
      if (sinEstimacion) {
        pintarSinEstimacion(estCard, isEs);
      } else {
        pintarPrecio(estCard, _low, _fair, _high, isEs);
        precioModeloPintado = true;
      }
      onResult?.({
        low: _low,
        fair: _fair,
        high: _high,
        confidenceLevel: _confNivel,
        confidenceSource: _confFuente,
      });
      console.log(`[ML fusion] ${weaponName}: heur=${_h} ml=${_m} wMl=${_wMl.toFixed(2)} -> fair=${_fair} [${_low}-${_high}]`);
      if (!sinEstimacion) renderMlChip(estCard, _prec, bandQ, isEs, t);
      try {
        renderMarketChip(estCard, mk, isEs, _w.wfm_fecha);
      } catch (e) {
        console.warn("[ML] mercado:", e);
      }
      try {
        const NT = await import("../../utils/rivens/riven_nivel.js");
        const wfm = await NT.cargarWfmMercado();
        const w = wfm?.armas?.[NT.slugArma(weaponName)];
        const g = w && (rolls > 0 ? (w.tirado || w.sin_tirar) : (w.sin_tirar || w.tirado));
        const wEl = estCard.querySelector("[data-wfm-line]");
        if (g && wEl) {
          wEl.innerHTML = `WFM: <b>~${g[2]}${PLAT}</b> <span style="opacity:.6;">(${g[1]}-${g[3]} · ${g[0]} ${isEs ? "anuncios" : "listings"} · ${escapeHTML(wfm.fecha)})</span>`;
          wEl.title = isEs ? "Mediana de los precios pedidos en warframe.market en los últimos 14 días" : "Median asking price on warframe.market over the last 14 days";
          wEl.style.display = "inline-flex";
        }
        const plus = rolls === 0 ? plusPorCiclar(w) : null;
        const cEl = estCard.querySelector("[data-ciclar-line]");
        if (plus && cEl) {
          const t = TEXTS[isEs ? "es" : state.currentLang] || TEXTS.en;
          cEl.textContent = t.rivenCiclarPlus.replace("{min}", plus.min).replace("{max}", plus.max);
          cEl.title = t.rivenCiclarTitulo.replace("{nSin}", plus.nSin).replace("{nTirado}", plus.nTirado);
          cEl.style.display = "inline-flex";
        }
      } catch (e) {
        console.warn("[ML] wfm:", e);
      }

      if (conComparables) {
        // p30 of exact asks is close to the closing price, WFM buyouts are asks
        try {
          const _posN = itemAttributes.filter(a => a.isPositive).map(a => a.name);
          const _negN = itemAttributes.find(a => !a.isPositive)?.name || null;
          const { anchor, error } = await fetchSimilarRivens(weaponName, _posN, _negN, true);
          if (error) {
            const _cEl = estCard.querySelector("[data-comp-line]");
            if (_cEl) {
              const _msg = isEs
                ? "Anuncios en vivo no disponibles ahora (warframe.market bloqueó la petición)"
                : "Live listings unavailable right now (warframe.market blocked the request)";
              _cEl.style.display = "inline-flex";
              _cEl.style.color = "var(--gsc-coral)";
              _cEl.textContent = _msg;
              _cEl.title = _msg;
            }
          } else if (anchor && anchor.n >= 3 && appraisal.fairPrice > 0) {
            const _wC = Math.min(0.5, anchor.n * 0.08);
            const _adj = Math.round(Math.exp((1 - _wC) * Math.log(appraisal.fairPrice) + _wC * Math.log(anchor.price)));
            appraisal.fairPrice = _adj;
            appraisal.fairLow = Math.min(appraisal.fairLow, _adj);
            appraisal.fairHigh = Math.max(appraisal.fairHigh, anchor.median);
            pintarPrecio(estCard, appraisal.fairLow, _adj, appraisal.fairHigh, isEs);
            onResult?.({
              low: appraisal.fairLow,
              fair: appraisal.fairPrice,
              high: appraisal.fairHigh,
              confidenceLevel: _confNivel,
              confidenceSource: _confFuente,
            });
            const _cEl = estCard.querySelector("[data-comp-line]");
            if (_cEl) {
              _cEl.style.display = "inline-flex"; _cEl.style.color = "var(--riven-text-dim)"; _cEl.style.cursor = "pointer";
              _cEl.title = isEs
                ? `Ahora mismo hay ${anchor.n} rivens a la venta con este mismo combo de stats. Los más baratos piden ~${anchor.price} platino (lo habitual es ${anchor.median} platino). Tu tasación se ajusta a estos precios reales del mercado. Toca para ver los anuncios.`
                : `Right now there are ${anchor.n} rivens for sale with this exact stat combo. The cheapest ask ~${anchor.price} platinum (typical ask is ${anchor.median} platinum). Your appraisal is adjusted to these real market prices. Tap to see the listings.`;
              _cEl.innerHTML = `${isEs ? "En venta ahora" : "On sale now"}: <b>${isEs ? "desde" : "from"} ~${anchor.price}${PLAT}</b> <span style="opacity:.6;">(${anchor.n} ${isEs ? "iguales" : "same"}) ${isEs ? "· toca para ver" : "· tap to view"}</span>`;
              onTap(_cEl, () => {
                const _btn = document.getElementById("btn-search-similar-rivens");
                const _c = document.getElementById("similar-rivens-container");
                if (_btn) {
                  if (!_btn.disabled) _btn.click();
                  if (_c) setTimeout(() => _c.scrollIntoView({ behavior: "smooth", block: "nearest" }), 80);
                } else {
                  window.open(`https://warframe.market/auctions/search?type=riven&weapon_url_name=${getRivenSlug(weaponName)}&sort_by=price_asc`, "_blank", "noopener");
                }
              });
            }
            console.log(`[Comparables] ${weaponName}: fair=${_adj} ancla=${anchor.price}p n=${anchor.n} w=${_wC.toFixed(2)}`);
          }
        } catch (_e) {
          console.warn("[Comparables]", _e);
        }
      }
    })
    .catch(e => {
      console.warn("[ML] error:", e);
      marcarChipsSinDato(estCard);
      if (precioModeloPintado) return;
      appraisal.fairPrice = null;
      appraisal.fairLow = null;
      appraisal.fairHigh = null;
      pintarSinEstimacion(estCard, isEs);
      onResult?.({
        low: null,
        fair: null,
        high: null,
        confidenceLevel: "unavailable",
        confidenceSource: null,
      });
    });
}

export function generateRollResultsDOM(roll, weaponData, weaponName, currentRank, scaleFactor, onResult = null) {
  const isEs = state.currentLang === "es";
  const stats = roll.stats.map(s => {
    const mag = Math.abs(s.value);
    const value = s.isPositive == null ? s.value : s.isPositive ? mag : -mag;
    return { name: s.name, value, projected: value * scaleFactor };
  });
  const buffCount = stats.filter((s) => s.value > 0).length;
  const hasNeg = stats.some((s) => s.value < 0);

  const meta = getMetaStats(weaponData?.name || weaponName, weaponData?.t);

  const statsCol = document.createElement("div");
  statsCol.className = "results-stats-col";
  statsCol.appendChild(buildStatsTable(stats, weaponData, buffCount, hasNeg, isEs, { meta, weaponName, escala: scaleFactor }));

  const desirabilityMultiplier = computeDesirabilityMultiplier(stats, meta, weaponData);
  const { basePrice, precioTipico } = precioBaseDeArma(meta);
  const demanda = demandaDeArma(meta);
  const tiersObj = calculateHybridTiers(meta || { name: weaponName, wfm_avg_price: basePrice, official_median: basePrice }, state.currentWeaponHistory);

  const itemAttributes = stats.map(stat => {
    const internalName = normalizeStatName(stat.name, weaponData?.t);
    const rangeInfo = getRivenStatRange(weaponData, internalName, stat.value < 0, buffCount, hasNeg) || { min: 0, max: 0 };
    return {
      isPositive: stat.value > 0,
      name: internalName,
      value: Math.abs(stat.projected),
      minIdeal: Math.abs(rangeInfo.min),
      maxIdeal: Math.abs(rangeInfo.max)
    };
  });

  const appraisal = calculateAdvancedPredictivePrice(metaConPesosDeFamilia(meta || { name: weaponName, wfm_avg_price: basePrice, official_median: basePrice }, weaponName), itemAttributes, tiersObj, desirabilityMultiplier, weaponData, state.rivenStatBaseline?.stat_weights ?? state.rivenStatPrior ?? null);

  const { tier, tierColor } = tierDeScore(appraisal.adjustedScore);

  const estCard = document.createElement("div");
  estCard.className = "grade-summary-card gsc";

  const warningHtml = buildAppraisalWarningsHtml({ appraisal, desirabilityMultiplier, stats, isEs });
  estCard.innerHTML = buildAppraisalCardHTML({
    tier,
    tierColor,
    minPrice: appraisal.suggestedMin,
    maxPrice: appraisal.suggestedMax,
    finalScore: appraisal.adjustedScore,
    demanda,
    precioTipico,
    warningHtml,
    isEs,
    withSimilarButton: false,
    histLoading: !!(state.currentWeaponHistory?.weaponName === weaponName && state.currentWeaponHistory.loading)
  });
  const rollsKnown = roll.rolls != null && roll.rolls !== "" && typeof roll.rolls !== "boolean" && Number.isFinite(Number(roll.rolls)) ? Number(roll.rolls) : null;
  const positiveStats = stats.filter((s) => s.value > 0);
  const generatedName = generateRivenName(weaponName, positiveStats, weaponData, buffCount, hasNeg, currentRank);
  estCard.insertAdjacentHTML("beforeend", cicloRivenHtml({ stats, meta, tipo: weaponData?.t || meta?.t, deseados: statsBuscadosDelArma(meta, weaponName), rolls: rollsKnown, isEs }));
  parchearTasacion({
    estCard,
    appraisal,
    weaponName,
    weaponData,
    meta,
    basePrice,
    precioTipico,
    itemAttributes,
    isEs,
    conComparables: false,
    rolls: rollsKnown,
    onResult: onResult && buffCount >= 2 ? (res) => onResult({
      rivenName: generatedName || null,
      rolls: rollsKnown,
      stats: stats
        .filter((s) => Number.isFinite(s.value) && s.value !== 0)
        .map((s) => ({ name: s.name, value: s.value, isPositive: s.value > 0 })),
      grade: tier,
      gradeColor: tierColor,
      score: appraisal.adjustedScore,
      price: { low: res.low, fair: res.fair, high: res.high },
      confidence: { level: res.confidenceLevel, source: res.confidenceSource },
    }) : null,
  });

  const wrapper = document.createElement("div");
  wrapper.style = "display: flex; flex-direction: column; gap: 12px; width: 100%;";
  wrapper.appendChild(estCard);
  wrapper.appendChild(statsCol);

  return wrapper;
}
