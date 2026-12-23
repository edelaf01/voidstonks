import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { AVAILABLE_MISSION_TYPES } from "../../assets/fissure_catalogs.js";
import { filterRelicPicks } from "../../utils/inventory/relic_picks.js";
import { getRelicCounts } from "../../utils/inventory/relic_counts.js";
import { getPlayerOdds } from "../../utils/inventory/relic_drop_odds.utils.js";
import { normalizeTier } from "../../utils/inventory/relic_route.js";
import { getPartShortName } from "../inventory/ui_set_tracker.js";
import { getRelicPicksPrefs, saveRelicPicksPrefs } from "../../services/inventory/farm_routes.service.js";
import { RAILJACK_MISSION_TYPES, getObservedMissionTypes } from "../../services/farms/fissures.service.js";
import { GOALS_CHANGED_EVENT } from "../../services/farms/goals.service.js";
import { planDesdePrefs } from "../../services/farms/plan_reliquias.service.js";
import { escapeHTML } from "../ui_components.js";

const ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem"];

function modeName(raw) {
    return TEXTS[state.currentLang]?.modes?.[String(raw || "").toLowerCase()] || raw || "";
}

function refLabel(refino, t) {
    return { Intact: t.refIntact, Exceptional: t.refExceptional, Flawless: t.refFlawless, Rad: t.refRadiant }[refino] || refino;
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
    const diffMins = Math.max(0, Math.round((expMs - nowMs) / 60000));
    return diffMins >= 60 ? `${Math.floor(diffMins / 60)}h ${diffMins % 60}m` : `${diffMins}m`;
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

function whyEntryHtml(r, modo, multi, t) {
    const pq = r.porQue;
    const esDucados = (pq.modo || modo) === "ducados";
    const icon = esDucados
        ? `<span class="ducat-icon-inline"></span>`
        : `<span class="plat-icon-inline"></span>`;
    const head = multi
        ? `<div class="fr-why-head fr-dim">${escapeHTML(r.id)} · ${escapeHTML(refLabel(r.refino, t))}</div>`
        : "";
    const rows = (pq.piezas || []).map((pz) => {
        const motivo = t.routeWhyReason?.[pz.motivo];
        const motivoHtml = motivo ? ` <span class="fr-dim">${escapeHTML(motivo)}</span>` : "";
        return `<tr>`
            + `<td>${escapeHTML(pz.nombre)}${motivoHtml}</td>`
            + `<td>${escapeHTML(`${(pz.prob * 100).toFixed(1)}%`)}</td>`
            + `<td>${escapeHTML(String(pz.valor))}${icon}</td>`
            + `<td>${escapeHTML(String(pz.aporte))}${icon}</td>`
            + `</tr>`;
    }).join("");
    const table = rows
        ? `<table class="fr-why-table"><thead><tr>`
            + `<th>${escapeHTML(t.routeWhyPart || "")}</th>`
            + `<th>%</th>`
            + `<th>${escapeHTML(t.routeWhyValue || "")}</th>`
            + `<th>${escapeHTML(t.routeWhyContrib || "")}</th>`
            + `</tr></thead><tbody>${rows}</tbody></table>`
        : "";
    const intact = pq.refinos?.find((x) => x.q === "Intact");
    const rad = pq.refinos?.find((x) => x.q === "Rad");
    let refHtml = "";
    if (intact && rad && (rad.ev !== intact.ev || rad.costeTrazas !== intact.costeTrazas)) {
        const gain = red1(rad.ev - intact.ev);
        const cost = red1(rad.costeTrazas - intact.costeTrazas);
        const unit = (esDucados ? t.routeWhyUnitDucats : t.routeWhyUnitPlat) || "";
        let text = (t.routeWhyRefine || "")
            .replace("{rad}", refLabel("Rad", t))
            .replace("{gain}", `${gain}${unit}`)
            .replace("{cost}", `${cost}${unit}`)
            .replace("{chosen}", refLabel(pq.elegido, t));
        if (gain < 0) text = text.replace("+-", "-");
        if (rad.sinTrazas && t.routeWhyNoTraces) text += ` ${t.routeWhyNoTraces}`;
        refHtml = `<div class="fr-why-ref fr-dim">${escapeHTML(text)}</div>`;
    }
    return `${head}${table}${refHtml}`;
}

function whyHtml(paso, modo, t) {
    const conPorQue = (paso.reliquias || []).filter((r) => r.porQue);
    if (conPorQue.length === 0) return "";
    const multi = paso.reliquias.length > 1;
    const body = conPorQue.map((r) => whyEntryHtml(r, modo, multi, t)).join("");
    if (!body) return "";
    return `<details class="fr-why">`
        + `<summary>${escapeHTML(t.routeWhy || "")}</summary>`
        + body
        + `</details>`;
}

function stepHtml(paso, modo, nowMs, t) {
    const f = paso.fisura;
    const tier = normalizeTier(f.tier || "");
    const exp = formatExpiry(f.expiry, nowMs);
    const caduca = paso.avisos?.includes("caduca");
    const icon = modo === "ducados"
        ? `<span class="ducat-icon-inline"></span>`
        : `<span class="plat-icon-inline"></span>`;
    const relicsHtml = paso.reliquias.map((r) => {
        const eraClass = escapeHTML(String(r.id).split(" ")[0].toLowerCase());
        return `<span class="fr-pick-part">`
            + `<button type="button" class="fr-go ready" data-action="select-relic-from-inv"`
            + ` data-relic="${escapeHTML(`${r.id} Relic`)}" data-tooltip-relic="${escapeHTML(r.id)}">`
            + `<span class="relic-era-icon ${eraClass}"></span>${escapeHTML(r.id)}</button> `
            + `<span class="fr-bestref${r.refino === "Intact" ? " is-cheap" : ""}">${escapeHTML(refLabel(r.refino, t))}</span> `
            + `<span class="fr-dim">×${r.n}</span></span>`;
    }).join("");
    const setsHtml = paso.setsCompletados?.length > 0
        ? `<div class="fr-pick-where">${paso.setsCompletados.map((s) =>
            `<span class="fr-closes">${escapeHTML((t.routeCompletes || "").replace("{set}", s))}</span>`).join(" ")}</div>`
        : "";
    const why = whyHtml(paso, modo, t);

    return `<div class="fr-pick ready">
      <div class="fr-pick-head">
        <span class="fr-bestref">${escapeHTML(tier)}</span>
        <span class="fr-set-name">${escapeHTML(modeName(f.type))}</span>
        <span class="fr-where">${escapeHTML(f.node)}</span>
        ${f.isSP ? `<span class="sp-icon">SP</span>` : ""}
        ${f.isStorm ? `<span class="rj-tag">RJ</span>` : ""}
        ${exp ? `<span class="fr-dim"${caduca ? ` data-tooltip="${escapeHTML(t.routeExpiresSoon)}"` : ""}>${escapeHTML(exp)}</span>` : ""}
        <span class="fr-dim">${escapeHTML(t.approx)}${paso.min} ${escapeHTML(t.mins)}</span>
        <span class="fr-value">${paso.valor}${icon} <span class="fr-dim">(${paso.rango[0]}–${paso.rango[1]})</span></span>
      </div>
      <div class="fr-pick-parts">${relicsHtml}</div>
      ${setsHtml}
      ${why}
    </div>`;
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

    const icon = prefs.modo === "ducados"
        ? `<span class="ducat-icon-inline"></span>`
        : `<span class="plat-icon-inline"></span>`;
    const rateUnit = prefs.modo === "ducados" ? t.routeDucatsPerHour : t.perHour;
    const { min, valor, rango } = plan.totales;
    const perHour = min > 0 ? Math.round((valor / min) * 60) : 0;

    box.innerHTML = `<div class="fr-set-head" data-rp="totals">`
        + `<span class="fr-set-name">${escapeHTML(t.routeTotals)}</span>`
        + `<span class="fr-dim">${escapeHTML(t.approx)}${min} ${escapeHTML(t.mins)}</span>`
        + `<span class="fr-value">${valor}${icon} <span class="fr-dim">(${rango[0]}–${rango[1]})</span> · ${perHour} ${escapeHTML(rateUnit)}</span>`
        + `</div>`
        + plan.pasos.map((paso) => stepHtml(paso, prefs.modo, ahora, t)).join("");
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
      ${p.fissure ? `<div class="fr-pick-where"><span class="fr-where">${escapeHTML(TEXTS[state.currentLang]?.modes?.[String(p.fissure.type || "").toLowerCase()] || p.fissure.type)} · ${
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
