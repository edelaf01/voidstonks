import { state } from "../../state.js";
import { cargaScript } from "../../utils/carga_script.js";
import { seEstaMirando } from "../../utils/shell.js";
import { syncCtxHash, copiarEnlaceRiven } from "../../utils/deeplinks.js";
import { encodeRivenHash } from "../../utils/riven_link.js";
import { buildShareCardData, shareCardToPngBlob, copyOrDownloadShareCard } from "../../utils/rivens/riven_share_card.js";
import { renderIndexFilters, indexCountHtml, indexEmptyHtml } from "./ui_riven_index_filters.js";
import { META_KEYS, EXCLUDED_COMPONENTS, isBaseWeapon, applyIndexFilters } from "../../utils/rivens/riven_index_filter.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { getWeaponImagePath, getWeaponDetails, DEFAULT_WEAPON_DATA_URL } from "../../utils/rivens/weapon_image.js";
import {
  _curioEventosDe,
  renderCuriosidades,
  renderCuriosidadesArma,
  stopCuriosidades,
} from "./ui_riven_curiosidades.js";
import { damageMeta } from "../../utils/damage_types.js";
import { RIVEN_STATS, TEXTS, WORKER_URL, canBeNegative } from "../../config.js";
import { getRivenTooltip, getRivenMetricName, fechaWfmRivens, notaWfmRivens, ultimaFechaWfm } from "../../utils/rivens/riven_tooltips.js";
import { renderMetaStats, refreshCurrentRivenMetaStats, nivelesDeStats, etiquetaNivelStat } from "./ui_riven_meta_stats.js";
import {
  buildAppraisalWarningsHtml,
  buildAppraisalCardHTML,
  buildStatsTable,
  nivelesDelArma,
  nombreStatVisible,
  parchearTasacion,
  generateRollResultsDOM,
} from "./ui_riven_appraisal.js";
import {
  restaurandoFocoCarta,
  ajustarAnchoInput,
  parsearValorCarta,
  sincronizarFilaDesdeCarta,
  activarConTeclado,
  capturarFocoCarta,
  restaurarFocoCarta,
  activarPestanaTasador,
  engancharPestanasTasador,
  limpiarHuecoComparables,
  moverComparablesAlHueco,
  ordenarBloquesCarta,
} from "./ui_riven_carta_edicion.js";
import { precioBaseDeArma, demandaDeArma, tierDeScore } from "../../utils/rivens/riven_tasacion_visual.js";
import { cicloRivenHtml } from "./ui_riven_cycling.js";
import { computeDesirabilityMultiplier } from "../../services/rivens/riven_appraisal.service.js";
import { getLocalizedStatName, statUnit } from "../../utils/rivens/riven_stat_display.js";
import { extractFamilyName, getNakedName } from "../../utils/rivens/riven_family.js";
import { getWeaponHistory, getRivenIndex } from "../../services/rivens/riven_index.service.js";
import {
  getRivenStatRange,
  calculateRealPotential,
  calculateWebPotential,
  calculateRivenPotential,
  calculateAdvancedPredictivePrice,
  calculateHybridTiers,
  sameWeaponName,
  STAT_TIER_TOP,
  STAT_TIER_MID
} from "../../utils/rivens/riven_logic.js";
import { getRivenSlug } from "../../utils/slugs.utils.js";
import { ClipboardService } from "../../services/clipboard.service.js";
import { fetchRivenAverage } from "../../services/rivens/rivens.service.js";
import { getMetaStats, fetchSimilarRivens } from "../../services/rivens/riven_market.service.js?v=1.9";
import {
  getItemIcon,
  DEFAULT_WEAPON_SVG,
} from "../../utils/ui_utils.js";
import { escapeHTML, showToast } from "../ui_components.js";
import { creaNodo } from "../ui_ventana.js";
import { errorHtml } from "../ui_error.js";
import { onTap, isTouchPointer } from "../../utils/tap.js";
import { normalizeStatName, generateRivenName } from "../../utils/rivens/riven_naming.js";
import { nivelVolatilidad, etiquetaVolatilidad, textoExtraPorCiclar } from "../../utils/rivens/riven_metrics.js";
import { metaConPesosDeFamilia } from "../../utils/rivens/riven_weights.js";
import { cargarCombinados } from "../../utils/rivens/riven_combinados.js";
import { ORIGENES } from "../../utils/preguntas/adversarios_datos.js";
export { normalizeStatName, stopCuriosidades, getNakedName };

globalThis.DEFAULT_WEAPON_SVG = DEFAULT_WEAPON_SVG;
globalThis.DEFAULT_WEAPON_DATA_URL = DEFAULT_WEAPON_DATA_URL;

let rivenDebounceTimer;
let armaElegida = null;
let turnoHistorial = 0;
let historialPedido = null;
let gradeDebounceTimer;
let gradingMeta = { polarity: null, rolls: null, mr: null };
let gradingAppraisalSeq = 0;
let gradingCardSnapshot = null;
let emptyShowcaseInterval = null;
let emptyShowcaseTimeouts = [];

if (!globalThis._rivenTooltipListenerAdded) {
  document.addEventListener("click", function (event) {
    const preview = document.querySelector(
      ".riven-weapon-preview.mobile-active",
    );
    if (preview && !preview.contains(event.target)) {
      preview.classList.remove("mobile-active");
    }
  });
  globalThis._rivenTooltipListenerAdded = true;
}

export function populateRivenSelects(weaponType = "Rifle") {
  const selects = document.querySelectorAll(".riven-stat-select");
  const isSpan = state.currentLang === "es";

  const lowerType = (weaponType || "").toLowerCase();
  const isMelee = lowerType.includes("melee") || lowerType === "zaw" || lowerType === "glaive";

  const excludedRangedSlugs = [
    "multishot",
    "punch_through",
    "weapon_recoil",
    "magazine_capacity",
    "ammo_maximum",
    "reload_speed",
    "projectile_flight_speed",
    "zoom",
    "weak_point_damage",
    "weak_point_critical_chance",
    "ammo_efficiency",
    "magazine_reload_when_holstered"
  ];

  const excludedMeleeSlugs = [
    "range",
    "initial_combo",
    "combo_duration",
    "chance_to_gain_extra_combo_count",
    "critical_chance_on_slide_attack",
    "heavy_attack_efficiency",
    "finisher_damage",
    "heavy_attack_damage",
    "heavy_attack_wind_up_speed",
    "parry_angle",
    "slam_attack_damage"
  ];

  const filteredStats = RIVEN_STATS.filter((stat) => {
    if (isMelee) {
      return !excludedRangedSlugs.includes(stat.slug);
    } else {
      return !excludedMeleeSlugs.includes(stat.slug);
    }
  });

  selects.forEach((sel) => {
    const currentValue = sel.value;
    const fragment = document.createDocumentFragment();

    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = sel.classList.contains("negative")
      ? "- NEGATIVA"
      : "+ STAT";
    fragment.appendChild(defOpt);

    filteredStats.forEach((stat) => {
      if (sel.classList.contains("negative") && !canBeNegative(stat.name_en)) return;
      const opt = document.createElement("option");
      const statName = isSpan ? stat.name_es : stat.label_en || stat.name_en;
      opt.value = stat.name_en;
      opt.textContent = statName;
      fragment.appendChild(opt);
    });

    sel.replaceChildren(fragment);
    sel.value = currentValue;
  });
  updateSelectExclusions();
  initSearchableSelects();
}

export function initSearchableSelects() {
  const selects = document.querySelectorAll(".riven-stat-select");
  selects.forEach((sel) => {
    let container = sel.parentElement.querySelector(".custom-select-search-container");
    if (!container) {
      sel.style.display = "none";

      container = document.createElement("div");
      container.className = "custom-select-search-container";

      const input = document.createElement("input");
      input.type = "text";
      input.className = sel.className.replace("riven-stat-select", "riven-stat-search-input");
      input.placeholder = sel.classList.contains("negative") ? "- NEGATIVA" : "+ STAT";
      input.autocomplete = "off";

      const dropdown = document.createElement("div");
      dropdown.className = "custom-dropdown hidden";

      container.appendChild(input);
      container.appendChild(dropdown);
      sel.parentElement.insertBefore(container, sel);

      const textoElegido = () => {
        const opt = sel.options[sel.selectedIndex];
        return opt?.value ? opt.textContent : "";
      };

      const filterOptions = () => {
        const query = input.value.toLowerCase().trim();
        const items = dropdown.querySelectorAll(".dropdown-item");
        let visibleCount = 0;
        items.forEach((item) => {
          const text = item.textContent.toLowerCase();
          if (text.includes(query)) {
            item.style.display = "block";
            visibleCount++;
          } else {
            item.style.display = "none";
          }
        });
        if (visibleCount > 0) {
          dropdown.classList.remove("hidden");
        } else {
          dropdown.classList.add("hidden");
        }
      };

      input.addEventListener("focus", () => {
        rebuildCustomOptions(sel, dropdown, input);
        dropdown.classList.remove("hidden");
        input.select();
      });

      onTap(input, () => {
        if (!dropdown.classList.contains("hidden")) return;
        rebuildCustomOptions(sel, dropdown, input);
        dropdown.classList.remove("hidden");
      });

      input.addEventListener("input", filterOptions);

      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const texto = input.value.trim();
          if (texto === textoElegido()) {
            dropdown.classList.add("hidden");
          } else {
            const items = [...dropdown.querySelectorAll(".dropdown-item")];
            const item = texto ? items.find((i) => i.dataset.value && i.textContent.toLowerCase().includes(texto.toLowerCase())) : items[0];
            if (!item) return;
            item.click();
          }
          const val = sel.value && sel.closest(".riven-row-wrapper")?.querySelector(".riven-val-input");
          if (val) {
            val.focus();
            val.select();
          }
        } else if (e.key === "Escape") {
          if (!dropdown.classList.contains("hidden") || input.value !== textoElegido()) e.stopPropagation();
          dropdown.classList.add("hidden");
          input.value = textoElegido();
          input.blur();
        }
      });

      document.addEventListener("click", (e) => {
        if (!container.contains(e.target)) {
          dropdown.classList.add("hidden");
          const selectedOption = sel.options[sel.selectedIndex];
          input.value = (selectedOption && selectedOption.value) ? selectedOption.textContent : "";
        }
      });
    }

    const selectedOption = sel.options[sel.selectedIndex];
    const input = container.querySelector(".riven-stat-search-input");
    if (input) {
      input.value = (selectedOption && selectedOption.value) ? selectedOption.textContent : "";
    }
  });
}

function rebuildCustomOptions(sel, dropdown, input) {
  const options = Array.from(sel.options).filter(opt => !opt.hidden);
  const items = options.map((opt) => {
    const item = document.createElement("div");
    item.className = "dropdown-item";
    item.dataset.value = opt.value;
    item.textContent = opt.textContent;

    if (opt.value === sel.value) {
      item.style.background = "rgba(162, 53, 226, 0.15)";
      item.style.color = "var(--wf-gold-text)";
    }

    // onTap, not click: on mobile click on these divs got lost, preventDown keeps input focus
    onTap(item, (e) => {
      e.stopPropagation();
      sel.value = opt.value;
      input.value = opt.value ? opt.textContent : "";
      dropdown.classList.add("hidden");

      sel.dispatchEvent(new Event("change", { bubbles: true }));
      if (typeof sel.onchange === "function") sel.onchange();
    }, { preventDown: true });
    return item;
  });

  dropdown.replaceChildren(...items);
}

const CHART_JS = "js/chart/4.5.1/chart.umd.min.js";
const cargaChart = () => (globalThis.Chart ? Promise.resolve() : cargaScript(CHART_JS));

let historial = null;
let rangoHistorial = 7;
let wfmOculto = false;

function ocultaHistorial(container) {
  container.style.display = "none";
  historial = null;
}

let rivenHistoryChartInstance = null;

function conDiasVacios(datos) {
  const dias = datos.filter((d) => d?.date).toSorted((a, b) => a.date.localeCompare(b.date));
  if (!dias.length) return dias;
  const vistos = new Set(dias.map((d) => d.date.slice(0, 10)));
  const hoy = new Date().toISOString().slice(0, 10);
  const cursor = new Date(`${dias[0].date.slice(0, 10)}T00:00:00Z`);
  for (let dia = dias[0].date.slice(0, 10); dia < hoy; dia = cursor.toISOString().slice(0, 10)) {
    if (!vistos.has(dia)) dias.push({ date: dia });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  if (!vistos.has(hoy)) dias.push({ date: hoy });
  return dias.sort((a, b) => a.date.localeCompare(b.date));
}

function avisaHistorialVacio(container, texto) {
  let aviso = document.getElementById("riven-history-empty");
  if (!aviso && texto) {
    aviso = document.createElement("div");
    aviso.id = "riven-history-empty";
    aviso.className = "vs-empty";
    container.appendChild(aviso);
  }
  if (aviso) {
    aviso.textContent = texto;
    aviso.style.display = texto ? "" : "none";
  }
  const caja = container.querySelector(".rv-chart-box");
  if (caja) caja.style.display = texto ? "none" : "";
  const tabla = document.getElementById("riven-history-table-container");
  if (tabla) tabla.style.display = texto ? "none" : "";
}

async function fetchAndRenderHistory(weaponName) {
  const turno = ++turnoHistorial;
  const container = document.getElementById("riven-history-chart-container");
  const canvas = document.getElementById("rivenHistoryChart");
  if (!container || !canvas) return;

  if (!weaponName) {
    ocultaHistorial(container);
    return;
  }

  const [historyData, hayChart] = await Promise.all([
    getWeaponHistory(weaponName).then((datos) => datos ?? []),
    cargaChart().then(() => true, () => false),
  ]);
  if (turno !== turnoHistorial) return;
  if (!hayChart && historyData.length > 0) {
    ocultaHistorial(container);
    return;
  }

  try {
    historial = { historyData: conDiasVacios(historyData), weaponName };

    renderHistoryWithRange();

  } catch (err) {
    console.error("Error loading Riven history:", err);
    ocultaHistorial(container);
  }
}

function changeHistoryRange(days) {
  rangoHistorial = days;
  renderHistoryWithRange();
};

function syncWfmToggleBtn() {
  const btn = document.getElementById("btn-toggle-wfm");
  if (!btn) return;
  const t = TEXTS[state.currentLang] || TEXTS.es;
  btn.textContent = wfmOculto ? t.rivenChartShowWfm : t.rivenChartHideWfm;
  btn.dataset.tooltip = t.rivenChartWfmTip;
  btn.setAttribute("aria-pressed", String(wfmOculto));
  btn.classList.toggle("active", wfmOculto);
}

function hitosSobreWfm(wfmPrices) {
  return !wfmOculto && wfmPrices.some((p) => p > 0);
}

function recolocaHitos(chart) {
  const [wfm, ciclado, sinCiclar, , hitos] = chart.data.datasets;
  const sobreWfm = hitosSobreWfm(wfm.data);
  hitos.yAxisID = sobreWfm ? "yLeft" : "yDe";
  hitos.data = hitos.marcados.map((marcado, i) => {
    if (!marcado) return null;
    return sobreWfm ? wfm.data[i] : sinCiclar.data[i] ?? ciclado.data[i];
  });
}

function toggleWfmChart() {
  wfmOculto = !wfmOculto;
  const chart = rivenHistoryChartInstance;
  if (chart?.data?.datasets?.[0]) {
    chart.setDatasetVisibility(0, !wfmOculto);
    recolocaHitos(chart);
    chart.update();
  }
  syncWfmToggleBtn();
}

export function renderHistoryWithRange() {
  const { historyData, weaponName } = historial || {};
  const canvas = document.getElementById("rivenHistoryChart");
  const container = document.getElementById("riven-history-chart-container");

  if (!historyData || !canvas || !container) return;

  const isEs = state.currentLang === "es";
  const rotuloAnuncios = TEXTS[isEs ? "es" : "en"].rivenChartAnuncios;

  const activeRange = rangoHistorial;
  document.querySelectorAll(".history-range-btn").forEach(btn => {
    const d = btn.getAttribute("data-days");
    btn.classList.toggle("active", (d === "all" && activeRange === "all") || parseInt(d) === activeRange);
  });

  let filteredData = [...historyData];
  if (activeRange !== "all") {
    filteredData.sort((a, b) => b.date.localeCompare(a.date));
    filteredData = filteredData.slice(0, activeRange);
    filteredData.sort((a, b) => a.date.localeCompare(b.date));
  }

  const positivo = (v) => (v > 0 ? v : null);
  const labels = filteredData.map(d => d.date);
  const wfmPrices = filteredData.map(d => positivo(d.wfm_avg_price) ?? positivo(d.wfm_avg));
  const officialMedians = filteredData.map(d => positivo(d.official_median));
  const rolledMedians = filteredData.map(d => positivo(d.rolled_median));
  const volumes = filteredData.map(d => d.volume || d.wfm_market_sample || (d.volume === 0 ? 0 : null));

  const tableContainer = document.getElementById("riven-history-table-container");
  if (tableContainer) {
    let tableHtml = `
      <table style="width: 100%; border-collapse: collapse; font-size: 0.72rem; text-align: center; color: #cbd5e1;">
        <thead>
          <tr style="border-bottom: 1px solid rgba(255, 255, 255, 0.15); color: #c59afc; font-weight: bold; text-transform: uppercase;">
            <th style="padding: 4px; text-align: left;">${isEs ? "Fecha" : "Date"}</th>
            <th style="padding: 4px;">${isEs ? "Sin ciclar (DE)" : "Unrolled (DE)"}</th>
            <th style="padding: 4px;">${isEs ? "Ciclado (DE)" : "Rerolled (DE)"}</th>
            <th style="padding: 4px;">${isEs ? "WFM Base" : "WFM Base"}</th>
            <th style="padding: 4px;">${rotuloAnuncios}</th>
          </tr>
        </thead>
        <tbody>
    `;

    const reversedData = [...filteredData].reverse();
    reversedData.forEach((d) => {
      const idx = filteredData.indexOf(d);
      const dateFormatted = d.date;

      const officialVal = officialMedians[idx];
      const rolledVal = rolledMedians[idx];
      const wfmVal = wfmPrices[idx] || 0;
      const volVal = volumes[idx];

      const globalIdx = historyData.findIndex(item => item.date === d.date);
      const prevWfmVal = globalIdx > 0 ? (historyData[globalIdx - 1].wfm_avg_price || historyData[globalIdx - 1].wfm_avg || 0) : 0;
      let trendHtml = "";
      if (prevWfmVal > 0 && wfmVal > 0) {
        if (wfmVal > prevWfmVal) {
          trendHtml = `<span style="color: #44ff88; font-size: 0.65rem; margin-left: 3px; font-weight: bold;">▲</span>`;
        } else if (wfmVal < prevWfmVal) {
          trendHtml = `<span style="color: #ff6666; font-size: 0.65rem; margin-left: 3px; font-weight: bold;">▼</span>`;
        } else {
          trendHtml = `<span style="color: #888; font-size: 0.65rem; margin-left: 3px;">•</span>`;
        }
      }

      tableHtml += `
        <tr style="border-bottom: 1px solid rgba(255, 255, 255, 0.05);">
          <td style="padding: 4px; text-align: left; font-weight: bold; color: #94a3b8;">${dateFormatted}</td>
          <td style="padding: 4px; font-weight: bold; color: #ffca28;">${officialVal > 0 ? Math.round(officialVal) : "N/A"}</td>
          <td style="padding: 4px; font-weight: bold; color: #9b59b6;">${rolledVal > 0 ? Math.round(rolledVal) : "N/A"}</td>
          <td style="padding: 4px; font-weight: bold; color: #00e5ff;">${wfmVal > 0 ? Math.round(wfmVal) : "N/A"}${trendHtml}</td>
          <td style="padding: 4px; color: #cbd5e1;">${volVal ?? "N/A"}</td>
        </tr>
      `;
    });

    tableHtml += `
        </tbody>
      </table>
    `;
    tableContainer.innerHTML = tableHtml;
  }

  const existingChart = typeof globalThis.Chart !== "undefined" && canvas ? globalThis.Chart.getChart(canvas) : null;
  if (existingChart) {
    try {
      existingChart.destroy();
    } catch (e) {
      console.warn("Failed destroying existingChart via getChart:", e);
    }
  }
  if (rivenHistoryChartInstance) {
    try {
      rivenHistoryChartInstance.destroy();
    } catch (e) {
      console.warn("Failed destroying rivenHistoryChartInstance:", e);
    }
    rivenHistoryChartInstance = null;
  }

  syncWfmToggleBtn();

  container.style.display = "block";

  const hayPrecio = (d) => d.wfm_avg_price > 0 || d.wfm_avg > 0 || d.official_median > 0 || d.rolled_median > 0;
  const hayAlguno = historyData.some(hayPrecio);
  const selectorRango = container.querySelector(".history-range-selector");
  if (selectorRango) selectorRango.style.display = hayAlguno ? "" : "none";
  if (!filteredData.some(hayPrecio)) {
    avisaHistorialVacio(container, hayAlguno
      ? (isEs ? "Sin precios en estos días. Prueba un rango más amplio." : "No prices for these days. Try a wider range.")
      : (isEs ? "Historial de precios no disponible para esta arma." : "Price history not available for this weapon."));
    return;
  }
  avisaHistorialVacio(container, "");

  const maxVolumen = Math.max(0, ...volumes);

  rivenHistoryChartInstance = new globalThis.Chart(canvas, {
    data: {
      labels: labels,
      datasets: [
        {
          type: "line",
          label: "WFM",
          data: wfmPrices,
          hidden: wfmOculto,
          borderColor: "#00e5ff",
          backgroundColor: "rgba(0, 229, 255, 0.08)",
          borderWidth: 2,
          tension: 0.4,
          pointRadius: 2,
          fill: true,
          yAxisID: "yLeft"
        },
        {
          type: "line",
          label: isEs ? "Mediana ciclado (DE)" : "Rerolled Median (DE)",
          data: rolledMedians,
          borderColor: "#9b59b6",
          backgroundColor: "rgba(155, 89, 182, 0.04)",
          borderWidth: 2,
          tension: 0.4,
          pointRadius: 2,
          fill: true,
          yAxisID: "yDe"
        },
        {
          type: "line",
          label: isEs ? "Mediana Sin ciclar (DE)" : "Unrolled Median (DE)",
          data: officialMedians,
          borderColor: "#ffca28",
          backgroundColor: "transparent",
          borderWidth: 2,
          stepped: true,
          pointRadius: 2,
          fill: false,
          yAxisID: "yDe"
        },
        {
          type: "bar",
          label: rotuloAnuncios,
          data: volumes,
          backgroundColor: "rgba(155, 89, 182, 0.15)",
          borderColor: "rgba(155, 89, 182, 0.3)",
          borderWidth: 1,
          yAxisID: "yVolume",
          barPercentage: 0.4
        },
        _hitosDataset(weaponName, labels, isEs)
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: "top",
          onClick: (e, item, legend) => {
            globalThis.Chart.defaults.plugins.legend.onClick.call(legend, e, item, legend);
            if (item.datasetIndex === 0) {
              wfmOculto = !legend.chart.isDatasetVisible(0);
              recolocaHitos(legend.chart);
              legend.chart.update();
              syncWfmToggleBtn();
            }
          },
          labels: {
            color: "#e2e8f0",
            font: {
              size: 12,
              weight: "bold",
              family: "'Outfit', 'Inter', 'Roboto', sans-serif"
            },
            boxWidth: 12,
            padding: 8
          }
        },
        tooltip: {
          mode: "index",
          intersect: false
        }
      },
      scales: {
        x: {
          grid: { color: "rgba(255, 255, 255, 0.03)" },
          ticks: {
            color: "#94a3b8",
            font: {
              size: 11,
              family: "'Outfit', 'Inter', 'Roboto', sans-serif"
            },
            maxTicksLimit: 6
          }
        },
        yLeft: {
          type: "linear",
          display: "auto",
          position: "left",
          min: 0,
          grid: { color: "rgba(255, 255, 255, 0.05)" },
          ticks: {
            color: "#00e5ff",
            font: {
              size: 11,
              family: "'Outfit', 'Inter', 'Roboto', sans-serif"
            },
            callback: function (value) { return value + " pl"; }
          }
        },
        yDe: {
          type: "linear",
          display: "auto",
          position: "right",
          min: 0,
          grid: { drawOnChartArea: false },
          ticks: {
            color: "#ffca28",
            font: {
              size: 11,
              family: "'Outfit', 'Inter', 'Roboto', sans-serif"
            },
            callback: function (value) { return value + " pl"; }
          }
        },
        yVolume: {
          type: "linear",
          display: false,
          position: "right",
          grid: { drawOnChartArea: false },
          ticks: {
            color: "rgba(155, 89, 182, 0.65)",
            font: {
              size: 10,
              family: "'Outfit', 'Inter', 'Roboto', sans-serif"
            },
            maxTicksLimit: 5
          },
          ...(maxVolumen > 0 ? { max: maxVolumen * 4 } : {}),
          min: 0
        }
      }
    }
  });
  recolocaHitos(rivenHistoryChartInstance);
  rivenHistoryChartInstance.update("none");
}

function limpiaPanelesArma(panel) {
  delete panel.dataset.lastNaked;
  const variantes = document.getElementById("riven-variants-carousel-section");
  if (variantes) variantes.style.display = "none";
  const carousel = document.getElementById("riven-variants-carousel");
  if (carousel) {
    carousel.dataset.baseWeapon = "";
    carousel.innerHTML = "";
  }
  const precios = document.getElementById("riven-avg-box");
  if (precios) precios.style.display = "none";
  const meta = document.getElementById("meta-stats-container");
  if (meta) {
    meta.innerHTML = "";
    delete meta.dataset.lastRenderedKey;
    meta.style.display = "none";
  }
  const ciclo = document.getElementById("riven-ciclo-container");
  if (ciclo) ciclo.innerHTML = "";
  renderCuriosidadesArma(null);
  fetchAndRenderHistory(null);
}

export function renderRivenPreview(weaponName) {
  const panel = document.getElementById("riven-preview-panel");
  if (!panel) return;

  if (!weaponName) {
    stopRivenShowcase();
    renderEmptyShowcase(panel);
    limpiaPanelesArma(panel);
    return;
  }

  const details = getWeaponDetails(weaponName);
  const basic = state.weaponMap ? state.weaponMap[weaponName] : null;

  if (!details && !basic) {
    stopRivenShowcase();
    renderEmptyShowcase(panel);
    limpiaPanelesArma(panel);
    return;
  }

  if (panel.querySelector(".empty-showcase-container")) {
    stopRivenShowcase();
    panel.innerHTML = "";
  }

  const imgPath = getWeaponImagePath(weaponName, details);
  const tooltipHtml = buildTooltipHtml(weaponName, details);

  const oldNaked = panel.dataset.lastNaked || "";
  const newNaked = getNakedName(weaponName);
  panel.dataset.lastNaked = newNaked;

  updatePreviewDOM(panel, imgPath, tooltipHtml);
  renderVariants(weaponName);

  if (oldNaked !== newNaked) {
    fetchAndRenderHistory(weaponName);
  }
}

function traduceVitrina() {
  const panel = document.getElementById("riven-preview-panel");
  const t = TEXTS[state.currentLang].rivenVitrina;
  panel?.querySelectorAll("[data-vitrina]").forEach((el) => {
    el.textContent = t[el.dataset.vitrina];
  });
}

function renderEmptyShowcase(panel) {
  const t = TEXTS[state.currentLang].rivenVitrina;

  if (!state.allRivenNames || state.allRivenNames.length === 0) {
    state.allRivenNames = Object.keys(state.weaponMap || {}).sort((a, b) =>
      a.localeCompare(b)
    );
  }

  const weapons = state.allRivenNames;
  if (!weapons || weapons.length === 0) {
    panel.innerHTML = `
      <div class="vs-empty" data-vitrina="vacio">${t.vacio}</div>`;
    return;
  }

  panel.innerHTML = `
    <div class="empty-showcase-container" style="display: flex; flex-direction: column; align-items: center; justify-content: flex-start; height: 100%; padding: 0 20px; box-sizing: border-box; text-align: center;">
      <div style="font-size: 1.15rem; font-weight: 800; color: var(--wf-gold-text); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 1.5px; text-shadow: 0 0 10px rgba(220,179,255,0.15);" data-vitrina="titulo">${t.titulo}</div>
      <div style="font-size: 0.7rem; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 25px;" data-vitrina="sub">${t.sub}</div>
      
      <div style="display: flex; gap: 15px; justify-content: center; width: 100%; margin-bottom: 25px; flex-wrap: wrap;"><!-- nombres a dos líneas: la tarjeta mide 110px y "Proboscis Cernos" se quedaba en "Proboscis C…" -->
        <div class="showcase-card" id="showcase-card-0" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 8px; padding: 15px 10px; display: flex; flex-direction: column; align-items: center; width: 110px; transition: all 0.5s cubic-bezier(0.4, 0, 0.2, 1); cursor: pointer;" onmouseover="this.style.background='rgba(155, 89, 182, 0.08)'; this.style.borderColor='rgba(155, 89, 182, 0.35)'; this.style.boxShadow='0 0 15px rgba(155, 89, 182, 0.2)';" onmouseout="this.style.background='rgba(255,255,255,0.02)'; this.style.borderColor='rgba(255,255,255,0.05)'; this.style.boxShadow='none';">
          <img class="showcase-img" style="width: 90px; height: 56px; object-fit: contain; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5)); transition: all 0.5s;" src="${DEFAULT_WEAPON_DATA_URL}">
          <span class="showcase-name" style="font-size: 0.72rem; font-weight: bold; margin-top: 10px; color: #fff; overflow-wrap: anywhere; line-height: 1.15; width: 100%;">Acceltra</span>
        </div>
        <div class="showcase-card" id="showcase-card-1" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 8px; padding: 15px 10px; display: flex; flex-direction: column; align-items: center; width: 110px; transition: all 0.5s cubic-bezier(0.4, 0, 0.2, 1); cursor: pointer;" onmouseover="this.style.background='rgba(155, 89, 182, 0.08)'; this.style.borderColor='rgba(155, 89, 182, 0.35)'; this.style.boxShadow='0 0 15px rgba(155, 89, 182, 0.2)';" onmouseout="this.style.background='rgba(255,255,255,0.02)'; this.style.borderColor='rgba(255,255,255,0.05)'; this.style.boxShadow='none';">
          <img class="showcase-img" style="width: 90px; height: 56px; object-fit: contain; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5)); transition: all 0.5s;" src="${DEFAULT_WEAPON_DATA_URL}">
          <span class="showcase-name" style="font-size: 0.72rem; font-weight: bold; margin-top: 10px; color: #fff; overflow-wrap: anywhere; line-height: 1.15; width: 100%;">Braton</span>
        </div>
        <div class="showcase-card" id="showcase-card-2" style="background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 8px; padding: 15px 10px; display: flex; flex-direction: column; align-items: center; width: 110px; transition: all 0.5s cubic-bezier(0.4, 0, 0.2, 1); cursor: pointer;" onmouseover="this.style.background='rgba(155, 89, 182, 0.08)'; this.style.borderColor='rgba(155, 89, 182, 0.35)'; this.style.boxShadow='0 0 15px rgba(155, 89, 182, 0.2)';" onmouseout="this.style.background='rgba(255,255,255,0.02)'; this.style.borderColor='rgba(255,255,255,0.05)'; this.style.boxShadow='none';">
          <img class="showcase-img" style="width: 90px; height: 56px; object-fit: contain; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.5)); transition: all 0.5s;" src="${DEFAULT_WEAPON_DATA_URL}">
          <span class="showcase-name" style="font-size: 0.72rem; font-weight: bold; margin-top: 10px; color: #fff; overflow-wrap: anywhere; line-height: 1.15; width: 100%;">Rubico</span>
        </div>
      </div>
      
      <div style="font-size: 0.65rem; color: var(--label-color); text-transform: uppercase; letter-spacing: 0.5px;" data-vitrina="populares">${t.populares}</div>
    </div>`;

  const activeWeapons = [];
  for (let i = 0; i < 3; i++) {
    let randomWeapon = weapons[Math.floor(Math.random() * weapons.length)];
    while (activeWeapons.includes(randomWeapon)) {
      randomWeapon = weapons[Math.floor(Math.random() * weapons.length)];
    }
    activeWeapons.push(randomWeapon);
    setCardData(i, randomWeapon);
  }

  function setCardData(cardIdx, weaponName) {
    const card = document.getElementById(`showcase-card-${cardIdx}`);
    if (!card) return;

    const img = card.querySelector(".showcase-img");
    const nameSpan = card.querySelector(".showcase-name");

    const details = getWeaponDetails(weaponName);
    const imgUrl = getWeaponImagePath(weaponName, details);

    img.src = imgUrl;
    img.onerror = () => { img.src = DEFAULT_WEAPON_DATA_URL; };
    nameSpan.textContent = weaponName;

    card.onclick = () => {
      selectRivenWeapon(weaponName);
    };
  }

  emptyShowcaseInterval = setInterval(() => {
    if (!seEstaMirando()) return;
    const cardIdxToSwap = Math.floor(Math.random() * 3);
    const card = document.getElementById(`showcase-card-${cardIdxToSwap}`);
    if (!card) return;

    card.style.transform = "translateY(-12px) scale(0.9)";
    card.style.opacity = "0";
    card.style.pointerEvents = "none";

    const t1 = setTimeout(() => {
      let newWeapon = weapons[Math.floor(Math.random() * weapons.length)];
      while (activeWeapons.includes(newWeapon)) {
        newWeapon = weapons[Math.floor(Math.random() * weapons.length)];
      }

      activeWeapons[cardIdxToSwap] = newWeapon;
      setCardData(cardIdxToSwap, newWeapon);

      card.style.transform = "translateY(12px) scale(0.95)";

      const t2 = setTimeout(() => {
        card.style.transform = "translateY(0) scale(1)";
        card.style.opacity = "1";
        card.style.pointerEvents = "auto";
      }, 50);
      emptyShowcaseTimeouts.push(t2);
    }, 500);
    emptyShowcaseTimeouts.push(t1);
  }, 2200);
}

export function stopRivenShowcase() {
  if (emptyShowcaseInterval) {
    clearInterval(emptyShowcaseInterval);
    emptyShowcaseInterval = null;
  }
  emptyShowcaseTimeouts.forEach(clearTimeout);
  emptyShowcaseTimeouts = [];

  for (let i = 0; i < 3; i++) {
    const card = document.getElementById(`showcase-card-${i}`);
    if (card) {
      card.style.opacity = "1";
      card.style.transform = "none";
      card.style.pointerEvents = "auto";
    }
  }
}


function _hitosDataset(weaponName, labels, isEs) {
  const fechas = new Set(_curioEventosDe(weaponName).map((e) => e.fecha));
  return {
    type: "line",
    label: isEs ? "Movimientos" : "Movements",
    data: [],
    marcados: labels.map((fecha) => fechas.has(fecha)),
    pointStyle: "triangle",
    pointRadius: 7,
    pointHoverRadius: 10,
    borderColor: "#eab308",
    backgroundColor: "rgba(234, 179, 8, 0.85)",
    borderWidth: 1,
    showLine: false,
    spanGaps: false,
    fill: false,
    yAxisID: "yLeft",
  };
}


function getCombatStats(weaponName) {
  if (!state.combatStatsDB) return null;
  let stats = state.combatStatsDB[weaponName];
  if (!stats) {
    const cleanTarget = getNakedName(weaponName).toLowerCase();
    const foundKey = Object.keys(state.combatStatsDB).find(
      (k) => k.toLowerCase() === cleanTarget || getNakedName(k).toLowerCase() === cleanTarget
    );
    if (foundKey) {
      stats = state.combatStatsDB[foundKey];
    }
  }
  return stats;
}

function buildStatsHtml(weaponName) {
  const stats = getCombatStats(weaponName);
  const t = TEXTS[state.currentLang];
  if (!stats) return `<div class="tooltip-section" style="padding:15px; text-align:center;"><span style="color:#888; font-style:italic;">${state.currentLang === "es" ? "Estadísticas no disponibles" : "Stats not available"}</span></div>`;

  const getDmgIconHtml = (type) => {
    const k = type.toLowerCase().trim();
    const cap = k.charAt(0).toUpperCase() + k.slice(1);
    const filename = `Dmg${cap}Small64.webp`;
    return `<img src="assets/dmg/${filename}" style="width:14px; height:14px; margin-right:4px; vertical-align:middle; object-fit:contain; display:inline-block;" alt="${cap}" onerror="this.style.display='none';">`;
  };

  let dmgBreakdownHtml = "";
  if (stats.damageTypes && Object.keys(stats.damageTypes).length > 0) {
    let entries = Object.entries(stats.damageTypes)
      .map(([key, val]) => {
        const k = key.toLowerCase();
        const meta = damageMeta(k, state.currentLang);
        return { key: k, label: meta.label, color: meta.color, value: val };
      })
      .filter(e => e.value > 0)
      .sort((a, b) => b.value - a.value);

    if (entries.length > 0) {
      const breakdownItems = entries.map(e => `
        <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:2px; color:#ddd; align-items:center;">
          <span style="display:inline-flex; align-items:center; line-height:1;">${getDmgIconHtml(e.key)} ${e.label}</span>
          <span style="color:${e.color}; font-weight:bold;">${Math.round(e.value)}</span>
        </div>
      `).join("");

      dmgBreakdownHtml = `
        <div style="margin-top:6px; padding:6px; background:rgba(255,255,255,0.03); border-radius:4px; border:1px solid rgba(255,255,255,0.05);">
          <div style="font-size:10px; color:#888; font-weight:800; text-transform:uppercase; margin-bottom:4px; border-bottom:1px solid rgba(255,255,255,0.05); padding-bottom:2px;">
            ${state.currentLang === "es" ? "Distribución de Daño" : "Damage Distribution"}
          </div>
          ${breakdownItems}
        </div>
      `;
    }
  }

  let radialHtml = "";
  if (stats.radial) {
    const radialDmg = stats.radial.damage || stats.radial.totalDamage || 0;
    const radius = stats.radial.radius || 0;
    const falloff = stats.radial.damageFalloff != null ? `${(stats.radial.damageFalloff * 100).toFixed(0)}%` : "";

    let radialDmgBreakdown = "";
    if (stats.radial.damageTypes) {
      const radialEntries = Object.entries(stats.radial.damageTypes)
        .map(([key, val]) => {
          const k = key.toLowerCase();
          const meta = damageMeta(k, state.currentLang);
          return { key: k, label: meta.label, color: meta.color, value: val };
        })
        .filter(e => e.value > 0);

      if (radialEntries.length > 0) {
        radialDmgBreakdown = radialEntries.map(e => `
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#bbb; margin-left:8px; align-items:center; margin-top:1px;">
            <span style="display:inline-flex; align-items:center; line-height:1;">${getDmgIconHtml(e.key)} ${e.label}</span>
            <span style="color:${e.color};">${Math.round(e.value)}</span>
          </div>
        `).join("");
      }
    }

    radialHtml = `
      <div style="margin-top:6px; padding:6px; background:rgba(155,89,182,0.05); border-radius:4px; border:1px solid rgba(155,89,182,0.15);">
        <div style="font-size:10px; color:#9b59b6; font-weight:800; text-transform:uppercase; margin-bottom:4px; border-bottom:1px solid rgba(155,89,182,0.15); padding-bottom:2px; display:flex; justify-content:space-between; align-items:center;">
          <span style="display:inline-flex; align-items:center; line-height:1;">${getDmgIconHtml("blast")} ${state.currentLang === "es" ? "Daño Radial" : "Radial Damage"}</span>
          <span>${radius}m</span>
        </div>
        ${radialDmgBreakdown || `
          <div style="display:flex; justify-content:space-between; font-size:11px; color:#ddd; align-items:center;">
            <span>${state.currentLang === "es" ? "Daño Total" : "Total Damage"}</span>
            <span style="color:#9b59b6; font-weight:bold;">${Math.round(radialDmg)}</span>
          </div>
        `}
        ${falloff ? `<div style="font-size:9px; color:var(--label-color); margin-top:2px; text-align:right;">${state.currentLang === "es" ? "Caída: " : "Falloff: "}${falloff}</div>` : ""}
      </div>
    `;
  }

  const isMelee = stats.type && stats.type.toLowerCase() === "melee";

  const statLabels = {
    es: {
      damage: "Daño",
      critChance: "Prob. Crítica",
      critMult: "Multiplicador Crítico",
      statusChance: "Prob. Estado",
      fireRate: "Cadencia",
      attackSpeed: "Velocidad de Ataque",
      magazine: "Cargador",
      reload: "Tiempo de Recarga",
      range: "Alcance",
      comboDuration: "Duración de Combo",
      blockAngle: "Ángulo de Bloqueo",
      followThrough: "Traspasar",
      heavyAttack: "Ataque Pesado",
      slamAttack: "Ataque Terrestre (Slam)"
    },
    en: {
      damage: "Damage",
      critChance: "Crit Chance",
      critMult: "Crit Multiplier",
      statusChance: "Status Chance",
      fireRate: "Fire Rate",
      attackSpeed: "Attack Speed",
      magazine: "Magazine",
      reload: "Reload Time",
      range: "Melee Range",
      comboDuration: "Combo Duration",
      blockAngle: "Block Angle",
      followThrough: "Follow Through",
      heavyAttack: "Heavy Attack",
      slamAttack: "Slam Attack"
    }
  };

  const labels = statLabels[state.currentLang === "es" ? "es" : "en"];

  const renderTypeRows = (damageTypes, small = false) => {
    if (!damageTypes) return "";
    const entries = Object.entries(damageTypes)
      .map(([key, val]) => {
        const k = key.toLowerCase();
        const meta = damageMeta(k, state.currentLang);
        return { key: k, label: meta.label, color: meta.color, value: val };
      })
      .filter(e => e.value > 0).sort((a, b) => b.value - a.value);
    const fs = small ? "10px" : "11px";
    return entries.map(e => `
      <div style="display:flex; justify-content:space-between; font-size:${fs}; margin-bottom:2px; color:#ddd; align-items:center;">
        <span style="display:inline-flex; align-items:center; line-height:1;">${getDmgIconHtml(e.key)} ${e.label}</span>
        <span style="color:${e.color}; font-weight:bold;">${Math.round(e.value)}</span>
      </div>`).join("");
  };

  const fireModes = Array.isArray(stats.fireModes) ? stats.fireModes.filter(m => (m.damage > 0) || m.damageTypes) : [];
  const hasFireModes = !isMelee && fireModes.length >= 2;
  let fireModesHtml = "";
  if (hasFireModes) {
    fireModesHtml = fireModes.map(m => {
      const nameEs = { "Normal": "Normal", "Alt-Fire": "Disparo Alt.", "Charge": "Carga", "Charged": "Cargado", "Secondary": "Secundario" };
      const modeName = state.currentLang === "es" ? (nameEs[m.name] || m.name) : m.name;
      const typeRows = renderTypeRows(m.damageTypes, true);
      return `
        <div style="margin-top:6px; padding:6px; background:rgba(255,255,255,0.03); border-radius:4px; border:1px solid rgba(255,255,255,0.06);">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; font-weight:800; color:var(--wf-gold-text); border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:3px; margin-bottom:3px;">
            <span style="text-transform:uppercase; letter-spacing:0.5px;">${modeName}</span>
            <span>${Math.round(m.damage)}</span>
          </div>
          ${typeRows}
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#bbb; margin-top:2px;"><span>${labels.critChance}</span><span style="color:var(--wf-blue);">${(m.critChance || 0).toFixed(1)}% · ${(m.critMult || 0).toFixed(1)}x</span></div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#bbb;"><span>${labels.statusChance}</span><span style="color:var(--wf-purple);">${(m.statusChance || 0).toFixed(1)}%</span></div>
          <div style="display:flex; justify-content:space-between; font-size:10px; color:#bbb;"><span>${labels.fireRate}</span><span>${(m.fireRate || 0).toFixed(2)}</span></div>
        </div>`;
    }).join("");
  }

  let coBadgeHtml = "";
  if (stats.coScaling === "multiplicative" || stats.coScaling === "additive") {
    const isMult = stats.coScaling === "multiplicative";
    const coLabel = state.currentLang === "es"
      ? (isMult ? "Multiplicativo" : "Plano (aditivo)")
      : (isMult ? "Multiplicative" : "Flat (additive)");
    const col = isMult ? "#00ff78" : "#f1c40f";

    const rType = (state.weaponMap?.[weaponName]?.t || stats.type || "").toLowerCase();
    const coMod = rType.includes("melee") ? "Condition Overload"
      : rType.includes("shotgun") ? "Galvanized Savvy"
      : rType.includes("pistol") ? "Galvanized Shot"
      : "Galvanized Aptitude";
    const tip = state.currentLang === "es"
      ? `Con ${coMod} (y sus variantes), el daño por estado ${isMult ? "se MULTIPLICA con el daño base y escala mucho mejor" : "se SUMA de forma plana y escala peor"}.`
      : `With ${coMod} (and its variants), status damage ${isMult ? "stacks MULTIPLICATIVELY with base damage and scales much better" : "adds up FLATLY and scales worse"}.`;

    coBadgeHtml = `
      <div title="${tip}" style="display:flex; justify-content:space-between; align-items:center; margin:4px 0 2px; padding:4px 6px; background:${isMult ? "rgba(0,255,120,0.06)" : "rgba(241,196,15,0.06)"}; border:1px solid ${isMult ? "rgba(0,255,120,0.2)" : "rgba(241,196,15,0.2)"}; border-radius:4px; cursor:help;">
        <span style="font-size:10px; color:#888; font-weight:800; text-transform:uppercase; letter-spacing:0.5px;">Condition Overload</span>
        <span style="font-size:11px; color:${col}; font-weight:bold;">${coLabel}</span>
      </div>`;
  }

  let htmlRows = [];

  if (!hasFireModes && stats.damage && stats.damage > 0) {
    htmlRows.push(`
      <div class="tooltip-drop-row"><span>${labels.damage}</span><span style="color:var(--wf-gold-text); font-weight:bold;">${Math.round(stats.damage)}</span></div>
    `);
  }
  if (!hasFireModes && stats.critChance && stats.critChance > 0) {
    htmlRows.push(`
      <div class="tooltip-drop-row"><span>${labels.critChance}</span><span style="color:var(--wf-blue);">${stats.critChance.toFixed(1)}%</span></div>
    `);
  }
  if (!hasFireModes && stats.critMult && stats.critMult > 0) {
    htmlRows.push(`
      <div class="tooltip-drop-row"><span>${labels.critMult}</span><span style="color:var(--wf-blue);">${stats.critMult.toFixed(1)}x</span></div>
    `);
  }
  if (!hasFireModes && stats.statusChance && stats.statusChance > 0) {
    htmlRows.push(`
      <div class="tooltip-drop-row"><span>${labels.statusChance}</span><span style="color:var(--wf-purple);">${stats.statusChance.toFixed(1)}%</span></div>
    `);
  }

  if (isMelee) {
    if (stats.fireRate && stats.fireRate > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.attackSpeed}</span><span>${stats.fireRate.toFixed(2)}</span></div>
      `);
    }
    if (stats.range && stats.range > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.range}</span><span>${stats.range.toFixed(1)}m</span></div>
      `);
    }
    if (stats.comboDuration && stats.comboDuration > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.comboDuration}</span><span>${stats.comboDuration}s</span></div>
      `);
    }
    if (stats.blockAngle && stats.blockAngle > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.blockAngle}</span><span>${stats.blockAngle}°</span></div>
      `);
    }
    if (stats.followThrough && stats.followThrough > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.followThrough}</span><span>${(stats.followThrough * 100).toFixed(0)}%</span></div>
      `);
    }
    if (stats.heavyAttack && stats.heavyAttack > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.heavyAttack}</span><span style="color:#e67e22; font-weight:bold;">${Math.round(stats.heavyAttack)}</span></div>
      `);
    }
    if (stats.slamAttack && stats.slamAttack > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.slamAttack}</span><span style="color:#d35400; font-weight:bold;">${Math.round(stats.slamAttack)}</span></div>
      `);
    }
  } else {
    if (!hasFireModes && stats.fireRate && stats.fireRate > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.fireRate}</span><span>${stats.fireRate.toFixed(2)}</span></div>
      `);
    }
    if (stats.magazine && stats.magazine > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.magazine}</span><span>${stats.magazine}</span></div>
      `);
    }
    if (stats.reload && stats.reload > 0) {
      htmlRows.push(`
        <div class="tooltip-drop-row"><span>${labels.reload}</span><span>${stats.reload.toFixed(1)}s</span></div>
      `);
    }
  }

  return `<div class="tooltip-section" style="padding-top:4px;">
      ${coBadgeHtml}
      ${fireModesHtml}
      ${htmlRows.join("")}
      ${hasFireModes ? "" : dmgBreakdownHtml}
      ${radialHtml}
  </div>`;
}

function buildTooltipHtml(weaponName, details) {
  if (!weaponName) return "";
  const lichSource = lichSourceOf(weaponName);

  const weaponWikiUrl = `https://wiki.warframe.com/w/${encodeURIComponent(weaponName)}`;
  const t = TEXTS[state.currentLang];

  let contentHtml = "";
  if (details && details.components?.length && !lichSource) {
    contentHtml += buildComponentsHtml(details.components);
    contentHtml += buildDropsHtml(details.components);
  } else if (lichSource) {
    contentHtml += buildLichHtml(lichSource);
  }

  if (!contentHtml && !getCombatStats(weaponName)) return "";

  const statsHtml = buildStatsHtml(weaponName);

  let html = `<div class="preview-tooltip">
      <h4><a href="${weaponWikiUrl}" target="_blank" class="wiki-link" style="color:var(--wf-purple); border-bottom-color:var(--wf-purple);">${weaponName}</a></h4>
      
      <div style="display:flex; border-bottom:1px solid #333; margin-bottom:8px;">
          <button onclick="this.parentElement.nextElementSibling.style.display='block'; this.parentElement.nextElementSibling.nextElementSibling.style.display='none'; this.style.color='var(--wf-gold-text)'; this.style.borderBottom='2px solid var(--wf-gold-text)'; this.nextElementSibling.style.color='#888'; this.nextElementSibling.style.borderBottom='none';" style="flex:1; background:none; border:none; color:var(--wf-gold-text); border-bottom:2px solid var(--wf-gold-text); padding:5px; cursor:pointer; font-weight:bold; font-size:12px; font-family:'Roboto', sans-serif;">${t.recipe}</button>
          
          <button onclick="this.parentElement.nextElementSibling.style.display='none'; this.parentElement.nextElementSibling.nextElementSibling.style.display='block'; this.style.color='var(--wf-gold-text)'; this.style.borderBottom='2px solid var(--wf-gold-text)'; this.previousElementSibling.style.color='#888'; this.previousElementSibling.style.borderBottom='none';" style="flex:1; background:none; border:none; color:#888; padding:5px; cursor:pointer; font-weight:bold; font-size:12px; font-family:'Roboto', sans-serif;">${t.stats}</button>
      </div>

      <div class="tooltip-tab-content recipe-tab">
          ${contentHtml || `<div class="tooltip-section" style="padding:15px; text-align:center;"><span style="color:#888; font-style:italic;">${t.recipeNotAvailable}</span></div>`}
      </div>
      <div class="tooltip-tab-content stats-tab" style="display:none;">
          ${statsHtml}
      </div>
  </div>`;

  return html;
}

function buildComponentsHtml(components) {
  const t = TEXTS[state.currentLang];
  let html = `<div class="tooltip-section"><span class="tooltip-section-title">${t.requirements}</span>`;
  html += components
    .map((c) => {
      const cImgPath = getItemIcon(c.name);
      const isItemInteractive = c.name.includes("Prime");
      const escapedName = c.name.replaceAll("'", String.raw`\'`);
      const onclickAttr = isItemInteractive
        ? `onclick="event.stopPropagation(); globalThis.openSetFromRelicReward('${escapedName}')" title="Ver Set de ${c.name}"`
        : "";

      const ducatsHtml = (c.ducats && c.ducats > 0) ? `<span style="color:#888">${c.ducats}<img src="assets/Ducats.webp" class="ducat-icon"></span>` : "";
      return `<div class="tooltip-drop-row ${isItemInteractive ? "item-interactive" : ""}" ${onclickAttr}><span style="display:flex; align-items:center;"><img src="${cImgPath}" class="tooltip-res-img" onerror="this.style.display='none'">${c.itemCount}x ${c.name}</span>${ducatsHtml}</div>`;
    })
    .join("");
  html += `</div>`;
  return html;
}

function buildDropsHtml(components) {
  const t = TEXTS[state.currentLang];
  const allDrops = [];
  components.forEach((c) => {
    if (c.drops) {
      c.drops.forEach((d) =>
        allDrops.push({ loc: d.location, chance: d.chance, rarity: d.rarity }),
      );
    }
  });

  const relevantDrops = allDrops
    .filter((d) => d.loc && !d.loc.includes("Vaulted"))
    .sort((a, b) => b.chance - a.chance)
    .slice(0, 8);

  if (relevantDrops.length === 0) return "";

  let html = `<div class="tooltip-section"><span class="tooltip-section-title">${t.dropLocations}</span>`;

  html += relevantDrops
    .map((d) => {
      const colorClass =
        d.rarity === "Common" ? "t-chance-high" : "t-chance-low";
      let locHtml = "";
      if (d.loc.includes("Relic")) {
        const relicName = d.loc.replace(" Relic", "").trim();
        const escapedRelic = relicName.replaceAll("'", String.raw`\'`);
        locHtml = `<span class="relic-link" onclick="selectRelicFromPreview('${escapedRelic}')" title="Ver Reliquia">${d.loc}</span>`;
      } else {
        const cleanLoc = d.loc.split(":")[0].split(",")[0].trim();
        const wikiUrl = `https://wiki.warframe.com/w/${encodeURIComponent(cleanLoc)}`;
        locHtml = `<a href="${wikiUrl}" target="_blank" class="wiki-link">${d.loc}</a>`;
      }

      return `<div class="tooltip-drop-row">${locHtml}<span class="${colorClass}">${(d.chance * 100).toFixed(1)}%</span></div>`;
    })
    .join("");

  html += `</div>`;
  return html;
}

const LICH_WIKI = {
  kuva: "Kuva_Lich",
  tenet: "Sisters_of_Parvos",
  coda: "Technocyte_Coda",
  glast: "Ergo_Glast",
};

export function lichSourceOf(weaponName) {
  if (ORIGENES[weaponName]?.some(([fuente]) => fuente === "glast")) return "glast";
  return /^(?:dual )?(kuva|tenet|coda) /i.exec(weaponName)?.[1].toLowerCase() || null;
}

function buildLichHtml(source) {
  const t = TEXTS[state.currentLang];
  const sourceName = t.lichSources[source];
  const sourceUrl = `https://wiki.warframe.com/w/${LICH_WIKI[source]}`;
  return `<div class="tooltip-section"><span class="tooltip-section-title">${t.requirements}</span><div class="tooltip-drop-row" style="justify-content:center; padding:8px 0; border:none;"><span style="color:#dcb3ff; text-align:center;">Source: <a href="${sourceUrl}" target="_blank" class="wiki-link" style="color:var(--wf-gold-text);">${sourceName}</a></span></div></div>`;
}

export function renderRivenCardHTML(container, data) {
  const isEs = state.currentLang === "es";
  const polaritySymbol = data.polarity || "V";
  const rank = data.rank !== undefined ? data.rank : 8;
  const drain = data.drain || (10 + rank);
  const imgUrl = data.imgUrl || DEFAULT_WEAPON_DATA_URL;
  const title = data.title || "Riven Mod";
  const stats = data.stats || [];
  const mr = data.masteryRank;
  const rollsHtml = data.rolls == null ? "" : `<span class="riven-cycle-icon riven-card-rolls">${isEs ? "Ciclos" : "Rolls"} ${data.rolls}</span>`;
  const weaponName = data.weaponName || "";
  const editable = Boolean(data.editable);
  const weaponType = data.weaponType || state.weaponMap?.[weaponName]?.t;

  const gRankSelect = document.getElementById("g-rank");
  if (gRankSelect && gRankSelect.options.length <= 3) {
    const currentVal = gRankSelect.value || "8";
    gRankSelect.innerHTML = "";
    for (let r = 8; r >= 0; r--) {
      const label = r === 8 ? (isEs ? "Máx (8)" : "Max (8)") : r === 0 ? (isEs ? "Mín (0)" : "Min (0)") : `${isEs ? "Rango" : "Rank"} ${r}`;
      const opt = new Option(label, r.toString());
      gRankSelect.appendChild(opt);
    }
    gRankSelect.value = currentVal;
  }

  const activeDotIndex = rank > 0 ? Math.min(rank - 1, 7) : 0;
  const dotsHtml = Array.from({ length: 8 }).map((_, i) => {
    const dotA11y = editable
      ? ` tabindex="${i === activeDotIndex ? "0" : "-1"}" role="button" aria-label="${escapeHTML(isEs ? `Rango ${i + 1} de 8 (actual: ${rank})` : `Rank ${i + 1} of 8 (current: ${rank})`)}"`
      : "";
    return `
    <div class="rank-dot ${i < rank ? 'active' : ''}" data-index="${i}" title="${isEs ? `Poner rango ${i + 1}` : `Set rank to ${i + 1}`}"${dotA11y}></div>
  `;
  }).join("");

  const statsHtml = stats.map((s, idx) => {
    const isNeg = s.isPositive != null ? !s.isPositive : s.value < 0;
    const cleanName = nombreStatVisible(s.name, weaponType, isEs) || (s.name.charAt(0).toUpperCase() + s.name.slice(1));

    let rowId = "row-stat1";
    if (isNeg) {
      rowId = "row-statNeg";
    } else {
      for (let n = 1; n <= 3; n++) {
        const sel = document.getElementById(`g-stat${n}`);
        if (sel && sel.value === s.name) {
          rowId = `row-stat${n}`;
          break;
        }
      }
    }
    const valId = rowId === "row-statNeg" ? "g-valNeg" : `g-val${rowId.replace("row-stat", "")}`;
    const sign = isNeg ? "-" : "+";
    const unidad = statUnit(normalizeStatName(s.name, weaponType));
    let valueHtml;
    if (editable) {
      const valIn = document.getElementById(valId);
      const rawVal = valIn && valIn.value !== "" ? valIn.value.replace(/^[+-]/, "") : String(Math.abs(s.value));
      const widthCh = Math.max(rawVal.length, 2) + 0.4;
      valueHtml = `${sign}<input class="riven-stat-input" type="text" inputmode="decimal" autocomplete="off" data-val-id="${valId}" aria-label="${escapeHTML(cleanName)}" value="${escapeHTML(rawVal)}" style="width:${widthCh}ch">${unidad}`;
    } else {
      valueHtml = `${sign}${Math.abs(s.value).toFixed(1)}${unidad}`;
    }
    const lineTitle = editable
      ? (isEs ? "Haz clic para editar el valor aquí" : "Click to edit value here")
      : (isEs ? "Haz clic para editar este stat" : "Click to edit this stat");
    const dividerHtml = isNeg && idx > 0 ? '<div class="riven-stats-divider" aria-hidden="true"></div>' : '';
    return `${dividerHtml}
      <div class="riven-stat-line ${isNeg ? 'negative' : 'positive'}" data-row-id="${rowId}" title="${lineTitle}">
        <span class="riven-stat-value">${valueHtml}</span><span class="riven-stat-name">${escapeHTML(cleanName)}</span>
      </div>
    `;
  }).join("");

  let titleHtml = `<span class="riven-title-roll">${escapeHTML(title)}</span>`;
  if (weaponName && title.startsWith(weaponName)) {
    const currentNaked = getNakedName(weaponName);
    const siblings = state.allRivenNames ? state.allRivenNames.filter(
      (n) => getNakedName(n) === currentNaked
    ).toSorted((a, b) => a.localeCompare(b)) : [];
    const suffix = title.substring(weaponName.length).trim();
    const variantA11y = editable
      ? ` tabindex="0" role="button" aria-label="${escapeHTML(isEs ? `Cambiar variante (${weaponName})` : `Cycle weapon variant (${weaponName})`)}"`
      : "";
    const weaponHtml = siblings.length > 1
      ? `<span class="riven-card-variant-selector riven-title-weapon" title="${isEs ? "Haz clic para cambiar la variante" : "Click to cycle weapon variant"}"${variantA11y}>${escapeHTML(weaponName)}</span>`
      : `<span class="riven-title-weapon">${escapeHTML(weaponName)}</span>`;
    const rollHtml = suffix ? `<span class="riven-title-roll">${escapeHTML(suffix)}</span>` : "";
    titleHtml = `${weaponHtml}${rollHtml}`;
  }

  container.innerHTML = `
    <div class="riven-card-dynamic">
      <div class="riven-header">
        <span class="riven-polarity">${polaritySymbol}</span>
        <div class="riven-rank-dots">
          ${dotsHtml}
        </div>
        <span class="riven-drain">${drain}</span>
      </div>

      <div class="riven-art-placeholder">
         <img src="${imgUrl}" alt="Riven Art" onerror="this.src=DEFAULT_WEAPON_DATA_URL" />
      </div>

      <h3 class="riven-title" title="${escapeHTML(title)}">
        ${titleHtml}
      </h3>

      <div class="riven-stats-list">
        ${statsHtml || `<div class="riven-stats-empty">+ ${isEs ? "estadísticas" : "stats"}</div>`}
      </div>

      <div class="riven-footer">
        ${mr ? `<span class="riven-card-mr">MR ${mr}</span>` : ""}
        ${rollsHtml}
      </div>
    </div>
  `;

  const cardElement = container.querySelector(".riven-card-dynamic");
  if (cardElement) {
    const dotEls = cardElement.querySelectorAll(".rank-dot");
    dotEls.forEach(dot => {
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        const clickedIndex = parseInt(dot.dataset.index);
        let newRank = clickedIndex + 1;
        if (newRank === rank) {
          newRank = rank - 1;
        }
        const gRankSelect = document.getElementById("g-rank");
        if (gRankSelect) {
          gRankSelect.value = newRank.toString();
          gRankSelect.dispatchEvent(new Event("change"));
          calculateModalGrade();
        }
      });
      if (editable) {
        activarConTeclado(dot);
        dot.addEventListener("keydown", (e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const gRankSelect = document.getElementById("g-rank");
          if (!gRankSelect) return;
          const actual = Number.parseInt(gRankSelect.value || String(rank), 10);
          const base = Number.isFinite(actual) ? actual : rank;
          const nextRank = e.key === "ArrowRight" ? Math.min(8, base + 1) : Math.max(0, base - 1);
          if (nextRank === base) return;
          gRankSelect.value = String(nextRank);
          gRankSelect.dispatchEvent(new Event("change"));
          calculateModalGrade();
        });
      }
    });

    if (editable) {
      cardElement.querySelectorAll(".riven-stat-input").forEach((inp) => {
        const valId = inp.dataset.valId;
        inp.addEventListener("focus", () => {
          if (restaurandoFocoCarta) return;
          const valIn = document.getElementById(valId);
          inp.dataset.focusVal = valIn?.value ?? inp.value;
          inp.select();
        });
        inp.addEventListener("input", () => {
          if (inp.value.includes(",")) {
            const pos = inp.selectionStart;
            inp.value = inp.value.replaceAll(",", ".");
            if (pos != null && typeof inp.setSelectionRange === "function") {
              inp.setSelectionRange(pos, pos);
            }
          }
          ajustarAnchoInput(inp);
          const valido = parsearValorCarta(inp.value);
          if (valido !== null) {
            sincronizarFilaDesdeCarta(valId, valido);
          }
        });
        const restaurarSiInvalido = () => {
          const valido = parsearValorCarta(inp.value);
          if (valido !== null) {
            if (inp.value !== valido) {
              inp.value = valido;
              ajustarAnchoInput(inp);
            }
            return;
          }
          const valIn = document.getElementById(valId);
          const targetVal = inp.dataset.focusVal ?? valIn?.value ?? "";
          inp.value = targetVal.replace(/^[+-]/, "");
          ajustarAnchoInput(inp);
          if (valIn && targetVal !== valIn.value) {
            sincronizarFilaDesdeCarta(valId, targetVal);
          }
        };
        inp.addEventListener("blur", restaurarSiInvalido);
        inp.addEventListener("change", restaurarSiInvalido);
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            inp.blur();
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            const orig = inp.dataset.focusVal;
            const valIn = document.getElementById(valId);
            const fallback = valIn?.value ?? "";
            const targetVal = orig != null ? orig : fallback;
            inp.value = targetVal.replace(/^[+-]/, "");
            ajustarAnchoInput(inp);
            if (valIn && targetVal !== valIn.value) {
              sincronizarFilaDesdeCarta(valId, targetVal);
            }
            inp.blur();
            return;
          }
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const parsed = Number.parseFloat(inp.value.replaceAll(",", "."));
            const valIn = document.getElementById(valId);
            const fallback = Number.parseFloat(valIn?.value || "0");
            const actual = Number.isFinite(parsed) ? parsed : (Number.isFinite(fallback) ? Math.abs(fallback) : 0);
            const delta = e.key === "ArrowUp" ? 0.1 : -0.1;
            const next = Math.max(0.1, Number((actual + delta).toFixed(4)));
            const nextStr = String(next);
            inp.value = nextStr;
            ajustarAnchoInput(inp);
            sincronizarFilaDesdeCarta(valId, nextStr);
          }
        });
      });
    }

    const statLines = cardElement.querySelectorAll(".riven-stat-line");
    statLines.forEach(line => {
      line.addEventListener("click", (e) => {
        e.stopPropagation();
        const targetRowId = line.dataset.rowId;
        const targetRow = document.getElementById(targetRowId);
        if (targetRow) {
          targetRow.style.transition = "background-color 0.3s ease";
          targetRow.style.backgroundColor = "rgba(155, 89, 182, 0.25)";
          setTimeout(() => {
            targetRow.style.backgroundColor = "";
          }, 800);
        }
        const cardInput = line.querySelector(".riven-stat-input");
        if (cardInput) {
          if (e.target !== cardInput) {
            cardInput.focus({ preventScroll: true });
          }
          return;
        }
        if (targetRow) {
          let valInputId = targetRowId === "row-statNeg" ? "g-valNeg" : "g-val" + targetRowId.replace("row-stat", "");
          const valIn = document.getElementById(valInputId);
          if (valIn) {
            valIn.focus({ preventScroll: true });
            valIn.select();
          }
        }
      });
      line.addEventListener("mouseenter", () => {
        const targetRow = document.getElementById(line.dataset.rowId);
        if (targetRow) {
          targetRow.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        }
      });
      line.addEventListener("mouseleave", () => {
        const targetRow = document.getElementById(line.dataset.rowId);
        if (targetRow) {
          targetRow.style.backgroundColor = "";
        }
      });
    });

    const variantSelectorEl = cardElement.querySelector(".riven-card-variant-selector");
    if (variantSelectorEl) {
      variantSelectorEl.addEventListener("click", (e) => {
        e.stopPropagation();
        const currentNaked = getNakedName(weaponName);
        const siblings = state.allRivenNames ? state.allRivenNames.filter(
          (n) => getNakedName(n) === currentNaked
        ).toSorted((a, b) => a.localeCompare(b)) : [];

        if (siblings.length > 1) {
          const currentIndex = siblings.findIndex(s => s.toLowerCase() === weaponName.toLowerCase());
          const nextIndex = (currentIndex + 1) % siblings.length;
          const nextVariant = siblings[nextIndex];
          selectRivenWeapon(nextVariant);
        }
      });
      if (editable) activarConTeclado(variantSelectorEl);
    }
  }
}

function updatePreviewDOM(panel, imgPath, tooltipHtml) {
  let wrapper =
    panel.querySelector(".riven-weapon-preview") ||
    document.createElement("div");
  if (!wrapper.parentElement) {
    wrapper.className = "riven-weapon-preview";
    wrapper.onclick = (e) => {
      wrapper.classList.toggle("mobile-active");
      e.stopPropagation();
    };
    panel.appendChild(wrapper);
  }

  let img =
    wrapper.querySelector(".riven-weapon-img") || document.createElement("img");
  if (!img.parentElement) {
    img.className = "riven-weapon-img";
    img.onerror = () => {
      img.src = DEFAULT_WEAPON_DATA_URL;
      img.style.opacity = 0.5;
    };
    wrapper.appendChild(img);
  }

  const absPath = new URL(imgPath, globalThis.location.href).href;
  if (img.src !== absPath) {
    img.classList.add("loading");
    img.onload = () => img.classList.remove("loading");
    img.src = imgPath;
  }

  wrapper.querySelector(".preview-tooltip")?.remove();
  if (tooltipHtml) {
    const temp = document.createElement("div");
    temp.innerHTML = tooltipHtml;
    if (temp.firstChild) wrapper.appendChild(temp.firstChild);
  }
}


export function centerVariantCard(carousel, card) {
  if (!carousel || !card) return;
  const leftOffset = card.offsetLeft;
  const cardWidth = card.offsetWidth;
  const carouselWidth = carousel.offsetWidth;
  const targetScrollLeft = leftOffset - (carouselWidth / 2) + (cardWidth / 2);
  carousel.scrollTo({ left: targetScrollLeft, behavior: "smooth" });
}

function initCarouselHoverScroll() {
  const carousel = document.getElementById("riven-variants-carousel");
  if (!carousel) return;

  if (carousel.dataset.hoverScrollInit) return;
  carousel.dataset.hoverScrollInit = "true";

  let scrollInterval = null;
  let scrollSpeed = 0;

  const startScrolling = (speed) => {
    scrollSpeed = speed;
    if (scrollInterval) return;

    const scrollStep = () => {
      if (scrollSpeed === 0) {
        stopScrolling();
        return;
      }
      carousel.scrollLeft += scrollSpeed;
      scrollInterval = requestAnimationFrame(scrollStep);
    };
    scrollInterval = requestAnimationFrame(scrollStep);
  };

  const stopScrolling = () => {
    if (scrollInterval) {
      cancelAnimationFrame(scrollInterval);
      scrollInterval = null;
    }
    scrollSpeed = 0;
  };

  carousel.addEventListener("mousemove", (e) => {
    const rect = carousel.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const width = rect.width;
    const edgeSize = 55;

    if (x < edgeSize) {
      const intensity = (edgeSize - x) / edgeSize;
      const speed = -Math.round(2 + intensity * 6);
      startScrolling(speed);
      carousel.style.cursor = "w-resize";
    } else if (x > width - edgeSize) {
      const intensity = (x - (width - edgeSize)) / edgeSize;
      const speed = Math.round(2 + intensity * 6);
      startScrolling(speed);
      carousel.style.cursor = "e-resize";
    } else {
      stopScrolling();
      carousel.style.cursor = "default";
    }
  });

  carousel.addEventListener("mouseleave", () => {
    stopScrolling();
    carousel.style.cursor = "default";
  });
}

function varianteAccesible(card, name, elegida) {
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.setAttribute("aria-label", name);
  card.setAttribute("aria-pressed", String(elegida));
  activarConTeclado(card);
}

export function renderVariants(currentWeaponName) {
  const section = document.getElementById("riven-variants-carousel-section");
  const carousel = document.getElementById("riven-variants-carousel");
  if (!section || !carousel || !state.allRivenNames) return;

  const currentNaked = getNakedName(currentWeaponName);
  const siblings = state.allRivenNames.filter(
    (name) => getNakedName(name) === currentNaked,
  );

  if (siblings.length <= 1) {
    section.style.display = "none";
    carousel.innerHTML = "";
    carousel.dataset.baseWeapon = "";
    return;
  }

  section.style.display = "block";

  const previousBase = carousel.dataset.baseWeapon || "";
  if (previousBase === currentNaked) {
    const cards = carousel.querySelectorAll(".variant-card");
    cards.forEach((card) => {
      const isSelected = card.title.toUpperCase() === currentWeaponName.toUpperCase();
      card.setAttribute("aria-pressed", String(isSelected));
      if (isSelected) {
        card.classList.add("active");
        setTimeout(() => {
          centerVariantCard(carousel, card);
        }, 50);
      } else {
        card.classList.remove("active");
      }
    });
    initCarouselHoverScroll();
    return;
  }

  carousel.dataset.baseWeapon = currentNaked;
  const fragment = document.createDocumentFragment();

  siblings
    .toSorted((a, b) => a.localeCompare(b))
    .forEach((name) => {
      const isSelected = name.toUpperCase() === currentWeaponName.toUpperCase();

      const card = document.createElement("div");
      card.className = `variant-card ${isSelected ? "active" : ""}`;
      card.title = name;
      card.onclick = () => selectRivenWeapon(name);
      varianteAccesible(card, name, isSelected);
      const displayLabel =
        name.toUpperCase().replace(currentNaked.toUpperCase(), "").trim() ||
        "Base";

      card.innerHTML = `
        <img src="${getWeaponImagePath(name, getWeaponDetails(name))}" onerror="this.src=DEFAULT_WEAPON_DATA_URL">
        <span class="v-name-small">${displayLabel}</span>`;

      if (isSelected) {
        setTimeout(() => {
          centerVariantCard(carousel, card);
        }, 100);
      }

      fragment.appendChild(card);
    });

  carousel.replaceChildren(fragment);
  initCarouselHoverScroll();
}

export function renderModalVariants(currentWeaponName) {
  const section = document.getElementById("g-modal-variants-section");
  const carousel = document.getElementById("g-modal-variants-carousel");
  if (!section || !carousel || !state.allRivenNames) return;

  const currentNaked = getNakedName(currentWeaponName);
  const siblings = state.allRivenNames.filter(
    (name) => getNakedName(name) === currentNaked,
  );

  if (siblings.length <= 1) {
    section.style.display = "none";
    carousel.innerHTML = "";
    return;
  }

  section.style.display = "block";
  const fragment = document.createDocumentFragment();

  siblings
    .toSorted((a, b) => a.localeCompare(b))
    .forEach((name) => {
      const isSelected = name.toUpperCase() === currentWeaponName.toUpperCase();

      const card = document.createElement("div");
      card.className = `variant-card ${isSelected ? "active" : ""}`;
      card.style.width = "100px";
      card.style.padding = "6px";
      card.style.fontSize = "0.75rem";
      card.title = name;
      card.onclick = () => selectRivenWeapon(name);
      varianteAccesible(card, name, isSelected);

      const displayLabel =
        name.toUpperCase().replace(currentNaked.toUpperCase(), "").trim() ||
        "Base";

      card.innerHTML = `
        <img src="${getWeaponImagePath(name, getWeaponDetails(name))}" onerror="this.src=DEFAULT_WEAPON_DATA_URL" style="width: 70px; height: 42px; object-fit: contain;">
        <span class="v-name-small" style="font-size: 0.72rem; margin-top: 4px;">${displayLabel}</span>`;

      fragment.appendChild(card);
    });

  carousel.replaceChildren(fragment);
}

export function syncModalVariantCarousel(name) {
  const carousel = document.getElementById("g-modal-variants-carousel");
  if (!carousel) return;
  const cards = carousel.querySelectorAll(".variant-card");
  cards.forEach((card) => {
    card.setAttribute("aria-pressed", String(card.title.toUpperCase() === name.toUpperCase()));
    if (card.title.toUpperCase() === name.toUpperCase()) {
      card.classList.add("active");
    } else {
      card.classList.remove("active");
    }
  });
}

function engancharCierreListaArmas(input) {
  const lista = document.getElementById("rivenDropdown");
  if (!input || !lista || lista.dataset.cierre) return;
  lista.dataset.cierre = "true";
  const cerrar = () => {
    if (input.value.trim()) clearTimeout(rivenDebounceTimer);
    lista.classList.add("hidden");
  };
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (lista.classList.contains("hidden")) {
      if (input.value.trim()) clearTimeout(rivenDebounceTimer);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    cerrar();
  });
  document.addEventListener("click", (e) => {
    if (e.target !== input && !lista.contains(e.target)) cerrar();
  }, true);
}

export function handleRivenInput() {
  clearTimeout(rivenDebounceTimer);
  const input = document.getElementById("rivenWeaponInput");
  engancharCierreListaArmas(input);
  const clearBtn = document.getElementById("btn-clear-riven-search");
  if (input && clearBtn) {
    clearBtn.style.display = input.value.trim() ? "block" : "none";
  }
  if (armaElegida && input?.value.trim() === armaElegida) {
    document.getElementById("rivenDropdown")?.classList.add("hidden");
    return;
  }

  rivenDebounceTimer = setTimeout(() => {
    const dropdown = document.getElementById("rivenDropdown");
    if (!input || !dropdown) return;

    const val = input.value.toUpperCase().trim();
    if (!val) {
      dropdown.classList.add("hidden");
      armaElegida = null;
      syncCtxHash("riven", "");
      renderRivenPreview(null);
      return;
    }

    if (!state.allRivenNames?.length) {
      state.allRivenNames = Object.keys(state.weaponMap || {}).sort((a, b) =>
        a.localeCompare(b),
      );
    }

    const nakedVal = getNakedName(val.toLowerCase());
    const seen = new Set();
    const matches = state.allRivenNames
      .filter((n) => {
        if (seen.has(n)) return false;
        const directMatch = n.toUpperCase().includes(val);
        const familyMatch = nakedVal.length >= 3 && getNakedName(n).includes(nakedVal);
        if (directMatch || familyMatch) { seen.add(n); return true; }
        return false;
      })
      .slice(0, 10);
    if (matches.length > 0) {
      dropdown.replaceChildren(
        ...matches.map((name) => {
          const item = document.createElement("div");
          item.className = "dropdown-item";
          item.style = "display: flex; justify-content: space-between; align-items: center; gap: 15px; padding: 8px 12px;";

          const textSpan = document.createElement("span");
          textSpan.textContent = name;

          const imgUrl = getWeaponImagePath(name, getWeaponDetails(name));
          const img = document.createElement("img");
          img.loading = "lazy";
          img.src = imgUrl;
          img.style = "width: 40px; height: 24px; object-fit: contain; border-radius: 2px; background: rgba(0,0,0,0.1);";
          img.onerror = () => { img.src = DEFAULT_WEAPON_DATA_URL; };

          item.appendChild(textSpan);
          item.appendChild(img);
          onTap(item, () => selectRivenWeapon(name));
          return item;
        }),
      );
      dropdown.classList.remove("hidden");
    } else {
      dropdown.classList.add("hidden");
    }
  }, 300);
}

function preparaHistorial(weaponName) {
  const deLaFamilia = (h) => h && getRivenSlug(h.weaponName) === getRivenSlug(weaponName);
  const actual = state.currentWeaponHistory;
  const cargado = [actual, state.hudWeaponHistory].find((h) => deLaFamilia(h) && !h.loading && h.data);
  if (cargado) {
    state.currentWeaponHistory = { ...cargado, weaponName };
    return;
  }
  if (deLaFamilia(actual) && actual === historialPedido) {
    actual.weaponName = weaponName;
    return;
  }
  const pedido = { weaponName, data: [], loading: true };
  historialPedido = pedido;
  state.currentWeaponHistory = pedido;
  getWeaponHistory(weaponName)
    .then((historyData) => {
      if (state.currentWeaponHistory !== pedido) return;
      historialPedido = null;
      state.currentWeaponHistory = { weaponName: pedido.weaponName, data: historyData, loading: false };
      refreshCurrentRivenMetaStats(pedido.weaponName);
      calculateModalGrade();
    })
    .catch((err) => {
      console.warn("Could not fetch historical data for " + weaponName, err);
      if (historialPedido === pedido) historialPedido = null;
      pedido.loading = false;
    });
}

export function selectRivenWeapon(name) {
  const input = document.getElementById("rivenWeaponInput");
  if (!input || !name) return;
  if (state.weaponMap && !state.weaponMap[name]) {
    const match = Object.keys(state.weaponMap).find((k) => k.toLowerCase() === name.toLowerCase());
    if (match) name = match;
  }
  clearTimeout(rivenDebounceTimer);
  document.getElementById("rivenDropdown")?.classList.add("hidden");

  const oldName = armaElegida;
  const oldNaked = getNakedName(oldName);
  const newNaked = getNakedName(name);
  const isSameFamily = oldName && oldNaked === newNaked;

  if (!isSameFamily) {
    const modeRiven = document.getElementById("mode-riven");
    if (modeRiven) {
      modeRiven.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  if (armaElegida === name && input.value === name) {
    syncCtxHash("riven", name);
    const carousel = document.getElementById("riven-variants-carousel");
    if (carousel) {
      const cards = carousel.querySelectorAll(".variant-card");
      cards.forEach((card) => {
        if (card.title.toUpperCase() === name.toUpperCase()) {
          centerVariantCard(carousel, card);
        }
      });
    }
    return;
  }

  armaElegida = name;
  input.value = name;
  syncCtxHash("riven", name);

  const clearBtn = document.getElementById("btn-clear-riven-search");
  if (clearBtn) clearBtn.style.display = "block";

  renderRivenPreview(name);
  preparaHistorial(name);
  const weaponData = state.weaponMap?.[name];
  if (weaponData) {
    if (!isSameFamily) {
      populateRivenSelects(weaponData.t);
    }
    renderMetaStats(name, weaponData.t);
  }
  fetchRivenAverage(name);

  if (isSameFamily && typeof calculateModalGrade === "function") {
    calculateModalGrade();
  }

  const gradingModal = document.getElementById("grading-modal");
  if (gradingModal && !gradingModal.classList.contains("hidden")) {
    if (!isSameFamily) invalidateGradingSnapshot("pending");
    const weaponData = state.weaponMap?.[name];
    if (weaponData) {
      document.getElementById("g-weapon-name").innerHTML = escapeHTML(name);
      renderMetaStats(name, weaponData.t, "modal-meta-stats-container");
    }
    syncModalVariantCarousel(name);
  }

  const indexSearchInput = document.getElementById("indexSearchInput");
  if (indexSearchInput) {
    if (!isSameFamily || indexSearchInput.value === oldName) indexSearchInput.value = name;
    filterRivenIndex(!isSameFamily);
  }
}

const statNameToSlug = (val, weaponType) => {
  if (!val) return null;
  const internalName = normalizeStatName(val, weaponType);
  const statDef = RIVEN_STATS.find((s) => normalizeStatName(s.name_en, weaponType) === internalName);
  if (statDef?.spliced) return null;
  return statDef?.slug || null;
};

export function openRivenMarket() {
  const inputVal = document.getElementById("rivenWeaponInput")?.value.trim();
  if (!inputVal) return showToast(TEXTS[state.currentLang]?.errNoWeapon || "Pick a weapon first.");
  if (!state.weaponMap?.[inputVal]) return showToast(TEXTS[state.currentLang]?.errNoWeapon || "Pick a weapon first.");

  let url = `https://warframe.market/auctions/search?type=riven&weapon_url_name=${getRivenSlug(inputVal)}&polarity=any&sort_by=price_asc`;

  const weaponType = state.weaponMap[inputVal]?.t;
  const positives = ["g-stat1", "g-stat2", "g-stat3"]
    .map((id) => statNameToSlug(document.getElementById(id)?.value, weaponType))
    .filter(Boolean);
  const negative = statNameToSlug(document.getElementById("g-statNeg")?.value, weaponType);

  if (positives.length > 0) url += `&positive_stats=${positives.join(",")}`;
  if (negative) url += `&negative_stats=${negative}`;

  globalThis.open(url, "_blank");
}

export function syncRivenSliders() {
  const weaponName = document.getElementById("rivenWeaponInput")?.value?.trim();
  if (!weaponName || !state.weaponMap[weaponName]) return;
  const weaponData = state.weaponMap[weaponName];

  const currentRank = Number.parseInt(document.getElementById("g-rank")?.value || "8");
  const rankScale = (currentRank + 1) / 9;

  let buffCount = 0;
  let hasNeg = false;
  const rows = [
    { suffix: "1", isNeg: false },
    { suffix: "2", isNeg: false },
    { suffix: "3", isNeg: false },
    { suffix: "Neg", isNeg: true }
  ];

  rows.forEach(r => {
    const sel = document.getElementById(`g-stat${r.suffix}`);
    const valIn = document.getElementById(`g-val${r.suffix}`);
    if (sel && valIn && valIn.offsetParent && sel.value) {
      if (r.isNeg) hasNeg = true;
      else buffCount++;
    }
  });

  rows.forEach(r => {
    const sel = document.getElementById(`g-stat${r.suffix}`);
    const valIn = document.getElementById(`g-val${r.suffix}`);
    const sliderContainer = document.getElementById(`g-slider-container${r.suffix}`);
    const slider = document.getElementById(`g-slider${r.suffix}`);
    const sliderMin = document.getElementById(`g-slider-min${r.suffix}`);
    const sliderMax = document.getElementById(`g-slider-max${r.suffix}`);
    const unidad = sel?.value ? statUnit(normalizeStatName(sel.value, weaponData?.t)) : "%";
    const unidadEl = document.getElementById(`g-unit${r.suffix}`);
    if (unidadEl) unidadEl.textContent = unidad;

    if (sel && valIn && valIn.offsetParent && sel.value) {
      const internalName = normalizeStatName(sel.value, weaponData?.t);
      const range = getRivenStatRange(weaponData, internalName, r.isNeg, buffCount, hasNeg);

      if (range) {
        let fraction = 0.5;
        const oldMin = Number.parseFloat(slider.min || "0");
        const oldMax = Number.parseFloat(slider.max || "0");
        const currentVal = valIn.value ? Math.abs(Number.parseFloat(valIn.value)) : 0;

        if (oldMax > oldMin && oldMin > 0 && currentVal > 0) {
          fraction = (currentVal - oldMin) / (oldMax - oldMin);
          fraction = Math.max(0.0, Math.min(1.0, fraction));
        }

        const minMag = Math.min(Math.abs(range.min), Math.abs(range.max));
        const maxMag = Math.max(Math.abs(range.min), Math.abs(range.max));
        const scaledMin = Number((minMag * rankScale).toFixed(1));
        const scaledMax = Number((maxMag * rankScale).toFixed(1));
        const scaledMid = Number((Math.abs(range.mid) * rankScale).toFixed(1));

        sliderContainer.classList.remove("hidden");

        slider.min = scaledMin;
        slider.max = scaledMax;
        sliderMin.innerText = `${scaledMin}${unidad}`;
        sliderMax.innerText = `${scaledMax}${unidad}`;

        if (!valIn.value && document.activeElement !== valIn) {
          valIn.value = scaledMid;
          valIn.dataset.slider = valIn.value;
        } else if (valIn.value === valIn.dataset.slider && oldMax > oldMin && oldMin > 0 && (oldMin !== scaledMin || oldMax !== scaledMax)) {
          valIn.value = Number((scaledMin + fraction * (scaledMax - scaledMin)).toFixed(1));
          valIn.dataset.slider = valIn.value;
        }
        if (valIn.value) slider.value = Math.abs(Number.parseFloat(valIn.value));

        if (!slider.dataset.bound) {
          slider.dataset.bound = "true";
          slider.addEventListener("input", (e) => {
            valIn.value = e.target.value;
            calculateModalGrade();
          });
        }
      } else {
        sliderContainer.classList.add("hidden");
      }
    } else {
      if (sliderContainer) sliderContainer.classList.add("hidden");
      if (valIn && (!sel || !sel.value)) valIn.value = "";
    }
  });
}

function ensureRankOptions(select) {
  if (!select) return;
  const isEs = state.currentLang === "es";
  const frag = document.createDocumentFragment();
  for (let r = 8; r >= 0; r--) {
    const label = r === 8 ? (isEs ? "Máx (8)" : "Max (8)") : r === 0 ? (isEs ? "Mín (0)" : "Min (0)") : `${isEs ? "Rango" : "Rank"} ${r}`;
    frag.appendChild(new Option(label, String(r)));
  }
  select.replaceChildren(frag);
}

function readGradingMeta() {
  const activeRoll = globalThis.activeGradingRolls
    ? (globalThis.activeGradingRolls.activeIndex === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR)
    : null;
  const polEl = document.getElementById("g-polarity");
  const rollsEl = document.getElementById("g-rolls");
  const mrEl = document.getElementById("g-mr");
  const polarity = polEl?.value || activeRoll?.polarity || gradingMeta.polarity || "V";
  const rollsRaw = rollsEl && rollsEl.value !== ""
    ? Number.parseInt(rollsEl.value, 10)
    : (activeRoll?.rolls != null ? Number(activeRoll.rolls) : gradingMeta.rolls);
  const rolls = Number.isFinite(rollsRaw) ? rollsRaw : null;
  const mrRaw = mrEl && mrEl.value !== ""
    ? Number.parseInt(mrEl.value, 10)
    : (activeRoll?.mr != null ? Number(activeRoll.mr) : gradingMeta.mr);
  const mr = Number.isFinite(mrRaw) ? mrRaw : null;
  return { polarity, rolls, mr };
}

function leeStatsFormulario() {
  const stats = [];
  const leeFila = (selId, valId, isPositive) => {
    const sel = document.getElementById(selId);
    const valIn = document.getElementById(valId);
    if (!sel || !valIn || !sel.value || valIn.closest?.(".hidden")) return;
    const num = Math.abs(Number.parseFloat(valIn.value));
    if (!Number.isFinite(num) || num === 0) return;
    stats.push({ name: sel.value, value: isPositive ? num : -num, isPositive });
  };
  ["1", "2", "3"].forEach((n) => leeFila(`g-stat${n}`, `g-val${n}`, true));
  leeFila("g-statNeg", "g-valNeg", false);
  return stats;
}

function readCurrentModalRoll() {
  const activeRoll = globalThis.activeGradingRolls
    ? (globalThis.activeGradingRolls.activeIndex === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR)
    : null;
  const weapon = document.getElementById("rivenWeaponInput")?.value?.trim() || activeRoll?.weaponName || "";
  if (!weapon) return null;
  const rank = Number.parseInt(document.getElementById("g-rank")?.value ?? "8", 10);
  const { polarity, rolls, mr } = readGradingMeta();
  return { weapon, rank, polarity, rolls, mr, stats: leeStatsFormulario() };
}

function syncGradingShareBtn() {
  const btn = document.getElementById("btn-grading-share");
  if (!btn) return;
  const roll = readCurrentModalRoll();
  btn.disabled = !roll || !encodeRivenHash(roll);
}

async function copyRivenRollLink() {
  await copiarEnlaceRiven(readCurrentModalRoll());
}

function rollHasMinimumStats(roll) {
  return Boolean(roll?.weapon && Array.isArray(roll.stats) && roll.stats.filter((s) => s.isPositive).length >= 2);
}

function rollMatchesSnapshot(roll, snap) {
  if (!roll || !snap) return false;
  if (roll.weapon !== snap.weapon || roll.rank !== snap.rank) return false;
  if ((roll.rolls ?? null) !== (snap.rolls ?? null)) return false;
  if (!Array.isArray(roll.stats) || !Array.isArray(snap.stats) || roll.stats.length !== snap.stats.length) return false;
  for (let i = 0; i < roll.stats.length; i++) {
    const a = roll.stats[i];
    const b = snap.stats[i];
    if (a.name !== b.name || Boolean(a.isPositive) !== Boolean(b.isPositive)) return false;
    if (Math.abs(Number(a.value) - Number(b.value)) > 1e-6) return false;
  }
  return true;
}

function syncGradingImageBtn(reasonHint = null) {
  const btn = document.getElementById("btn-grading-image");
  if (!btn) return;
  const t = TEXTS[state.currentLang]?.deeplinks || TEXTS.en.deeplinks;
  const roll = readCurrentModalRoll();
  const ready = rollHasMinimumStats(roll) && rollMatchesSnapshot(roll, gradingCardSnapshot);
  btn.disabled = !ready;
  if (ready) {
    btn.dataset.disabledReason = "";
    btn.title = t.copyImage;
  } else {
    const reason = reasonHint || (rollHasMinimumStats(roll) ? "pending" : "stats");
    btn.dataset.disabledReason = reason;
    btn.title = reason === "pending" ? t.copyImagePending : t.copyImageNeedStats;
  }
}

function invalidateGradingSnapshot(reasonHint = "stats") {
  gradingAppraisalSeq++;
  gradingCardSnapshot = null;
  syncGradingImageBtn(reasonHint);
}

async function copyRivenRollImage() {
  const roll = readCurrentModalRoll();
  if (!rollHasMinimumStats(roll) || !rollMatchesSnapshot(roll, gradingCardSnapshot)) {
    syncGradingImageBtn();
    return false;
  }
  const t = TEXTS[state.currentLang]?.deeplinks || TEXTS.en.deeplinks;
  const cardData = buildShareCardData({ ...gradingCardSnapshot, date: new Date() }, state.currentLang);
  const blobPromise = shareCardToPngBlob(cardData);
  const res = await copyOrDownloadShareCard(blobPromise, cardData.fileName);
  if (res.status === "copied") {
    showToast(t.imageCopied, { type: "success", duration: 2500, tag: "riven-image-share" });
    return true;
  }
  if (res.status === "downloaded") {
    showToast(t.imageDownloaded, { type: "info", duration: 3000, tag: "riven-image-share" });
    return true;
  }
  showToast(t.imageError, { type: "error", duration: 3500, tag: "riven-image-share" });
  return false;
}

export function calculateModalGrade() {
  clearTimeout(gradeDebounceTimer);

  syncRivenSliders();
  syncGradingShareBtn();
  const previewRoll = readCurrentModalRoll();
  invalidateGradingSnapshot(rollHasMinimumStats(previewRoll) ? "pending" : "stats");
  const seq = gradingAppraisalSeq;

  gradeDebounceTimer = setTimeout(() => {
    if (seq !== gradingAppraisalSeq) return;
    const weaponName = document.getElementById("rivenWeaponInput").value.trim();
    if (!weaponName || !state.weaponMap[weaponName]) {
      limpiarHuecoComparables();
      invalidateGradingSnapshot("stats");
      return;
    }

    if (state.currentWeaponHistory?.weaponName !== weaponName) preparaHistorial(weaponName);

    const weaponData = state.weaponMap[weaponName];
    const currentRank = Number.parseInt(
      document.getElementById("g-rank").value || "8",
    );
    const scaleFactor = 9 / (currentRank + 1);
    const resultsDiv = document.getElementById("grading-modal-results");
    const stats = leeStatsFormulario().map(({ name, value }) => ({ name, value, projected: value * scaleFactor }));

    const buffCount = stats.filter((s) => s.value > 0).length;
    const hasNeg = stats.some((s) => s.value < 0);

    if (globalThis.activeGradingRolls) {
      const activeRoll = globalThis.activeGradingRolls.activeIndex === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR;
      if (activeRoll) {
        activeRoll.stats = stats.map(s => ({
          name: s.name,
          value: s.value,
          isPositive: s.value > 0
        }));
        const rollsInput = document.getElementById("g-rolls");
        const mrInput = document.getElementById("g-mr");
        if (rollsInput) activeRoll.rolls = rollsInput.value === "" ? null : Number(rollsInput.value);
        if (mrInput) activeRoll.mr = mrInput.value === "" ? null : Number(mrInput.value);
      }
    }

    const modalPreviewContainer = document.getElementById("modal-riven-preview-container");
    if (modalPreviewContainer) {
      const focoCarta = capturarFocoCarta(modalPreviewContainer);
      const { polarity: polarityValue, rolls: rollsValue, mr: mrValue } = readGradingMeta();
      const imgPath = getWeaponImagePath(weaponName, weaponData);

      const positiveStats = stats.filter((s) => s.value > 0);
      const generatedName = generateRivenName(weaponName, positiveStats, weaponData, buffCount, hasNeg, currentRank) || (weaponName + " Riven");

      if (globalThis.activeGradingRolls && globalThis.activeGradingRolls.rollL && globalThis.activeGradingRolls.rollR) {
        const activeIdx = globalThis.activeGradingRolls.activeIndex;
        modalPreviewContainer.innerHTML = `
          <div class="comparison-cards-wrapper">
            <div id="modal-card-rollL" class="riven-roll-slot${activeIdx === 0 ? ' riven-roll-active' : ''}"></div>
            <div id="modal-card-rollR" class="riven-roll-slot${activeIdx === 1 ? ' riven-roll-active' : ''}"></div>
          </div>
        `;
        const containerL = document.getElementById("modal-card-rollL");
        const containerR = document.getElementById("modal-card-rollR");

        const renderRollPreview = (container, roll, editable) => {
          const rollPol = roll.polarity || polarityValue;
          const rollStats = roll.stats || [];
          const rollPosStats = rollStats.filter(s => s.isPositive != null ? !!s.isPositive : s.value > 0);
          const rollGenName = generateRivenName(weaponName, rollPosStats, weaponData, rollPosStats.length, rollStats.some(s => s.isPositive != null ? !s.isPositive : s.value < 0), currentRank) || (weaponName + " Riven");
          renderRivenCardHTML(container, {
            polarity: rollPol,
            rank: currentRank,
            drain: 10 + currentRank,
            imgUrl: imgPath,
            title: rollGenName,
            weaponName: weaponName,
            weaponType: weaponData?.t,
            editable,
            stats: rollStats,
            masteryRank: roll.mr,
            rolls: roll.rolls
          });
        };

        renderRollPreview(containerL, globalThis.activeGradingRolls.rollL, activeIdx === 0);
        renderRollPreview(containerR, globalThis.activeGradingRolls.rollR, activeIdx === 1);
      } else {
        renderRivenCardHTML(modalPreviewContainer, {
          polarity: polarityValue,
          rank: currentRank,
          drain: 10 + currentRank,
          imgUrl: imgPath,
          title: generatedName,
          weaponName: weaponName,
          weaponType: weaponData?.t,
          editable: true,
          stats: stats.map(s => ({
            name: s.name,
            value: s.value
          })),
          masteryRank: mrValue,
          rolls: rollsValue
        });
      }
      restaurarFocoCarta(modalPreviewContainer, focoCarta);
    }

    limpiarHuecoComparables(!!globalThis.activeGradingRolls);

    if (!stats.length) {
      resultsDiv.classList.add("hidden");
      invalidateGradingSnapshot("stats");
      return;
    }

    if (buffCount < 2) {
      resultsDiv.classList.remove("hidden");
      const isEs = state.currentLang === "es";
      resultsDiv.innerHTML = `
        <div style="text-align: center; padding: 25px; color: #888; border: 1px dashed rgba(255,255,255,0.06); border-radius: 8px; background: rgba(0,0,0,0.15); margin-top: 15px;">
          ${isEs ? "Elige al menos 2 stats positivos para calcular la tasación y el grado del riven." : "Pick at least 2 positive stats to calculate the riven appraisal and grades."}
        </div>
      `;
      invalidateGradingSnapshot("stats");
      return;
    }

    resultsDiv.classList.remove("hidden");

    if (globalThis.activeGradingRolls && globalThis.activeGradingRolls.rollL && globalThis.activeGradingRolls.rollR) {
      resultsDiv.innerHTML = "";
      const isEs = state.currentLang === "es";
      const activeIdx = globalThis.activeGradingRolls.activeIndex;
      const weaponImg = getWeaponImagePath(weaponName, weaponData);
      const captureCompare = (idx) => (payload) => {
        if (seq !== gradingAppraisalSeq || globalThis.activeGradingRolls?.activeIndex !== idx) return;
        gradingCardSnapshot = {
          ...payload,
          weapon: weaponName,
          weaponType: weaponData?.t,
          weaponImage: weaponImg,
          rank: currentRank,
        };
        syncGradingImageBtn();
      };

      const headerDiv = document.createElement("div");
      headerDiv.style = "text-align: center; margin-bottom: 12px; font-weight: bold; color: var(--wf-gold-text); font-size: 14px; text-transform: uppercase; letter-spacing: 1px; text-shadow: 0 0 10px rgba(220,179,255,0.3); background: rgba(255,255,255,0.02); padding: 6px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.05);";
      headerDiv.innerText = isEs ? "COMPARATIVA DE RIVENS" : "RIVEN COMPARISON";
      resultsDiv.appendChild(headerDiv);

      const sideBySideContainer = document.createElement("div");
      sideBySideContainer.className = "results-compare-row";

      const leftWrapper = generateRollResultsDOM(
        globalThis.activeGradingRolls.rollL,
        weaponData,
        weaponName,
        currentRank,
        scaleFactor,
        activeIdx === 0 ? captureCompare(0) : null,
      );
      if (activeIdx !== 0) {
        leftWrapper.style.opacity = "0.65";
      }
      
      const rightWrapper = generateRollResultsDOM(
        globalThis.activeGradingRolls.rollR,
        weaponData,
        weaponName,
        currentRank,
        scaleFactor,
        activeIdx === 1 ? captureCompare(1) : null,
      );
      if (activeIdx !== 1) {
        rightWrapper.style.opacity = "0.65";
      }

      sideBySideContainer.appendChild(leftWrapper);
      sideBySideContainer.appendChild(rightWrapper);
      resultsDiv.appendChild(sideBySideContainer);
      return;
    }

    const fragment = document.createDocumentFragment();

    const positiveStats = stats.filter((s) => s.value > 0);
    const generatedName = generateRivenName(weaponName, positiveStats, weaponData, buffCount, hasNeg, currentRank);
    if (generatedName) {
      const nameHeader = document.createElement("div");
      nameHeader.style = "text-align: center; margin-bottom: 12px; font-weight: bold; color: var(--wf-gold-text); font-size: 14px; text-transform: uppercase; letter-spacing: 1px; text-shadow: 0 0 10px rgba(220,179,255,0.3); background: rgba(255,255,255,0.02); padding: 6px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.05);";
      nameHeader.innerText = generatedName;
      fragment.appendChild(nameHeader);
    }

    const meta = getMetaStats(weaponData.name || weaponName, weaponData.t);
    const gridContainer = document.createElement("div");
    gridContainer.className = "results-layout-grid";
    const statsTable = buildStatsTable(stats, weaponData, buffCount, hasNeg, state.currentLang === "es", { meta, weaponName, escala: scaleFactor });
    const previewBox = document.getElementById("modal-riven-preview-container");
    const columnaLateral = previewBox ? creaNodo("div", "gr-lateral") : null;
    if (columnaLateral) {
      columnaLateral.appendChild(statsTable);
      previewBox.appendChild(columnaLateral);
    } else {
      const statsCol = document.createElement("div");
      statsCol.className = "results-stats-col";
      statsCol.appendChild(statsTable);
      gridContainer.appendChild(statsCol);
    }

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

    const isEs = state.currentLang === "es";

    const warningHtml = buildAppraisalWarningsHtml({ desirabilityMultiplier, stats, isEs });
    estCard.innerHTML = buildAppraisalCardHTML({
      tier, tierColor,
      minPrice: appraisal.suggestedMin,
      maxPrice: appraisal.suggestedMax,
      finalScore: appraisal.adjustedScore,
      demanda, precioTipico,
      warningHtml, isEs, withSimilarButton: true,
      histLoading: !!(state.currentWeaponHistory?.weaponName === weaponName && state.currentWeaponHistory.loading)
    });
    const { rolls: rollsForAppraisal } = readGradingMeta();
    const weaponImg = getWeaponImagePath(weaponName, weaponData);
    const snapshotStats = stats
      .filter((s) => Number.isFinite(s.value) && s.value !== 0)
      .map((s) => ({ name: s.name, value: s.value, isPositive: s.value > 0 }));
    const tipoCiclo = weaponData?.t || meta?.t;
    (columnaLateral ?? estCard).insertAdjacentHTML("beforeend", cicloRivenHtml({ stats, arma: nivelesDelArma(meta, weaponName, tipoCiclo), weaponName, tipo: tipoCiclo, rolls: rollsForAppraisal, isEs }));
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
      conComparables: true,
      rolls: rollsForAppraisal,
      onResult: (res) => {
        if (seq !== gradingAppraisalSeq) return;
        gradingCardSnapshot = {
          weapon: weaponName,
          rivenName: generatedName || null,
          weaponType: weaponData?.t,
          weaponImage: weaponImg,
          rank: currentRank,
          rolls: rollsForAppraisal,
          stats: snapshotStats,
          grade: tier,
          gradeColor: tierColor,
          score: appraisal.adjustedScore,
          price: { low: res.low, fair: res.fair, high: res.high },
          confidence: { level: res.confidenceLevel, source: res.confidenceSource },
        };
        syncGradingImageBtn();
      },
    });
    gridContainer.appendChild(estCard);
    fragment.appendChild(gridContainer);

    resultsDiv.replaceChildren(fragment);
    moverComparablesAlHueco(resultsDiv);

    const searchBtn = document.getElementById("btn-search-similar-rivens");
    if (searchBtn) {
      searchBtn.addEventListener("click", () => {
        activarPestanaTasador("gr-tab-similar");
        searchBtn.disabled = true;
          searchBtn.style.opacity = "0.6";
          searchBtn.style.cursor = "not-allowed";
          const originalHtml = searchBtn.innerHTML;
          const ts = (TEXTS[state.currentLang] || TEXTS.en).rivenSimilar || TEXTS.en.rivenSimilar;
          searchBtn.innerHTML = `<img src="assets/dmg/DmgVoidSmall64.webp" style="width:14px; height:14px; object-fit:contain; animation: spin 1s linear infinite;"> ${ts.searching}`;

          const positiveNames = stats.filter(s => s.value > 0).map(s => normalizeStatName(s.name, weaponData?.t));
          const negativeName = stats.find(s => s.value < 0) ? normalizeStatName(stats.find(s => s.value < 0).name, weaponData?.t) : null;

          const simContainer = document.getElementById("similar-rivens-container");
          fetchSimilarRivens(weaponName, positiveNames, negativeName, true)
            .then(({ auctions: similar, error }) => {
              if (!simContainer?.isConnected) return;

              simContainer.style.display = "block";
              simContainer.style.maxHeight = "360px";
              simContainer.style.overflowY = "auto";
              if (error) {
                const _msg = ts.blocked;
                simContainer.innerHTML = `<div style="font-size:12px; color:#f59e0b; text-align:center; padding:8px 0;">${_msg}</div>`;
                return;
              }
              if (similar.length === 0) {
                simContainer.innerHTML = `<div style="font-size:12px; color:#888; text-align:center; padding:8px 0;">${ts.none}</div>`;
                return;
              }

              let _wfmUrl = `https://warframe.market/auctions/search?type=riven&weapon_url_name=${getRivenSlug(weaponName)}&sort_by=price_asc`;
              const _posSlugs = positiveNames.map((n) => statNameToSlug(n, weaponData?.t)).filter(Boolean);
              const _negSlug = statNameToSlug(negativeName, weaponData?.t);
              if (_posSlugs.length > 0) _wfmUrl += `&positive_stats=${_posSlugs.join(",")}`;
              if (_negSlug) _wfmUrl += `&negative_stats=${_negSlug}`;
              let simHtml = `<div style="display:flex; justify-content:space-between; align-items:center; margin:0 0 8px 0;">
                  <h5 style="margin:0; color:#aaa; text-transform:uppercase; font-size:10px; letter-spacing:1px;">${ts.title}</h5>
                  <a href="${_wfmUrl}" target="_blank" rel="noopener" style="font-size:10px; color:#00e5ff; text-decoration:none; border:1px solid rgba(0,229,255,0.35); border-radius:4px; padding:2px 7px; white-space:nowrap;">warframe.market ↗</a>
                </div>`;

              const _ingame = similar.filter(a => a.owner?.status === "ingame");
              const _src = _ingame.length >= 2 ? _ingame : similar;
              const _onlyIngame = _src === _ingame;
              const _simPrices = _src.map(a => a.buyout_price || a.starting_price).filter(p => p > 0).sort((x, y) => x - y);
              if (_simPrices.length) {
                const _min = _simPrices[0];
                const _med = _simPrices[Math.floor((_simPrices.length - 1) / 2)];
                const _tag = _onlyIngame ? ts.tagIngame : ts.tagAll;
                const _plat = '<span class="plat-icon-inline" aria-hidden="true"></span>';
                simHtml += `<div style="font-size:11px; color:#00e5ff; background:rgba(0,229,255,0.07); border:1px solid rgba(0,229,255,0.28); border-radius:6px; padding:7px 9px; margin-bottom:8px; line-height:1.4; font-variant-numeric:tabular-nums;">
                  <b style="text-transform:uppercase; letter-spacing:0.5px;">${ts.realPrice}</b> <span style="opacity:.6; font-size:0.9em;">(${_tag})</span><br>
                  <span style="color:#fff; font-weight:800; font-size:1.05em;">~${_med}${_plat}</span> ${ts.median} · ${ts.from} <b>${_min}${_plat}</b>
                  <span style="opacity:.65;">(${_simPrices.length} ${ts.listings})</span>
                </div>`;
              }

              const getShortStatName = (urlName, positive) => {
                const isEs = state.currentLang === "es";
                const sign = positive ? "+" : "-";

                switch (urlName) {
                  case "channeling_damage":
                    return `${sign}${isEs ? "Combo Inicial" : "Initial Combo"}`;
                  case "channeling_efficiency":
                    return `${sign}${isEs ? "Eficiencia de Ataque Pesado" : "Heavy Attack Efficiency"}`;
                  case "charge_damage":
                    return `${sign}${isEs ? "Daño de Ataque Pesado" : "Heavy Attack Damage"}`;
                  case "critical_chance":
                    return `${sign}${isEs ? "Prob. Crítica" : "Crit Chance"}`;
                  case "critical_damage":
                    return `${sign}${isEs ? "Daño Crítico" : "Crit Damage"}`;
                  case "multishot":
                    return `${sign}${isEs ? "Multidisparo" : "Multishot"}`;
                  case "base_damage_/_melee_damage":
                  case "base_damage":
                    return `${sign}${isEs ? "Daño" : "Damage"}`;
                  case "fire_rate_/_attack_speed":
                  case "fire_rate":
                    return `${sign}${isEs ? "Cadencia" : "Fire Rate"}`;
                  case "status_chance":
                    return `${sign}${isEs ? "Prob. Estado" : "Status Chance"}`;
                  case "status_duration":
                    return `${sign}${isEs ? "Dur. Estado" : "Status Dur"}`;
                  case "toxin_damage":
                    return `${sign}${isEs ? "Toxina" : "Toxin"}`;
                  case "heat_damage":
                    return `${sign}${isEs ? "Calor" : "Heat"}`;
                  case "electric_damage":
                    return `${sign}${isEs ? "Electricidad" : "Electric"}`;
                  case "cold_damage":
                    return `${sign}${isEs ? "Frío" : "Cold"}`;
                  case "impact_damage":
                    return `${sign}${isEs ? "Impacto" : "Impact"}`;
                  case "puncture_damage":
                    return `${sign}${isEs ? "Perforación" : "Puncture"}`;
                  case "slash_damage":
                    return `${sign}${isEs ? "Cortante" : "Slash"}`;
                  case "weapon_recoil":
                  case "recoil":
                    return `${positive ? "-" : "+"}${isEs ? "Retroceso" : "Recoil"}`;
                  case "magazine_capacity":
                    return `${sign}${isEs ? "Cargador" : "Mag"}`;
                  case "reload_speed":
                    return `${sign}${isEs ? "Recarga" : "Reload"}`;
                  case "ammo_maximum":
                    return `${sign}${isEs ? "Munición" : "Ammo"}`;
                  case "flight_speed":
                    return `${sign}${isEs ? "Vel. Vuelo" : "Flight"}`;
                  case "zoom":
                    return `${sign}${isEs ? "Zoom" : "Zoom"}`;
                  case "punch_through":
                    return `${sign}${isEs ? "Atravesar" : "Punch"}`;
                  case "melee_range":
                    return `${sign}${isEs ? "Alcance" : "Range"}`;
                  case "combo_duration":
                    return `${sign}${isEs ? "Dur. Combo" : "Combo Dur"}`;
                  default:
                    const clean = urlName.replace(/_/g, " ");
                    return `${sign}${clean.charAt(0).toUpperCase() + clean.slice(1)}`;
                }
              };

              const _whisperTexts = [];
              similar.forEach((auction, _simIdx) => {
                const price = auction.buyout_price || auction.starting_price;
                const rivenName = auction.item.name || "Riven";
                const sellerName = auction.owner.ingame_name;
                const sellerStatus = auction.owner.status;

                const dotColor = sellerStatus === "ingame" ? "#00ff78" : "#9b59b6";

                const _profileUrl = `https://warframe.market/profile/${encodeURIComponent(sellerName)}`;
                const _auctionUrl = auction.id ? `https://warframe.market/auction/${auction.id}` : _profileUrl;

                const posHtml = auction.item.attributes
                  .filter(a => a.positive)
                  .map(a => getShortStatName(a.url_name, true))
                  .join(" ");

                const negAttr = auction.item.attributes.find(a => !a.positive);
                const negHtml = negAttr ? getShortStatName(negAttr.url_name, false) : "";

                const whisperText = `/w ${sellerName} Hi! I want to buy your ${weaponName} Riven Mod [${rivenName}] for ${price} platinum. (warframe.market)`;

                const _sellerNameSafe = escapeHTML(sellerName);
                const _rivenNameSafe = escapeHTML(rivenName);
                _whisperTexts.push(whisperText);
                const _copiedMsg = ts.copied;

                simHtml += `<div style="display: flex; flex-direction: column; gap: 4px; background: rgba(0,0,0,0.3); padding: 8px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.05); margin-bottom: 6px;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <a href="${_auctionUrl}" target="_blank" rel="noopener" title="${ts.viewTrade}" style="color: #dcb3ff; font-weight: bold; font-size: 11px; text-decoration: none;">[${_rivenNameSafe.toUpperCase()}] <span style="opacity:.7;">↗</span></a>
                            <span style="color: var(--wf-gold-text); font-weight: bold; font-size: 12px;">${price} <img src="assets/relic_contents/platinum.webp" style="width:11px; vertical-align:middle;"></span>
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; font-size: 10px;">
                            <span style="color: #aaa; flex: 1; min-width: 0; white-space: normal; word-break: break-word; line-height: 1.35;">${posHtml} <span style="color:#ff6666">${negHtml}</span></span>
                            <a href="${_profileUrl}" target="_blank" rel="noopener" title="${ts.sellerProfile}" style="display: flex; align-items: center; gap: 4px; font-size: 9px; color: #888; flex-shrink: 0; white-space: nowrap; text-decoration: none;">
                                <span style="width: 5px; height: 5px; border-radius: 50%; background: ${dotColor}; display: inline-block;"></span>
                                ${_sellerNameSafe} <span style="opacity:.6;">↗</span>
                            </a>
                        </div>
                        <button class="sim-whisper-btn" data-idx="${_simIdx}" data-toast="${escapeHTML(_copiedMsg)}"
                                style="margin-top: 4px; width: 100%; font-size: 9px; padding: 4px 6px; border-radius: 4px; background: rgba(0, 255, 120, 0.1); border: 1px solid rgba(0, 255, 120, 0.2); color: #00ff78; cursor: pointer; transition: all 0.2s;"
                                onmouseover="this.style.background='rgba(0, 255, 120, 0.2)'" onmouseout="this.style.background='rgba(0, 255, 120, 0.1)'">
                            ${ts.copyWhisper}
                        </button>
                    </div>`;
              });

              simContainer.innerHTML = simHtml;
              simContainer.querySelectorAll(".sim-whisper-btn").forEach(btn => {
                btn.addEventListener("click", () => {
                  const w = _whisperTexts[Number(btn.dataset.idx)] || "";
                  ClipboardService.copy(w)
                    .then((via) => showToast((via === "queued" && TEXTS[state.currentLang]?.clipboard?.queued) || btn.dataset.toast || ""));
                });
              });
            })
            .catch(err => {
              console.error("Error fetching similar rivens:", err);
              if (simContainer?.isConnected) {
                simContainer.style.display = "block";
                simContainer.innerHTML = `<div style="font-size:12px; color:#ff6666; text-align:center; padding:8px 0;">${ts.failed}</div>`;
              }
            })
            .finally(() => {
              searchBtn.disabled = false;
              searchBtn.style.opacity = "1";
              searchBtn.style.cursor = "pointer";
              searchBtn.innerHTML = originalHtml;
            });
      });
    }

  }, 250);
}

export function updateSelectExclusions() {
  const selects = Array.from(document.querySelectorAll(".riven-stat-select"));
  const selected = new Set(selects.map((s) => s.value).filter((v) => v !== ""));
  const esFusionado = (v) => !!RIVEN_STATS.find((r) => r.name_en === v)?.spliced;
  selects.forEach((sel) => {
    const otroFusionado = selects.some((o) => o !== sel && esFusionado(o.value));
    Array.from(sel.options).forEach((opt) => {
      if (opt.value !== "") {
        const isTaken = opt.value !== sel.value && (selected.has(opt.value) || (otroFusionado && esFusionado(opt.value)));
        opt.hidden = isTaken;
        opt.style.display = isTaken ? "none" : "";
      }
    });
  });
}

export function createGradingRowDOM(id) {
  const isNeg = id === "row-statNeg";
  const num = id.replace("row-stat", "");
  const div = document.createElement("div");
  div.id = id;
  div.className = isNeg ? "riven-row-wrapper gr-row gr-neg" : "riven-row-wrapper gr-row";
  div.innerHTML = `
      <select id="g-stat${num}" class="wf-input riven-stat-select${isNeg ? " negative" : ""}"
        onchange="updateSelectExclusions(); calculateModalGrade();">
        <option value="">${isNeg ? "- Negativa" : `+ STAT ${num}`}</option>
      </select>
      <div id="g-slider-container${num}" class="slider-input-container gr-slider hidden">
        <span id="g-slider-min${num}" class="gr-edge">0%</span>
        <input type="range" id="g-slider${num}" class="riven-slider" tabindex="-1" min="${isNeg ? -200 : 0}" max="${isNeg ? 0 : 200}" step="0.1" value="0"
          oninput="syncRivenInputs('g-slider${num}', 'g-val${num}'); calculateModalGrade();" />
        <span id="g-slider-max${num}" class="gr-edge">${isNeg ? "0%" : "100%"}</span>
      </div>
      <div class="gr-val">
        <input type="number" id="g-val${num}" class="wf-input riven-val-input" placeholder="0"
          oninput="syncRivenInputs('g-val${num}', 'g-slider${num}'); calculateModalGrade();" />
        <span id="g-unit${num}">%</span>
      </div>
      ${isNeg || num === "3" ? `<button type="button" class="mini-action-btn gr-del" aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).deleteItem)}" onclick="removeGradingRow('${id}')">✕</button>` : ""}
    `;
  return div;
}

function loadRollIntoInputs(rivenData) {
  if (!rivenData) return;

  removeGradingRow("row-stat3");
  removeGradingRow("row-statNeg");

  for (const n of ["1", "2"]) {
    const sel = document.getElementById(`g-stat${n}`);
    const valIn = document.getElementById(`g-val${n}`);
    const sl = document.getElementById(`g-slider${n}`);
    if (sel) sel.value = "";
    if (valIn) {
      valIn.value = "";
      delete valIn.dataset.slider;
    }
    if (sl) sl.value = "0";
  }

  let posIdx = 1;
  for (const stat of rivenData.stats) {
    const isPositive = stat.isPositive != null ? !!stat.isPositive : stat.value > 0;
    if (isPositive) {
      if (posIdx === 3) {
        showGradingRow("row-stat3");
      }
      const select = document.getElementById(`g-stat${posIdx}`);
      const valInput = document.getElementById(`g-val${posIdx}`);
      const sliderInput = document.getElementById(`g-slider${posIdx}`);
      if (select && valInput) {
        select.value = stat.name;
        if (select.value === stat.name) {
          valInput.value = Math.abs(stat.value);
          delete valInput.dataset.slider;
          if (sliderInput) sliderInput.value = Math.abs(stat.value);
        }
      }
      posIdx++;
    } else {
      showGradingRow("row-statNeg");
      const select = document.getElementById("g-statNeg");
      const valInput = document.getElementById("g-valNeg");
      const sliderInput = document.getElementById("g-sliderNeg");
      if (select && valInput) {
        select.value = stat.name;
        if (select.value === stat.name) {
          valInput.value = Math.abs(stat.value);
          delete valInput.dataset.slider;
          if (sliderInput) sliderInput.value = -Math.abs(stat.value);
        }
      }
    }
  }
  updateSelectExclusions();
  initSearchableSelects();

  const rankSelect = document.getElementById("g-rank");
  if (rankSelect && rivenData.rank != null) {
    const rankStr = String(rivenData.rank);
    if (!Array.from(rankSelect.options).some((o) => o.value === rankStr)) {
      ensureRankOptions(rankSelect);
    }
    rankSelect.value = rankStr;
  }

  gradingMeta = {
    polarity: rivenData.polarity ?? null,
    rolls: rivenData.rolls != null ? Number(rivenData.rolls) : null,
    mr: rivenData.mr != null ? Number(rivenData.mr) : null,
  };

  const polarityInput = document.getElementById("g-polarity");
  const rollsInput = document.getElementById("g-rolls");
  const mrInput = document.getElementById("g-mr");
  if (polarityInput && rivenData.polarity != null) polarityInput.value = rivenData.polarity;
  if (rollsInput) rollsInput.value = rivenData.rolls ?? "";
  if (mrInput && rivenData.mr !== null && rivenData.mr !== undefined) mrInput.value = rivenData.mr;
}

export function loadRivenRollFromLink(roll) {
  const modal = document.getElementById("grading-modal");
  if (!roll || !modal || modal.classList.contains("hidden")) return;
  loadRollIntoInputs(roll);
  document.querySelectorAll("#grading-inputs-container .custom-dropdown").forEach((d) => d.classList.add("hidden"));
  if (document.activeElement?.classList?.contains("riven-stat-search-input")) {
    document.activeElement.blur();
  }
  calculateModalGrade();
}

function switchGradingRoll(index) {
  if (!globalThis.activeGradingRolls) return;

  const currentActive = globalThis.activeGradingRolls.activeIndex === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR;
  if (currentActive) {
    currentActive.stats = leeStatsFormulario();

    const rollsInput = document.getElementById("g-rolls");
    const mrInput = document.getElementById("g-mr");
    if (rollsInput) currentActive.rolls = rollsInput.value === "" ? null : Number(rollsInput.value);
    if (mrInput) currentActive.mr = mrInput.value === "" ? null : Number(mrInput.value);
  }

  globalThis.activeGradingRolls.activeIndex = index;

  const btnL = document.getElementById("btn-tab-rollL");
  const btnR = document.getElementById("btn-tab-rollR");
  if (btnL && btnR) {
    btnL.className = `action-btn riven-roll-tab${index === 0 ? ' active' : ''}`;
    btnR.className = `action-btn riven-roll-tab${index === 1 ? ' active' : ''}`;
    btnL.ariaPressed = String(index === 0);
    btnR.ariaPressed = String(index === 1);
  }

  const nextActive = index === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR;
  if (nextActive) {
    loadRollIntoInputs(nextActive);
  }

  calculateModalGrade();
};

function olvidaTiradas() {
  globalThis.activeGradingRolls = null;
}

export function openGradingModal() {
  let name = document.getElementById("rivenWeaponInput")?.value.trim();
  if (globalThis.activeGradingRolls) {
    const { rollL, rollR, activeIndex } = globalThis.activeGradingRolls;
    const activa = activeIndex === 0 ? rollL : rollR;
    name = activa?.weaponName || (rollL || rollR)?.weaponName || name;
  }

  if (!name) return showToast(TEXTS[state.currentLang]?.errNoWeapon || "Pick a weapon first.");

  let data = null;
  if (state.weaponMap) {
    const matchedKey = Object.keys(state.weaponMap).find(k => k.toLowerCase() === name.toLowerCase());
    if (matchedKey) {
      name = matchedKey;
      data = state.weaponMap[name];
      const weaponInput = document.getElementById("rivenWeaponInput");
      if (weaponInput) weaponInput.value = name;
    }
  }

  if (!data) {
    olvidaTiradas();
    return showToast(TEXTS[state.currentLang]?.errNoWeapon || "Pick a weapon first.");
  }

  const oldTabs = document.getElementById("g-comparison-tabs");
  if (oldTabs) oldTabs.remove();
  const container = document.getElementById("grading-inputs-container");
  if (container) {
    container.querySelectorAll(".riven-row-wrapper").forEach(el => el.remove());

    const addButtonsDiv = container.querySelector(".gr-add-btns");
    ["row-stat1", "row-stat2"].forEach(id => {
      const rowDiv = createGradingRowDOM(id);
      if (addButtonsDiv) {
        container.insertBefore(rowDiv, addButtonsDiv);
      } else {
        container.appendChild(rowDiv);
      }
    });
  }

  const btnAddPos = document.getElementById("btn-add-pos");
  if (btnAddPos) btnAddPos.style.display = "block";
  const btnAddNeg = document.getElementById("btn-add-neg");
  if (btnAddNeg) btnAddNeg.style.display = "block";

  document.getElementById("g-weapon-name").innerHTML = escapeHTML(name);
  renderModalVariants(name);
  document.getElementById("grading-modal").classList.remove("hidden");

  const resetGradingInputs = () => {
    document.querySelectorAll(".riven-stat-select").forEach(sel => sel.value = "");
    document.querySelectorAll(".riven-val-input").forEach(inp => inp.value = "");
    document.querySelectorAll(".riven-slider").forEach(sl => sl.value = "0");
    const rankSelect = document.getElementById("g-rank");
    if (rankSelect) rankSelect.value = "8";
  };
  resetGradingInputs();
  gradingMeta = { polarity: null, rolls: null, mr: null };
  invalidateGradingSnapshot("stats");
  populateRivenSelects(data.t);
  document.getElementById("grading-modal-results").classList.add("hidden");
  limpiarHuecoComparables(!!globalThis.activeGradingRolls);
  if (!sameWeaponName(state.currentWeaponHistory?.weaponName, name) || (!state.currentWeaponHistory.loading && !state.currentWeaponHistory.data)) preparaHistorial(name);
  renderMetaStats(name, data.t, "modal-meta-stats-container");

  const comparePanel = document.getElementById("gr-panel-compare");
  const compareEmpty = document.getElementById("gr-compare-empty");
  if (globalThis.activeGradingRolls) {
    const compareHost = comparePanel || container;
    if (compareHost) {
      const tabsDiv = document.createElement("div");
      tabsDiv.id = "g-comparison-tabs";
      tabsDiv.className = "riven-roll-tabs";
      compareHost.insertBefore(tabsDiv, compareHost.firstChild);
      
      const isEs = state.currentLang === "es";
      const activeIdx = globalThis.activeGradingRolls.activeIndex;
      const pestanas = [
        { id: "btn-tab-rollL", roll: globalThis.activeGradingRolls.rollL, texto: isEs ? "ACTUAL (IZQ)" : "CURRENT (LEFT)" },
        { id: "btn-tab-rollR", roll: globalThis.activeGradingRolls.rollR, texto: isEs ? "NUEVO (DER)" : "NEW (RIGHT)" },
      ];
      pestanas.forEach(({ id, roll, texto }, i) => {
        if (!roll) return;
        const btn = document.createElement("button");
        btn.id = id;
        btn.className = `action-btn riven-roll-tab${activeIdx === i ? " active" : ""}`;
        btn.ariaPressed = String(activeIdx === i);
        btn.textContent = texto;
        btn.onclick = () => globalThis.switchGradingRoll(i);
        tabsDiv.appendChild(btn);
      });
    }
    if (compareEmpty) compareEmpty.hidden = true;

    const activeRoll = globalThis.activeGradingRolls.activeIndex === 0 ? globalThis.activeGradingRolls.rollL : globalThis.activeGradingRolls.rollR;
    loadRollIntoInputs(activeRoll);
  } else if (compareEmpty) {
    const t = TEXTS[state.currentLang] || TEXTS.en;
    compareEmpty.textContent = t.grCompareEmpty;
    compareEmpty.hidden = false;
  }

  ordenarBloquesCarta(!!globalThis.activeGradingRolls);
  engancharPestanasTasador();
  activarPestanaTasador(globalThis.activeGradingRolls ? "gr-tab-compare" : "gr-tab-guide");

  document.querySelector(".riven-grader-grid")?.classList.toggle("gr-compare", !!globalThis.activeGradingRolls);
  calculateModalGrade();
  if (!isTouchPointer() && !document.getElementById("g-stat1")?.value) document.querySelector("#row-stat1 .riven-stat-search-input")?.focus();
}

export function closeGradingModal() {
  document.getElementById("grading-modal").classList.add("hidden");
  olvidaTiradas();
  limpiarHuecoComparables(false);
  document.getElementById("g-comparison-tabs")?.remove();
  const compareEmpty = document.getElementById("gr-compare-empty");
  if (compareEmpty) compareEmpty.hidden = false;
  ordenarBloquesCarta(false);
  gradingMeta = { polarity: null, rolls: null, mr: null };
  invalidateGradingSnapshot("stats");
}
export function showGradingRow(id, focus) {
  let row = document.getElementById(id);
  if (!row) {
    const container = document.getElementById("grading-inputs-container");
    if (container) {
      const addButtonsDiv = container.querySelector(".gr-add-btns");
      const div = createGradingRowDOM(id);
      if (addButtonsDiv) {
        container.insertBefore(div, addButtonsDiv);
      } else {
        container.appendChild(div);
      }
    }
    row = document.getElementById(id);

    const weaponName = document.getElementById("rivenWeaponInput")?.value.trim();
    const weaponData = state.weaponMap?.[weaponName];
    populateRivenSelects(weaponData ? weaponData.t : "Rifle");
  }

  if (row) {
    row.classList.remove("hidden");
  }

  document.getElementById(
    id === "row-stat3" ? "btn-add-pos" : "btn-add-neg",
  ).style.display = "none";
  if (focus && !isTouchPointer()) row?.querySelector(".riven-stat-search-input")?.focus();
}
export function removeGradingRow(id) {
  const row = document.getElementById(id);
  if (row) {
    row.remove();
  }
  updateSelectExclusions();
  document.getElementById(
    id === "row-stat3" ? "btn-add-pos" : "btn-add-neg",
  ).style.display = "block";
  calculateModalGrade();
}

let isIndexLoading = false;
const expandedWeapons = new Set();







export function updateSortHelpTooltip() {
  const isEs = state.currentLang === "es";
  const sortBy = document.getElementById("indexSortSelect")?.value || "popularity";
  const helpIcon = document.getElementById("indexSortHelpIcon");
  if (!helpIcon) return;

  const tooltips = {
    popularity: {
      es: "Las armas cuyos rivens más se mueven.",
      en: "The weapons whose rivens change hands most."
    },
    "price-official": {
      es: "Ordena por lo que se PAGA de verdad, según las ventas que publica Digital Extremes. Es el dato más fiable que existe, aunque va de rivens sin ciclar.",
      en: "Sorts by what actually gets PAID, from the sales Digital Extremes publishes. The most reliable figure available, though it covers unrolled rivens."
    },
    "price-wfm": {
      es: "Ordena por lo que los vendedores PIDEN en Warframe.Market. Ojo: pedir no es cobrar, los asks están muy por encima de las ventas reales.",
      en: "Sorts by what sellers ASK on Warframe.Market. Careful: asking is not getting, asks run far above real sales."
    },
    "potential-real": {
      es: "Armas en las que un buen roll se paga, contando solo ventas reales. Es una puntuación: 1 = ciclarla no gana nada.",
      en: "Weapons where a good roll pays off, counting real sales only. It is a score: 1 = rolling gains nothing."
    },
    "potential-web": {
      es: "La misma puntuación pero con los precios pedidos. Sale más alto porque nadie paga el escaparate: úsalo para ver hasta dónde aspira la gente.",
      en: "The same score but from asking prices. It runs higher because nobody pays shop-window prices: use it to see what people aim for."
    },
    arbitrage: {
      es: "El hueco entre lo que se pide y lo que se paga. Un hueco enorme suele significar armas sobrevaloradas, no chollos.",
      en: "The gap between what is asked and what is paid. A huge gap usually means overpriced weapons, not bargains."
    },
    kuva: {
      es: "Dónde compensa gastar kuva: armas con demanda real Y margen de subida al salir un buen roll. Si una de las dos falla, no sube aunque el potencial sea alto.",
      en: "Where spending kuva pays off: weapons with real demand AND room to climb when a good roll lands. If either is missing, it won't rank high even if its potential is high."
    }
  };

  const base = tooltips[sortBy] ? (isEs ? tooltips[sortBy].es : tooltips[sortBy].en) : "";
  const wfmSort = sortBy === "price-wfm" || sortBy === "potential-web" || sortBy === "arbitrage";
  const tip = base + (base && wfmSort ? notaWfmRivens(isEs, ultimaFechaWfm(state.rivenIndexData, globalThis.dynamicMetaStats)) : "");
  helpIcon.setAttribute("data-tooltip", tip);
}

export function updateIndexTranslations() {
  const isEs = state.currentLang === "es";

  const title = document.getElementById("lbl-index-title");
  if (title) title.innerText = isEs ? "ÍNDICE DEL MERCADO DE RIVENS" : "RIVEN MARKET INDEX";

  const searchInput = document.getElementById("indexSearchInput");
  if (searchInput) searchInput.placeholder = isEs ? "Buscar arma..." : "Search weapon...";

  const SORT_LABELS = {
    "popularity": [getRivenMetricName("trend", isEs), "sort-pop", "custom-pop"],
    "price-official": [isEs ? "Precio de venta real" : "Real sale price", "sort-official", "custom-official"],
    "price-wfm": [isEs ? "Lo que piden en WFM" : "Asking price on WFM", "sort-wfm", "custom-wfm"],
    "potential-real": [getRivenMetricName("potentialReal", isEs), "sort-potential-real", "custom-potential-real"],
    "potential-web": [getRivenMetricName("potentialWeb", isEs), "sort-potential-web", "custom-potential-web"],
    "arbitrage": [isEs ? "Diferencia pedido vs real" : "Asking vs real gap", "sort-arbitrage", "custom-arbitrage"],
    "kuva": [isEs ? "Rentabilidad al ciclar" : "Payoff for rolling", "sort-kuva", "custom-kuva"],
  };
  for (const [, [texto, idOpt, idCustom]] of Object.entries(SORT_LABELS)) {
    const a = document.getElementById(`opt-${idOpt}`);
    if (a) a.innerText = texto;
    const b = document.getElementById(`opt-${idCustom}`);
    if (b) b.innerText = texto;
  }

  const triggerText = document.getElementById("indexSortTriggerText");
  if (triggerText) {
    const val = document.getElementById("indexSortSelect")?.value || "popularity";
    // "potential" is the old selector value, still saved by older users
    const clave = val === "potential" ? "potential-real" : val;
    const entrada = SORT_LABELS[clave] || SORT_LABELS["popularity"];
    triggerText.innerText = entrada[0];
  }

  const loadingText = document.getElementById("lbl-index-loading");
  if (loadingText) loadingText.innerText = isEs ? "Cargando tendencias del mercado..." : "Loading market trends...";

  updateSortHelpTooltip();
  traduceVitrina();

  if (typeof renderHistoryWithRange === "function") {
    renderHistoryWithRange();
  }
}

let indexRenderLimit = 30;
let searchDebounceTimeout = null;
let currentIndexItems = [];

function loadMoreRivenIndex() {
  indexRenderLimit += 30;
  filterRivenIndex(false);
};

function asegurarCombinados() {
  if (state.rivenCombinados) return;
  cargarCombinados().then(datos => {
    if (!datos) return;
    refreshCurrentRivenMetaStats();
    if (state.rivenIndexData && document.querySelector(".index-item-details")) {
      filterRivenIndex(false);
    }
  });
}

export async function initRivenMarketIndex() {
  updateIndexTranslations();
  asegurarCombinados();

  const currentWeapon = document.getElementById("rivenWeaponInput")?.value?.trim();
  if (!currentWeapon) {
    renderRivenPreview(null);
  }

  const searchInput = document.getElementById("indexSearchInput");
  const sortSelect = document.getElementById("indexSortSelect");
  const btnSortDir = document.getElementById("btn-index-sort-dir");

  if (searchInput && !searchInput._wired) {
    searchInput.addEventListener("input", () => {
      clearTimeout(searchDebounceTimeout);
      searchDebounceTimeout = setTimeout(() => filterRivenIndex(true), 150);
    });
    searchInput._wired = true;
  }

  const sortTrigger = document.getElementById("indexSortTrigger");
  const sortOptions = document.getElementById("indexSortOptions");
  const sortArrow = document.getElementById("indexSortTriggerArrow");

  if (sortTrigger && sortOptions && !sortTrigger._wired) {
    sortTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = sortOptions.classList.contains("hidden");

      document.querySelectorAll(".custom-dropdown").forEach(d => {
        if (d !== sortOptions) d.classList.add("hidden");
      });

      if (isHidden) {
        sortOptions.classList.remove("hidden");
        if (sortArrow) sortArrow.style.transform = "translateY(-50%) rotate(180deg)";
      } else {
        sortOptions.classList.add("hidden");
        if (sortArrow) sortArrow.style.transform = "translateY(-50%)";
      }
      sortTrigger.setAttribute("aria-expanded", String(isHidden));
    });

    const clickOnKey = (el) => el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    });
    clickOnKey(sortTrigger);

    const optItems = sortOptions.querySelectorAll(".dropdown-item");
    const optList = Array.from(optItems);
    const focoActivo = () => (sortOptions.querySelector(".active-sort-item") || optList[0])?.focus();
    const cerrarSort = () => {
      sortOptions.classList.add("hidden");
      if (sortArrow) sortArrow.style.transform = "translateY(-50%)";
      sortTrigger.setAttribute("aria-expanded", "false");
      sortTrigger.focus();
    };
    optList.forEach(opt => opt.setAttribute("aria-selected", String(opt.classList.contains("active-sort-item"))));

    sortTrigger.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        requestAnimationFrame(() => { if (!sortOptions.classList.contains("hidden")) focoActivo(); });
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (sortOptions.classList.contains("hidden")) sortTrigger.click();
        focoActivo();
      } else if (e.key === "Escape" && !sortOptions.classList.contains("hidden")) {
        e.preventDefault();
        cerrarSort();
      }
    });

    sortOptions.addEventListener("keydown", (e) => {
      const i = optList.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const paso = e.key === "ArrowDown" ? 1 : -1;
        optList[(i + paso + optList.length) % optList.length]?.focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cerrarSort();
      }
    });
    optItems.forEach(item => {
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        const val = item.getAttribute("data-value");
        const select = document.getElementById("indexSortSelect");
        if (select) {
          select.value = val;
          select.dispatchEvent(new Event("change"));
        }

        const triggerText = document.getElementById("indexSortTriggerText");
        if (triggerText) triggerText.innerText = item.innerText;

        optItems.forEach(opt => {
          opt.classList.remove("active-sort-item");
          opt.setAttribute("aria-selected", "false");
        });
        item.classList.add("active-sort-item");
        item.setAttribute("aria-selected", "true");

        sortOptions.classList.add("hidden");
        if (sortArrow) sortArrow.style.transform = "translateY(-50%)";
        sortTrigger.setAttribute("aria-expanded", "false");
        sortTrigger.focus();
      });
      clickOnKey(item);
    });

    document.addEventListener("click", () => {
      sortOptions.classList.add("hidden");
      if (sortArrow) sortArrow.style.transform = "translateY(-50%)";
      sortTrigger.setAttribute("aria-expanded", "false");
    });

    sortTrigger._wired = true;
  }

  if (sortSelect && !sortSelect._wired) {
    sortSelect.addEventListener("change", () => {
      updateSortHelpTooltip();
      filterRivenIndex(true);
    });
    sortSelect._wired = true;
  }
  if (btnSortDir && !btnSortDir._wired) {
    btnSortDir.addEventListener("click", () => {
      const currentDir = btnSortDir.getAttribute("data-dir") || "desc";
      const newDir = currentDir === "desc" ? "asc" : "desc";
      btnSortDir.setAttribute("data-dir", newDir);

      const arrowSvg = document.getElementById("svg-sort-dir-arrow");
      if (arrowSvg) {
        arrowSvg.style.transform = newDir === "asc" ? "rotate(180deg)" : "none";
      }

      filterRivenIndex(true);
    });
    btnSortDir._wired = true;
  }

  if (state.rivenIndexData) {
    filterRivenIndex(true);
    return;
  }

  if (isIndexLoading) return;
  isIndexLoading = true;

  const loadingDiv = document.getElementById("index-loading-state");
  const resultsDiv = document.getElementById("index-results-container");

  if (loadingDiv) loadingDiv.classList.remove("hidden");
  if (resultsDiv) resultsDiv.classList.add("hidden");

  const CACHE_KEY = "vs_riven_index_v1";
  const CACHE_TTL = 24 * 60 * 60 * 1000;

  function loadFromLocalCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cached = JSON.parse(raw);
      if (!cached || !cached.ts || Date.now() - cached.ts > CACHE_TTL) return null;
      return cached;
    } catch { return null; }
  }

  function saveToLocalCache(rivenData, baseline) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), rivenData, baseline: baseline || null }));
    } catch {}
  }

  try {
    state.rivenIndexError = false;
    const hasPremiumData = globalThis.dynamicMetaStats && Object.keys(globalThis.dynamicMetaStats).some(k => globalThis.dynamicMetaStats[k]?.liquidity_score > 0);
    if (hasPremiumData) {
      state.rivenIndexData = globalThis.dynamicMetaStats;
    } else {
      const cached = loadFromLocalCache();
      if (cached && cached.rivenData && Object.keys(cached.rivenData).length > 0) {
        state.rivenIndexData = cached.rivenData;
        if (cached.baseline) state.rivenStatBaseline = cached.baseline;
      } else {
        try {
          const indice = await getRivenIndex();
          if (indice.ok) {
            if (indice.baseline) state.rivenStatBaseline = indice.baseline;
            const merged = { ...(globalThis.dynamicMetaStats || {}) };
            for (const [key, val] of Object.entries(indice.weapons)) {
              if (merged[key]) {
                const valPop = val.popularity_pct;
                const hasValidPop = valPop !== undefined && valPop !== null && valPop > 0;
                merged[key] = {
                  ...merged[key],
                  ...val,
                  popularity_pct: hasValidPop ? valPop : (merged[key].popularity_pct || 0)
                };
              } else {
                merged[key] = val;
              }
            }
            Object.values(merged).forEach(weapon => {
              if (weapon.liquidity_score === undefined) weapon.liquidity_score = 0;
              if (weapon.volatility_index === undefined) weapon.volatility_index = 0;
              if (weapon.rerolled_premium_ratio === undefined) weapon.rerolled_premium_ratio = 0;
            });
            state.rivenIndexData = merged;
            saveToLocalCache(merged, state.rivenStatBaseline || null);
          }
        } catch (apiErr) {
          console.warn("Direct API fetch failed, falling back to local asset", apiErr);
        }

        if (!state.rivenIndexData) {
          if (globalThis.dynamicMetaStats && Object.keys(globalThis.dynamicMetaStats).length > 0) {
            state.rivenIndexData = globalThis.dynamicMetaStats;
          } else {
            state.rivenIndexData = {};
            state.rivenIndexError = true;
            console.warn("No riven index available; using empty fallback.");
          }
        }
      }
    }
    if (state.rivenIndexData && typeof state.rivenIndexData === "object") {
      Object.values(state.rivenIndexData).forEach(weapon => {
        if (weapon) {
          if (weapon.liquidity_score === undefined) weapon.liquidity_score = 0;
          if (weapon.volatility_index === undefined) weapon.volatility_index = 0;
          if (weapon.rerolled_premium_ratio === undefined) weapon.rerolled_premium_ratio = 0;
        }
      });
    }

    if (loadingDiv) loadingDiv.classList.add("hidden");
    if (resultsDiv) resultsDiv.classList.remove("hidden");

    updateSortHelpTooltip();
    filterRivenIndex();
  } catch (err) {
    console.error("Error loading Riven Market Index:", err);
    if (loadingDiv) {
      loadingDiv.innerHTML = `<span style="color:#ff6666;">${state.currentLang === "es" ? "Error al cargar las tendencias del mercado." : "Error loading market trends."}</span>`;
    }
  } finally {
    isIndexLoading = false;
  }
}

export function refreshRivenMarketIndex() {
  if (state.rivenIndexData && !isIndexLoading) {
    state.rivenIndexData = null;
    initRivenMarketIndex();
  }
}

export function filterRivenIndex(resetPagination = true) {
  if (resetPagination) {
    indexRenderLimit = 30;
  }

  const rawData = state.rivenIndexData || {};
  if (state.rivenIndexError && Object.keys(rawData).length === 0) {
    const cont = document.getElementById("index-results-container");
    if (cont) {
      const ri = TEXTS[state.currentLang]?.rivenIndex || {};
      cont.innerHTML = errorHtml(ri.loadError || "No se pudieron cargar las tendencias.", ri.retry || "Reintentar");
      cont.classList.remove("hidden");
      cont.querySelector(".state-retry")?.addEventListener("click", () => {
        state.rivenIndexError = false;
        state.rivenIndexData = null;
        initRivenMarketIndex();
      });
    }
    return;
  }
  const data = {};
  if (state.allRivenNames && state.allRivenNames.length > 0) {
    const porMinusculas = new Map(Object.keys(rawData).map(k => [k.toLowerCase(), k]));
    state.allRivenNames.forEach(wName => {
      const matchKey = porMinusculas.get(wName.toLowerCase());
      data[wName] = matchKey ? rawData[matchKey] : {
        official_median: 0, popularity_pct: 0, wfm_market_sample: 0, wfm_avg_price: 0, wfm_avg: 0
      };
    });
  } else {
    if (Object.keys(rawData).length === 0) return;
    Object.assign(data, rawData);
  }

  const query = document.getElementById("indexSearchInput")?.value?.trim()?.toLowerCase() || "";
  const sortBy = document.getElementById("indexSortSelect")?.value || "popularity";
  const sortDir = document.getElementById("btn-index-sort-dir")?.getAttribute("data-dir") || "desc";
  const isAsc = sortDir === "asc";

  const siblingsMap = getNakedToSiblingsMap();
  let items = Object.entries(data).filter(([name]) => {
    const upper = name.toUpperCase();
    if (META_KEYS.has(upper) || EXCLUDED_COMPONENTS.has(upper)) return false;

    const naked = getNakedName(name);
    const siblings = siblingsMap[naked] || [name];
    const baseSibling = siblings.find(sib => isBaseWeapon(sib));

    if (baseSibling && baseSibling.toUpperCase() !== name.toUpperCase()) {
      return false;
    }
    return true;
  });

  if (query) {
    const nakedQuery = getNakedName(query);
    items = items.filter(([name]) => {
      const naked = getNakedName(name);
      const siblings = siblingsMap[naked] || [name];
      if (siblings.some(sib => sib.toLowerCase().includes(query))) return true;
      // family fallback: finds variants not yet in allRivenNames
      if (nakedQuery.length >= 3 && naked.includes(nakedQuery)) return true;
      return false;
    });
  }

  const buscadas = items;
  const prefsIdx = renderIndexFilters(document.getElementById("index-filters-bar"),
    Object.keys(data), state.weaponMap, () => filterRivenIndex(true));
  items = applyIndexFilters(items, prefsIdx, state.weaponMap);

  const getUnrolledMedian = (data) => {
    if (data.de_unrolled && data.de_unrolled.median !== undefined && data.de_unrolled.median !== null && data.de_unrolled.median > 0) {
      return data.de_unrolled.median;
    }
    if (data.official_median !== undefined && data.official_median !== null && data.official_median > 0) {
      return data.official_median;
    }
    return data.official_avg_price || 0;
  };

  items.sort((a, b) => {
    const dataA = a[1];
    const dataB = b[1];

    let scoreA = 0;
    let scoreB = 0;

    if (sortBy === "popularity") {
      scoreA = dataA.popularity_pct || 0;
      scoreB = dataB.popularity_pct || 0;
    } else if (sortBy === "price-official") {
      scoreA = getUnrolledMedian(dataA);
      scoreB = getUnrolledMedian(dataB);
    } else if (sortBy === "price-wfm") {
      scoreA = dataA.wfm_avg_price || dataA.wfm_avg || 0;
      scoreB = dataB.wfm_avg_price || dataB.wfm_avg || 0;
    } else if (sortBy === "potential" || sortBy === "potential-real") {
      scoreA = calculateRealPotential(dataA);
      scoreB = calculateRealPotential(dataB);
    } else if (sortBy === "potential-web") {
      scoreA = calculateWebPotential(dataA);
      scoreB = calculateWebPotential(dataB);
    } else if (sortBy === "arbitrage") {
      const medA = getUnrolledMedian(dataA);
      const medB = getUnrolledMedian(dataB);
      scoreA = medA > 0 ? Math.max((dataA.wfm_avg_price || dataA.wfm_avg || 0) - medA, 0) : 0;
      scoreB = medB > 0 ? Math.max((dataB.wfm_avg_price || dataB.wfm_avg || 0) - medB, 0) : 0;
    } else if (sortBy === "kuva") {
      const realVolumeA = (dataA.de_unrolled?.pop || 0) + (dataA.de_rerolled?.pop || 0);
      const realVolumeB = (dataB.de_unrolled?.pop || 0) + (dataB.de_rerolled?.pop || 0);

      const volMultiplierA = realVolumeA >= 3 ? 1.0 : (realVolumeA > 0 ? 0.4 : 0.05);
      const volMultiplierB = realVolumeB >= 3 ? 1.0 : (realVolumeB > 0 ? 0.4 : 0.05);

      scoreA = calculateRealPotential(dataA) * (dataA.popularity_pct || 0) * volMultiplierA;
      scoreB = calculateRealPotential(dataB) * (dataB.popularity_pct || 0) * volMultiplierB;
    }

    if ((scoreA > 0) !== (scoreB > 0)) return scoreA > 0 ? -1 : 1;
    if (scoreA !== scoreB) return isAsc ? scoreA - scoreB : scoreB - scoreA;
    return a[0].localeCompare(b[0]);
  });

  const cont = document.getElementById("index-results-container");
  if (items.length === 0 && buscadas.length > 0 && cont) {
    cont.classList.remove("hidden");
    cont.innerHTML = indexEmptyHtml(buscadas, prefsIdx, state.weaponMap);
  } else renderRivenIndexList(items, indexCountHtml(items.length, buscadas.length));
  renderCuriosidades();
}

let nakedToSiblingsMap = null;
let lastSiblingsListLength = 0;

function getNakedToSiblingsMap() {
  const currentLength = state.allRivenNames ? state.allRivenNames.length : 0;
  if (nakedToSiblingsMap && currentLength === lastSiblingsListLength) {
    return nakedToSiblingsMap;
  }

  nakedToSiblingsMap = {};
  lastSiblingsListLength = currentLength;
  if (state.allRivenNames && state.allRivenNames.length > 0) {
    state.allRivenNames.forEach(name => {
      const naked = getNakedName(name);
      if (!nakedToSiblingsMap[naked]) {
        nakedToSiblingsMap[naked] = [];
      }
      nakedToSiblingsMap[naked].push(name);
    });
    for (const naked in nakedToSiblingsMap) {
      nakedToSiblingsMap[naked].sort((a, b) => a.localeCompare(b));
    }
  }
  return nakedToSiblingsMap;
}

export function renderRivenIndexList(items, countHtml = "") {
  const container = document.getElementById("index-results-container");
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = `<div class="vs-empty">${state.currentLang === "es" ? "No se encontraron armas" : "No weapons found"}</div>`;
    container.classList.remove("hidden");
    return;
  }

  const isEs = state.currentLang === "es";
  const siblingsMap = getNakedToSiblingsMap();
  const activeSelectedInputName = document.getElementById("rivenWeaponInput")?.value || "";

  const renderedItems = items.slice(0, indexRenderLimit);

  const cardsHtml = renderedItems.map(([name, originalVal]) => {
    const isExpanded = expandedWeapons.has(name);

    const currentNaked = getNakedName(name);
    const siblings = siblingsMap[currentNaked] || [name];

    const isCurrentFamilySelected = siblings.some(sib => sib.toUpperCase() === activeSelectedInputName.toUpperCase());
    const activeRenderingName = isCurrentFamilySelected ? activeSelectedInputName : name;

    let val = (state.rivenIndexData && state.rivenIndexData[activeRenderingName]) || originalVal || {};
    const hasUnrolled = val.de_unrolled && val.de_unrolled.median > 0;
    const hasOfficial = val.official_median > 0;

    if (!hasUnrolled && !hasOfficial) {
      const prefixesList = ["kuva", "tenet", "coda", "carmine", "rakta", "synoid", "sancti", "vaykor", "telos", "secura", "mk1", "prisma", "mara", "dex"];
      const suffixesList = ["prime", "vandal", "wraith", "prisma", "coda"];

      const baseSibling = siblings.find(sib => {
        const lowerSib = sib.toLowerCase().trim();
        if (lowerSib === currentNaked) return true;
        const hasPrefix = prefixesList.some(p => lowerSib.startsWith(p + " ") || lowerSib.startsWith(p + "-"));
        const hasSuffix = suffixesList.some(s => lowerSib.endsWith(" " + s));
        return !hasPrefix && !hasSuffix;
      });

      if (baseSibling && baseSibling !== activeRenderingName && state.rivenIndexData && state.rivenIndexData[baseSibling]) {
        const baseVal = state.rivenIndexData[baseSibling];

        const mergedVal = JSON.parse(JSON.stringify(baseVal));

        const overrideIfValid = (key) => {
          if (val[key] !== undefined && val[key] !== null) {
            if (typeof val[key] === 'object') {
              if (Object.keys(val[key]).length > 0) {
                const hasValidProps = Object.values(val[key]).some(v => v !== null && v !== undefined && v !== 0);
                if (hasValidProps) {
                  mergedVal[key] = { ...mergedVal[key], ...val[key] };
                }
              }
            } else if (val[key] !== 0 && val[key] !== "") {
              mergedVal[key] = val[key];
            }
          }
        };

        const fields = [
          "de_unrolled", "de_rerolled", "pos", "neg", "top_positive", "top_negative",
          "official_median", "official_avg_price", "official_stddev", "popularity_pct",
          "wfm_avg_price", "wfm_avg", "wfm_market_sample", "wfm_fecha", "trend_7d_pct",
          "liquidity_score", "volatility_index", "rerolled_premium_ratio",
          "web_min", "web_max", "pos_tier", "neg_tier", "dynamic_weights"
        ];

        fields.forEach(overrideIfValid);
        val = mergedVal;
      }
    }

    const siblingCount = siblings.length;
    const hoverWidth = siblingCount > 1 ? (58 * siblingCount + 6 * (siblingCount - 1)) : 58;

    const sortedSiblings = [...siblings].sort((a, b) => {
      const aName = a.toLowerCase();
      const bName = b.toLowerCase();
      const aIsBase = aName === currentNaked.toLowerCase();
      const bIsBase = bName === currentNaked.toLowerCase();
      if (aIsBase && !bIsBase) return -1;
      if (!aIsBase && bIsBase) return 1;
      return 0;
    });

    const variantsHtml = sortedSiblings.map(sib => {
      const isMain = sib.toUpperCase() === activeRenderingName.toUpperCase();
      const sibDetails = getWeaponDetails(sib);
      const sibImg = getWeaponImagePath(sib, sibDetails);
      return `<div class="variant-hover-item ${isMain ? "active-variant" : ""}" 
                   role="button" tabindex="0" data-foco="v:${escapeHTML(name)}:${escapeHTML(sib)}"
                   aria-pressed="${sib.toUpperCase() === activeSelectedInputName.toUpperCase()}"
                   aria-label="${isEs ? "Elegir" : "Choose"} ${escapeHTML(sib)}"
                   title="${isEs ? "Elegir" : "Choose"} ${escapeHTML(sib)}"
                   onclick="event.stopPropagation(); selectRivenWeapon('${escapeHTML(sib)}');">
                <img src="${sibImg}" alt="" onerror="this.src=DEFAULT_WEAPON_DATA_URL;" />
              </div>`;
    }).join("");

    const resolvedPop = val.popularity_pct || 0;
    const popVal = resolvedPop > 0 ? `${Math.round(resolvedPop)}/100` : (isEs ? "sin datos" : "no data");

    const wfmAvgVal = val.wfm_avg_price || val.wfm_avg || 0;
    const hasWfm = wfmAvgVal > 0;
    const wfmMarketSample = val.wfm_market_sample || 0;

    const unrolledMedian = (val.de_unrolled && val.de_unrolled.median !== undefined && val.de_unrolled.median !== null && val.de_unrolled.median > 0)
      ? val.de_unrolled.median
      : (val.official_median !== undefined && val.official_median !== null && val.official_median > 0)
        ? val.official_median
        : (val.official_avg_price || 0);

    const rerolledMedian = (val.de_rerolled && val.de_rerolled.median !== undefined && val.de_rerolled.median !== null && val.de_rerolled.median > 0)
      ? val.de_rerolled.median
      : 0;

    const maxUnrolled = (val.de_unrolled && val.de_unrolled.max_price !== undefined && val.de_unrolled.max_price !== null && val.de_unrolled.max_price > 0)
      ? val.de_unrolled.max_price
      : 0;

    const maxRerolled = (val.de_rerolled && val.de_rerolled.max_price !== undefined && val.de_rerolled.max_price !== null && val.de_rerolled.max_price > 0)
      ? val.de_rerolled.max_price
      : 0;

    const absoluteMax = Math.max(maxUnrolled, maxRerolled, val.max_price || 0);

    const platImgHtml = `<img src="assets/relic_contents/platinum.webp" style="width:12px; height:12px; object-fit:contain; vertical-align:middle; margin-left:2px; margin-right:2px;">`;

    const unrolledPriceText = unrolledMedian > 0 ? `${unrolledMedian}${platImgHtml}` : "N/A";
    const unrolledPriceColor = unrolledMedian > 0 ? "display:inline-flex; align-items:center;" : "color: var(--label-color); font-style: italic;";

    const rerolledPriceText = rerolledMedian > 0 ? `${rerolledMedian}${platImgHtml}` : "N/A";
    const rerolledPriceColor = rerolledMedian > 0 ? "display:inline-flex; align-items:center;" : "color: var(--label-color); font-style: italic;";

    const maxPriceText = absoluteMax > 0 ? `${absoluteMax}${platImgHtml}` : "N/A";
    const maxPriceColor = absoluteMax > 0 ? "display:inline-flex; align-items:center;" : "color: var(--label-color); font-style: italic;";

    const wfmPriceText = hasWfm
      ? (wfmMarketSample > 0
        ? `${wfmAvgVal}${platImgHtml}<span style="font-size:0.65rem; font-weight:normal; opacity:0.8; margin-left:2px;">(${wfmMarketSample} ${isEs ? (wfmMarketSample === 1 ? "orden" : "órdenes") : (wfmMarketSample === 1 ? "order" : "orders")})</span>`
        : `${wfmAvgVal}${platImgHtml}`)
      : (isEs ? "Mercado inactivo" : "Inactive Market");
    const wfmPriceColor = hasWfm ? "display:inline-flex; align-items:center;" : "color: #ff9800; font-style: italic; font-size: 0.75rem; font-weight: normal;";

    const unrolledTooltip = getRivenTooltip("unrolled", isEs);
    const rerolledTooltip = getRivenTooltip("rerolled", isEs);
    const maxTooltip = getRivenTooltip("max", isEs);
    const wfmTooltip = getRivenTooltip("wfm", isEs, val.wfm_fecha);
    const fechaWfm = fechaWfmRivens(isEs, val.wfm_fecha);

    let potentialHtml = "";
    if (unrolledMedian > 0) {
      const realMultVal = calculateRealPotential(val);
      const realMult = realMultVal.toFixed(1);
      let realBadgeStyle = "";
      if (realMultVal < 2.0) {
        realBadgeStyle = "color: #a0a0a5; background: rgba(160, 160, 165, 0.08); border: 1px solid rgba(160, 160, 165, 0.2);";
      } else if (realMultVal >= 4.0) {
        realBadgeStyle = "color: #ffd700; background: rgba(255, 215, 0, 0.08); border: 1px solid rgba(255, 215, 0, 0.25); text-shadow: 0 0 5px rgba(255, 215, 0, 0.3); font-weight: bold;";
      } else {
        realBadgeStyle = "color: #00e5ff; background: rgba(0, 229, 255, 0.08); border: 1px solid rgba(0, 229, 255, 0.2);";
      }

      const realBadgeHtml = `<span class="index-price-diff" style="${realBadgeStyle}; cursor: help;" data-tooltip="${getRivenTooltip("potentialReal", isEs)}">${getRivenMetricName("potentialReal", isEs)}: ${realMult} <span class="info-icon" style="font-size: 0.65rem; margin-left: 2px;">ℹ</span></span>`;

      const webMultVal = calculateWebPotential(val);
      const webMult = webMultVal.toFixed(1);
      let webBadgeStyle = "";
      if (webMultVal < 2.0) {
        webBadgeStyle = "color: #a0a0a5; background: rgba(160, 160, 165, 0.08); border: 1px solid rgba(160, 160, 165, 0.2);";
      } else if (webMultVal >= 4.0) {
        webBadgeStyle = "color: #ffd700; background: rgba(255, 215, 0, 0.08); border: 1px solid rgba(255, 215, 0, 0.25); text-shadow: 0 0 5px rgba(255, 215, 0, 0.3); font-weight: bold;";
      } else {
        webBadgeStyle = "color: #00e5ff; background: rgba(0, 229, 255, 0.08); border: 1px solid rgba(0, 229, 255, 0.2);";
      }

      const webBadgeHtml = `<span class="index-price-diff index-extra" style="${webBadgeStyle}; cursor: help;" data-tooltip="${getRivenTooltip("potentialWeb", isEs, val.wfm_fecha)}">${getRivenMetricName("potentialWeb", isEs)}: ${webMult} <span class="info-icon" style="font-size: 0.65rem; margin-left: 2px;">ℹ</span></span>`;

      potentialHtml = `<span class="potential-badges-row" style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; vertical-align: middle;">${realBadgeHtml}${webBadgeHtml}</span>`;
    } else {
      potentialHtml = `<span class="index-price-diff" style="color: #a0a0a5; background: rgba(160, 160, 165, 0.04); border: 1px solid rgba(160, 160, 165, 0.15); cursor: help;" data-tooltip="${getRivenTooltip("potentialNA", isEs)}">${isEs ? "Potencial" : "Potential"}: N/A <span class="info-icon" style="font-size: 0.65rem; margin-left: 2px;">ℹ</span></span>`;
    }

    let volatilityHtml = "";
    const stddevVal = (val.de_unrolled && val.de_unrolled.stddev !== undefined) ? val.de_unrolled.stddev : (val.official_stddev || 0);
    const nivelVol = nivelVolatilidad(val);
    const etiquetaVol = etiquetaVolatilidad(nivelVol, isEs);
    if (stddevVal > 0 || unrolledMedian > 0) {
      volatilityHtml = `
        <span class="index-card-price-span" data-tooltip="${etiquetaVol.tooltip}" style="cursor: help;">
          <span class="price-label-small">${getRivenMetricName("risk", isEs)}:</span>
          <span class="price-value-small" style="color: ${etiquetaVol.color}; font-weight: bold; text-shadow: 0 0 5px ${etiquetaVol.color}33; display: inline-flex; align-items: center; gap: 2px;">
            ${etiquetaVol.riesgo}
            ${nivelVol ? `<span style="font-size:0.65rem; opacity:0.8; font-weight:normal; display: inline-flex; align-items: center;">
              (σ:${Math.round(stddevVal)}<img src="assets/relic_contents/platinum.webp" style="width:10px; height:10px; object-fit:contain; vertical-align:middle; margin-left:1px;">)
            </span>` : ""}
            <span class="info-icon" style="font-size: 0.65rem; margin-left: 2px;">ℹ</span>
          </span>
        </span>
      `;
    }

    let topPos = val.top_positive;
    if (!topPos) {
      if (Array.isArray(val.pos)) topPos = val.pos[0];
      else if (val.pos && Array.isArray(val.pos.best)) topPos = val.pos.best[0];
    }

    let topNeg = val.top_negative;
    if (!topNeg) {
      if (Array.isArray(val.neg)) topNeg = val.neg[0];
      else if (val.neg && Array.isArray(val.neg.best)) topNeg = val.neg.best[0];
    }

    if (!topPos || !topNeg) {
      const fallbackMeta = getMetaStats(name, state.weaponMap[name]?.t);
      if (fallbackMeta) {
        if (!topPos) {
          topPos = fallbackMeta.top_positive;
          if (!topPos) {
            if (Array.isArray(fallbackMeta.pos)) topPos = fallbackMeta.pos[0];
            else if (fallbackMeta.pos && Array.isArray(fallbackMeta.pos.best)) topPos = fallbackMeta.pos.best[0];
          }
        }
        if (!topNeg) {
          topNeg = fallbackMeta.top_negative;
          if (!topNeg) {
            if (Array.isArray(fallbackMeta.neg)) topNeg = fallbackMeta.neg[0];
            else if (fallbackMeta.neg && Array.isArray(fallbackMeta.neg.best)) topNeg = fallbackMeta.neg.best[0];
          }
        }
      }
    }

    const posTagHtml = topPos ? `<span class="index-quick-tag positive">+ ${escapeHTML(getLocalizedStatName(topPos))}</span>` : "";
    const negTagHtml = topNeg ? `<span class="index-quick-tag negative">- ${escapeHTML(getLocalizedStatName(topNeg))}</span>` : "";

    let trendHtml = "";
    const trendVal = val.trend_7d_pct;
    if (trendVal !== undefined && trendVal !== null) {
      const isPositive = trendVal > 0;
      const isNegative = trendVal < 0;

      let trendColor = "#a0a0a5";
      let trendBg = "rgba(160, 160, 165, 0.08)";
      let trendBorder = "rgba(160, 160, 165, 0.2)";
      let trendGlow = "none";
      let trendIcon = "•";
      let trendPrefix = "";

      if (isPositive) {
        trendColor = "#00ff78";
        trendBg = "rgba(0, 255, 120, 0.08)";
        trendBorder = "rgba(0, 255, 120, 0.2)";
        trendGlow = "0 0 5px rgba(0, 255, 120, 0.2)";
        trendIcon = "▲";
        trendPrefix = "+";
      } else if (isNegative) {
        trendColor = "#ff4444";
        trendBg = "rgba(255, 68, 68, 0.08)";
        trendBorder = "rgba(255, 68, 68, 0.2)";
        trendGlow = "0 0 5px rgba(255, 68, 68, 0.2)";
        trendIcon = "▼";
      }

      const trendTooltip = isEs
        ? `Variación estimada del precio oficial en los últimos 7 días.`
        : `Estimated official price change over the last 7 days.`;

      trendHtml = `
        <span class="index-badge-trend" data-tooltip="${trendTooltip}" style="cursor: help; color: ${trendColor}; background: ${trendBg}; border: 1px solid ${trendBorder}; text-shadow: ${trendGlow}; padding: 2px 6px; border-radius: 4px; font-size: 0.7rem; font-weight: bold; display: inline-flex; align-items: center; gap: 4px;">
          <span>${trendIcon}</span>
          <span>${trendPrefix}${trendVal.toFixed(1)}%</span>
        </span>
      `;
    }

    let detailsHtml = "";
    if (isExpanded) {
      const tipo = state.weaponMap[activeRenderingName]?.t;
      const { best: bestPos, mid: midPos, meh: worstPos, pocos: fewPos, provisionales, bestNeg, midNeg, worstNeg } = nivelesDeStats(
        metaConPesosDeFamilia(getMetaStats(activeRenderingName, tipo) || { ...val }, activeRenderingName), activeRenderingName, tipo);
      const t = TEXTS[state.currentLang] || TEXTS.en;
      const provSet = new Set(provisionales || []);
      const badgeProv = `<span class="riven-stat-provisional" data-tooltip="${escapeHTML(t.rivenStatProvisionalTip)}">${escapeHTML(t.rivenProvisional)}</span>`;

      detailsHtml = `
        <div class="index-item-details" style="background: rgba(255,255,255,0.015); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 12px; box-shadow: inset 0 0 15px rgba(0,0,0,0.2); display: block; border-top: none; margin-top: 8px;">
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px;">
            
            <!-- Positives Section -->
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <div style="font-size: 10px; color: #94a3b8; margin-bottom: 6px; text-transform: uppercase; font-weight: 800; letter-spacing: 0.05em; border-bottom: 1px dashed rgba(255,255,255,0.08); padding-bottom: 6px;">
                ${isEs ? "ATRIBUTOS POSITIVOS" : "POSITIVE ATTRIBUTES"}
              </div>
              
              <!-- Best Positives -->
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #00ff78; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #00ff78;"></span>
                  ${isEs ? "MEJORES POSITIVOS (BUSCADOS)" : "BEST POSITIVES (WANTED)"}
                </div>
                <div>
                  ${bestPos.length > 0 ? bestPos.map(s => `
                    <span style="background: rgba(0, 255, 120, 0.15); border: 1px solid rgba(0, 255, 120, 0.45); color: #00ff78; text-shadow: 0 0 6px rgba(0, 255, 120, 0.5); box-shadow: 0 0 8px rgba(0, 255, 120, 0.15); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: bold;">
                      <span style="font-size: 9px; background: #00ff78; color: #000; padding: 1px 4px; border-radius: 3px; margin-right: 5px; font-weight: 900; text-transform: uppercase;">${etiquetaNivelStat("best", isEs)}</span>+ ${escapeHTML(getLocalizedStatName(s))}${provSet.has(s) ? badgeProv : ""}
                    </span>
                  `).join("") : `<span style="font-size: 0.75rem; color: var(--label-color);">N/A</span>`}
                </div>
              </div>
 
              <!-- Mid Positives -->
              ${midPos.length > 0 ? `
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #eab308; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #eab308;"></span>
                  ${isEs ? "POSITIVOS MEDIOS" : "MID POSITIVES"}
                </div>
                <div>
                  ${midPos.map(s => `
                    <span style="background: rgba(234, 179, 8, 0.08); border: 1px solid rgba(234, 179, 8, 0.18); color: #eab308; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: 500;">
                      <span style="font-size: 9px; background: rgba(234, 179, 8, 0.18); color: #eab308; padding: 1px 4px; border-radius: 3px; margin-right: 5px; font-weight: 700; text-transform: uppercase;">${etiquetaNivelStat("mid", isEs)}</span>+ ${escapeHTML(getLocalizedStatName(s))}
                    </span>
                  `).join("")}
                </div>
              </div>` : ""}
 
              <!-- Meh Positives -->
              ${worstPos.length > 0 ? `
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #94a3b8; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #94a3b8;"></span>
                  ${isEs ? "POSITIVOS MEH" : "MEH POSITIVES"}
                </div>
                <div>
                  ${worstPos.map(s => `
                    <span style="background: rgba(148, 163, 184, 0.08); border: 1px solid rgba(148, 163, 184, 0.18); color: #94a3b8; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: 500;">
                      + ${escapeHTML(getLocalizedStatName(s))}
                    </span>
                  `).join("")}
                </div>
              </div>` : ""}

              ${(fewPos || []).length > 0 ? `
              <div class="riven-index-grupo-pocos">
                <div class="riven-index-titulo-pocos" data-tooltip="${escapeHTML(t.rivenFewListingsTip)}">
                  <span class="guia-punto guia-punto-pocos"></span>
                  ${escapeHTML(t.rivenFewListings)}
                </div>
                <div>
                  ${fewPos.map(s => `
                    <span class="riven-stat-pill-pocos">+ ${escapeHTML(getLocalizedStatName(s))}</span>
                  `).join("")}
                </div>
              </div>` : ""}
            </div>
 
            <!-- Negatives Section -->
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <div style="font-size: 10px; color: #94a3b8; margin-bottom: 6px; text-transform: uppercase; font-weight: 800; letter-spacing: 0.05em; border-bottom: 1px dashed rgba(255,255,255,0.08); padding-bottom: 6px;">
                ${isEs ? "ATRIBUTOS NEGATIVOS (MALDICIÓN)" : "NEGATIVE ATTRIBUTES (CURSE)"}
              </div>
 
              <!-- Best Negatives -->
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #00e5ff; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #00e5ff;"></span>
                  ${isEs ? "MEJORES NEGATIVOS (INOFENSIVOS)" : "BEST NEGATIVES (HARMLESS)"}
                </div>
                <div>
                  ${bestNeg.length > 0 ? bestNeg.map(s => `
                    <span style="background: rgba(0, 229, 255, 0.15); border: 1px solid rgba(0, 229, 255, 0.45); color: #00e5ff; text-shadow: 0 0 6px rgba(0, 229, 255, 0.5); box-shadow: 0 0 8px rgba(0, 229, 255, 0.15); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: bold;">
                      <span style="font-size: 9px; background: #00e5ff; color: #000; padding: 1px 4px; border-radius: 3px; margin-right: 5px; font-weight: 900; text-transform: uppercase;">${etiquetaNivelStat("best", isEs)}</span>- ${escapeHTML(getLocalizedStatName(s))}
                    </span>
                  `).join("") : `<span style="font-size: 0.75rem; color: var(--label-color);">N/A</span>`}
                </div>
              </div>
 
              <!-- Mid Negatives -->
              ${midNeg.length > 0 ? `
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #eab308; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #eab308;"></span>
                  ${isEs ? "NEGATIVOS MEDIOS" : "MID NEGATIVES"}
                </div>
                <div>
                  ${midNeg.map(s => `
                    <span style="background: rgba(234, 179, 8, 0.08); border: 1px solid rgba(234, 179, 8, 0.18); color: #eab308; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: 500;">
                      <span style="font-size: 9px; background: rgba(234, 179, 8, 0.18); color: #eab308; padding: 1px 4px; border-radius: 3px; margin-right: 5px; font-weight: 700; text-transform: uppercase;">${etiquetaNivelStat("mid", isEs)}</span>- ${escapeHTML(getLocalizedStatName(s))}
                    </span>
                  `).join("")}
                </div>
              </div>` : ""}

              <!-- Worst Negatives -->
              ${worstNeg.length > 0 ? `
              <div style="margin-bottom: 6px;">
                <div style="font-size: 9px; color: #ef4444; font-weight: 700; text-transform: uppercase; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
                  <span style="display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #ef4444;"></span>
                  ${isEs ? "PEORES NEGATIVOS (BAJAN EL PRECIO)" : "WORST NEGATIVES (LOWER THE PRICE)"}
                </div>
                <div>
                  ${worstNeg.map(s => `
                    <span style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.18); color: #ef4444; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 4px; display: inline-block; margin-bottom: 4px; font-weight: 500;">
                      - ${escapeHTML(getLocalizedStatName(s))}
                    </span>
                  `).join("")}
                </div>
              </div>` : ""}
          </div>
        </div>
      `;
    }

    return `
      <div class="index-item-card ${isExpanded ? "expanded" : ""}">
        <div class="index-card-header" onclick="toggleRivenIndexDetails('${escapeHTML(name)}')">
          
          <!-- Area Izquierda: Wrapper anti-reflows y anti-flickers -->
          <div class="ic-icon-wrapper" style="width: 58px; height: 58px; position: relative; flex-shrink: 0; margin-right: 12px;">
            <div class="ic-icon-col ${siblingCount > 1 ? 'has-variants' : ''}" style="position: absolute; left: 0; top: 0; z-index: 10; --hover-width: ${hoverWidth}px;" onclick="event.stopPropagation(); selectRivenWeapon('${escapeHTML(activeRenderingName)}');">
              <div class="ic-variants-inline-row">
                ${variantsHtml}
              </div>
            </div>
          </div>
          
          <!-- Area Central: Título, Popularidad y Precios Consolidados -->
          <div class="index-card-info-area">
            <div class="index-card-top-line">
              <span class="index-card-weapon-name">${escapeHTML(name)}</span>
              ${popVal ? `<span class="index-badge-popularity" data-tooltip="${getRivenTooltip("trend", isEs)}" style="cursor: help;">${getRivenMetricName("trend", isEs)}: ${popVal} <span class="info-icon" style="font-size: 0.65rem; margin-left: 2px;">ℹ</span></span>` : ""}
              ${trendHtml}
              ${potentialHtml}
              <span class="index-price-diff" style="color: #00e5ff; background: rgba(0, 229, 255, 0.08); border: 1px solid rgba(0, 229, 255, 0.2); cursor: help;" data-tooltip="${getRivenTooltip("liquidity", isEs)}">${getRivenMetricName("liquidity", isEs)}: ${val.liquidity_score != null ? `${val.liquidity_score}/100` : (isEs ? "sin datos" : "no data")}</span>
              <span class="index-price-diff index-extra" style="color: #a855f7; background: rgba(168, 85, 247, 0.08); border: 1px solid rgba(168, 85, 247, 0.2); cursor: help;" data-tooltip="${getRivenTooltip("reroll", isEs)}">${getRivenMetricName("reroll", isEs)}: ${textoExtraPorCiclar(val.rerolled_premium_ratio, isEs)}</span>
            </div>
            
            <div class="index-card-price-groups" style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(255,255,255,0.06); width: 100%;">
              
              <!-- Group 1: REAL DATA (DE OFFICIAL TRADES) -->
              <div class="price-group-section de-official">
                <div style="font-size: 10px; color: var(--wf-gold-text); font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid rgba(212, 175, 55, 0.15); padding-bottom: 2px; margin-bottom: 2px; display: flex; align-items: center; gap: 4px;">
                  <span>${isEs ? "DATOS REALES (DE)" : "REAL DATA (DE)"}</span>
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                  <span class="index-card-price-span" data-tooltip="${unrolledTooltip}" style="cursor: help; display: inline-flex; align-items: center; gap: 4px;">
                    <span class="price-label-small" style="color: #aaa;">${isEs ? "Sin ciclar:" : "Unrolled:"}</span>
                    <span class="price-value-small" style="${unrolledPriceColor} font-weight: bold;">${unrolledPriceText}</span>
                  </span>
                  <span style="color: rgba(255,255,255,0.08); font-size: 10px;">|</span>
                  <span class="index-card-price-span" data-tooltip="${rerolledTooltip}" style="cursor: help; display: inline-flex; align-items: center; gap: 4px;">
                    <span class="price-label-small" style="color: #aaa;">${isEs ? "Ciclado:" : "Rerolled:"}</span>
                    <span class="price-value-small" style="${rerolledPriceColor} font-weight: bold;">${rerolledPriceText}</span>
                  </span>
                  <span style="color: rgba(255,255,255,0.08); font-size: 10px;">|</span>
                  <span class="index-card-price-span" data-tooltip="${maxTooltip}" style="cursor: help; display: inline-flex; align-items: center; gap: 4px;">
                    <span class="price-label-small" style="color: #ef4444; font-weight: bold;">${isEs ? "Máx:" : "Max:"}</span>
                    <span class="price-value-small" style="${maxPriceColor} font-weight: bold;">${maxPriceText}</span>
                  </span>
                </div>
              </div>

              <!-- Group 2: WEB DATA (WFM ACTIVE SHOWCASE) -->
              <div class="price-group-section wfm-web index-extra">
                <div style="font-size: 10px; color: var(--wf-blue); font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid rgba(0, 229, 255, 0.15); padding-bottom: 2px; margin-bottom: 2px;">
                  ${isEs ? "DATOS WEB (WFM)" : "WEB DATA (WFM)"}${fechaWfm ? ` · ${fechaWfm}` : ""}
                </div>
                <span class="index-card-price-span" data-tooltip="${wfmTooltip}" style="cursor: help; display: inline-flex; align-items: center; gap: 4px; height: 100%;">
                  <span class="price-label-small" style="color: #aaa;">${isEs ? "Media Web:" : "Web Avg:"}</span>
                  <span class="price-value-small highlight-wfm" style="${wfmPriceColor} font-weight: bold;">${wfmPriceText}</span>
                </span>
              </div>

              <!-- Group 3: MARKET VOLATILITY / RISK -->
              ${volatilityHtml ? `
              <div class="price-group-section market-risk index-extra">
                <div style="font-size: 10px; color: #a0a0a5; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 2px; margin-bottom: 2px;">
                  ${isEs ? "RIESGO DE MERCADO" : "MARKET RISK"}
                </div>
                <div style="display: inline-flex; align-items: center; height: 100%;">
                  ${volatilityHtml}
                </div>
              </div>
              ` : ""}

            </div>
          </div>
          
          <!-- Area Derecha: Expansión limpia y centrada -->
          <div class="index-card-right-area" style="align-self: center;">
            <span class="index-card-expand-indicator" role="button" tabindex="0" data-foco="x:${escapeHTML(name)}" aria-expanded="${isExpanded}" aria-label="${isEs ? "Detalles de" : "Details for"} ${escapeHTML(name)}">&gt;</span>
          </div>
          
        </div>
        ${detailsHtml}
      </div>
    `;
  });

  let html = cardsHtml.join("");

  if (items.length > indexRenderLimit) {
    const remaining = items.length - indexRenderLimit;
    const btnText = isEs
      ? `Mostrar más (${remaining} más)`
      : `Show more (${remaining} more)`;
    html += `
      <div style="text-align: center; margin-top: 25px; margin-bottom: 10px; width: 100%;">
        <button onclick="globalThis.loadMoreRivenIndex();" class="wf-btn" style="padding: 10px 30px; font-size: 0.9rem; font-weight: bold; background: rgba(155, 89, 182, 0.15); border: 1px solid rgba(155, 89, 182, 0.4); color: #c59afc; border-radius: 6px; cursor: pointer; transition: all 0.3s;" onmouseover="this.style.background='rgba(155, 89, 182, 0.25)'; this.style.borderColor='rgba(155, 89, 182, 0.6)';" onmouseout="this.style.background='rgba(155, 89, 182, 0.15)'; this.style.borderColor='rgba(155, 89, 182, 0.4)';">
          ${btnText}
        </button>
      </div>
    `;
  }

  if (!container.dataset.teclado) {
    container.dataset.teclado = "true";
    container.addEventListener("keydown", (e) => {
      const boton = e.key === "Enter" || e.key === " " ? e.target.closest?.("[data-foco]") : null;
      if (!boton) return;
      e.preventDefault();
      boton.click();
    });
  }
  const foco = document.activeElement?.dataset?.foco;
  container.innerHTML = countHtml + html;
  if (foco) [...container.querySelectorAll("[data-foco]")].find((el) => el.dataset.foco === foco)?.focus({ preventScroll: true });
  container.classList.remove("hidden");
}

export function toggleRivenIndexDetails(weaponName) {
  if (expandedWeapons.has(weaponName)) {
    expandedWeapons.delete(weaponName);
  } else {
    expandedWeapons.add(weaponName);
  }
  filterRivenIndex();
}

export function syncRivenInputs(sourceId, targetId) {
  const source = document.getElementById(sourceId);
  const target = document.getElementById(targetId);
  if (source && target) {
    target.value = source.value;
    if (source.type === "range") target.dataset.slider = target.value;
    else delete source.dataset.slider;
  }
}

Object.assign(globalThis, {
  openGradingModal,
  closeGradingModal,
  calculateModalGrade,
  showGradingRow,
  removeGradingRow,
  handleRivenInput,
  selectRivenWeapon,
  openRivenMarket,
  getNakedName,
  refreshCurrentRivenMetaStats,
  renderCuriosidades,
  renderCuriosidadesArma,
  initRivenMarketIndex,
  refreshRivenMarketIndex,
  filterRivenIndex,
  toggleRivenIndexDetails,
  updateIndexTranslations,
  syncRivenInputs,
});

exposeGlobals({
  changeHistoryRange,
  toggleWfmChart,
  switchGradingRoll,
  loadMoreRivenIndex,
  copyRivenRollLink,
  copyRivenRollImage,
}, "ui.components/rivens/ui_rivens.js");
