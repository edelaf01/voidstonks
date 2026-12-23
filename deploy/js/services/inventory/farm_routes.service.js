// view prefs of the advised routes panel kept in localStorage across 150 s repaints

const KEY = "vs_farm_routes_view_v1";

const DEFAULTS = { collapsed: false, guideOpen: false, moreFiltersOpen: false, view: "routes" };
const VIEWS = new Set(["routes", "picks"]);

export function getFarmRoutesPrefs() {
    try {
        const data = JSON.parse(localStorage.getItem(KEY)) || {};
        return {
            collapsed: typeof data.collapsed === "boolean" ? data.collapsed : DEFAULTS.collapsed,
            guideOpen: typeof data.guideOpen === "boolean" ? data.guideOpen : DEFAULTS.guideOpen,
            moreFiltersOpen: typeof data.moreFiltersOpen === "boolean" ? data.moreFiltersOpen : DEFAULTS.moreFiltersOpen,
            view: VIEWS.has(data.view) ? data.view : DEFAULTS.view,
        };
    } catch {
        return { ...DEFAULTS };
    }
}

export function saveFarmRoutesPrefs(prefs) {
    try {
        localStorage.setItem(KEY, JSON.stringify({ ...getFarmRoutesPrefs(), ...prefs }));
    } catch (e) {
        console.error("Error guardando preferencias de rutas:", e);
    }
}

const PICKS_KEY = "vs_relic_picks_v2";
const PICKS_DEFAULTS = {
    query: "",
    era: "",
    eraRuta: "",
    readyOnly: false,
    sortBy: "best",
    tipos: [],
    sp: true,
    storm: false,
    escuadra: null,
    modo: "plat",
    limiteMin: null,
    pesoMetas: 1,
};
const PICKS_ERAS = new Set(["", "Lith", "Meso", "Neo", "Axi", "Requiem"]);
const PICKS_SORTS = new Set(["best", "useful", "odds", "value", "minutes"]);
const PICKS_MODOS = new Set(["plat", "ducados"]);

function normalizeRelicPicksPrefs(data = {}) {
    const era = PICKS_ERAS.has(data.era) ? data.era : "";
    return {
        query: typeof data.query === "string" ? data.query : "",
        era,
        eraRuta: PICKS_ERAS.has(data.eraRuta) ? data.eraRuta : era,
        readyOnly: typeof data.readyOnly === "boolean" ? data.readyOnly : false,
        sortBy: PICKS_SORTS.has(data.sortBy) ? data.sortBy : PICKS_DEFAULTS.sortBy,
        tipos: Array.isArray(data.tipos)
            ? [...new Set(data.tipos.filter((x) => typeof x === "string" && x.trim().length > 0))]
            : [],
        sp: typeof data.sp === "boolean" ? data.sp : PICKS_DEFAULTS.sp,
        storm: typeof data.storm === "boolean" ? data.storm : PICKS_DEFAULTS.storm,
        escuadra: Number.isInteger(data.escuadra) && data.escuadra >= 1 && data.escuadra <= 4 ? data.escuadra : null,
        modo: PICKS_MODOS.has(data.modo) ? data.modo : PICKS_DEFAULTS.modo,
        limiteMin: Number.isInteger(data.limiteMin) && data.limiteMin > 0 ? data.limiteMin : null,
        pesoMetas: typeof data.pesoMetas === "number" && Number.isFinite(data.pesoMetas) && data.pesoMetas >= 0 && data.pesoMetas <= 3
            ? data.pesoMetas
            : PICKS_DEFAULTS.pesoMetas,
    };
}

export function getRelicPicksPrefs() {
    try {
        const data = JSON.parse(localStorage.getItem(PICKS_KEY)) || {};
        return normalizeRelicPicksPrefs(data);
    } catch {
        return { ...PICKS_DEFAULTS, tipos: [] };
    }
}

export function saveRelicPicksPrefs(prefs) {
    try {
        localStorage.setItem(PICKS_KEY, JSON.stringify(normalizeRelicPicksPrefs({ ...getRelicPicksPrefs(), ...prefs })));
    } catch (e) {
        console.error("Error guardando filtros de reliquias:", e);
    }
}

const BRIDGE_KEY = "vs_sets_bridge_v1";
const BRIDGE_DEFAULTS = { sort: "near", expanded: false, query: "", maxMissing: 0, era: "" };
const BRIDGE_ERAS = new Set(["", "Lith", "Meso", "Neo", "Axi", "Requiem"]);
const BRIDGE_SORTS = new Set(["near", "gain"]);

export function getSetsBridgePrefs() {
    try {
        const data = JSON.parse(localStorage.getItem(BRIDGE_KEY)) || {};
        return {
            sort: BRIDGE_SORTS.has(data.sort) ? data.sort : BRIDGE_DEFAULTS.sort,
            expanded: typeof data.expanded === "boolean" ? data.expanded : BRIDGE_DEFAULTS.expanded,
            query: typeof data.query === "string" ? data.query : "",
            maxMissing: Number.isInteger(data.maxMissing) && data.maxMissing > 0 ? data.maxMissing : 0,
            era: BRIDGE_ERAS.has(data.era) ? data.era : "",
        };
    } catch {
        return { ...BRIDGE_DEFAULTS };
    }
}

export function saveSetsBridgePrefs(prefs) {
    try {
        localStorage.setItem(BRIDGE_KEY, JSON.stringify({ ...getSetsBridgePrefs(), ...prefs }));
    } catch (e) {
        console.error("Error guardando preferencias de la tira de sets:", e);
    }
}
