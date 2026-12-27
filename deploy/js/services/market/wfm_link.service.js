import { pideWfm } from "./wfm_transporte.js";
import { state, saveAppState } from "../../state.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { calculateTotalFullSets, getRequiredCount } from "../../utils/ui_utils.js";
import { getToken, getPlatform } from "./wfm_auth.service.js";
import { fetchMyOrders, conCatalogoLocal, ordenesPublicadas, pideEnLotes } from "./wfm_orders.service.js";
import { MEMORY_CACHE } from "../../repositories/storage.repository.js";

const SOURCES = {
    primeSets: {
             owns: (slug) => knownSetNames().some((s) => getSlug(`${s} Set`) === slug),
        enumerate() {
            const out = [];
             for (const setName of knownSetNames()) {
                const qty = calculateTotalFullSets(setName);
                const slug = getSlug(`${setName} Set`);
                if (qty > 0) out.push({ name: `${setName} Set`, slug, qty, referencia: Number(MEMORY_CACHE.get(slug)) || null });
            }
            return out;
        }
    }
};

function knownSetNames() {
    if (state.setsDatabase && Object.keys(state.setsDatabase).length) {
        return Object.keys(state.setsDatabase);
    }
    const names = new Set();
    for (const name of Object.keys(state.itemsDatabase || {})) {
        if (name.endsWith(" Set")) names.add(name.slice(0, -4));
    }
    return [...names];
}

export function collectSellable() {
    const out = [];
    for (const [key, src] of Object.entries(SOURCES)) {
        try {
            for (const item of src.enumerate()) out.push({ ...item, source: key });
        } catch {}
    }
    return out;
}

let listedSlugs = new Set();
let listedRanked = new Set();
const claveRango = (slug, rank) => `${slug}@${rank}`;

export function isListed(slug) {
    return listedSlugs.has(slug);
}

export function isOrderListed(slug, rank = null) {
    if (Number.isInteger(rank)) return listedRanked.has(claveRango(slug, rank));
    return listedSlugs.has(slug);
}

export function hasSyncData() {
    return listedSlugs.size > 0;
}

function isTracked(slug) {
    return Object.values(SOURCES).some(src => {
        try {
            return src.owns?.(slug);
        } catch {
            return false;
        }
    });
}

// slugs to itemId: POST /v2/order takes an id, not a slug
export async function resolveIds(slugs) {
    const list = [...new Set(slugs.filter(Boolean))].slice(0, 100);
    if (!list.length) return {};

    return conCatalogoLocal("slug", list, (faltan) => pideEnLotes("wfm_ids", "slugs", faltan));
}

export async function syncInventory(orders = null) {
    let list = orders;
    if (!list) {
        const res = await fetchMyOrders();
        if (!res.ok) return { ok: false, error: res.error };
        list = res.orders || [];
    }

    const sellable = collectSellable();

    const sellOrders = list.filter(
        o => (o.type || "").toLowerCase() === "sell"
    );
    const bySlug = new Map();
    const ranked = new Set();
    for (const o of sellOrders) {
        const slug = o.itemSlug || o.item?.slug;
        if (slug) {
            bySlug.set(slug, o);
            ranked.add(claveRango(slug, Number(o.rank) || 0));
        }
    }

    const unlisted = [];
    const listed = [];
    const seen = new Set();

    for (const item of sellable) {
        const order = bySlug.get(item.slug);
        if (order) {
            seen.add(item.slug);
            listed.push({ ...item, order });
        } else {
            unlisted.push(item);
        }
    }

    listedSlugs = new Set(listed.map(i => i.slug));
    listedRanked = ranked;

    const owned = new Set(sellable.map(i => i.slug));
    const stale = sellOrders
        .filter(o => {
            const slug = o.itemSlug || o.item?.slug;
               return slug && !owned.has(slug) && isTracked(slug);
        })
        .map(o => ({ slug: o.itemSlug || o.item?.slug, name: o.itemName, order: o }));

    const mismatched = listed.filter(i => i.order.quantity != null && Number(i.order.quantity) !== i.qty);

    const sinRegistrar = stale.length + mismatched.filter(i => Number(i.order.quantity) > i.qty).length;

    return { ok: true, unlisted, listed, stale, mismatched, sinRegistrar, seen: [...seen] };
}

export function registraSets(slug, n) {
    const set = knownSetNames().find(s => getSlug(`${s} Set`) === slug);
    const partes = set ? state.setsDatabase?.[set] || Object.keys(state.itemsDatabase || {}).filter(p => (p === set || p.startsWith(`${set} `)) && !p.endsWith(" Set")) : [];
    if (!partes.length || !(n > 0)) return { ok: false };
    for (const p of partes) state.primeInventory[p] = Math.max(state.primeInventory[p] || 0, n * getRequiredCount(set, p));
    saveAppState();
    listedSlugs.add(slug);
    globalThis.inventarioCambiado?.();
    return { ok: true };
}

export async function yaPublicado({ itemId, slug, rank = null }) {
    const res = await ordenesPublicadas();
    if (!res.ok) return res;
    const conRango = Number.isInteger(rank);
    const publicado = res.orders.some(o => (o.type || "").toLowerCase() === "sell"
        && ((itemId && o.itemId === itemId) || (o.itemSlug || o.item?.slug) === slug)
        && (!conRango || (Number(o.rank) || 0) === rank));
    if (publicado) {
        if (conRango) listedRanked.add(claveRango(slug, rank));
        else listedSlugs.add(slug);
    }
    return { ok: true, publicado };
}

export async function createSellOrder(spec) {
    const token = getToken();
    if (!token) return { ok: false, error: "no_token" };
    if (!spec?.itemId) return { ok: false, error: "no_item" };

    const platinum = Number(spec.platinum);
    if (!Number.isInteger(platinum) || platinum < 1) return { ok: false, error: "bad_price" };

    const body = {
        itemId: spec.itemId,
        type: "sell",
        platinum,
        quantity: Number(spec.quantity) || 1,
        platform: getPlatform()
    };
    if (Number.isInteger(spec.rank)) body.rank = spec.rank;

    let res;
    try {
        res = await pideWfm("wfm_order_create", "", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-WFM-Token": token
            },
            body: JSON.stringify(body)
        });
    } catch {
        return { ok: false, error: "network" };
    }

    if (res.status === 401 || res.status === 403) return { ok: false, error: "unauthorized" };
    if (!res.ok) return { ok: false, error: "server" };

    if (spec.slug) listedSlugs.add(spec.slug);
    if (spec.slug && Number.isInteger(spec.rank)) listedRanked.add(claveRango(spec.slug, spec.rank));
    return { ok: true };
}
