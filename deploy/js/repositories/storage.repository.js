import { getPricesBatch, getPricesSnapshot } from "./api.repository.js";
import { getSlug } from "../utils/slugs.utils.js";


const DB_NAME = "VoidStonksDB_V1";
const STORE_NAME = "bigData";

export const dbHelper = {
    dbInstance: null,
    async open() {
        if (this.dbInstance) return this.dbInstance;
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = (e) =>
                !e.target.result.objectStoreNames.contains(STORE_NAME) &&
                e.target.result.createObjectStore(STORE_NAME);
            req.onsuccess = (e) => {
                this.dbInstance = e.target.result;
                this.dbInstance.onversionchange = () => {
                    this.dbInstance.close();
                    this.dbInstance = null;
                };
                resolve(this.dbInstance);
            };
            req.onerror = (e) => reject(e.target.error);
        });
    },
    async get(key) {
        try {
            const db = await this.open();
            return new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, "readonly");
                const req = tx.objectStore(STORE_NAME).get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            });
        } catch { return null; }
    },
    async set(key, value) {
        try {
            const db = await this.open();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, "readwrite");
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error);
                tx.objectStore(STORE_NAME).put(value, key);
            });
        } catch (e) { console.warn(`[db] no se pudo guardar ${key}:`, e); }
    },
    async delete(key) {
        try {
            const db = await this.open();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, "readwrite");
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error);
                tx.onabort = () => reject(tx.error);
                tx.objectStore(STORE_NAME).delete(key);
            });
        } catch (e) { console.warn(`[db] no se pudo borrar ${key}:`, e); }
    },
    async preloadPrices() {
        try {
            const db = await this.open();
            return new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, "readonly");
                const req = tx.objectStore(STORE_NAME).openCursor();
                req.onsuccess = (e) => {
                    const cursor = e.target.result;
                    if (cursor) {
                        if (typeof cursor.key === "string" && cursor.key.startsWith("price_")) {
                            const cached = cursor.value;
                            if (cached && (Date.now() - cached.time < CACHE_TTL)) {
                                const slug = cursor.key.replace("price_", "");
                                MEMORY_CACHE.set(slug, cached.val);
                            }
                        }
                        cursor.continue();
                    } else {
                        resolve();
                    }
                };
                req.onerror = () => resolve();
            });
        } catch { return; }
    },
};


const CACHE_TTL = 6 * 60 * 60 * 1000;

export const MEMORY_CACHE = new Map();
globalThis.MEMORY_CACHE = MEMORY_CACHE;

async function savePriceToCache(slug, price) {
    MEMORY_CACHE.set(slug, price);
    try {
        await dbHelper.set(`price_${slug}`, { val: price, time: Date.now() });
    } catch (e) {
        console.warn("Error saving to IndexedDB cache:", e);
    }
}


const SNAPSHOT_KEY = "prices_snapshot_doc";
const SNAPSHOT_TTL = 60 * 60 * 1000;
let snapshotPromise = null;
let snapshotHasta = 0;
let snapshotAnterior = {};
let snapshotTimestamp = null;
let snapshotFallos = 0;
const SNAPSHOT_ESPERA = 60 * 1000;
const SNAPSHOT_ESPERA_MAX = 10 * 60 * 1000;

function applySnapshot(prices) {
    if (!prices) return;
    for (const slug in prices) {
        if (!MEMORY_CACHE.has(slug) || MEMORY_CACHE.get(slug) === snapshotAnterior[slug]) MEMORY_CACHE.set(slug, prices[slug]);
    }
    snapshotAnterior = prices;
}

async function loadPriceSnapshot() {
    try {
        const cached = await dbHelper.get(SNAPSHOT_KEY);
        if (cached && Date.now() - cached.time < SNAPSHOT_TTL) {
            if (typeof cached.t === "number" && Number.isFinite(cached.t)) snapshotTimestamp = cached.t;
            applySnapshot(cached.p);
            return cached.p;
        }
    } catch (e) {
        console.warn("Snapshot local ignorado:", e);
    }

    try {
        const res = await getPricesSnapshot();
        if (!res.ok) return;
        const doc = await res.json();
        if (!doc?.p || !Object.keys(doc.p).length) return;
        const t = typeof doc.t === "number" && Number.isFinite(doc.t) ? doc.t : null;
        if (t !== null) snapshotTimestamp = t;
        applySnapshot(doc.p);
        await dbHelper.set(SNAPSHOT_KEY, { time: Date.now(), t, p: doc.p }).catch((e) => console.warn("Snapshot sin guardar:", e));
        return doc.p;
    } catch (e) {
        console.warn("Snapshot de precios no disponible:", e);
    }
}

export function getSnapshotAge() {
    return snapshotTimestamp === null ? null : Math.max(0, Date.now() - snapshotTimestamp);
}

export function ensurePriceSnapshot(ahora = Date.now()) {
    if (!snapshotPromise || ahora >= snapshotHasta) {
        snapshotHasta = ahora + SNAPSHOT_TTL;
        const descarga = loadPriceSnapshot();
        snapshotPromise = descarga;
        descarga.then((precios) => {
            if (snapshotPromise !== descarga) return;
            if (precios) {
                snapshotFallos = 0;
                return;
            }
            snapshotHasta = ahora + Math.min(SNAPSHOT_ESPERA * 2 ** snapshotFallos, SNAPSHOT_ESPERA_MAX);
            snapshotFallos++;
        });
    }
    return snapshotPromise;
}

const SIN_PRECIO_TTL = 30 * 60 * 1000;
const FALLO_PRECIO_TTL = 2 * 60 * 1000;
const SIN_PRECIO = new Map();

function apuntaSinPrecio(slug, motivo) {
    SIN_PRECIO.set(slug, { motivo, hasta: Date.now() + (motivo === "fallo" ? FALLO_PRECIO_TTL : SIN_PRECIO_TTL) });
}

export function motivoSinPrecio(slug) {
    if (MEMORY_CACHE.has(slug)) return null;
    const nota = SIN_PRECIO.get(slug);
    if (!nota) return null;
    if (Date.now() < nota.hasta) return nota.motivo;
    SIN_PRECIO.delete(slug);
    return null;
}

const PENDING_REQUESTS = new Map();
const RETRY_COUNTS = new Map();
const IN_FLIGHT_PROMISES = new Map();
const MAX_RETRIES = 3;
let batchTimer = null;
let currentBackoff = 50;
let isProcessingQueue = false;

async function processQueue() {
    if (isProcessingQueue) return;
    isProcessingQueue = true;
    batchTimer = null;

    const slugsToFetch = Array.from(PENDING_REQUESTS.keys()).sort();
    if (slugsToFetch.length === 0) { isProcessingQueue = false; return; }

    const currentBatch = new Map(PENDING_REQUESTS);
    PENDING_REQUESTS.clear();

    const requeue = (slug) => {
        if (!currentBatch.has(slug)) return;
        const resolvers = currentBatch.get(slug) || [];
        const existing = PENDING_REQUESTS.get(slug);
        PENDING_REQUESTS.set(slug, existing ? existing.concat(resolvers) : resolvers);
        currentBatch.delete(slug);
    };

    for (let i = 0; i < slugsToFetch.length; i += 25) {
        const chunk = slugsToFetch.slice(i, i + 25);
        if (chunk.length === 0) continue;
        try {
            const res = await getPricesBatch(chunk);
            if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
            const data = await res.json();

            chunk.forEach((slug) => {
                const price = data[slug];
                if (price === undefined) {
                    const retries = (RETRY_COUNTS.get(slug) || 0) + 1;
                    if (retries >= MAX_RETRIES) {
                        apuntaSinPrecio(slug, "fallo");
                        currentBatch.get(slug)?.forEach((r) => r(0));
                        currentBatch.delete(slug);
                        RETRY_COUNTS.delete(slug);
                    } else {
                        RETRY_COUNTS.set(slug, retries);
                        requeue(slug);
                    }
                } else {
                    if (price > 0) savePriceToCache(slug, price);
                    else apuntaSinPrecio(slug, "sin");
                    RETRY_COUNTS.delete(slug);
                    currentBatch.get(slug)?.forEach((r) => r(price));
                    currentBatch.delete(slug);
                }
            });

            currentBackoff = 50;
            if (i + 25 < slugsToFetch.length) await new Promise((r) => setTimeout(r, 300));
        } catch (err) {
            console.error("Batch chunk fetch failed:", err);
            currentBackoff = Math.min(currentBackoff * 2, 5000);
            chunk.forEach((slug) => {
                const retries = (RETRY_COUNTS.get(slug) || 0) + 1;
                if (retries >= MAX_RETRIES) {
                    apuntaSinPrecio(slug, "fallo");
                    currentBatch.get(slug)?.forEach((r) => r(0));
                    currentBatch.delete(slug);
                    RETRY_COUNTS.delete(slug);
                } else {
                    RETRY_COUNTS.set(slug, retries);
                    requeue(slug);
                }
            });
            slugsToFetch.slice(i + 25).forEach(requeue);
            break;
        }
    }

    isProcessingQueue = false;
    if (PENDING_REQUESTS.size > 0 && !batchTimer) {
        batchTimer = setTimeout(processQueue, currentBackoff + Math.random() * 1000);
    }
}

export function getPriceValue(itemName, itemSlug) {
    if (
        !itemName || !itemSlug ||
        itemName.includes("Forma") || itemName.includes("Kuva") ||
        itemName === "Riven Sliver" || itemName === "Exilus Weapon Adapter Blueprint"
    ) return Promise.resolve(0);

    if (MEMORY_CACHE.has(itemSlug)) return Promise.resolve(MEMORY_CACHE.get(itemSlug));
    if (motivoSinPrecio(itemSlug)) return Promise.resolve(0);
    if (IN_FLIGHT_PROMISES.has(itemSlug)) return IN_FLIGHT_PROMISES.get(itemSlug);

    const fetchPromise = new Promise(async (resolve) => {
        try {
            const cached = await dbHelper.get(`price_${itemSlug}`);
            if (cached && (Date.now() - cached.time < CACHE_TTL)) {
                MEMORY_CACHE.set(itemSlug, cached.val);
                resolve(cached.val);
                return;
            }
        } catch (e) {
            console.warn(`Error reading price cache for ${itemSlug}:`, e);
        }

        await ensurePriceSnapshot();
        if (MEMORY_CACHE.has(itemSlug)) {
            resolve(MEMORY_CACHE.get(itemSlug));
            return;
        }

        if (!PENDING_REQUESTS.has(itemSlug)) PENDING_REQUESTS.set(itemSlug, []);
        PENDING_REQUESTS.get(itemSlug).push(resolve);
        if (!batchTimer) batchTimer = setTimeout(processQueue, currentBackoff);
    }).finally(() => IN_FLIGHT_PROMISES.delete(itemSlug));

    IN_FLIGHT_PROMISES.set(itemSlug, fetchPromise);
    return fetchPromise;
}

export function addToQueue(itemName, element) {
    if (element?.dataset && itemName) element.dataset.item = itemName;
    const slug = getSlug(itemName);
    getPriceValue(itemName, slug).then((price) => {
        if (globalThis.updatePriceUI) globalThis.updatePriceUI(element, price);
    });
}

export async function preloadPricesToMemory() {
    await dbHelper.preloadPrices();
}

// in private mode access throws and returns false, so the notice is shown again
export function oneTimeNoticeSeen(key) {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

export function leePanelesOcultos() {
    try {
        const lista = JSON.parse(localStorage.getItem("vs_ds_ocultos") || "[]");
        return Array.isArray(lista) ? lista : [];
    } catch { return []; }
}

export function guardaPanelesOcultos(lista) {
    try { localStorage.setItem("vs_ds_ocultos", JSON.stringify(lista)); } catch { }
}

export function markOneTimeNoticeSeen(key) {
    try { localStorage.setItem(key, "1"); } catch {}
}

const CLAVE_HISTORIAL_SETS = "vs_set_trend";
let cachedSetHistoryRaw = null;
let cachedSetHistoryVal = null;

export function leeHistorialSets() {
    try {
        const raw = localStorage.getItem(CLAVE_HISTORIAL_SETS);
        if (raw === null) {
            cachedSetHistoryRaw = null;
            cachedSetHistoryVal = null;
            return null;
        }
        if (raw === cachedSetHistoryRaw) return cachedSetHistoryVal;
        const parsed = JSON.parse(raw);
        cachedSetHistoryRaw = raw;
        cachedSetHistoryVal = parsed;
        return parsed;
    } catch { return null; }
}

export function guardaHistorialSets(historial) {
    try {
        const serialized = JSON.stringify(historial);
        if (serialized === cachedSetHistoryRaw && localStorage.getItem(CLAVE_HISTORIAL_SETS) === serialized) return;
        localStorage.setItem(CLAVE_HISTORIAL_SETS, serialized);
        cachedSetHistoryRaw = serialized;
        cachedSetHistoryVal = JSON.parse(serialized);
    } catch {}
}

const CLAVE_MELEE_DUPLICATE = "vs_melee_duplicate";

export function leeMeleeDuplicateGuardado() {
    try { return JSON.parse(localStorage.getItem(CLAVE_MELEE_DUPLICATE)); } catch { return null; }
}

export function guardaMeleeDuplicateGuardado(config) {
    try { localStorage.setItem(CLAVE_MELEE_DUPLICATE, JSON.stringify(config)); } catch {}
}
