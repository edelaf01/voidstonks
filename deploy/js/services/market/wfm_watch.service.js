import { subscribeNewOrders } from "./wfm_socket.service.js";

const watched = new Map();

const livePrices = new Map();

const dealListeners = new Set();
const undercutListeners = new Set();
const priceListeners = new Set();

let unsubscribe = null;
let turno = 0;

const DEAL_RATIO = 0.7;
const PRECIO_VIVO_MS = 10 * 60 * 1000;

export function setWatchlist(items) {
    watched.clear();
    for (const it of items) {
        if (!it?.itemId) continue;
        if (!watched.has(it.itemId)) watched.set(it.itemId, []);
        watched.get(it.itemId).push({
            median: it.median ?? null,
            myPrice: it.myPrice ?? null,
            myType: it.type || "sell",
            name: it.name || "",
            myRank: Number.isInteger(it.rank) ? it.rank : null
        });
    }
}

export function onDeal(fn) {
    dealListeners.add(fn);
    return () => dealListeners.delete(fn);
}

export function onUndercut(fn) {
    undercutListeners.add(fn);
    return () => undercutListeners.delete(fn);
}

export function onPrice(fn) {
    priceListeners.add(fn);
    return () => priceListeners.delete(fn);
}

function emitir(listeners, evento) {
    for (const fn of listeners) {
        try {
            fn(evento);
            //TODO handle the catch
        } catch {}
    }
}

function handleOrder(order) {
    const { itemId, type, platinum, user } = order;
    if (!itemId || !platinum) return;

    if (user?.status === "offline") return;

    const infos = (watched.get(itemId) || [])
        .filter((i) => i.myRank === null || (order.rank ?? 0) === i.myRank);
    if (!infos.length) return;

    const rank = infos[0].myRank;
    const clave = `${itemId}|${rank ?? ""}`;
    const ahora = Date.now();
    const prev = { sell: null, buy: null, ...livePrices.get(clave) };
    if (ahora - (prev[`${type}At`] || 0) > PRECIO_VIVO_MS) prev[type] = null;
    const better = type === "sell"
        ? prev.sell === null || platinum < prev.sell
        : prev.buy === null || platinum > prev.buy;

    if (better) {
        const next = { ...prev, [type]: platinum, [`${type}At`]: ahora, at: ahora };
        livePrices.set(clave, next);
        emitir(priceListeners, { itemId, name: infos[0].name, rank, ...next });
    }

    const { name, median } = infos.find((i) => i.median) || infos[0];
    if (type === "sell" && median && platinum <= median * DEAL_RATIO) {
        const deal = {
            itemId,
            name,
            platinum,
            median,
            discount: Math.round((1 - platinum / median) * 100),
            user: user?.ingameName || "?",
            quantity: order.quantity ?? 1
        };
        emitir(dealListeners, deal);
    }

    for (const info of infos) {
        if (!info.myPrice || type !== info.myType) continue;
        const undercut = info.myType === "sell"
            ? platinum < info.myPrice
            : platinum > info.myPrice;

        if (undercut) {
            emitir(undercutListeners, {
                itemId,
                name: info.name,
                theirs: platinum,
                mine: info.myPrice,
                type: info.myType,
                rank,
                user: user?.ingameName || "?"
            });
        }
    }
}

export async function startWatching(opts = {}) {
    if (unsubscribe) return true;
    const mio = turno;
    const baja = await subscribeNewOrders((o) => handleOrder(o), opts);
    if (mio !== turno || unsubscribe) {
        baja();
        return !!unsubscribe;
    }
    unsubscribe = baja;
    return true;
}

export function olvidaPrecios() {
    livePrices.clear();
}

export function stopWatching() {
    turno++;
    if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
    }
    livePrices.clear();
}
