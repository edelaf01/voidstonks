import { state } from "../../state.js";
import { FARM_ROUTES_TEXTS } from "../../assets/farm_routes_texts.js";
import { buildFarmRoutes } from "../../utils/inventory/relic_route.js";
import { eligeReliquias } from "../../utils/inventory/relic_objetivos.js";
import { modeName, renderRelicPicks } from "./ui_relic_picks.js";
import { refinementValue } from "../../utils/inventory/refinement_value.js";
import { getRequiredCount, getSetName, catulastInfo } from "../../utils/ui_utils.js";
import {
    calculatePartExpectedRuns, getPlayerOdds, runsForDrop, REFINEMENT_KEYS,
} from "../../utils/inventory/relic_drop_odds.utils.js";
import { huellaDatos, mismaHuella } from "../../utils/inventory/huella_datos.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { getPartShortName } from "../inventory/ui_set_tracker.js";
import { fetchAllFissures, fissuresUnavailable, getObservedMissionTypes } from "../../services/farms/fissures.service.js";
import { getFarmRoutesPrefs, getRelicPicksPrefs, saveFarmRoutesPrefs } from "../../services/inventory/farm_routes.service.js";
import {
    attachSetPrices, filterSetRecommendations, getSetRecsPrefs, saveSetRecsPrefs, syncBestForRefinement, RELIC_ERAS,
} from "../../services/inventory/set_recommendations.service.js";
import { getGoals } from "../../services/farms/goals.service.js";
import { TEXTS, DROP_CHANCES } from "../../config.js";
import { escapeHTML } from "../ui_components.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { farmLinkHtml } from "../../utils/farm_links.js";
import { fmtFecha } from "../../utils/formato.js";
import { initSesionesFarmeo, leeSesiones, minutosDeReliquia } from "../../services/farms/sesiones_farmeo.service.js";
import { resumenMisiones } from "../../utils/inventory/rendimiento_mision.js";
import { resumenSuerte } from "../../utils/inventory/suerte_reliquias.js";

const texts = () => FARM_ROUTES_TEXTS[state.currentLang === "es" ? "es" : "en"];

function formatOrdinal(n) {
    if (state.currentLang === "es") return `${n}º`;
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    const suffix = { 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th";
    return `${n}${suffix}`;
}

const REF_LABEL = (t, key) => ({
    intact: t.refIntact, exceptional: t.refExceptional, flawless: t.refFlawless, radiant: t.refRadiant,
}[key] || key);

const STATES = {
    ready: { cls: "ready", label: (t) => t.now, help: (t) => t.legendReady },
    wait: { cls: "wait", label: (t) => t.waiting, help: (t) => t.legendWait },
    need: { cls: "need", label: (t) => t.need, help: (t) => t.legendNeed },
};

function partState(best) {
    if (!best) return "need";
    if (best.owned > 0 && best.fissures.length > 0) return "ready";
    return best.owned > 0 ? "wait" : "need";
}

function relicPickerHtml(relic, label, extraClass = "") {
    return `<button type="button" class="fr-go ${extraClass}"`
        + ` data-action="select-relic-from-inv" data-relic="${escapeHTML(`${relic} Relic`)}"`
        + ` data-tooltip-relic="${escapeHTML(relic)}"><span class="relic-era-icon ${escapeHTML(String(relic).split(" ")[0].toLowerCase())}"></span>${escapeHTML(label)}</button>`;
}

function runsHtml(best, t) {
    if (!Number.isFinite(best.runs)) return "";
    return `<span class="fr-runs" data-tooltip="${escapeHTML(t.runsTitle)}">`
        + `${t.approx}${best.runs.toFixed(1)} ${escapeHTML(t.runsShort)}</span>`;
}

function partLineHtml(m, t) {
    const best = m.relics[0];
    if (!best) return `<li class="fr-part"><span class="fr-name">${escapeHTML(m.part)}</span></li>`;

    const key = partState(best);
    const st = STATES[key];
    const runs = runsHtml(best, t);

    let action;
    if (key === "ready") {
        const f = m.fissure || best.fissures[0];
        action = relicPickerHtml(best.relic, best.relic, st.cls)
            + `<span class="fr-dim">×${best.owned}</span>${runs}`
            + `<span class="fr-where">${escapeHTML(modeName(f.type))} · ${escapeHTML(f.node)}${f.eta ? ` · ${escapeHTML(f.eta)}` : ""}</span>`;
    } else if (key === "wait") {
        action = relicPickerHtml(best.relic, best.relic, st.cls)
            + `<span class="fr-dim">×${best.owned}</span>${runs}`
            + (m.someReady ? `<span class="fr-where fr-dim">${t.noFissure}</span>` : "");
    } else {
        const src = best.sources[0];
        const catulast = catulastInfo(best.relic);
        action = relicPickerHtml(best.relic, best.relic, st.cls) + runs
            + (src
                ? `<span class="fr-where">${t.farmIn} ${escapeHTML(src.location)}${src.rotation ? ` · ${t.rot} ${escapeHTML(src.rotation)}` : ""}</span>`
                : catulast
                    ? `<span class="fr-where" data-tooltip="${escapeHTML(catulast.title)}">${escapeHTML(catulast.text)}</span>`
                    : `<span class="fr-where fr-dim">${t.need}</span>`);
    }

    const compra = m.betterToBuy
        ? `<span class="fr-buy" data-tooltip="${escapeHTML(t.buyHelp)}">${escapeHTML(t.buy)}`
          + ` ${Math.round(m.buyPricePlat)}<span class="plat-icon-inline"></span></span>`
        : "";

    const refinar = m.refValue?.worth
        ? `<span class="fr-refine" data-tooltip="${escapeHTML((t.refineHelp || "")
              .replace("{ref}", REF_LABEL(t, m.refValue.best))
              .replace("{gain}", m.refValue.gain.toFixed(1))
              .replace("{traces}", String(m.refValue.traces))
              .replace("{perTrace}", m.refValue.perTrace.toFixed(2)))}">`
          + `${escapeHTML((t.refineTag || "{ref} +{gain}").replace("{ref}", REF_LABEL(t, m.refValue.best))
              .replace("{gain}", String(Math.round(m.refValue.gain))))}<span class="plat-icon-inline"></span></span>`
        : "";

    const label = escapeHTML(st.label(t));
    const dot = `<span class="fr-state ${st.cls}" role="img" aria-label="${label}" data-tooltip="${label}"></span>`;

    const cantidad = m.needed > 1
        ? `<span class="fr-need" data-tooltip="${escapeHTML(
            (t.needQtyTitle || "").replace("{n}", m.needed).replace("{sets}", m.setsUnlocked ?? ""))}">`
          + `${escapeHTML((t.needQty || "×{n}").replace("{n}", m.needed))}</span>`
        : "";

    const avisos = compra || refinar ? `<span class="fr-tags">${compra}${refinar}</span>` : "";
    return `<li class="fr-part ${st.cls}">${dot}`
        + `<span class="fr-name">${escapeHTML(getPartShortName(m.part, m.setName))}</span>${cantidad}${action}${avisos}</li>`;
}



function routeHtml(route, t) {
    const done = route.totalParts - route.missingCount;
    const nth = route.built > 0 ? ` <span class="fr-dim">${t.nth} ${formatOrdinal(route.built + 1)} ${t.set}</span>` : "";
    const refino = route.bestRefinement
        ? `<span class="fr-bestref${route.bestRefinement === "intact" ? " is-cheap" : ""}"`
          + ` data-tooltip="${escapeHTML(t.bestForTitle || "")}">`
          + `${escapeHTML((t.bestForTag || "{ref}").replace("{ref}", REF_LABEL(t, route.bestRefinement)))}</span>`
        : "";
    const multi = route.setsUnlocked > 1
        ? `<span class="fr-multi" data-tooltip="${escapeHTML((t.unlocksTitle || "").replace("{n}", route.setsUnlocked))}">`
          + `${escapeHTML((t.unlocks || "").replace("{n}", route.setsUnlocked))}</span>`
        : "";
    const value = route.gain > 0
        ? `<span class="fr-value" data-tooltip="${escapeHTML(t.readGain)}">${t.gain} ${route.gain}<span class="plat-icon-inline"></span>`
          + (route.platPerHour ? ` · <span data-tooltip="${escapeHTML(t.readPerHour)}">${route.platPerHour} ${t.perHour}</span>` : "")
          + (route.platPerHourReal ? ` · <span data-tooltip="${escapeHTML(t.realHelp)}">${t.real} ${route.platPerHourReal} ${t.perHour}</span>` : "")
          + (route.minutes ? ` · <span data-tooltip="${escapeHTML(t.readMins)}">${t.approx}${route.minutes} ${t.mins}</span>` : "")
          + "</span>"
        : "";
    return `<div class="fr-set">
      <div class="fr-set-head">
        <span class="fr-set-name">${escapeHTML(route.setName)}</span>
        <span class="fr-set-prog" data-tooltip="${escapeHTML(t.readProg)}">${done}/${route.totalParts}${nth}</span>
        ${refino}
        ${multi}
        ${route.readyCount > 0
        ? `<span class="fr-badge" data-tooltip="${escapeHTML(t.legendReady)}">${t.now}: ${route.readyCount}</span>`
        : `<span class="fr-waiting" data-tooltip="${escapeHTML(t.legendWait)}">${t.waiting}</span>`}
        ${value}
      </div>
      <ul class="fr-parts">${route.missing
        .map((m) => partLineHtml({
            ...m, setName: route.setName, someReady: route.readyCount > 0,
            setsUnlocked: route.setsUnlocked,
        }, t))
        .join("")}</ul>
    </div>`;
}

function guideHtml(prefs, t) {
    const legend = ["ready", "wait", "need"].map((key) => {
        const st = STATES[key];
        return `<li><span class="fr-state ${st.cls}" aria-hidden="true"></span>`
            + `<b>${escapeHTML(st.label(t))}</b>: ${escapeHTML(st.help(t))}</li>`;
    }).join("");

    const numbers = [
        ["3/4", t.readProg],
        [`${t.approx}5.0 ${t.runsShort}`, t.readRuns],
        [`${t.gain} 45 pl`, t.readGain],
        [`120 ${t.perHour}`, t.readPerHour],
        [`${t.approx}22 ${t.mins}`, t.readMins],
    ].map(([ejemplo, desc]) =>
        `<li><b>${escapeHTML(ejemplo)}</b>: ${escapeHTML(desc)}</li>`).join("");

    return `<details class="fr-guide" data-fr="guide"${prefs.guideOpen ? " open" : ""}>
      <summary>${escapeHTML(t.guide)}</summary>
      <div class="fr-guide-body">
        <p class="fr-guide-h">${escapeHTML(t.legendTitle)}</p>
        <ul class="fr-legend">${legend}</ul>
        <p class="fr-guide-h">${escapeHTML(t.numbersTitle)}</p>
        <ul class="fr-legend fr-numbers">${numbers}</ul>
        <p class="fr-note">${escapeHTML(t.sortNote)}</p>
        <p class="fr-note">${escapeHTML(t.tipRelic)}</p>
      </div>
    </details>`;
}

function viewSwitchHtml(view, t) {
    const btn = (id, etiqueta) => `<button type="button" class="fr-view-btn${view === id ? " active" : ""}"`
        + ` data-fr-view="${id}" aria-pressed="${view === id}">${escapeHTML(etiqueta)}</button>`;
    return `<div class="fr-views" role="group">${btn("routes", t.viewRoutes)}${btn("picks", t.viewRelics)}</div>`;
}

function juegoHtml(t) {
    const { refinement, squadSize } = getPlayerOdds();
    const boton = (attr, valor, texto, activo) => `<button type="button" class="fr-juego-btn${activo ? " active" : ""}"`
        + ` ${attr}="${valor}" aria-pressed="${activo}">${escapeHTML(texto)}</button>`;
    const grupo = (etiqueta, ayuda, botones) => `<div class="fr-juego" role="group" aria-label="${escapeHTML(etiqueta)}"`
        + ` data-tooltip="${escapeHTML(ayuda)}"><span>${escapeHTML(etiqueta)}</span>${botones.join("")}</div>`;
    return grupo(t.squadLabel, t.squadHelp,
        [1, 2, 3, 4].map((n) => boton("data-fr-squad", n, n === 1 ? t.squadSolo : String(n), n === squadSize)))
        + grupo(t.refLabel, t.refHelp,
            Object.entries(REFINEMENT_KEYS).map(([etiqueta, clave]) => boton("data-fr-ref", etiqueta, REF_LABEL(t, clave), clave === refinement)));
}

function headHtml(count, t) {
    return `<button type="button" class="fr-head" data-fr="toggle"
              title="${escapeHTML(t.collapse)}">
      <span class="fr-title">${escapeHTML(t.title)}</span>
      ${count > 0 ? `<span class="fr-count">${count}</span>` : ""}
      <span class="fr-arrow" aria-hidden="true">▼</span>
    </button>`;
}

const MAX_ROUTES = 8;

let _allRoutes = [];
let _hasPartialSets = false;
let _allPicks = [];
const _pintado = new WeakMap();

const _renderTokens = new WeakMap();

function optionsHtml(pares, actual) {
    return pares.map(([valor, etiqueta]) =>
        `<option value="${escapeHTML(String(valor))}"${String(valor) === String(actual) ? " selected" : ""}>`
        + `${escapeHTML(etiqueta)}</option>`).join("");
}

function filtersHtml(prefs, t, ft) {
    const sorts = [["near", t.sortNear], ["perHour", t.sortPerHour], ["gain", t.sortGain]];
    const eras = [["", t.anyEra], ...RELIC_ERAS.map((e) => [e, e])];

    return `<div class="set-rec-filters">
      <div class="set-rec-filter-row">
        <input type="text" data-fr="filter-query" class="wf-input set-rec-filter-input"
               autocomplete="off" data-tooltip="${escapeHTML(ft.queryHelp || "")}"
               value="${escapeHTML(prefs.query || "")}"
               placeholder="${escapeHTML(ft.queryPlaceholder || "Set o pieza…")}"
               aria-label="${escapeHTML(ft.queryLabel || "Buscar")}" />
        <select data-fr="filter-era" class="alarm-select" aria-label="${escapeHTML(t.era)}"
                data-tooltip="${escapeHTML(t.eraHelp)}">
          ${optionsHtml(eras, prefs.era)}
        </select>
      </div>

      <details class="fr-guide fr-more-filters" data-fr="more-filters"${getFarmRoutesPrefs().moreFiltersOpen ? " open" : ""}>
      <summary>${escapeHTML(t.moreFilters)}</summary>
      <div class="set-rec-filter-row">
        <select data-fr="filter-missing" class="alarm-select"
                aria-label="${escapeHTML(ft.maxMissing || "Máx. piezas restantes")}"
                data-tooltip="${escapeHTML(ft.maxMissingHelp || "")}">
          <option value="0" ${prefs.maxMissing === 0 ? "selected" : ""}>${escapeHTML(`${ft.maxMissing}: ${ft.anyMissing}`)}</option>
          <option value="1" ${prefs.maxMissing === 1 ? "selected" : ""}>${escapeHTML(ft.maxMissing)}: 1</option>
          <option value="2" ${prefs.maxMissing === 2 ? "selected" : ""}>${escapeHTML(ft.maxMissing)}: &le; 2</option>
          <option value="3" ${prefs.maxMissing === 3 ? "selected" : ""}>${escapeHTML(ft.maxMissing)}: &le; 3</option>
        </select>
        <select data-fr="sort" class="alarm-select" aria-label="${escapeHTML(t.sortBy)}"
                data-tooltip="${escapeHTML(`${t.sortHelp} ${t.sortNote}`)}">
          ${optionsHtml(sorts, prefs.sortBy)}
        </select>
        <input type="number" data-fr="min-perhour" class="wf-input fr-num" min="0" step="10"
               data-tooltip="${escapeHTML(t.minPerHourHelp)}"
               value="${prefs.minPerHour || ""}" placeholder="${escapeHTML(t.minPerHour)}"
               aria-label="${escapeHTML(t.minPerHour)}" />
        <input type="number" data-fr="min-gain" class="wf-input fr-num" min="0" step="10"
               data-tooltip="${escapeHTML(t.minGainHelp)}"
               value="${prefs.minGain || ""}" placeholder="${escapeHTML(t.minGain)}"
               aria-label="${escapeHTML(t.minGain)}" />
      </div>

      <label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(t.bestForTitle)}">
        <input type="checkbox" data-fr="filter-bestfor" ${prefs.bestFor ? "checked" : ""}>
        <span class="lfg-label">${escapeHTML(t.bestForOnly)}</span>
      </label>
      <label class="lfg-checkbox-wrapper" data-tooltip="${escapeHTML(ft.buyOnlyHelp || "")}">
        <input type="checkbox" data-fr="filter-buy" ${prefs.buyOnly ? "checked" : ""}>
        <span class="lfg-label">${escapeHTML(ft.buyOnlyFilter || "Solo donde sale a cuenta comprar")}</span>
      </label>
      </details>
    </div>`;
}

async function applyFiltersAndRender(raiz, t) {
    const cards = raiz.querySelector('[data-fr="cards"]');
    if (!cards) return;
    const token = (_renderTokens.get(raiz) || 0) + 1;
    _renderTokens.set(raiz, token);
    const prefs = getSetRecsPrefs();
    const piezas = (r) => r.missing;

    const matched = filterSetRecommendations(_allRoutes, { ...prefs, buyOnly: false }, piezas);
    const page = matched.slice(0, MAX_ROUTES);

    const porQueVacio = () => {
        if (matched.length > 0) {
            return [t.emptyByBuy, (t.emptyByBuyHint || "").replace("{n}", String(matched.length))];
        }
        const sospechosos = [
            [!!prefs.bestFor, { bestFor: "" },
                (t.emptyByBestFor || "").replace("{ref}", REF_LABEL(t, prefs.bestFor)), t.emptyByBestForHint, prefs.bestFor],
            [!!prefs.era, { era: "" }, (t.emptyByEra || "").replace("{era}", prefs.era), t.emptyByEraHint, prefs.era],
            [prefs.minGain > 0, { minGain: 0 }, t.emptyByGain, t.emptyByGainHint, prefs.minGain],
            [prefs.minPerHour > 0, { minPerHour: 0 }, t.emptyByPerHour, t.emptyByPerHourHint, prefs.minPerHour],
            [prefs.maxMissing > 0, { maxMissing: 0 }, t.emptyByMissing, t.emptyByMissingHint, prefs.maxMissing],
        ];
        for (const [activo, sin, titulo, pista, valor] of sospechosos) {
            if (!activo) continue;
            const sueltos = filterSetRecommendations(_allRoutes, { ...prefs, ...sin, buyOnly: false }, piezas);
            if (sueltos.length === 0) continue;
            const cerca = "maxMissing" in sin
                ? ` ${(t.emptyByMissingClosest || "").replace("{n}",
                    String(Math.min(...sueltos.map((r) => r.missingCount))))}`
                : "";
            return [(titulo || "").replace("{n}", String(valor)), `${pista}${cerca}`];
        }
        if (prefs.query) {
            return [(t.emptyByQuery || "").replace("{q}", prefs.query), t.emptyByQueryHint];
        }
        return [t.emptyFiltered, (t.emptyFilteredHint || "").replace("{n}", String(_allRoutes.length))];
    };

    const pintar = (rutas) => {
        if (rutas.length > 0) {
            cards.innerHTML = rutas.map((r) => routeHtml(r, t)).join("");
            return;
        }
        let [titulo, pista] = _allRoutes.length > 0 ? porQueVacio() : [t.empty, t.emptyHint];
        if (_allRoutes.length === 0 && _hasPartialSets) [titulo, pista] = [t.emptyNoRelics, t.emptyNoRelicsHint];
        cards.innerHTML = `<div class="vs-empty fr-empty">${escapeHTML(titulo)}`
            + `<br><span class="fr-dim">${escapeHTML(pista)}</span></div>`;
    };

    if (!prefs.buyOnly) pintar(page);

    if (!prefs.buyOnly) {
        await attachSetPrices(page, piezas);
        if (token !== _renderTokens.get(raiz)) return;
        pintar(page);
        return;
    }

    const rentables = [];
    for (let i = 0; i < matched.length && rentables.length < MAX_ROUTES; i += MAX_ROUTES) {
        const bloque = matched.slice(i, i + MAX_ROUTES);
        await attachSetPrices(bloque, piezas);
        if (token !== _renderTokens.get(raiz)) return;
        rentables.push(...filterSetRecommendations(bloque, prefs, piezas));
        if (rentables.length > 0) pintar(rentables.slice(0, MAX_ROUTES));
    }
    if (rentables.length === 0) pintar(rentables);
}

function sesionesHtml(t) {
    const sesiones = leeSesiones();
    const todas = sesiones.filter((s) => Number.isFinite(s.minutos) && s.minutos > 0);
    const recientes = todas.slice(-8).reverse();
    const minutos = todas.reduce((a, s) => a + s.minutos, 0);
    const plat = todas.reduce((a, s) => a + (Number(s.plat) || 0), 0);
    const media = minutos > 0 ? Math.round((plat / minutos) * 60) : null;
    const misiones = resumenMisiones(sesiones).slice(0, 5);
    const misionesHtml = misiones.length
        ? `<div class="fr-parts"><div class="fr-part"><span class="fr-dim">${escapeHTML(t.sessionsByMission)}</span></div>`
            + misiones.map((m) => {
                const hint = escapeHTML((t.sessionsRoundsHint || "").replace("{n}", String(m.n)));
                const recHtml = m.recomendada !== null
                    ? `<span class="fr-value" title="${hint}">${escapeHTML(`${t.sessionsBestRounds}: ${m.recomendada}`)}</span>`
                    : `<span class="fr-dim">${escapeHTML(t.sessionsNoData)}</span>`;
                return `<div class="fr-part fr-ses-mision"><span>${escapeHTML(modeName(m.mision))}</span>`
                    + ` <span class="fr-value">${m.platH} ${t.perHour}</span>`
                    + ` <span class="fr-dim">${m.n} ${escapeHTML(t.sessionsRuns)}</span>`
                    + ` ${recHtml}</div>`;
            }).join("")
            + `</div>`
        : "";
    const suerte = Object.entries(resumenSuerte(sesiones));
    const suerteHtml = suerte.length
        ? `<div class="fr-parts"><div class="fr-part" title="${escapeHTML(t.sessionsLuckHint)}">`
            + `<span class="fr-dim">${escapeHTML(t.sessionsLuck)}</span> `
            + suerte.map(([ref, d]) => {
                const refNombre = t.sessionsRefNames?.[ref] || ref;
                const pct = `${refNombre} ${Math.round(d.media * 100)} %`
                    + (d.p25 !== null && d.p75 !== null ? ` (${Math.round(d.p25 * 100)}-${Math.round(d.p75 * 100)} %)` : "");
                return `<span class="fr-value">${escapeHTML(pct)}</span>`;
            }).join(" · ")
            + `</div></div>`
        : "";
    const filas = recientes.map((s) => {
        const hora = Number.isFinite(s.inicio) ? fmtFecha(s.inicio, { hour: "2-digit", minute: "2-digit" }) : "";
        const partes = [];
        if (s.reliquia) partes.push(farmLinkHtml(s.reliquia, "relic"));
        if (s.mision) partes.push(escapeHTML(modeName(s.mision)));
        const nombreHtml = partes.join(" · ") || escapeHTML(hora);
        return `<div class="fr-part"><span class="fr-dim">${escapeHTML(hora)}</span> ${nombreHtml}`
            + ` <span class="fr-value">${Math.round(s.plat || 0)}<span class="plat-icon-inline"></span> · ${s.minutos} ${t.mins}</span></div>`;
    }).join("");
    const resumenHtml = misionesHtml || suerteHtml ? `<div>${misionesHtml}${suerteHtml}</div>` : "";
    return `<div class="fr-set"><div class="fr-set-head"><span class="fr-set-name">${escapeHTML(t.sessionsTitle)}</span>`
        + (media !== null ? ` <span class="fr-value">${escapeHTML(t.sessionsAvg)} ${media} ${t.perHour}</span>` : "")
        + `</div><div class="fr-ses-cols">${resumenHtml}<div class="fr-parts">${filas || `<span class="fr-dim">${escapeHTML(t.sessionsEmpty)}</span>`}</div></div></div>`;
}

export async function renderFarmRoutes() {
    initSesionesFarmeo().catch(console.error);
    const anfitriones = [...document.querySelectorAll(".farm-routes")];
    if (anfitriones.length === 0) return;
    await Promise.all(anfitriones.map((raiz) => renderRoutesInto(raiz)));
}

function huellaPanel({ fissures, sinFisuras, prefs }) {
    return huellaDatos(
        fissures,
        sinFisuras,
        JSON.stringify([
            prefs, getSetRecsPrefs(), getRelicPicksPrefs(), getGoals(), getObservedMissionTypes(), leeSesiones(),
        ]),
        Math.floor(Date.now() / 60000),
    );
}

function calculaRutas({ fissures, relicCounts, refinement, squadSize }) {
    _allRoutes = buildFarmRoutes({
        setsDatabase: state.setsDatabase,
        primeInventory: state.primeInventory,
        itemsDatabase: state.itemsDatabase,
        relicSources: state.relicSourcesDatabase,
        relicCounts, fissures, getRequiredCount,
        // synchronous read of the cache: getPriceValue() returns a Promise and gave null
        getPrice: (name) => {
            const raw = globalThis.MEMORY_CACHE?.get(getSlug(name));
            return raw ? (Number.parseInt(raw, 10) || 0) : 0;
        },
        expectedRuns: (part) => calculatePartExpectedRuns(part, refinement, squadSize),
        relicRuns: (drop) => runsForDrop(drop, refinement, squadSize),
        refinementRuns: (drop, ref) => runsForDrop(drop, ref, squadSize),
        sortBy: getSetRecsPrefs().sortBy,
        preferTier: getSetRecsPrefs().era,
        minutosDeReliquia,
        refinementValueOf: (relicName) => refinementValue(state.relicsDatabase?.[relicName], {
            squadSize,
            valueOf: (d) => {
                const raw = globalThis.MEMORY_CACHE?.get(getSlug(d?.name));
                return raw ? (Number.parseInt(raw, 10) || 0) : 0;
            },
        }),
    }, Number.MAX_SAFE_INTEGER);
    _hasPartialSets = _allRoutes.some((route) =>
        (state.setsDatabase[route.setName] || []).some(
            (p) => (state.primeInventory?.[p] || 0) > route.built * (getRequiredCount(route.setName, p) || 1),
        ));
    _allRoutes = _allRoutes
        .map((route) => ({ ...route, missing: route.missing.filter((m) => partState(m.relics[0]) !== "need") }))
        .filter((route) => route.missing.length > 0);
}

function calculaPicks({ fissures, relicCounts, squadSize }) {
    _allPicks = eligeReliquias({
        relicCounts,
        relicsDatabase: state.relicsDatabase,
        fissures,
        getPrice: (name) => {
            const raw = globalThis.MEMORY_CACHE?.get(getSlug(name));
            return raw ? (Number.parseInt(raw, 10) || 0) : 0;
        },
        setsDatabase: state.setsDatabase,
        primeInventory: state.primeInventory,
        getSetName,
        getRequiredCount,
        squadSize,
        tablas: DROP_CHANCES,
    }, { objetivo: "sets", refino: DROP_CHANCES[state.refinement] ? state.refinement : "Rad" });
}

async function renderRoutesInto(raiz) {
    const container = raiz;
    if (!container) return;
    const t = texts();
    const ft = TEXTS[state.currentLang]?.fissureSetRecs || {};

    if (!state.setsDatabase || !state.itemsDatabase) {
        container.style.display = "none";
        return;
    }

    let fissures = [];
    try {
        fissures = await fetchAllFissures();
    } catch (e) {
        console.warn("[rutas] sin fisuras activas:", e);
    }
    const sinFisuras = fissuresUnavailable();
    if (sinFisuras) programarReintento();

    const relicCounts = getRelicCounts();
    const { refinement, squadSize } = getPlayerOdds();
    syncBestForRefinement(refinement);
    const prefs = getFarmRoutesPrefs();
    const esPicks = prefs.view === "picks";
    const huella = huellaPanel({ fissures, sinFisuras, prefs });
    container.style.display = "block";
    if (container.querySelector('[data-fr="body"]') && mismaHuella(_pintado.get(container), huella)) return;

    const datos = { fissures, relicCounts, refinement, squadSize };
    if (esPicks) calculaPicks(datos);
    else calculaRutas(datos);

    const body = raiz.querySelector('[data-fr="body"]');
    const scroll = body ? body.scrollTop : 0;

    container.classList.toggle("collapsed", prefs.collapsed);
    container.innerHTML = headHtml(esPicks ? _allPicks.length : _allRoutes.length, t)
        + viewSwitchHtml(prefs.view, t)
        + `<div class="fr-body" data-fr="body">`
        + juegoHtml(t)
        + `<p class="fr-sub">${escapeHTML(esPicks ? t.picksSubtitle : t.subtitle)}</p>`
        + (sinFisuras ? `<p class="fr-nofis">${escapeHTML(t.fissuresDown)}</p>` : "")
        + (esPicks ? "" : guideHtml(prefs, t))
        + (esPicks ? "" : filtersHtml(getSetRecsPrefs(), t, ft))
        + (esPicks ? "" : sesionesHtml(t))
        + `<div data-fr="cards"></div>`
        + `</div>`;

    const newBody = raiz.querySelector('[data-fr="body"]');
    if (newBody && scroll) newBody.scrollTop = scroll;

    bindPanelListeners(container, t);
    startRoutesRefresh();

    _pintado.set(container, huella);
    try {
        if (esPicks) renderRelicPicks(container, _allPicks, t, fissures);
        else await applyFiltersAndRender(container, t);
    } catch (e) {
        _pintado.delete(container);
        throw e;
    }
}

function bindPanelListeners(raiz, t) {
    const container = raiz;
    raiz.querySelectorAll(".fr-view-btn").forEach((b) => {
        b.addEventListener("click", (e) => {
            e.stopPropagation();
            saveFarmRoutesPrefs({ view: b.dataset.frView });
            renderFarmRoutes().catch((err) => console.warn("[rutas] vista:", err));
        });
    });

    raiz.querySelectorAll("[data-fr-squad]").forEach((b) => b.addEventListener("click", () => globalThis.setSquadSize?.(b.dataset.frSquad)));
    raiz.querySelectorAll("[data-fr-ref]").forEach((b) => b.addEventListener("click", () => globalThis.setRefinement?.(b.dataset.frRef)));

    raiz.querySelector('[data-fr="toggle"]')?.addEventListener("click", () => {
        const collapsed = container.classList.toggle("collapsed");
        saveFarmRoutesPrefs({ collapsed });
    });
    raiz.querySelector('[data-fr="guide"]')?.addEventListener("toggle", (e) => {
        saveFarmRoutesPrefs({ guideOpen: e.target.open });
    });
    raiz.querySelector('[data-fr="more-filters"]')?.addEventListener("toggle", (e) => {
        saveFarmRoutesPrefs({ moreFiltersOpen: e.target.open });
    });

    const query = raiz.querySelector('[data-fr="filter-query"]');
    const missing = raiz.querySelector('[data-fr="filter-missing"]');
    const era = raiz.querySelector('[data-fr="filter-era"]');
    const bestFor = raiz.querySelector('[data-fr="filter-bestfor"]');
    const buy = raiz.querySelector('[data-fr="filter-buy"]');
    const sort = raiz.querySelector('[data-fr="sort"]');
    const minPh = raiz.querySelector('[data-fr="min-perhour"]');
    const minGain = raiz.querySelector('[data-fr="min-gain"]');

    const numero = (el) => Math.max(0, Number.parseInt(el?.value, 10) || 0);
    const guardar = () => saveSetRecsPrefs({
        maxMissing: Number.parseInt(missing?.value, 10) || 0,
        era: era?.value || "",
        bestFor: bestFor?.checked ? getPlayerOdds().refinement : "",
        buyOnly: !!buy?.checked,
        query: query?.value || "",
        sortBy: sort?.value || "near",
        minPerHour: numero(minPh),
        minGain: numero(minGain),
    });
    const aplicar = () => {
        guardar();
        applyFiltersAndRender(raiz, t).catch((e) => console.warn("[rutas] filtro:", e));
    };
    const reconstruir = () => {
        guardar();
        renderFarmRoutes().catch((e) => console.warn("[rutas] filtro:", e));
    };
    missing?.addEventListener("change", aplicar);
    bestFor?.addEventListener("change", aplicar);
    buy?.addEventListener("change", aplicar);
    minPh?.addEventListener("change", aplicar);
    minGain?.addEventListener("change", aplicar);
    era?.addEventListener("change", reconstruir);
    sort?.addEventListener("change", reconstruir);

    let debounce;
    // input, not keyup: on mobile keyup only fires on Enter
    query?.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(aplicar, 120);
    });
}

let routesInterval = null;
let retryTimer = null;

function programarReintento() {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
        retryTimer = null;
        renderFarmRoutes().catch((e) => console.warn("[rutas] reintento:", e));
    }, 12 * 1000);
}

function hasActiveRoutesHost() {
    return [...document.querySelectorAll(".farm-routes")].some((el) => {
        if (el.offsetParent !== null) return true;
        const pane = el.closest?.("#mode-relic");
        return Boolean(pane && !pane.classList.contains("hidden"));
    });
}

let refreshTimer = null;
export function scheduleFarmRoutesRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (!hasActiveRoutesHost()) return;
        renderFarmRoutes().catch((e) => console.warn("[rutas] inventario:", e));
    }, 350);
}

function startRoutesRefresh() {
    if (routesInterval) return;
    routesInterval = setInterval(() => {
        const visible = [...document.querySelectorAll(".farm-routes")]
            .some((el) => el.style.display !== "none" && el.offsetParent !== null);
        if (!visible) return;
        renderFarmRoutes().catch((e) => console.warn("[rutas] refresco:", e));
    }, 150 * 1000);
}

exposeGlobals({ renderFarmRoutes, scheduleFarmRoutesRefresh }, "ui.components/farms/ui_farm_routes.js");
