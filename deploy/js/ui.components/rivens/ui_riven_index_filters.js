import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML, showToast } from "../ui_components.js";
import { getIndexFilterPrefs, saveIndexFilterPrefs } from "../../services/rivens/riven_index.service.js";
import {
    INDEX_FILTER_DEFAULTS, WEAPON_TYPE_LABELS_ES, observedTypes, whyIndexEmpty,
} from "../../utils/rivens/riven_index_filter.js";

const T = {
    es: {
        anyType: "Cualquier arma",
        maxPrice: "Precio máx.", withData: "Solo con mercado", reset: "Quitar filtros",
        showing: "{n} de {total}",
        emptyType: "Ninguna arma de ese tipo pasa el resto de filtros",
        emptyMaxPrice: "Ninguna por debajo de ese precio",
        emptyWithData: "Ninguna de las que quedan tiene datos de mercado",
        emptyHint: "Sin ese filtro saldrían {n}.",
        emptyPlain: "Nada encaja con estos filtros",
        emptyPlainHint: 'Quítalos con "Quitar filtros" y prueba de uno en uno.',
        priceHelp: "Filtra por lo que se paga de verdad (ventas cerradas), no por lo que piden en WFM.",
        dataHelp: "El índice lista todas las armas para poder buscarlas; las que aún no tienen mercado salen como N/A o sin datos.",
    },
    en: {
        anyType: "Any weapon",
        maxPrice: "Max price", withData: "With market only", reset: "Clear filters",
        showing: "{n} of {total}",
        emptyType: "No weapon of that type matches the other filters",
        emptyMaxPrice: "None below that price",
        emptyWithData: "None of the remaining weapons have market data",
        emptyHint: "Without that filter there would be {n}.",
        emptyPlain: "Nothing matches these filters",
        emptyPlainHint: 'Use "Clear filters" and add them back one at a time.',
        priceHelp: "Filters by what players actually pay (closed sales), not asking prices on WFM.",
        dataHelp: "The index lists every weapon so you can search for it. Ones without market data yet show as N/A or no data.",
    },
};

const texts = () => T[state.currentLang === "es" ? "es" : "en"];

let tiposVistos = [];

function optionsHtml(pairs, selected) {
    return pairs.map(([v, label]) =>
        `<option value="${escapeHTML(String(v))}"${String(v) === String(selected) ? " selected" : ""}>${escapeHTML(label)}</option>`,
    ).join("");
}

export function renderIndexFilters(host, names, weaponMap, onChange) {
    if (!host) return INDEX_FILTER_DEFAULTS;
    const t = texts();
    tiposVistos = observedTypes(names, weaponMap);
    const prefs = getIndexFilterPrefs(tiposVistos);
    const activos = Object.keys(INDEX_FILTER_DEFAULTS)
        .filter((k) => prefs[k] !== INDEX_FILTER_DEFAULTS[k]).length;

    // built once per language and type: rebuilding innerHTML lost price input focus mid typing
    const firma = `${state.currentLang}|${tiposVistos.join(",")}`;
    if (host.dataset.rifBuilt === firma) {
        host.querySelector('[data-rif="reset"]')?.classList.toggle("hidden", !activos);
        return prefs;
    }
    host.dataset.rifBuilt = firma;

    host.innerHTML = `
      <select data-rif="type" class="wf-input riven-index-filter" aria-label="${escapeHTML(t.anyType)}">
        ${optionsHtml([["", t.anyType], ...tiposVistos.map((x) => [x, state.currentLang === "es" ? (WEAPON_TYPE_LABELS_ES[x] || x) : x])], prefs.type)}
      </select>
      <input type="number" data-rif="maxPrice" class="wf-input riven-index-filter riven-index-price"
             min="0" step="10" inputmode="numeric" value="${prefs.maxPrice || ""}"
             placeholder="${escapeHTML(t.maxPrice)}" aria-label="${escapeHTML(t.maxPrice)}"
             data-tooltip="${escapeHTML(t.priceHelp)}" />
      <label class="riven-index-check" data-tooltip="${escapeHTML(t.dataHelp)}">
        <input type="checkbox" data-rif="withData"${prefs.withData ? " checked" : ""} />
        <span>${escapeHTML(t.withData)}</span>
      </label>
      <button type="button" data-rif="reset" class="riven-index-reset${activos ? "" : " hidden"}">${escapeHTML(t.reset)}</button>`;

    const guardar = () => {
        const leer = (sel) => host.querySelector(`[data-rif="${sel}"]`);
        saveIndexFilterPrefs({
            type: leer("type")?.value || "",
            maxPrice: Number.parseInt(leer("maxPrice")?.value, 10) || 0,
            withData: !!leer("withData")?.checked,
        });
        onChange?.(getIndexFilterPrefs(tiposVistos));
    };

    host._rifGuardar = guardar;
    if (!host.dataset.rifChangeBound) {
        host.dataset.rifChangeBound = "1";
        host.addEventListener("change", (e) => {
            if (e.target.closest("[data-rif]")) host._rifGuardar?.();
        });
    }
    let debounce;
    host.querySelector('[data-rif="maxPrice"]')?.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(guardar, 250);
    });
    const sincronizar = (p) => {
        const leer = (sel) => host.querySelector(`[data-rif="${sel}"]`);
        const selType = leer("type");
        if (selType) selType.value = p.type || "";
        const inpPrice = leer("maxPrice");
        if (inpPrice) inpPrice.value = p.maxPrice || "";
        const chkData = leer("withData");
        if (chkData) chkData.checked = !!p.withData;
    };

    host.querySelector('[data-rif="reset"]')?.addEventListener("click", () => {
        clearTimeout(debounce);
        const prev = structuredClone(getIndexFilterPrefs(tiposVistos));
        saveIndexFilterPrefs({ ...INDEX_FILTER_DEFAULTS });
        sincronizar(INDEX_FILTER_DEFAULTS);
        onChange?.({ ...INDEX_FILTER_DEFAULTS });
        const u = TEXTS[state.currentLang].undo;
        showToast(u.rivenFiltersReset, {
            tag: "undo-riven-filters",
            action: {
                label: u.label,
                onClick: () => {
                    clearTimeout(debounce);
                    saveIndexFilterPrefs(prev);
                    sincronizar(prev);
                    onChange?.(getIndexFilterPrefs(tiposVistos));
                },
            },
        });
    });

    return prefs;
}

export function indexCountHtml(shown, total) {
    if (shown === total) return "";
    return `<span class="riven-index-count">${escapeHTML(
        texts().showing.replace("{n}", String(shown)).replace("{total}", String(total)))}</span>`;
}

export function indexEmptyHtml(entries, prefs, weaponMap) {
    const t = texts();
    const motivo = whyIndexEmpty(entries, prefs, weaponMap);
    const titulo = motivo ? t[`empty${motivo.key[0].toUpperCase()}${motivo.key.slice(1)}`] : t.emptyPlain;
    const pista = motivo
        ? t.emptyHint.replace("{n}", String(motivo.count))
        : t.emptyPlainHint;
    return `<div class="vs-empty riven-index-empty">${escapeHTML(titulo || t.emptyPlain)}`
        + `<span class="riven-index-empty-hint">${escapeHTML(pista)}</span></div>`;
}
