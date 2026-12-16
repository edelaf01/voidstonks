import { state } from "../../state.js";
import { dbHelper, MEMORY_CACHE, ensurePriceSnapshot, leeHistorialSets, guardaHistorialSets } from "../../repositories/storage.repository.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { getPricesBatch, fetchTendencias, getTendenciaCached } from "../../repositories/api.repository.js";
import { veredictoVenta } from "../../utils/inventory/vender_ya.js";
import { apuntaPrecios, diaDe, tendencias } from "../../utils/inventory/set_trend.js";
import { senalMomento, cargaVaultEstimado } from "../../utils/inventory/momento.js";
import { calculateTotalFullSets } from "../../utils/ui_utils.js";
import { edadMs } from "../../utils/edad_datos.js";

let tendenciasActualizadas = null;

export function tendenciaDeSlug(slug) {
    return getTendenciaCached(slug);
}

export function getTendenciasAge() {
    return edadMs(tendenciasActualizadas);
}

function registraTendencias(doc) {
    if (doc?.updated && doc.updated !== tendenciasActualizadas) {
        tendenciasActualizadas = doc.updated;
        globalThis.refreshDataFreshness?.();
    }
}

function collectInventorySlugs() {
    const itemsToCheck = new Set();
    const getSetName = (fullName) => {
        if (state.setDePieza?.[fullName]) return state.setDePieza[fullName];
        const match = fullName.match(/(.*?) (Prime|Vandal|Wraith)/);
        return match ? match[0].trim() : null;
    };

    Object.keys(state.primeInventory).forEach((name) => {
        if (state.primeInventory[name] <= 0 && !state.settings?.showEmptyPrime) return;
        itemsToCheck.add(getSlug(name));
        const setName = getSetName(name);
        if (setName) itemsToCheck.add(getSlug(`${setName} Set`));
    });

    state.inventory.forEach((item) => {
        state.relicsDatabase[item.name]?.forEach((d) => itemsToCheck.add(getSlug(d.name)));
    });

    if (state.setsDatabase) {
        Object.keys(state.setsDatabase).forEach((setName) => {
            const parts = state.setsDatabase[setName];
            // showEmptyPrime stays out on purpose: here it would fetch every part of every set
            if (parts.some((p) => (state.primeInventory[p] || 0) > 0)) {
                itemsToCheck.add(getSlug(`${setName} Set`));
                parts.forEach((p) => itemsToCheck.add(getSlug(p)));
            }
        });
    }

    return itemsToCheck;
}

export async function warmupPrices() {
    if (!state.primeInventory && state.inventory.length === 0) return;

    apuntaPreciosDeSets(await ensurePriceSnapshot());

    const slugsToFetch = Array.from(collectInventorySlugs()).filter((s) => !MEMORY_CACHE.has(s));
    if (slugsToFetch.length === 0) return;
    for (let i = 0; i < slugsToFetch.length; i += 25) {
        const chunk = slugsToFetch.slice(i, i + 25);
        try {
            const res = await getPricesBatch(chunk);
            if (!res.ok) continue;
            const data = await res.json();
            Object.entries(data).forEach(([slug, price]) => {
                if (price > 0) {
                    MEMORY_CACHE.set(slug, price);
                    dbHelper.set(`price_${slug}`, { val: price, time: Date.now() });
                }
            });
        } catch (e) {
            console.warn("Prefetch error", e);
        }
    }
}

export function apuntaPreciosDeSets(snapshot, ahora = Date.now()) {
    if (!snapshot || !state.setsDatabase) return;
    const precios = {};
    for (const [setName, parts] of Object.entries(state.setsDatabase)) {
        if (parts.some((p) => (state.primeInventory?.[p] || 0) > 0)) precios[setName] = snapshot[getSlug(`${setName} Set`)] || 0;
    }
    if (Object.keys(precios).length) guardaHistorialSets(apuntaPrecios(leeHistorialSets(), precios, diaDe(ahora)));
}

export function tendenciaDeSets(dias, ahora = Date.now()) {
    return tendencias(leeHistorialSets(), diaDe(ahora), dias);
}

export async function ventaUrgente() {
    const doc = await fetchTendencias();
    registraTendencias(doc);
    const mapa = doc?.t;
    if (!mapa) return [];
    const hoy = Date.now();
    const fuera = [];
    for (const [name, qty] of Object.entries(state.primeInventory || {})) {
        if (!(qty > 0)) continue;
        const slug = getSlug(name);
        const tendencia = mapa[slug];
        if (!tendencia) continue;
        const vivo = Number.parseInt(MEMORY_CACHE.get(slug), 10);
        const precio = vivo > 0 ? vivo : tendencia.p;
        const v = veredictoVenta({ precio, tendencia, hoy });
        if (v.urgente) fuera.push({ name, qty, precio, motivo: v.motivo, score: v.score, p7: tendencia.p7, v: tendencia.v });
    }
    return fuera.sort((a, b) => b.score - a.score);
}

export async function cicloVault(ahora = Date.now()) {
    const doc = await fetchTendencias();
    registraTendencias(doc);
    const mapa = doc?.t;
    if (!mapa) return [];
    const hoy = new Date(ahora).toISOString().slice(0, 10);
    const limiteVault = new Date(ahora - 21 * 86400000).toISOString().slice(0, 10);
    const propios = Object.entries(state.primeInventory || {}).filter(([, qty]) => qty > 0).map(([name]) => getSlug(name));
    const orden = { resurgence_proxima: 0, resurgence_actual: 1, vault: 2 };
    const filas = [];
    for (const [slug, tendencia] of Object.entries(mapa)) {
        const vc = tendencia?.vc;
        if (!vc?.t || !slug.endsWith("_set") || !(vc.t in orden)) continue;
        if (vc.t === "resurgence_actual" && vc.h && vc.h < hoy) continue;
        if (vc.t === "resurgence_proxima" && vc.d && vc.d < hoy) continue;
        if (vc.t === "vault" && !(vc.d >= limiteVault)) continue;
        const nombre = slug.split("_").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
        filas.push({ slug, nombre, tipo: vc.t, d: vc.d, h: vc.h, precio: tendencia.p, propio: propios.some((p) => p === slug || p.startsWith(slug.slice(0, -3))) });
    }
    return filas.sort((a, b) => orden[a.tipo] - orden[b.tipo] || b.propio - a.propio || a.nombre.localeCompare(b.nombre));
}

let momentoDatos = null;
let momentoCargado = false;

export function momentoListo() {
    return momentoCargado;
}

function cargaMomentoDatos() {
    momentoDatos ??= Promise.all([
        fetch("assets/json/historial_sets.json").then((r) => (r.ok ? r.json() : null)),
        fetch("assets/json/eventos_prime.json").then((r) => (r.ok ? r.json() : null)),
    ]).then(([historial, eventos]) => {
        momentoCargado = !!historial && !!eventos;
        if (!momentoCargado) momentoDatos = null;
        return { historial, eventos };
    }).catch(() => {
        momentoDatos = null;
        return { historial: null, eventos: null };
    });
    return momentoDatos;
}

export async function finVarzia(ahora = Date.now()) {
    const { eventos } = await cargaMomentoDatos();
    const fin = eventos?._varzia?.fin;
    return Date.parse(fin || "") > ahora ? fin : null;
}

export async function momentoSets(ahora = Date.now()) {
    const [doc, { historial, eventos }] = await Promise.all([fetchTendencias(), cargaMomentoDatos(), cargaVaultEstimado()]);
    const mapa = doc?.t;
    registraTendencias(doc);
    if (!mapa || !eventos) return [];
    const filas = [];
    for (const [nombre, parts] of Object.entries(state.setsDatabase || {})) {
        const slug = getSlug(`${nombre} Set`);
        const tendencia = mapa[slug];
        if (!tendencia) continue;
        const vivo = Number.parseInt(MEMORY_CACHE.get(slug), 10);
        const piezas = parts.reduce((s, p) => s + (Number(state.primeInventory?.[p]) || 0), 0);
        const propio = piezas > 0;
        const senal = senalMomento({ nombre, historial, eventos, tendencia, precio: vivo > 0 ? vivo : tendencia.p, propio, hoy: ahora });
        if (senal.estado) filas.push({ slug, nombre, propio, piezas, sets: calculateTotalFullSets(nombre), precio: vivo > 0 ? vivo : tendencia.p, p7: tendencia.p7 > 0 ? tendencia.p7 : null, v: Number.isFinite(tendencia.v) && tendencia.v > 0 ? tendencia.v : null, ...senal });
    }
    const orden = { vender: 0, comprar: 1, esperar: 2 };
    return filas.sort((a, b) => orden[a.estado] - orden[b.estado] || b.propio - a.propio || a.nombre.localeCompare(b.nombre));
}
