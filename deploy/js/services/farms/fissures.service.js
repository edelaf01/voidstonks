import { getActiveFissures, getArbitration, getActiveInvasions } from "../../repositories/api.repository.js";
import { serverNow, syncServerClock } from "../server_clock.service.js";
import { fmtRestante } from "../../utils/formato.js";

// date header from edge cache is stale: clock syncs with one uncacheable call per session
let _clockSynced = false;

const FISSURE_TTL = 120 * 1000;
const MARGEN_RELOJ_MS = 5 * 60 * 1000;
let _fissureCache = { data: null, ts: 0 };
let _inflight = null;
let _fissuresUnavailable = false;

const PREFS_KEY = "vs_fissure_prefs";

export const DEFAULT_MISSION_TYPES = ["Capture", "Extermination", "Rescue", "Void Cascade"];

export const RAILJACK_MISSION_TYPES = [
    "Skirmish",
    "Volatile",
    "Extermination",
    "Survival",
    "Defense",
    "Spy",
    "Orphix",
];

const ES_CONVOY = /^convoy[ _]defense$/i;

const DEFAULT_PREFS = {
    missionTypes: DEFAULT_MISSION_TYPES,
    includeOmnia: true,
    includeRailjack: false,
    railjackTypes: RAILJACK_MISSION_TYPES,
};

export function getFissurePrefs() {
    try {
        const raw = localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS, missionTypes: [...DEFAULT_MISSION_TYPES] };

        const parsed = JSON.parse(raw);
        return {
            missionTypes: Array.isArray(parsed.missionTypes)
                ? parsed.missionTypes.filter((x) => typeof x === "string")
                : [...DEFAULT_MISSION_TYPES],
            includeOmnia: typeof parsed.includeOmnia === "boolean" ? parsed.includeOmnia : true,
            includeRailjack: typeof parsed.includeRailjack === "boolean" ? parsed.includeRailjack : false,
            railjackTypes: Array.isArray(parsed.railjackTypes)
                ? parsed.railjackTypes.filter((x) => typeof x === "string")
                : [...RAILJACK_MISSION_TYPES],
        };
    } catch (e) {
        console.error("Error leyendo preferencias de fisuras:", e);
        return { ...DEFAULT_PREFS, missionTypes: [...DEFAULT_MISSION_TYPES], railjackTypes: [...RAILJACK_MISSION_TYPES] };
    }
}

export function saveFissurePrefs(prefs) {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (e) {
        console.error("Error guardando preferencias de fisuras:", e);
    }
}

function passesPrefs(f, prefs) {
    if (f.isStorm) return !!prefs.includeRailjack && prefs.railjackTypes.includes(f.type);

    const typeMatch = prefs.missionTypes.includes(f.type);
    const omniaMatch = prefs.includeOmnia && f.tier === "Omnia";
    return typeMatch || omniaMatch;
}

export async function fetchAllFissures(force = false) {
    if (!force && _fissureCache.data && (Date.now() - _fissureCache.ts < FISSURE_TTL)) {
        return _fissureCache.data;
    }
    if (force || !_inflight) {
        _inflight = loadFissures(force).finally(() => { _inflight = null; });
    }
    return _inflight;
}

export function fissuresUnavailable() {
    return _fissuresUnavailable;
}

async function loadFissures(force) {
    let allFissures;
    try {
        const clockSync = syncServerClock();
        const res = await getActiveFissures(force);
        if (!res.ok) throw new Error("Error al conectar con el Worldstate");

        let fissures = await res.json();

        if (typeof fissures === "string") {
            try { fissures = JSON.parse(fissures); } catch (e) {
                console.error("Error al parsear las fisuras", e);
            }
        }
        if (fissures && !Array.isArray(fissures) && Array.isArray(fissures.data)) {
            fissures = fissures.data;
        }

        if (!Array.isArray(fissures)) {
            console.error("[Worldstate Error] Expected array, got:", typeof fissures, fissures);
            throw new TypeError("El Worldstate no ha devuelto un array válido de fisuras.");
        }

        await clockSync;

        // server only returns active fissures: an expiry in the past means the local clock runs ahead
        if (!_clockSynced && fissures.length > 0 && !globalThis._serverTimeOffset) {
            const expiryTimes = fissures.map(f => new Date(f.expiry).getTime());
            const activationTimes = fissures.map(f => new Date(f.activation).getTime());
            const earliestExpiry = Math.min(...expiryTimes);
            const latestActivation = Math.max(...activationTimes);

            if (Date.now() - earliestExpiry > MARGEN_RELOJ_MS) {
                globalThis._serverTimeOffset = Date.now() - (latestActivation + earliestExpiry) / 2;
                console.warn(`[FISSURES] Desfase de reloj detectado: ${Math.round(globalThis._serverTimeOffset / 60000)}min. Corrigiendo.`);
            }
        }

        const now = new Date(Date.now() - (globalThis._serverTimeOffset || 0));

        allFissures = fissures.reduce((acc, f) => {
            const expiryDate = new Date(f.expiry);
            if (expiryDate <= now) return acc;

            acc.push({
                node: f.node,
                type: ES_CONVOY.test(f.missionType) ? "Convoy" : f.missionType,
                tier: f.tier,
                eta: fmtRestante(expiryDate - now, { dias: false, segundos: false }),
                expiry: f.expiry,
                isSP: f.isHard === true,
                isOmnia: f.tier === "Omnia",
                isStorm: f.isStorm === true,
            });
            return acc;
        }, []);

        _fissureCache = { data: allFissures, ts: Date.now() };
        _fissuresUnavailable = false;
    } catch (e) {
        console.error("Error en Worldstate:", e);
        allFissures = _fissureCache.data || [];
        _fissuresUnavailable = !allFissures.some((f) => new Date(f.expiry).getTime() > serverNow());
    }

    return allFissures;
}

export async function fetchBestFissures(force = false) {
    const allFissures = await fetchAllFissures(force);
    const prefs = getFissurePrefs();
    return allFissures.filter((f) => passesPrefs(f, prefs));
}

export async function countHiddenFissures(nowMs = serverNow()) {
    const vivas = (f) => !f.expiry || (new Date(f.expiry) - nowMs) > 0;
    const todas = (await fetchAllFissures()).filter(vivas);
    const prefs = getFissurePrefs();
    return todas.filter((f) => !passesPrefs(f, prefs)).length;
}

export function getObservedMissionTypes() {
    const data = _fissureCache.data || [];
    const normal = new Set();
    const railjack = new Set();
    for (const f of data) {
        if (!f.type) continue;
        (f.isStorm ? railjack : normal).add(f.type);
    }
    return { normal: [...normal], railjack: [...railjack] };
}

const ARBY_NODE_TIERS = {
    "Terrorem": "Special", "Ani": "Special", "Mot": "Special", "Kappa": "Special",
    "Ur": "Special", "Laomedeia": "Special", "Apollo": "Special", "Ganymede": "Special",
    "Tyana Pass": "S", "Alator": "S", "Callisto": "S", "Cytherean": "S", "Xini": "S", "Munio": "S",
    "Sinai": "A", "Seimeni": "A", "Casta": "A", "Cinxia": "A",
    "Spear": "B", "Kadesh": "B", "Akkad": "B", "Kala-azar": "B", "Coba": "B", "Lith": "B",
    "Sechura": "B", "Larzac": "B", "Belenus": "B", "Taranis": "B", "Hyf": "B", "Oestrus": "B",
    "Hydron": "C", "Helene": "C", "Ose": "C", "Mithra": "C", "Paimon": "C", "Tessera": "C",
    "Odin": "C", "Io": "C", "Stephano": "C", "Gulliver": "C", "Romula": "C", "Proteus": "C",
    "Outer Terminus": "C",
    "Umbriel": "D", "Cerberus": "D", "Gaia": "D", "Stöfler": "D", "Lares": "D", "Sangeru": "D",
};

const arbyBaseNode = (node) => (node || "").replace(/\s*\([^)]*\)\s*$/, "").trim();

function fillArbyTier(m) {
    if (m && !m.tier) {
        const t = ARBY_NODE_TIERS[arbyBaseNode(m.node)];
        if (t) m.tier = t;
    }
    return m;
}

let _arbyCache = { data: null };
let _arbyInflight = null;

export async function fetchArbitration(force = false) {
    const cached = _arbyCache.data;
    if (!force && cached?.current && new Date(cached.current.expiry) > new Date(Date.now() - (globalThis._serverTimeOffset || 0))) {
        return cached;
    }
    if (force || !_arbyInflight) {
        _arbyInflight = (async () => {
            try {
                const res = await getArbitration(force);
                if (!res.ok) throw new Error(`Arbitration HTTP ${res.status}`);
                const payload = await res.json();
                const data = payload?.data ?? payload ?? null;
                if (data?.current) {
                    fillArbyTier(data.current);
                    (data.upcoming || []).forEach(fillArbyTier);
                    _arbyCache = { data };
                }
                return data?.current ? data : _arbyCache.data;
            } catch (e) {
                console.error("Error obteniendo Arbitration:", e);
                return _arbyCache.data || null;
            }
        })().finally(() => { _arbyInflight = null; });
    }
    return _arbyInflight;
}

export async function fetchActiveArbitration() {
    const arby = await fetchArbitration();
    const now = new Date(Date.now() - (globalThis._serverTimeOffset || 0));
    let cur = arby?.current;
    if (cur && new Date(cur.expiry) <= now) {
        cur = (arby.upcoming || []).find(
            (m) => new Date(m.activation) <= now && new Date(m.expiry) > now,
        ) || null;
    }
    return cur && new Date(cur.expiry) > now ? [cur] : [];
}

const INVASIONS_TTL = 5 * 60 * 1000;
let _invasionsCache = { data: null, ts: 0 };
let _invasionsInflight = null;

export const invasionesCargadas = () => (Date.now() - _invasionsCache.ts < INVASIONS_TTL ? _invasionsCache.data : []);

export async function fetchInvasions(force = false) {
    if (!force && _invasionsCache.data && Date.now() - _invasionsCache.ts < INVASIONS_TTL) {
        return _invasionsCache.data;
    }
    if (force || !_invasionsInflight) {
        _invasionsInflight = (async () => {
            try {
                const res = await getActiveInvasions(force);
                if (!res.ok) return [];
                const payload = await res.json();
                const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.data) ? payload.data : null);
                if (!list) return [];
                _invasionsCache = { data: list, ts: Date.now() };
                return list;
            } catch {
                return [];
            }
        })().finally(() => { _invasionsInflight = null; });
    }
    return _invasionsInflight;
}
