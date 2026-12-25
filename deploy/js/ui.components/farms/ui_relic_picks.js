import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { AVAILABLE_MISSION_TYPES } from "../../assets/fissure_catalogs.js";
import { filterRelicPicks } from "../../utils/inventory/relic_picks.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getPlayerOdds } from "../../utils/inventory/relic_drop_odds.utils.js";
import { normalizeTier, refLabel } from "../../utils/inventory/relic_route.js";
import { plantilla } from "../../utils/inventory/reward_labels.js";
import { fmtNumero, fmtRestante } from "../../utils/formato.js";
import { resolveSetName } from "../../utils/farm_links.js";
import { getItemIcon, getSetName } from "../../utils/ui_utils.js";
import { getPartShortName } from "../inventory/ui_set_tracker.js";
import { getRelicPicksPrefs, saveRelicPicksPrefs } from "../../services/inventory/farm_routes.service.js";
import { RAILJACK_MISSION_TYPES, getObservedMissionTypes } from "../../services/farms/fissures.service.js";
import { GOALS_CHANGED_EVENT } from "../../services/farms/goals.service.js";
import { planDesdePrefs } from "../../services/farms/plan_reliquias.service.js";
import { escapeHTML } from "../ui_components.js";
import { creaNodo } from "../ui_ventana.js";

const ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem"];

export function modeName(raw) {
    return TEXTS[state.currentLang]?.modes?.[String(raw || "").toLowerCase()] || raw || "";
}

function missionTypesList() {
    const observed = getObservedMissionTypes();
    return [...new Set([
        ...AVAILABLE_MISSION_TYPES,
        ...RAILJACK_MISSION_TYPES,
        ...observed.normal,
        ...observed.railjack,
    ])];
}

function typesSummaryText(tipos, t) {
    return tipos.length > 0
        ? (t.routeMissionTypesCount || "").replace("{n}", String(tipos.length))
        : (t.routeMissionTypesAll || "");
}

function formatExpiry(expiry, nowMs) {
    const expMs = typeof expiry === "number"
        ? expiry
        : expiry instanceof Date
            ? expiry.getTime()
            : typeof expiry === "string"
                ? Date.parse(expiry)
                : NaN;
    if (!Number.isFinite(expMs)) return "";
    return fmtRestante(expMs - nowMs, { dias: false, segundos: false });
}

function optionsHtml(pairs, selected) {
    return pairs.map(([v, label]) =>
        `<option value="${escapeHTML(String(v))}" ${String(v) === String(selected) ? "selected" : ""}>${escapeHTML(label)}</option>`
    ).join("");
}

function filtersHtml(prefs, t) {
    const sorts = [["best", t.picksSortBest], ["useful", t.picksSortUseful], ["odds", t.picksSortOdds],
        ["value", t.picksSortValue], ["minutes", t.picksSortMinutes]];
    return `<div class="set-rec-filters">
      <div class="set-rec-filter-row">
        <input type="text" data-rp="query" class="wf-input set-rec-filter-input" autocomplete="off"
               data-tooltip="${escapeHTML(t.picksQueryHelp)}"
               value="${escapeHTML(prefs.query || "")}"
               placeholder="${escapeHTML(t.picksQueryPlaceholder)}"
               aria-label="${escapeHTML(t.picksQueryPlaceholder)}" />
        <select data-rp="era" class="alarm-select" aria-label="${escapeHTML(t.era)}"
                data-tooltip="${escapeHTML(t.picksEraHelp)}">
          ${optionsHtml([["", t.anyEra], ...ERAS.map((e) => [e, e])], prefs.era)}
        </select>
        <select data-rp="sort" class="alarm-select" aria-label="${escapeHTML(t.sortBy)}"
                data-tooltip="${escapeHTML(t.picksSortHelp)}">
          ${optionsHtml(sorts, prefs.sortBy)}
        </select>
      </div>

      <div class="set-rec-filter-row">
        <label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(t.picksReadyHelp)}">
          <input type="checkbox" data-rp="ready" ${prefs.readyOnly ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.picksReadyOnly)}</span>
        </label>
      </div>
    </div>`;
}

function routeFiltersHtml(prefs, t) {
    const selectedTypes = new Set(prefs.tipos || []);
    const typeBoxes = missionTypesList().map((type) => `<label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(t.routeFilterTypeHelp)}">
        <input type="checkbox" data-rp="tipo" value="${escapeHTML(type)}" ${selectedTypes.has(type) ? "checked" : ""}>
        <span class="lfg-label">${escapeHTML(modeName(type))}</span>
      </label>`).join("");

    return `<div class="set-rec-filters">
      <div class="set-rec-filter-row">
        <select data-rp="era-ruta" class="alarm-select" aria-label="${escapeHTML(t.era)}"
                data-tooltip="${escapeHTML(t.picksEraHelp)}">
          ${optionsHtml([["", t.anyEra], ...ERAS.map((e) => [e, e])], prefs.eraRuta)}
        </select>
        <label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(t.routeFilterSPHelp)}">
          <input type="checkbox" data-rp="sp" ${prefs.sp ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.routeFilterSP)}</span>
        </label>
        <label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(t.routeFilterStormHelp)}">
          <input type="checkbox" data-rp="storm" ${prefs.storm ? "checked" : ""}>
          <span class="lfg-label">${escapeHTML(t.routeFilterStorm)}</span>
        </label>
      </div>

      <details class="fr-guide" data-rp="types-box">
        <summary data-rp="types-summary">${escapeHTML(typesSummaryText(prefs.tipos || [], t))}</summary>
        <div class="fissure-filters-grid">${typeBoxes}</div>
      </details>
    </div>`;
}

function routeControlsHtml(prefs, t) {
    const squad = prefs.escuadra ?? getPlayerOdds().squadSize;
    const weights = [
        ["0", t.routeGoalsWeight0],
        ["0.5", t.routeGoalsWeightHalf],
        ["1", t.routeGoalsWeight1],
        ["2", t.routeGoalsWeight2],
        ["3", t.routeGoalsWeight3],
    ];
    if (!weights.some(([v]) => Number(v) === prefs.pesoMetas)) {
        weights.push([String(prefs.pesoMetas), `${t.routeGoalsWeight}: ×${prefs.pesoMetas}`]);
    }
    const btn = (attr, val, label, active) => `<button type="button" class="fr-juego-btn${active ? " active" : ""}"`
        + ` ${attr}="${escapeHTML(String(val))}" aria-pressed="${active}">${escapeHTML(label)}</button>`;

    return `<div class="set-rec-filters" data-rp="controls">
      <div class="fr-juego" role="group" aria-label="${escapeHTML(t.routeModeLabel)}">
        <span>${escapeHTML(t.routeModeLabel)}</span>
        ${btn("data-rp-modo", "plat", t.routeModePlat, prefs.modo === "plat")}
        ${btn("data-rp-modo", "ducados", t.routeModeDucats, prefs.modo === "ducados")}
      </div>
      <div class="fr-juego" role="group" aria-label="${escapeHTML(t.squadLabel)}">
        <span>${escapeHTML(t.squadLabel)}</span>
        ${[1, 2, 3, 4].map((n) => btn("data-rp-squad", n, n === 1 ? t.squadSolo : String(n), n === squad)).join("")}
      </div>
      <div class="set-rec-filter-row">
        <input type="number" data-rp="limit" class="wf-input fr-num" min="1" step="5"
               value="${prefs.limiteMin ?? ""}"
               placeholder="${escapeHTML(t.routeLimitPlaceholder)}"
               aria-label="${escapeHTML(t.routeLimitLabel)}"
               data-tooltip="${escapeHTML(t.routeLimitHelp)}" />
        <select data-rp="goals-weight" class="alarm-select"
                aria-label="${escapeHTML(t.routeGoalsWeight)}"
                data-tooltip="${escapeHTML(t.routeGoalsWeightHelp)}">
          ${optionsHtml(weights, String(prefs.pesoMetas))}
        </select>
        <button type="button" class="fr-juego-btn" data-rp="recalc">${escapeHTML(t.routeRecalc)}</button>
      </div>
    </div>`;
}

const red1 = (n) => Math.round(n * 10) / 10 || 0;

const unDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

function iconoMoneda(esDucados, t) {
    const icono = creaNodo("span", esDucados ? "ducat-icon-inline" : "plat-icon-inline");
    icono.setAttribute("role", "img");
    icono.setAttribute("aria-label", esDucados ? t.routeModeDucats : t.routeModePlat);
    return icono;
}

function celdaMoneda(n, opciones, esDucados, t) {
    const celda = creaNodo("td", "fr-num-col", fmtNumero(n, opciones));
    celda.append(iconoMoneda(esDucados, t));
    return celda;
}

function valorNodo(valor, rango, esDucados, t) {
    const nodo = creaNodo("span", "fr-plan-valor", fmtNumero(valor));
    nodo.append(
        iconoMoneda(esDucados, t),
        creaNodo("span", "fr-dim", `(${rango.map((n) => fmtNumero(n)).join("–")})`),
    );
    return nodo;
}

const duracion = (min, t) => `${t.approx}${fmtRestante(min * 60000, { dias: false, segundos: false })}`;

function piezaNodo(nombre) {
    const set = resolveSetName(getSetName(nombre));
    const nodo = creaNodo(set ? "button" : "span", `fr-pieza-nombre${set ? " farm-link" : ""}`);
    if (set) {
        nodo.type = "button";
        nodo.dataset.farmKind = "set";
        nodo.dataset.farmTarget = set;
        nodo.title = TEXTS[state.currentLang].farmLinks.openSet;
    }
    const icono = creaNodo("img", "fr-pieza-icono");
    icono.alt = "";
    icono.loading = "lazy";
    icono.addEventListener("error", () => icono.remove());
    icono.src = getItemIcon(nombre);
    nodo.append(icono, nombre);
    return nodo;
}

function motivoNodo(pz, t) {
    const abierto = pz.motivo === "set" && pz.faltan !== 1;
    const texto = abierto ? plantilla(t.routeWhySetLeft, { n: fmtNumero(pz.faltan) }) : t.routeWhyReason[pz.motivo];
    const resalta = !abierto && (pz.motivo === "set" || pz.motivo === "meta");
    return creaNodo("span", `fr-motivo${resalta ? " is-set" : ""}`, texto);
}

function tablaPiezas(r, esDucados, t) {
    const tabla = creaNodo("table", "fr-why-table");
    tabla.setAttribute("aria-label", r.id);
    const cabecera = creaNodo("tr");
    [t.routeWhyPart, "%", t.routeWhyValue, t.routeWhyContrib].forEach((texto, i) => {
        const th = creaNodo("th", i > 0 ? "fr-num-col" : "", texto);
        th.scope = "col";
        cabecera.append(th);
    });
    const thead = creaNodo("thead");
    thead.append(cabecera);

    const enteros = r.porQue.piezas.every((pz) => Number.isInteger(pz.valor));
    const tbody = creaNodo("tbody");
    for (const pz of r.porQue.piezas) {
        const fila = creaNodo("tr");
        const pieza = creaNodo("div", "fr-pieza");
        pieza.append(piezaNodo(pz.nombre), " ", motivoNodo(pz, t));
        const celda = creaNodo("td");
        celda.append(pieza);
        fila.append(
            celda,
            creaNodo("td", "fr-num-col", `${fmtNumero(pz.prob * 100, unDecimal)}%`),
            celdaMoneda(pz.valor, enteros ? undefined : unDecimal, esDucados, t),
            celdaMoneda(pz.aporte, unDecimal, esDucados, t),
        );
        tbody.append(fila);
    }
    tabla.append(thead, tbody);
    return tabla;
}

function textoRadiante(pq, esDucados, t) {
    const intact = pq.refinos?.find((x) => x.q === "Intact");
    const rad = pq.refinos?.find((x) => x.q === "Rad");
    if (!intact || !rad || (rad.ev === intact.ev && rad.costeTrazas === intact.costeTrazas)) return "";
    const gain = red1(rad.ev - intact.ev);
    const unit = esDucados ? t.routeWhyUnitDucats : t.routeWhyUnitPlat;
    const frase = gain > 0 ? t.routeWhyRadMore : gain < 0 ? t.routeWhyRadLess : t.routeWhyRadSame;
    const texto = plantilla(frase, {
        rad: refLabel("Rad", t),
        intact: refLabel("Intact", t),
        gain: `${fmtNumero(Math.abs(gain))}${unit}`,
        cost: `${fmtNumero(red1(rad.costeTrazas - intact.costeTrazas))}${unit}`,
        chosen: refLabel(pq.elegido, t),
    });
    return rad.sinTrazas ? `${texto} ${t.routeWhyNoTraces}` : texto;
}

function whyEntry(r, modo, t) {
    const esDucados = (r.porQue.modo || modo) === "ducados";
    const bloque = creaNodo("div", "fr-why-item");
    const titulo = creaNodo("div", "fr-why-head", r.id);
    titulo.append(creaNodo("span", "fr-bestref", refLabel(r.refino, t)));
    bloque.append(titulo);
    if (r.porQue.piezas?.length > 0) bloque.append(tablaPiezas(r, esDucados, t));
    const radiante = textoRadiante(r.porQue, esDucados, t);
    if (radiante) bloque.append(creaNodo("p", "fr-why-ref", radiante));
    return bloque;
}

function whyNodo(paso, modo, t) {
    const conPorQue = paso.reliquias.filter((r) => r.porQue);
    if (conPorQue.length === 0) return null;
    const lista = creaNodo("div", "fr-why-list");
    lista.append(...conPorQue.map((r) => whyEntry(r, modo, t)));
    const detalles = creaNodo("details", "fr-why");
    detalles.append(creaNodo("summary", "", t.routeWhy), lista);
    return detalles;
}

function reliquiaNodo(r, t) {
    const boton = creaNodo("button", "fr-go ready");
    boton.type = "button";
    boton.dataset.action = "select-relic-from-inv";
    boton.dataset.relic = `${r.id} Relic`;
    boton.dataset.tooltipRelic = r.id;
    boton.append(creaNodo("span", `relic-era-icon ${r.id.split(" ")[0].toLowerCase()}`), r.id);
    const item = creaNodo("li");
    item.append(
        boton,
        creaNodo("span", "fr-bestref", refLabel(r.refino, t)),
        creaNodo("span", "fr-plan-n", `×${r.n}`),
    );
    return item;
}

function pasoNodo(paso, esUnico, modo, nowMs, t) {
    const f = paso.fisura;
    const nodo = creaNodo("div", "fr-paso");
    const cabecera = creaNodo("div", "fr-paso-head");
    cabecera.append(
        creaNodo("span", "fr-bestref", normalizeTier(f.tier || "")),
        creaNodo("span", "fr-paso-tipo", modeName(f.type)),
        creaNodo("span", "fr-where", f.node),
    );
    if (f.isSP) cabecera.append(creaNodo("span", "sp-icon", "SP"));
    if (f.isStorm) cabecera.append(creaNodo("span", "rj-tag", "RJ"));
    if (!esUnico) {
        const cifras = creaNodo("span", "fr-paso-cifras", duracion(paso.min, t));
        cifras.append(valorNodo(paso.valor, paso.rango, modo === "ducados", t));
        cabecera.append(cifras);
    }
    nodo.append(cabecera);

    const exp = formatExpiry(f.expiry, nowMs);
    if (exp) {
        const cierre = creaNodo("div", "fr-paso-cierre", plantilla(t.routeFissureEnds, { n: exp }));
        if (paso.avisos?.includes("caduca")) {
            cierre.classList.add("fr-caduca");
            cierre.dataset.tooltip = t.routeExpiresSoon;
        }
        nodo.append(cierre);
    }

    const reliquias = creaNodo("ul", "fr-paso-reliquias");
    reliquias.append(...paso.reliquias.map((r) => reliquiaNodo(r, t)));
    nodo.append(reliquias);

    if (paso.setsCompletados?.length > 0) {
        const sets = creaNodo("div", "fr-paso-sets");
        sets.append(...paso.setsCompletados.map((set) =>
            creaNodo("span", "fr-closes", plantilla(t.routeCompletes, { set }))));
        nodo.append(sets);
    }
    const why = whyNodo(paso, modo, t);
    if (why) nodo.append(why);
    return nodo;
}

function pintarRuta(cuerpo, fisuras, t) {
    const box = cuerpo.querySelector('[data-rp="route"]');
    if (!box) return;
    const prefs = getRelicPicksPrefs();
    const ahora = Date.now() - (globalThis._serverTimeOffset || 0);
    const plan = planDesdePrefs({ fisuras, ahora });

    if (plan.pasos.length === 0) {
        const sinFisuras = !Array.isArray(fisuras) || fisuras.length === 0;
        const sinReliquias = !Object.values(getRelicCounts()).some((n) => n > 0);
        const msg = sinFisuras
            ? t.routeEmptyNoFissures
            : sinReliquias
                ? t.routeEmptyNoRelics
                : t.routeEmptyFiltered;
        box.innerHTML = `<div class="vs-empty fr-empty">${escapeHTML(msg)}</div>`;
        return;
    }

    const esDucados = prefs.modo === "ducados";
    const { min, valor, rango } = plan.totales;
    const perHour = min > 0 ? Math.round((valor / min) * 60) : 0;

    const total = creaNodo("div", "fr-plan-total");
    total.dataset.rp = "totals";
    total.append(
        creaNodo("span", "fr-dim", t.routeTotals),
        creaNodo("strong", "fr-plan-tiempo", duracion(min, t)),
        valorNodo(valor, rango, esDucados, t),
        creaNodo("span", "fr-dim", `${fmtNumero(perHour)} ${esDucados ? t.routeDucatsPerHour : t.perHour}`),
    );
    const esUnico = plan.pasos.length === 1;
    const bloque = creaNodo("div", "fr-plan");
    bloque.append(total, ...plan.pasos.map((paso) => pasoNodo(paso, esUnico, prefs.modo, ahora, t)));
    box.replaceChildren(bloque);
}

const _routeState = new WeakMap();

function recalcularRutasActivas() {
    if (typeof document === "undefined") return;
    for (const box of document.querySelectorAll('[data-rp="route"]')) {
        const cuerpo = box.closest('[data-fr="cards"]');
        const ctx = cuerpo && _routeState.get(cuerpo);
        if (ctx) pintarRuta(cuerpo, ctx.fisuras, ctx.t);
    }
}

globalThis.addEventListener?.(GOALS_CHANGED_EVENT, recalcularRutasActivas);

function partHtml(part, t) {
    const nombre = getPartShortName(part.name, part.set);
    const ultima = part.missing === 1;
    const falta = ultima
        ? `<span class="fr-pick-last" data-tooltip="${escapeHTML((t.picksPartLastTitle || "").replace("{set}", part.set))}">${
            escapeHTML(t.picksPartLast || "")}</span>`
        : `<span class="fr-pick-left" data-tooltip="${escapeHTML((t.picksPartLeftTitle || "")
            .replace("{set}", part.set).replace("{n}", String(part.missing)).replace("{total}", String(part.total)))}">${
            part.missing}/${part.total}</span>`;
    return `<span class="fr-pick-part">${escapeHTML(nombre)}`
        + `<span class="fr-dim"> · ${escapeHTML(part.set)} </span>${falta}</span>`;
}

export function pickHtml(p, t) {
    const utiles = p.useful === 1
        ? t.picksUsefulOne
        : (t.picksUseful || "").replace("{n}", String(p.useful));
    const odds = Math.round(p.odds * 100);
    const estado = p.ready ? "ready" : "wait";
    const cierra = (p.closes?.length > 0)
        ? `<span class="fr-closes" data-tooltip="${escapeHTML((t.picksClosesTitle || "")
              .replace("{sets}", p.closes.join(", ")))}">${escapeHTML((t.picksCloses || "")
              .replace("{set}", p.closes[0])
              .replace("{more}", p.closes.length > 1 ? ` +${p.closes.length - 1}` : "")
              .replace("{n}", String(Math.round((p.closeOdds || 0) * 100))))}</span>`
        : "";

    return `<div class="fr-pick ${estado}">
      <div class="fr-pick-head">
        <button type="button" class="fr-go ${estado}"
                data-action="select-relic-from-inv" data-relic="${escapeHTML(`${p.relic} Relic`)}"
                data-tooltip-relic="${escapeHTML(p.relic)}"><span class="relic-era-icon ${escapeHTML(p.relic.split(" ")[0].toLowerCase())}"></span>${escapeHTML(p.relic)}</button>
        <span class="fr-dim">${escapeHTML((t.picksCopies || "×{n}").replace("{n}", String(p.owned)))}</span>
        ${cierra}
        <span class="fr-need" data-tooltip="${escapeHTML(t.picksUsefulTitle || "")}">${escapeHTML(utiles)}</span>
        <span class="fr-runs" data-tooltip="${escapeHTML((t.picksOddsTitle || "").replace("{n}", String(p.owned)))}">${
        escapeHTML((t.picksOdds || "{n}%").replace("{n}", String(odds)))}</span>
        ${p.value ? `<span class="fr-value" data-tooltip="${escapeHTML(t.picksValueTitle || "")}">${
        escapeHTML((t.picksValue || "").replace("{n}", String(p.value)))}<span class="plat-icon-inline"></span></span>` : ""}
        ${p.minutes ? `<span class="fr-dim" data-tooltip="${escapeHTML(t.picksMinsTitle || "")}">${
        escapeHTML((t.picksMins || "").replace("{n}", String(p.minutes)))}</span>` : ""}
        ${p.ready ? "" : `<span class="fr-waiting" data-tooltip="${escapeHTML(t.legendWait)}">${escapeHTML(t.waiting)}</span>`}
      </div>
      ${p.fissure ? `<div class="fr-pick-where"><span class="fr-where">${escapeHTML(modeName(p.fissure.type))} · ${
        escapeHTML(p.fissure.node)}${p.fissure.eta ? ` · ${escapeHTML(p.fissure.eta)}` : ""}</span></div>` : ""}
      <div class="fr-pick-parts">${p.parts.map((part) => partHtml(part, t)).join("")}</div>
    </div>`;
}

function porQueVacio(todas, prefs, t) {
    const sinEra = filterRelicPicks(todas, { ...prefs, era: "" });
    if (prefs.era && sinEra.length > 0) {
        return [(t.picksEmptyByEra || "").replace("{era}", prefs.era), t.picksEmptyFilteredHint, sinEra.length];
    }
    const sinReady = filterRelicPicks(todas, { ...prefs, readyOnly: false });
    if (prefs.readyOnly && sinReady.length > 0) {
        return [t.picksEmptyByReady, (t.picksEmptyByReadyHint || "").replace("{n}", String(sinReady.length)), 0];
    }
    if (prefs.query) {
        return [(t.picksEmptyByQuery || "").replace("{q}", prefs.query), t.picksEmptyFilteredHint, todas.length];
    }
    return [t.picksEmptyFiltered, t.picksEmptyFilteredHint, todas.length];
}

function pintarLista(raiz, todas, t) {
    const cards = raiz.querySelector('[data-rp="cards"]');
    if (!cards) return;

    if (todas.length === 0) {
        const sinReliquias = !Object.values(getRelicCounts()).some((n) => n > 0);
        cards.innerHTML = `<div class="vs-empty fr-empty">${escapeHTML(sinReliquias ? t.picksNoRelics : t.picksEmpty)}`
            + (sinReliquias ? "</div>" : `<br><span class="fr-dim">${escapeHTML(t.picksEmptyHint)}</span></div>`);
        return;
    }
    const prefs = getRelicPicksPrefs();
    const vistas = filterRelicPicks(todas, prefs);
    if (vistas.length > 0) {
        cards.innerHTML = vistas.map((p) => pickHtml(p, t)).join("");
        return;
    }
    const [titulo, pista, n] = porQueVacio(todas, prefs, t);
    cards.innerHTML = `<div class="vs-empty fr-empty">${escapeHTML(titulo)}`
        + `<br><span class="fr-dim">${escapeHTML(String(pista || "").replace("{n}", String(n)))}</span></div>`;
}

export function renderRelicPicks(raiz, todas, t, fisuras = []) {
    const cuerpo = raiz.querySelector('[data-fr="cards"]');
    if (!cuerpo) return;
    const prefs = getRelicPicksPrefs();
    _routeState.set(cuerpo, { fisuras, t });

    cuerpo.innerHTML = `<div class="fr-set" data-rp="route-section">`
        + `<div class="fr-set-head"><span class="fr-title">${escapeHTML(t.routeTitle)}</span></div>`
        + routeFiltersHtml(prefs, t)
        + routeControlsHtml(prefs, t)
        + `<div data-rp="route"></div>`
        + `</div>`
        + `<div class="fr-set" data-rp="others-section">`
        + `<div class="fr-set-head"><span class="fr-title">${escapeHTML(t.routeOtherOptions)}</span></div>`
        + filtersHtml(prefs, t)
        + `<div data-rp="cards"></div>`
        + `</div>`;

    pintarRuta(cuerpo, fisuras, t);
    pintarLista(cuerpo, todas, t);

    const query = cuerpo.querySelector('[data-rp="query"]');
    const era = cuerpo.querySelector('[data-rp="era"]');
    const eraRuta = cuerpo.querySelector('[data-rp="era-ruta"]');
    const sort = cuerpo.querySelector('[data-rp="sort"]');
    const ready = cuerpo.querySelector('[data-rp="ready"]');
    const sp = cuerpo.querySelector('[data-rp="sp"]');
    const storm = cuerpo.querySelector('[data-rp="storm"]');
    const typesBox = cuerpo.querySelector('[data-rp="types-box"]');
    const typesSummary = cuerpo.querySelector('[data-rp="types-summary"]');
    const limit = cuerpo.querySelector('[data-rp="limit"]');
    const goalsWeight = cuerpo.querySelector('[data-rp="goals-weight"]');
    const recalc = cuerpo.querySelector('[data-rp="recalc"]');

    const aplicarLista = () => {
        saveRelicPicksPrefs({
            query: query?.value || "",
            era: era?.value || "",
            sortBy: sort?.value || "best",
            readyOnly: !!ready?.checked,
        });
        pintarLista(cuerpo, todas, t);
    };

    const aplicarRuta = (extra) => {
        if (extra) saveRelicPicksPrefs(extra);
        pintarRuta(cuerpo, fisuras, t);
    };

    era?.addEventListener("change", aplicarLista);
    eraRuta?.addEventListener("change", () => aplicarRuta({ eraRuta: eraRuta.value }));
    sort?.addEventListener("change", aplicarLista);
    ready?.addEventListener("change", aplicarLista);
    sp?.addEventListener("change", () => aplicarRuta({ sp: !!sp.checked }));
    storm?.addEventListener("change", () => aplicarRuta({ storm: !!storm.checked }));

    typesBox?.addEventListener("change", (e) => {
        if (!e.target.matches('[data-rp="tipo"]')) return;
        const tipos = [...typesBox.querySelectorAll('[data-rp="tipo"]:checked')].map((el) => el.value);
        if (typesSummary) typesSummary.textContent = typesSummaryText(tipos, t);
        aplicarRuta({ tipos });
    });

    cuerpo.querySelectorAll("[data-rp-modo]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const modo = btn.dataset.rpModo;
            cuerpo.querySelectorAll("[data-rp-modo]").forEach((b) => {
                const active = b === btn;
                b.classList.toggle("active", active);
                b.setAttribute("aria-pressed", String(active));
            });
            aplicarRuta({ modo });
        });
    });

    cuerpo.querySelectorAll("[data-rp-squad]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const escuadra = Number.parseInt(btn.dataset.rpSquad, 10);
            cuerpo.querySelectorAll("[data-rp-squad]").forEach((b) => {
                const active = b === btn;
                b.classList.toggle("active", active);
                b.setAttribute("aria-pressed", String(active));
            });
            aplicarRuta({ escuadra });
        });
    });

    const aplicarLimite = () => {
        const raw = String(limit?.value ?? "").trim();
        const n = raw ? Number.parseInt(raw, 10) : null;
        aplicarRuta({ limiteMin: Number.isInteger(n) && n > 0 ? n : null });
    };
    let limitDebounce;
    limit?.addEventListener("input", () => {
        clearTimeout(limitDebounce);
        limitDebounce = setTimeout(aplicarLimite, 200);
    });
    limit?.addEventListener("change", () => {
        clearTimeout(limitDebounce);
        aplicarLimite();
    });

    goalsWeight?.addEventListener("change", () => {
        const val = Number(goalsWeight.value);
        aplicarRuta({ pesoMetas: Number.isFinite(val) ? val : 1 });
    });

    recalc?.addEventListener("click", () => {
        if (typeof globalThis.renderFarmRoutes === "function") globalThis.renderFarmRoutes();
        else pintarRuta(cuerpo, fisuras, t);
    });

    // input, not keyup: on mobile keyup only fires on Enter
    let debounce;
    query?.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(aplicarLista, 120);
    });
}
