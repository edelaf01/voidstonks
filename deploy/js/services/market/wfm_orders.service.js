import { pideWfm } from "./wfm_transporte.js";
import { wfmEnLanzador } from "../../repositories/launcher.repository.js";
import { avisa } from "../../utils/ganchos.js";
import { getToken, getUserSlug, getScope, cacheScope } from "./wfm_auth.service.js";

export async function ordenesPublicadas() {
    const token = getToken();
    if (!token) return { ok: false, error: "no_token" };
    const res = await fetchMyOrders(token);
    if (res.ok && getScope() !== "full") return { ok: false, error: "server" };
    return res;
}

export async function fetchMyOrders(token = getToken()) {
    const slug = getUserSlug();
    if (!token && !slug) return { ok: false, error: "no_token" };

    let res;
    try {
        res = await pideWfm("wfm_my_orders", slug ? `&user=${encodeURIComponent(slug)}` : "", {
            headers: token ? { "X-WFM-Token": token } : {}
        });
    } catch {
        return { ok: false, error: "network" };
    }

    if (res.status === 401 || res.status === 403) {
        return { ok: false, error: "unauthorized" };
    }
    if (!res.ok) return { ok: false, error: "server" };

    let body;
    try {
        body = await res.json();
    } catch {
        return { ok: false, error: "server" };
    }
    if (body?.error) return { ok: false, error: "unauthorized" };

    const data = body?.data;
    if (data === undefined) return { ok: false, error: "server" };
    const orders = Array.isArray(data)
        ? data
        : [...(data?.sell || []), ...(data?.buy || [])];

    const scope = res.headers.get("X-WFM-Scope");
    if (token && scope === "public" && getScope() === "full" && wfmEnLanzador()) return { ok: false, error: "unauthorized" };
    cacheScope(scope);

    await attachItemInfo(orders);
    return { ok: true, orders };
}

export async function editOrder(orderId, action, payload = {}) {
    const token = getToken();
    if (!token) return { ok: false, error: "no_token" };

    let res;
    try {
        res = await pideWfm(
            "wfm_order_edit",
            `&id=${encodeURIComponent(orderId)}&action=${action}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-WFM-Token": token
                },
                body: JSON.stringify(payload)
            }
        );
    } catch {
        return { ok: false, error: "network" };
    }

    if (res.status === 401 || res.status === 403) return { ok: false, error: "unauthorized" };
    if (res.status === 429) return { ok: false, error: "rate" };
    if (!res.ok) return { ok: false, error: "server" };
    return { ok: true };
}

export async function fetchItemMarket(slug, rank = null) {
    if (!slug) return { ok: false, error: "no_slug" };
    const rankQ = Number.isInteger(rank) ? `&rank=${rank}` : "";
    try {
        const res = await pideWfm("wfm_item_market", `&slug=${encodeURIComponent(slug)}${rankQ}`);
        if (!res.ok) return { ok: false, error: "server" };
        return { ok: true, market: await res.json() };
    } catch {
        return { ok: false, error: "network" };
    }
}

const CLAVE_MERCADO = "vs_mercado_v1";
const MERCADO_TTL_MS = 60 * 60 * 1000;

function mercadoLocal() {
    try { return JSON.parse(localStorage.getItem(CLAVE_MERCADO)) || {}; } catch { return {}; }
}

function guardaMercado(data, ahora) {
    try {
        const local = mercadoLocal();
        for (const s in local) if (ahora - local[s].t >= MERCADO_TTL_MS) delete local[s];
        for (const [s, d] of Object.entries(data)) local[s] = { t: ahora, d };
        localStorage.setItem(CLAVE_MERCADO, JSON.stringify(local));
    } catch {}
}

export async function fetchMarketBatch(slugs, { fresco = false } = {}) {
    const list = [...new Set(slugs.filter(Boolean))].slice(0, 30);
    if (!list.length) return {};
    const ahora = Date.now(), local = fresco ? {} : mercadoLocal();
    const out = {};
    for (const s of list) if (local[s] && ahora - local[s].t < MERCADO_TTL_MS) out[s] = local[s].d;
    const faltan = list.filter((s) => !out[s]);
    if (!faltan.length) return out;
    const consulta = `&slugs=${faltan.join(",")}${fresco ? `&_cb=${ahora}` : ""}`;
    try {
        const res = await pideWfm("wfm_market_batch", consulta, fresco ? { cache: "no-cache" } : undefined);
        if (!res.ok) return out;
        const data = (await res.json()) || {};
        guardaMercado(data, ahora);
        return { ...out, ...data };
    } catch {
        return out;
    }
}

export async function mercadoDeTodos(slugs, { fresco = false, onProgreso = null, rondas = 5, esperaMs = 1200 } = {}) {
    const todos = [...new Set(slugs.filter(Boolean))];
    const out = {};
    let faltan = todos;
    for (let r = 0; r < rondas && faltan.length; r++) {
        if (r) await new Promise((ok) => setTimeout(ok, esperaMs));
        const antes = Object.keys(out).length;
        for (let i = 0; i < faltan.length; i += 30) {
            Object.assign(out, await fetchMarketBatch(faltan.slice(i, i + 30), { fresco }));
            onProgreso?.({ mercados: out, hechos: Object.keys(out).length, total: todos.length });
        }
        if (Object.keys(out).length === antes) break;
        faltan = faltan.filter((s) => !out[s]);
    }
    return out;
}

export async function estadisticasDe(slug) {
    if (!slug) return { ok: false, error: "no_slug" };
    try {
        const res = await pideWfm("wfm_market_batch", `&slugs=${encodeURIComponent(slug)}&solo=stats&_cb=${Date.now()}`, { cache: "no-cache" });
        if (res.status === 429) return { ok: false, error: "rate" };
        if (!res.ok) return { ok: false, error: "server" };
        const data = (await res.json()) || {};
        return { ok: true, mercado: data[slug] || null };
    } catch {
        return { ok: false, error: "network" };
    }
}

const CLAVE_CATALOGO = "vs_catalogo_wfm_v1";
const CATALOGO_TTL_MS = 7 * 86400000;

export async function conCatalogoLocal(tipo, claves, pide, ahora = Date.now()) {
    let local = {};
    try { local = JSON.parse(localStorage.getItem(CLAVE_CATALOGO)) || {}; } catch {}
    const out = {};
    for (const k of claves) {
        const e = local[`${tipo}:${k}`];
        if (e && ahora - e.t < CATALOGO_TTL_MS) out[k] = e.d;
    }
    const faltan = claves.filter((k) => !out[k]);
    if (!faltan.length) return out;
    const nuevos = (await pide(faltan)) || {};
    try {
        for (const c in local) if (ahora - local[c].t >= CATALOGO_TTL_MS) delete local[c];
        for (const [k, d] of Object.entries(nuevos)) local[`${tipo}:${k}`] = { t: ahora, d };
        localStorage.setItem(CLAVE_CATALOGO, JSON.stringify(local));
    } catch {}
    return { ...out, ...nuevos };
}

// TODO urgent: load the thumbnails and bundle them myself
const THUMB_BASE = "https://warframe.market/static/assets/";

// bigger batches went over the Cloudflare subrequest limit and failed with 500
const RESOLVE_CHUNK = 25;

export async function pideEnLotes(tipo, parametro, claves) {
    const lotes = [];
    for (let i = 0; i < claves.length; i += RESOLVE_CHUNK) lotes.push(claves.slice(i, i + RESOLVE_CHUNK));
    const out = {};
    let fallidos = 0;
    await Promise.all(lotes.map(async (lote) => {
        try {
            const res = await pideWfm(tipo, `&${parametro}=${lote.join(",")}`);
            if (res.ok) Object.assign(out, (await res.json()) || {});
            else fallidos++;
        } catch {
            fallidos++;
        }
    }));
    if (fallidos) {
        console.warn(`[wfm] ${tipo}: ${fallidos} de ${lotes.length} lotes sin leer`);
        avisa("wfm:lotes-fallidos", { tipo, fallidos, total: lotes.length });
    }
    return out;
}

async function attachItemInfo(orders) {
    const ids = [...new Set(orders.map(o => o.itemId).filter(Boolean))];
    if (!ids.length) return;

    const info = await conCatalogoLocal("id", ids, (faltan) => pideEnLotes("wfm_resolve", "ids", faltan));

    for (const o of orders) {
        const meta = info[o.itemId];
        if (!meta) continue;
        o.itemName = meta.name || meta.slug;
        o.itemSlug = meta.slug;
        o.itemThumb = meta.thumb ? THUMB_BASE + meta.thumb : null;
        o.itemThumbPath = meta.thumb || null;
        if (meta.maxRank) o.itemMaxRank = meta.maxRank;
    }
}

const FILTERS_KEY = "vs_orders_filters_v1";

export function getOrdersFilterType(valid) {
    try {
        const saved = localStorage.getItem(FILTERS_KEY);
        return valid.includes(saved) ? saved : "all";
    } catch {
        return "all";
    }
}

export function saveOrdersFilterType(type) {
    try {
        localStorage.setItem(FILTERS_KEY, type);
    } catch (e) {
        console.warn("[orders] no se pudo guardar el filtro:", e);
    }
}
