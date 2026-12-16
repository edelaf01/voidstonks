import { WORKER_URL } from "../config.js";
import { esPrime } from "../utils/inventory/catalog_parts.js";
import { state } from "../state.js";
import { dbHelper } from "./storage.repository.js";

async function fetchWithTimeout(url, options = {}) {
    const { timeout = 8000 } = options;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(id);
        return response;
    } catch (error) {
        clearTimeout(id);
        throw error;
    }
}

// worker ttl does not reach the browser, so the client declares data lifetimes

async function fetchRotating(query, { force = false, timeout = 15000, cache = "no-cache" } = {}) {
    let url = `${WORKER_URL}?${query}`;
    if (force) url += `&_cb=${Date.now()}`;
    return fetchWithTimeout(url, { cache: force ? "no-cache" : cache, timeout });
}

async function fetchLive(query, { timeout = 10000 } = {}) {
    return fetchWithTimeout(`${WORKER_URL}?${query}`, { cache: "no-store", timeout });
}

const DROPS_INFO_URL = "https://raw.githubusercontent.com/WFCD/warframe-drop-data/gh-pages/data/info.json";

async function dropsVersion() {
    try {
        const res = await fetchWithTimeout(DROPS_INFO_URL, { timeout: 4000 });
        const info = res.ok ? await res.json() : null;
        return info?.hash ? String(info.hash) : null;
    } catch {
        return null;
    }
}

export async function loadRelicsData(cacheKey, cacheTtl) {
    const [version, cachedRecord] = await Promise.all([
        dropsVersion(),
        Promise.resolve().then(() => dbHelper.get(cacheKey)).catch((e) => { console.warn("Cache local ignorada:", e); return null; }),
    ]);
    if (cachedRecord && (version ? cachedRecord.version === version : Date.now() - cachedRecord.timestamp < cacheTtl)) {
        return cachedRecord.data;
    }

    const v = version ? `&v=${version}` : "";
    const [relicsRes, missionsRes, bountiesRes] = await Promise.all([
        fetchWithTimeout(`${WORKER_URL}?type=relics_opt${v}`),
        fetchWithTimeout(`${WORKER_URL}?type=missions_opt${v}`),
        fetchWithTimeout(`${WORKER_URL}?type=bounties_opt${v}`),
    ]);

    if (!relicsRes.ok || !missionsRes.ok || !bountiesRes.ok) {
        throw new Error("Worker Error (Partial)");
    }

    const [rData, mData, bData] = await Promise.all([
        relicsRes.json(),
        missionsRes.json(),
        bountiesRes.json(),
    ]);

    const rawData = {
        relics: rData.relics || [],
        missionRewards: mData.missionRewards || {},
        cetusBountyRewards: bData.cetus || [],
        solarisBountyRewards: bData.solaris || [],
        zarimanRewards: bData.zariman || [],
        deimosRewards: bData.deimos || [],
    };

    await dbHelper.set(cacheKey, { timestamp: Date.now(), version, data: rawData });
    return rawData;
}

export async function fetchPrimeManifest() {
    try {
        const [resEntities, resWeapons] = await Promise.all([
            fetch("assets/json/cleaned_entities.json"),
            fetch("assets/json/cleaned_weapons.json").catch(() => null)
        ]);

        if (!resEntities.ok) throw new Error("Entities Load Failed");
        const data = await resEntities.json();
        state.primeManifest = data;
        state.entitiesDB = data;
        console.log("Entities Manifest Loaded:", data.length, "items");
        
        const { updateDucatsDB } = await import("../services/inventory/relics.service.js");
        updateDucatsDB(data);

        if (resWeapons && resWeapons.ok) {
            const weaponsData = await resWeapons.json();
            const primeWeapons = weaponsData.filter(esPrime);
            state.primeWeaponsManifest = primeWeapons;
            console.log("Prime Weapons Loaded for Ducats:", primeWeapons.length, "items");
            updateDucatsDB(primeWeapons);
        }
    } catch (e) {
        console.warn("Error loading entities/weapons manifest:", e);
    }
}

let primeItemsListP;

function fetchPrimeItemsList() {
    primeItemsListP ??= fetchWithTimeout(`${WORKER_URL}?type=prime_items_list`)
        .then((res) => {
            if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
            return res.json();
        })
        .catch((e) => {
            primeItemsListP = null;
            throw e;
        });
    return primeItemsListP;
}

export async function fetchSetsCatalogo() {
    try {
        const { sets } = await fetchPrimeItemsList();
        if (!sets || typeof sets !== "object") return;
        const setDePieza = {};
        for (const [set, piezas] of Object.entries(sets)) piezas.forEach((p) => { setDePieza[p] = set; });
        state.setDePieza = setDePieza;
    } catch (e) {
        console.warn("Error loading set catalogue:", e);
    }
}

export async function initializeOCRDatabase() {
    try {
        const data = await fetchPrimeItemsList();
        state.ocrReferenceList = data.items;
    } catch (e) {
        console.error("Error detallado al cargar referencia OCR:", e);
        throw e;
    }
}

export async function fetchActiveResurgence() {
    const CACHE_KEY = "voidstonks_active_resurgence_list_v3";
    const ONE_DAY = 24 * 60 * 60 * 1000;
    try {
        const cached = await dbHelper.get(CACHE_KEY);
        if (cached?.data && cached?.timestamp && (Date.now() - cached.timestamp < ONE_DAY)) {
            state.activeResurgenceList = new Set(cached.data);
            return;
        }

        const res = await fetchWithTimeout(`${WORKER_URL}?type=aya`);
        if (!res.ok) return;
        const data = await res.json();
        const traders = data.PrimeVaultTraders || [];
        
        const resurgenceSet = new Set();
        traders.forEach(trader => {
            if (trader.Closed) return;
            const manifest = trader.Manifest || [];
            manifest.forEach(item => {
                const itemName = item.ItemType;
                if (itemName && itemName.includes("Relic")) {
                    const cleaned = itemName.replace(" Relic", "").trim().toUpperCase();
                    resurgenceSet.add(cleaned);
                }
            });
        });

        state.activeResurgenceList = resurgenceSet;
        await dbHelper.set(CACHE_KEY, { timestamp: Date.now(), data: Array.from(resurgenceSet) });
    } catch (e) {
        console.warn("Error fetching resurgence list:", e);
    }
}

export async function getProfileData(username, platform) {
//TODO disabled at the moment must delete profile stuff

    return fetchWithTimeout(
        `${WORKER_URL}?type=profile&platform=${platform}&user=${encodeURIComponent(username)}`,
        { cache: "no-cache" },
    );
}

export async function getPricesBatch(chunk) {
    return fetchWithTimeout(`${WORKER_URL}?type=prices_batch&q=${chunk.join(",")}`);
}

export async function getPricesSnapshot(ahora = Date.now()) {
    return fetchWithTimeout(`${WORKER_URL}?type=prices_snapshot&b=${Math.floor(ahora / 300000)}`, { timeout: 15000, cache: "no-cache" });
}

export async function getArcaneBatch(chunk) {
    return fetchWithTimeout(`${WORKER_URL}?type=arcane_batch&q=${chunk.join(",")}`, { timeout: 25000 });
}

export async function getArcaneUpdated() {
    return fetchRotating(`type=arcane_updated&b=${Math.floor(Date.now() / 3600000)}`, { cache: "default" });
}

export async function getActiveBounties(force = false) {
    return fetchRotating("type=active_bounties&v=2", { force });
}

export async function getActiveFissures(force = false) {
    return fetchRotating(`type=fissures&v=2&t=${Math.floor(Date.now() / 120000)}`, { force });
}

export async function getArbitration(force = false) {
    return fetchRotating("type=arbitration", { force });
}

export async function getActiveInvasions(force = false) {
    return fetchRotating("type=invasions", { force });
}

export async function getLichWeapons(force = false) {
    return fetchRotating("type=lich_weapons&v=2", { force });
}

export async function getTraders(force = false) {
    return fetchRotating("type=traders", { force });
}

export async function getServerTime() {
    return fetchLive("type=time");
}

let tendenciasP;
let tendenciasCache = null;
let tendenciasCacheAt = 0;

export function getTendenciaCached(slug) {
    return (slug && tendenciasCache?.t?.[slug]) || null;
}

export function fetchTendencias() {
    tendenciasP ??= cargaTendencias().finally(() => { tendenciasP = null; });
    return tendenciasP;
}

async function cargaTendencias() {
    const CACHE_KEY = "voidstonks_tendencias_v1";
    const SEIS_HORAS = 6 * 60 * 60 * 1000;
    if (tendenciasCache && (Date.now() - tendenciasCacheAt < SEIS_HORAS)) return tendenciasCache;
    let cached = null;
    try {
        cached = await dbHelper.get(CACHE_KEY);
        if (cached?.data && cached?.timestamp && (Date.now() - cached.timestamp < SEIS_HORAS)) {
            tendenciasCache = cached.data;
            tendenciasCacheAt = cached.timestamp;
            return cached.data;
        }

        const res = await fetchRotating(`type=tendencias&b=${Math.floor(Date.now() / SEIS_HORAS)}`, { cache: "default" });
        if (!res.ok) {
            if (cached?.data) {
                tendenciasCache = cached.data;
                tendenciasCacheAt = cached.timestamp || 0;
            }
            return cached?.data || null;
        }
        const data = await res.json();
        if (!data?.t || !Object.keys(data.t).length) {
            if (cached?.data) {
                tendenciasCache = cached.data;
                tendenciasCacheAt = cached.timestamp || 0;
            }
            return cached?.data || null;
        }
        const ahora = Date.now();
        tendenciasCache = data;
        tendenciasCacheAt = ahora;
        await dbHelper.set(CACHE_KEY, { timestamp: ahora, data });
        return data;
    } catch (e) {
        console.warn("Error fetching tendencias:", e);
        if (cached?.data) {
            tendenciasCache = cached.data;
            tendenciasCacheAt = cached.timestamp || 0;
        }
        return cached?.data || null;
    }
}
