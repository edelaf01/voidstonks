import { state } from "../../state.js";
import { ORDERS_TEXTS as T } from "../../assets/orders_texts.js";
import { renderOrdersUnderConstruction } from "./ui_orders_wip.js";
import { botonRevisarPrecios } from "./ui_reprice.js";
import { mercadoAlVerse } from "./ui_mercado_visible.js";
import { montaRecordar } from "./ui_orders_recordar.js";
import { preparaVentaArcano } from "./ui_orders_arcanos.js";
import { precioSugerido } from "../../utils/market/precio_reciente.js";
import { applyIcon } from "../../utils/wfm_assets.js";
import { fmtNumero } from "../../utils/formato.js";
import { escucha } from "../../utils/ganchos.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { showLoadingIn } from "../ui_loader.js";
import { creaNodo as el, creaVentana } from "../ui_ventana.js";
import {
    login,
    clearToken,
    isLoggedIn,
    getIngameName,
    getScope,
    getUserSlug,
    getPlatform, wfmPrivado,
    logout as logoutSession
} from "../../services/market/wfm_auth.service.js";
import {
    fetchMyOrders,
    editOrder,
    fetchItemMarket,
    fetchMarketBatch, mercadoDeTodos, getOrdersFilterType, saveOrdersFilterType
} from "../../services/market/wfm_orders.service.js";

const VIEW = {
    LOGIN: "login",
    LOADING: "loading",
    ORDERS: "orders",
    ERROR: "error"
};


const txt = () => T[state.currentLang === "es" ? "es" : "en"];

escucha("wfm:lotes-fallidos", () => {
    globalThis.showToast?.(txt().lotesFallidos, { type: "error", tag: "wfm-lotes" });
});

const ERROR_KEYS = {
    missing_fields: "errMissing",
    invalid_credentials: "errInvalid",
    email_not_found: "errEmail",
    wrong_password: "errPassword",
    rate_limited: "errRate",
    network: "errNetwork",
    server: "errServer",
    unauthorized: "errExpired",
    no_token: "errExpired",
    token_rejected: "errRejected",
    no_saved: "errNoSaved"
};

const view = { current: VIEW.LOGIN, data: null };

let listCtx = null;

let huboSesion = !!getUserSlug();

const FILTER_TESTS = {
    all: () => true,
    sell: (o) => (o.type || "").toLowerCase() === "sell",
    buy: (o) => (o.type || "").toLowerCase() === "buy",
    hidden: (o) => o.visible === false
};

const filters = { type: getOrdersFilterType(Object.keys(FILTER_TESTS)), query: "" };

function plat(value, className) {
    const wrap = el("span", className);
    wrap.append(el("span", "plat-num", String(value)), el("span", "plat-icon-inline"));
    return wrap;
}

function entero(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function field(labelText, input) {
    const wrap = el("div", "orders-field");
    const label = el("label", "orders-label", labelText);
    label.htmlFor = input.id;
    if (!input.id) input.setAttribute("aria-label", labelText);
    wrap.append(label, input);
    return wrap;
}

function message(kind, text, hint) {
    const p = el("p", `orders-msg ${kind}`, text);
    if (hint) p.appendChild(el("span", "orders-msg-hint", hint));
    return p;
}

function stateBlock(icon, text, actionLabel, onAction) {
    const box = el("div", "orders-state");
    box.appendChild(el("div", "orders-state-icon", icon));

    box.appendChild(el("p", "orders-state-text", text));

    if (actionLabel && onAction) {
        const btn = el("button", "orders-btn-ghost", actionLabel);
        btn.type = "button";
        btn.addEventListener("click", onAction);
        box.appendChild(btn);
    }
    return box;
}

function trasLogin(res) {
    if (!res.ok) {
        const hint = res.diag ? `${res.diag.via} / HTTP ${res.diag.v2Status}` : null;
        setView(VIEW.LOGIN, { error: res.error, hint });
        return;
    }
    huboSesion = true;
    renuevaSocket();
    setView(VIEW.LOADING);
    globalThis.renderPrimeInventory?.();
    globalThis.renderArcaneInventory?.();
    loadOrders();
}

const esCaducada = (res) => res?.error === "unauthorized" || res?.error === "no_token";

const renuevaSocket = () => import("../../services/market/wfm_socket.service.js").then((m) => m.renuevaSesion()).catch(() => {});

function sesionCaducada() {
    clearToken();
    setView(VIEW.LOGIN, { error: "unauthorized" });
    globalThis.renderPrimeInventory?.();
    globalThis.renderArcaneInventory?.();
}

const enVuelo = new Set();

async function publicaVenta(item, platinum, quantity, rank = null) {
    const clave = Number.isInteger(rank) ? `${item.itemId}@${rank}` : item.itemId;
    if (enVuelo.has(clave)) return { ok: false, error: "en_curso" };
    enVuelo.add(clave);
    try {
        const link = await import("../../services/market/wfm_link.service.js");
        const previas = await link.yaPublicado({ itemId: item.itemId, slug: item.slug, rank });
        if (!previas.ok) return { ok: false, error: esCaducada(previas) ? "unauthorized" : "sin_ordenes" };
        if (previas.publicado) return { ok: false, error: "ya_publicado" };
        const spec = {
            itemId: item.itemId,
            slug: item.slug,
            platinum,
            quantity
        };
        if (Number.isInteger(rank)) spec.rank = rank;
        const res = await link.createSellOrder(spec);
        return res.error === "unauthorized" ? { ok: false, error: "rechazada" } : res;
    } finally {
        enVuelo.delete(clave);
    }
}

function avisoPublicar(name, error) {
    const t = txt();
    if (error === "en_curso") return `${name} · ${t.invPublishing}`;
    if (error === "ya_publicado") return `${name} · ${t.invAlready}`;
    return error === "sin_ordenes" ? t.errCheckOrders : t.errPublish;
}

function renderLogin(root, errorInfo) {
    const t = txt();
    const card = el("form", "orders-login");

    const head = el("div", "orders-login-head");
    head.append(el("h2", "orders-title", t.title), el("p", "orders-intro", t.intro));
    card.appendChild(head);

    const email = el("input", "orders-input");
    email.type = "email";
    email.id = "wfm-email";
    email.placeholder = t.emailPh;
    email.autocomplete = "username";
    email.required = true;

    const pass = el("input", "orders-input");
    pass.type = "password";
    pass.id = "wfm-pass";
    pass.placeholder = t.passwordPh;
    pass.autocomplete = "current-password";
    pass.required = true;

    const platform = el("select", "orders-input");
    platform.id = "wfm-platform";
    for (const p of ["pc", "ps4", "xbox", "switch", "mobile"]) {
        const opt = el("option", null, p.toUpperCase());
        opt.value = p;
        platform.appendChild(opt);
    }

    card.append(
        field(t.email, email),
        field(t.password, pass),
        field(t.platform, platform)
    );

    if (errorInfo) {
        card.appendChild(message("error", t[ERROR_KEYS[errorInfo.error] || "errInvalid"], errorInfo.hint));
    }

    const submit = el("button", "orders-btn", t.login);
    submit.type = "submit";
    card.appendChild(submit);
    const recordar = montaRecordar(card, submit, trasLogin);

    const disclaimer = el("details", "orders-disclaimer");
    const summary = el("summary", "orders-disclaimer-head", t.privacyShort);
    disclaimer.append(summary, el("p", "orders-disclaimer-body", t.privacy));
    card.appendChild(disclaimer);

    card.addEventListener("submit", async (e) => {
        e.preventDefault();

        submit.disabled = true;
        submit.replaceChildren(el("span", "orders-btn-spinner"), el("span", null, t.loggingIn));
        email.disabled = pass.disabled = platform.disabled = true;

        const res = await login(email.value.trim(), pass.value, platform.value, recordar.marcada());
        pass.value = "";
        trasLogin(res);
    });

    root.appendChild(card);
}

function renderLoading(root) {
    showLoadingIn(root, { label: txt().loadingOrders });
}

function renderError(root, info) {
    const t = txt();
    root.appendChild(sessionBar());
    root.appendChild(stateBlock("!", t[ERROR_KEYS[info?.error] || "errServer"], t.retry, () => {
        setView(VIEW.LOADING);
        loadOrders();
    }));
}

function tabHeader() {
    const t = txt();
    const box = el("div", "orders-about");

    box.appendChild(el("p", "orders-about-what", t.tabWhat));

    const caps = getScope() === "full"
        ? [t.tabCanSell, t.tabCanEdit, t.tabCanClose, t.tabCanWatch]
        : [t.tabCanWatch];

    const list = el("ul", "orders-about-caps");
    for (const c of caps) list.appendChild(el("li", null, c));
    box.appendChild(list);

    return box;
}

function renderOrders(root, orders) {
    const t = txt();
    root.appendChild(sessionBar());
    root.appendChild(tabHeader());
    root.appendChild(el("p", "orders-msg note orders-vivo"));
    pintaVivo();

    if (getScope() === "public") {
        const note = message("note", t.publicNote);
        const relog = el("button", "order-act", t.relogin);
        relog.type = "button";
        relog.addEventListener("click", () => {
            huboSesion = false;
            clearToken();
            setView(VIEW.LOGIN);
        });
        note.appendChild(relog);
        root.appendChild(note);
    }

    const main = el("div", "orders-main");
    const layout = el("div", "orders-layout");
    const panes = el("div", "orders-chips orders-panes");
    layout.dataset.pane = orders.length ? paneActual : "inv";
    for (const [pane, label] of [["orders", `${t.paneOrders} (${orders.length})`], ["inv", t.paneInv]]) {
        const b = el("button", `orders-chip${pane === layout.dataset.pane ? " active" : ""}`, label);
        b.type = "button";
        b.dataset.pane = pane;
        b.setAttribute("aria-pressed", String(pane === layout.dataset.pane));
        b.addEventListener("click", () => {
            layout.dataset.pane = paneActual = pane;
            for (const o of panes.children) {
                o.classList.toggle("active", o === b);
                o.setAttribute("aria-pressed", String(o === b));
            }
        });
        panes.appendChild(b);
    }
    layout.append(panes, main, inventorySection(orders));
    root.appendChild(layout);

    if (!orders.length) {
        const hint = getScope() === "full" ? t.noOrdersHintFull : t.noOrdersHint;
        main.appendChild(stateBlock("○", `${t.noOrders} ${hint}`));
        vigilancia?.stopWatching();
        return;
    }

    let summary = summaryBar(orders);
    main.appendChild(summary);

    const head = el("div", "orders-section-head");
    const count = el("span", "orders-count");
    head.append(el("span", "orders-section-title", t.sectionOrders), count, botonRevisarPrecios(orders, recargaTrasPrecios));
    main.appendChild(head);

    let bar = filterBar(orders, () => paint());
    main.appendChild(bar);

    const list = el("div", "orders-list");
    main.appendChild(list);
    const vigia = mercadoAlVerse((slugs) => loadMarketForList(slugs, list, orders));

    function pintaCuenta(shown = applyFilters(orders)) {
        count.textContent = shown.length === orders.length
            ? String(orders.length)
            : `${shown.length} / ${orders.length}`;
        panes.firstChild.textContent = `${t.paneOrders} (${orders.length})`;
    }

    function paint() {
        const shown = applyFilters(orders);
        pintaCuenta(shown);

        if (!shown.length) {
            list.replaceChildren(stateBlock("○", t.noMatches, t.clearFilters, () => {
                filters.type = "all";
                filters.query = "";
                listCtx?.refreshAggregates();
                paint();
            }));
            return;
        }
        const frag = document.createDocumentFragment();
        for (const o of shown) frag.appendChild(orderCard(o));
        list.replaceChildren(frag);
        vigia.observa(list.children);
    }
    paint();

    listCtx = {
        orders,
        list,
        repaint: paint,
        pintaCuenta,
        refreshAggregates() {
            const nextSummary = summaryBar(orders);
            summary.replaceWith(nextSummary);
            summary = nextSummary;

            const nextBar = filterBar(orders, () => paint());
            bar.replaceWith(nextBar);
            bar = nextBar;
        }
    };
}

function inventorySection(orders) {
    const t = txt();
    const box = el("div", "orders-inv");

    if (getScope() !== "full") {
        box.appendChild(el("span", "orders-section-title", t.sectionInv));
        box.appendChild(el("p", "orders-inv-hint", t.invNeedFull));
        return box;
    }

    const head = el("div", "orders-section-head");
    head.append(el("span", "orders-section-title", t.sectionInv), botonRevisarPrecios(orders, recargaTrasPrecios));
    box.appendChild(head);
    box.appendChild(el("p", "orders-inv-hint", t.invHint));
    const buscar = Object.assign(el("input", "orders-input orders-search"), { type: "search", placeholder: t.searchPh });
    buscar.setAttribute("aria-label", t.searchPh);
    box.appendChild(buscar);

    const body = el("div", "orders-inv-body");
    body.appendChild(el("p", "orders-state-text", t.invLoading));
    box.appendChild(body);
    buscar.addEventListener("input", () => {
        const q = buscar.value.trim().toLowerCase();
        for (const r of body.querySelectorAll(".inv-row")) r.style.display = r.querySelector(".inv-name")?.textContent.toLowerCase().includes(q) ? "" : "none";
    });

    fillInventorySection(body, orders);
    return box;
}

async function fillInventorySection(body, orders) {
    const t = txt();

    const fresco = invFresco;
    invFresco = false;

    let link;
    try {
        link = await import("../../services/market/wfm_link.service.js");
        linkApi = link;
    } catch {
        body.replaceChildren(el("p", "orders-state-text", t.errGeneric));
        return;
    }

    const res = await link.syncInventory(orders);
    if (!res.ok) {
        body.replaceChildren(el("p", "orders-state-text", t.errGeneric));
        return;
    }
    globalThis.renderArcaneInventory?.();

    const frag = document.createDocumentFragment();
    const registra = (slug, n) => [`${t.invRegister} ×${n}`, "ok", () => link.registraSets(slug, n)];

    if (res.stale?.length) {
        frag.appendChild(el("p", "orders-inv-stale-head", t.invStale));
        frag.appendChild(el("p", "orders-inv-hint", t.invStaleHint));
        for (const s of res.stale) frag.appendChild(syncRow(s.name || s.slug, null, [registra(s.slug, s.order.quantity || 1),
            [t.remove, "danger", () => new Promise((resolve) => {
                globalThis.showCustomConfirm(t.confirmDelete, () => resolve(editaDesdeInventario(s.order.id, "delete")));
                document.getElementById("orokin-btn-cancel")?.addEventListener("click", () => resolve(null), { once: true });
                document.querySelector("#orokin-confirm-modal .modal-backdrop")?.addEventListener("click", () => resolve(null), { once: true });
            })]]));
    }
    if (res.mismatched?.length) frag.appendChild(el("p", "orders-inv-stale-head", t.invQtyOff));
    for (const m of res.mismatched || []) frag.appendChild(syncRow(m.name, `${t.invOwned} ×${m.qty} · ${t.invListed} ×${m.order.quantity}`, [
        ...(m.order.quantity > m.qty ? [registra(m.slug, m.order.quantity)] : []),
        [`${t.invFixQty} ×${m.qty}`, "ok", () => editaDesdeInventario(m.order.id, "update", { quantity: m.qty })]]));
    if (res.sinRegistrar) globalThis.showToast?.(`${t.invUnregistered}: ${res.sinRegistrar}`);
    const avisos = (res.stale?.length || 0) + (res.mismatched?.length || 0);
    const pestana = body.closest(".orders-layout")?.querySelector('[data-pane="inv"]');
    if (avisos && pestana) pestana.appendChild(el("span", "orders-pane-alert", String(avisos)));
    if (!res.unlisted?.length) {
        if (!res.stale?.length && !res.mismatched?.length) frag.appendChild(el("p", "orders-state-text", t.invEmpty));
        body.replaceChildren(frag);
        return;
    }

    const slugs = res.unlisted.map(i => i.slug);
    const [ids, market] = await Promise.all([
        link.resolveIds(slugs),
        fetchMarketBatch(slugs, { fresco })
    ]);

    for (const item of res.unlisted) {
        frag.appendChild(sellableRow(item, ids[item.slug], market[item.slug]));
    }
    body.replaceChildren(frag);
}

function sellableRow(item, meta, market) {
    const t = txt();
    const row = el("div", "inv-row");

    const img = el("img", "inv-thumb");
    img.alt = "";
    img.loading = "lazy";
    applyIcon(img, item.name);
    row.appendChild(img);

    const info = el("div", "inv-info");
    info.appendChild(el("span", "inv-name", item.name));
    info.appendChild(el("span", "inv-meta", `${t.invOwned} ×${item.qty}`));
    row.appendChild(info);

    const suggested = precioSugerido(market)?.precio ?? item.referencia ?? null;

    const price = el("input", "inv-price");
    price.type = "number";
    price.min = "1";
    price.setAttribute("aria-label", t.invPrice);
    if (suggested) price.value = String(suggested);
    row.appendChild(price);

    const hint = el("span", "inv-suggested");
    if (suggested) hint.append(el("span", "inv-suggested-label", t.invSuggested), plat(suggested));
    else Object.assign(hint, { textContent: "-", title: t.invNoPrice });
    row.appendChild(hint);

    const btn = el("button", "order-act ok", t.invSell);
    btn.type = "button";

    // WFM needs the itemId, not the slug
    if (!meta?.id) btn.disabled = true;

    const publica = async (asking) => {
        btn.disabled = true;
        btn.textContent = t.invPublishing;

        const res = await publicaVenta({ itemId: meta.id, slug: item.slug }, asking, item.qty);

        if (!res.ok) {
            btn.disabled = false;
            btn.textContent = t.invSell;
            if (esCaducada(res)) sesionCaducada();
            else globalThis.showToast?.(avisoPublicar(item.name, res.error));
            return;
        }

        row.classList.add("is-done");
        row.replaceChildren(el("span", "inv-done", `${item.name} · ${t.invPublished}`));
        globalThis.showToast?.(`${item.name} · ${t.invPublished}`);
    };

    btn.addEventListener("click", () => {
        const asking = entero(price.value);
        if (!asking) {
            price.focus();
            return;
        }
        globalThis.showCustomConfirm(t.confirmPublish
            .replace("{qty}", item.qty)
            .replace("{price}", asking)
            .replace("{name}", () => item.name), () => publica(asking));
    });
    row.appendChild(btn);

    return row;
}

async function editaDesdeInventario(orderId, action, payload) {
    const res = await editOrder(orderId, action, payload);
    if (!res.ok || !listCtx) return res;
    const card = listCtx.list.querySelector(`[data-order="${CSS.escape(orderId)}"]`);
    if (!patchOrder(card, orderId, localPatchFor(action, payload, orderId))) {
        setView(VIEW.LOADING);
        loadOrders();
    }
    return res;
}

function syncRow(name, detail, acciones) {
    const row = el("div", "inv-row is-stale");

    const info = el("div", "inv-info");
    info.appendChild(el("span", "inv-name", name));
    if (detail) info.appendChild(el("span", "inv-meta", detail));
    row.appendChild(info);

    for (const [label, kind, fix] of acciones) {
        const btn = el("button", `order-act ${kind}`, label);
        btn.type = "button";
        btn.addEventListener("click", async () => {
            btn.disabled = true;
            const res = await fix();
            if (esCaducada(res)) {
                sesionCaducada();
                return;
            }
            if (!res?.ok) {
                btn.disabled = false;
                const activo = document.activeElement;
                if (activo === document.body || !activo?.getClientRects().length) btn.focus();
                if (res) globalThis.showToast?.(txt().errEdit);
                return;
            }
            row.remove();
        });
        row.appendChild(btn);
    }

    return row;
}

let linkApi = null;

const marketCache = new Map();
const REFRESCO_MIN_MS = 60 * 1000;
let refrescados = null;
let invFresco = false;
let ultimoRefresco = 0;

function refrescaMercado() {
    if (Date.now() - ultimoRefresco < REFRESCO_MIN_MS) return;
    ultimoRefresco = Date.now();
    refrescados = new Set();
    invFresco = true;
    vigilancia?.olvidaPrecios();
}

async function loadMarketForList(slugs, listEl, orders) {
    const tanda = refrescados;
    const faltan = slugs.filter((s) => !(tanda || marketCache).has(s));
    const vuelca = (data) => {
        if (tanda !== refrescados) return;
        for (const [slug, info] of Object.entries(data)) {
            marketCache.set(slug, info);
            tanda?.add(slug);
        }
        if (listEl.isConnected) for (const card of listEl.querySelectorAll(".order-card")) applyMarketToCard(card);
    };
    if (faltan.length) await mercadoDeTodos(faltan, { fresco: !!tanda, onProgreso: ({ mercados }) => vuelca(mercados) });
    if (!listEl.isConnected) return;

    startLiveWatch(orders);
}

function applyMarketToCard(card) {
    const slug = card.dataset.slug;
    const info = slug && marketCache.get(slug);
    if (!info) return;
    const vivo = card.querySelector(".om-live");
    card.querySelector(".order-market")
        ?.replaceWith(marketSummary(info, card.dataset.type, card.dataset.plat,
            card.dataset.rank ?? null));
    if (vivo) card.querySelector(".order-market")?.appendChild(vivo);
}

let vigilancia = null;
let enVivo = null;

function pintaVivo() {
    const t = txt();
    const texto = { reintentando: t.liveRetrying, parado: t.liveStopped }[enVivo?.estadoEnVivo()] || "";
    for (const p of document.querySelectorAll(".orders-vivo")) {
        p.textContent = texto;
        p.hidden = !texto;
    }
}

async function startLiveWatch(orders) {
    vigilancia = await import("../../services/market/wfm_watch.service.js");
    enVivo = await import("../../services/market/wfm_socket.service.js");
    if (view.current !== VIEW.ORDERS) return;
    const { setWatchlist, startWatching, onUndercut, onDeal, onPrice } = vigilancia;

    setWatchlist(toWatchlist(orders));

    if (!liveHooked) {
        liveHooked = true;
        enVivo.onEstadoEnVivo(pintaVivo);
        pintaVivo();

        onUndercut(({ itemId, name, theirs, mine, type, rank, user }) => {
            const t = txt();
            globalThis.showToast?.(`${t.undercutAlert}: ${name}, ${theirs} pl (${t.yours} ${mine} pl) · ${user}`);
            markCardStale(itemId, type, rank, mine);
        });

        onDeal(({ name, platinum, discount, user }) => {
            const t = txt();
            globalThis.showToast?.(`${t.dealAlert}: ${name}, ${platinum} pl (-${discount}%) · ${user}`);
        });

        onPrice(({ itemId, sell, rank }) => {
            if (sell != null) updateLivePriceBadge(itemId, sell, rank);
        });
    }

    await startWatching({ platform: getPlatform(), crossplay: false });
}

let liveHooked = false;

function toWatchlist(orders) {
    return orders.map(o => {
        const slug = o.itemSlug || o.item?.slug;
        const mkt = slug && marketCache.get(slug);
        const rank = Number(o.itemMaxRank) > 0 ? (Number(o.rank) || 0) : null;
        return {
            itemId: o.itemId,
            median: (rank === null ? mkt?.median : mkt?.reciente?.[rank]?.mediana) ?? null,
            myPrice: o.platinum,
            type: (o.type || "sell").toLowerCase(),
            name: o.itemName || slug || "",
            rank
        };
    });
}

async function refreshWatchlist(orders) {
    try {
        const { setWatchlist } = await import("../../services/market/wfm_watch.service.js");
        setWatchlist(toWatchlist(orders));
    } catch {}
}

function tarjetasDe(itemId, rank) {
    return [...document.querySelectorAll(`.order-card[data-item="${CSS.escape(itemId)}"]`)]
        .filter((card) => (card.dataset.rank ?? "") === String(rank ?? ""));
}

function markCardStale(itemId, type, rank, mine) {
    for (const card of tarjetasDe(itemId, rank)) {
        if (card.dataset.type === type && card.dataset.plat === String(mine)) card.classList.add("is-undercut");
    }
}

function updateLivePriceBadge(itemId, sell, rank) {
    for (const card of tarjetasDe(itemId, rank)) {
        let badge = card.querySelector(".om-live");
        if (!badge) {
            badge = el("span", "om-live");
            card.querySelector(".order-market")?.appendChild(badge);
        }
        badge.textContent = `${txt().live} ${sell} pl`;
        badge.title = txt().liveTitle;
    }
}

function marketSummary(info, type, myPlat, rank = null) {
    const t = txt();
    const box = el("div", "order-market");

    const isBuy = type === "buy";
    const ranked = rank !== null;
    const rows = (!ranked && (isBuy ? info.buy : info.sell)) || [];
    const mine = parseInt(myPlat, 10);
    const delRango = info.reciente?.[rank];
    const median = ranked ? delRango?.mediana : info.median;
    const volume = ranked ? delRango?.volumen : info.volume;

    if (median != null) {
        const m = el("span", "om-stat");
        m.title = ranked ? t.rankMedianTitle : t.medianTitle;
        m.append(el("span", "om-label", t.median), plat(Math.round(median), "om-val"));
        box.appendChild(m);
    }
    if (volume != null) {
        const v = el("span", "om-stat om-vol");
        v.title = ranked ? t.rankVolumeTitle : t.volumeTitle;
        v.append(el("span", "om-label", t.volume), el("span", "om-val", String(volume)));
        box.appendChild(v);
    }

    if (rows.length) {
        const best = rows[0].platinum;
        const b = el("span", "om-stat");
        b.title = t.bestTitle;
        b.append(
            el("span", "om-label", isBuy ? t.bestBuy : t.bestSell),
            plat(best, "om-val")
        );
        box.appendChild(b);

        const depth = el("span", "om-depth");
        depth.title = t.depthTitle;
        for (const o of rows.slice(0, 3)) {
            const chip = plat(o.platinum, "om-depth-item");
            chip.appendChild(el("span", "om-depth-qty", `×${o.quantity}`));
            depth.appendChild(chip);
        }
        box.appendChild(depth);

        if (Number.isFinite(mine)) {
            const good = isBuy ? mine >= best : mine <= best;
            const tag = el("span", `om-tag ${good ? "ok" : "warn"}`,
                good ? t.competitive : t.offMarket);
            tag.title = good ? t.competitiveTitle : (isBuy ? t.offMarketTitleBuy : t.offMarketTitle);
            box.appendChild(tag);

            const diff = mine - best;
            if (diff !== 0) {
                const delta = plat(`${diff > 0 ? "+" : ""}${diff}`,
                    `om-delta ${good ? "ok" : "warn"}`);
                delta.title = (diff > 0 ? t.deltaAbove : t.deltaBelow)
                    .replace("{n}", Math.abs(diff));
                box.appendChild(delta);
            }
        }
    }

    if (!box.childElementCount) box.appendChild(el("span", "om-sample", ranked ? t.noRankSales : t.noListings));
    return box;
}

function summaryBar(orders) {
    const t = txt();
    const acc = { sell: 0, buy: 0 };

    for (const o of orders) {
        const type = (o.type || "").toLowerCase();
        if (type !== "sell" && type !== "buy") continue;
        if (o.visible === false) continue;
        const platinum = Number(o.platinum) || 0;
        const qty = Number(o.quantity) || 0;
        acc[type] += platinum * qty;
    }

    const bar = el("div", "orders-summary");
    const stat = (kind, label, value) => {
        const box = el("div", `os-stat os-${kind}`);
        box.append(plat(fmtNumero(value), "os-val"), el("span", "os-label", label));
        return box;
    };

    bar.append(
        stat("sell", t.totalSell, acc.sell),
        stat("buy", t.totalBuy, acc.buy)
    );
    return bar;
}

function applyFilters(orders) {
    const q = filters.query.trim().toLowerCase();
    const test = FILTER_TESTS[filters.type] || FILTER_TESTS.all;

    return orders.filter((o) => {
        if (!test(o)) return false;
        if (!q) return true;
        const name = (o.itemName || o.itemSlug || o.item?.slug || "").toLowerCase();
        return name.includes(q);
    });
}

function filterBar(orders, onChange) {
    const t = txt();
    const bar = el("div", "orders-filters");

    const counts = {};
    for (const [key, test] of Object.entries(FILTER_TESTS)) {
        counts[key] = orders.filter(test).length;
    }

    const chips = el("div", "orders-chips");
    const defs = [
        ["all", t.filterAll],
        ["sell", t.filterSell],
        ["buy", t.filterBuy],
        ["hidden", t.filterHidden]
    ];

    if (filters.type !== "all" && !counts[filters.type]) saveOrdersFilterType(filters.type = "all");

    for (const [key, label] of defs) {
        if (key !== "all" && !counts[key]) continue;

        const chip = el("button", "orders-chip", `${label} (${counts[key]})`);
        chip.type = "button";
        if (filters.type === key) chip.classList.add("active");
        chip.setAttribute("aria-pressed", String(filters.type === key));
        chip.addEventListener("click", () => {
            saveOrdersFilterType(filters.type = key);
            for (const c of chips.children) {
                c.classList.toggle("active", c === chip);
                c.setAttribute("aria-pressed", String(c === chip));
            }
            onChange();
        });
        chips.appendChild(chip);
    }
    bar.appendChild(chips);

    const search = el("input", "orders-input orders-search");
    search.type = "search";
    search.placeholder = t.searchPh;
    search.setAttribute("aria-label", t.searchPh);
    search.value = filters.query;
    // input, not keyup: on mobile keyup only fires on Enter
    search.addEventListener("input", () => {
        filters.query = search.value;
        onChange();
    });
    bar.appendChild(search);

    return bar;
}

function sessionBar() {
    const t = txt();
    const name = getIngameName() || "-";

    const bar = el("div", "orders-bar");
    bar.appendChild(el("div", "orders-avatar", name.charAt(0).toUpperCase()));

    const identity = el("div", "orders-identity");
    identity.append(
        el("span", "orders-user", name),
        el("span", "orders-status", getScope() === "public" ? t.connectedPublic : t.connected)
    );
    bar.appendChild(identity);

    const actions = el("div", "orders-actions");

    const refresh = el("button", "orders-btn-ghost", t.refresh);
    refresh.type = "button";
    refresh.addEventListener("click", () => {
        refrescaMercado();
        enVivo?.reintentaEnVivo();
        setView(VIEW.LOADING);
        loadOrders();
    });

    const logout = el("button", "orders-btn-ghost danger", t.logout);
    logout.type = "button";
    logout.addEventListener("click", async () => {
        logout.disabled = true;
        await logoutSession();
        huboSesion = false;
        setView(VIEW.LOGIN);
        globalThis.renderPrimeInventory?.();
        globalThis.renderArcaneInventory?.();
    });

    actions.append(refresh, logout);
    bar.appendChild(actions);
    return bar;
}

function orderCard(order) {
    const t = txt();
    const type = (order.type || "").toLowerCase() === "buy" ? "buy" : "sell";

    const card = el("div", `order-card ${type}`);
    if (order.visible === false) card.classList.add("is-hidden");

    const slug = order.itemSlug || order.item?.slug;
    if (slug) card.dataset.slug = slug;
    card.dataset.type = type;
    card.dataset.plat = String(order.platinum ?? "");
    if (order.itemId) card.dataset.item = order.itemId;
    if (order.id) card.dataset.order = order.id;

    const name = order.itemName
        || order.item?.i18n?.[state.currentLang]?.name
        || order.item?.i18n?.en?.name
        || order.itemSlug
        || order.item?.slug
        || "-";

    if (order.itemThumb || slug) {
        const img = el("img", "order-thumb");
        img.alt = "";
        img.loading = "lazy";
        applyIcon(img, name);
        card.appendChild(img);
    }

    const body = el("div", "order-body");

    if (slug) {
        const link = el("a", "order-name", name);
        link.href = `https://warframe.market/items/${encodeURIComponent(slug)}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        body.appendChild(link);
    } else {
        body.appendChild(el("span", "order-name", name));
    }

    const meta = el("div", "order-meta");
    meta.appendChild(el("span", "order-type", type === "buy" ? t.buy : t.sell));
    meta.appendChild(el("span", null, `×${order.quantity ?? "?"}`));

    const maxRank = Number(order.itemMaxRank) || 0;
    if (maxRank > 0) {
        const r = Number(order.rank) || 0;
        card.dataset.rank = String(r);
        const badge = el("span", "order-rank", `${t.rank} ${r}/${maxRank}`);
        badge.title = t.rankTitle;
        if (r >= maxRank) badge.classList.add("is-max");
        meta.appendChild(badge);
    }

    if (order.visible === false) meta.appendChild(el("span", "order-hidden-tag", t.hidden));
    body.appendChild(meta);

    const mkt = slug && marketCache.get(slug);
    body.appendChild(mkt ? marketSummary(mkt, type, card.dataset.plat, card.dataset.rank ?? null) : el("div", "order-market om-loading"));

    card.append(body, plat(order.platinum ?? "?", "order-price"));

    if (getScope() === "full" && order.id) {
        card.appendChild(orderActions(card, order));
    }
    return card;
}

function orderActions(card, order) {
    const t = txt();
    const actions = el("div", "order-actions");

    const mk = (label, className, handler) => {
        const b = el("button", `order-act ${className}`, label);
        b.type = "button";
        b.addEventListener("click", handler);
        return b;
    };

    const total = order.quantity ?? 1;

    actions.append(mk(t.edit, "", () => openEditor(card, order)));

    const isVisible = order.visible !== false;
    actions.appendChild(mk(isVisible ? t.hide : t.show, "toggle", async () => {
        await applyChange(card, order.id, "update", { visible: !isVisible },
            isVisible ? t.hiddenToast : t.shownToast);
    }));

    const esCompra = (order.type || "").toLowerCase() === "buy";

    actions.appendChild(mk(esCompra ? t.bought1 : t.sell1, "ok", () => {
        globalThis.showCustomConfirm(esCompra ? t.confirmBought1 : t.confirmSell1, () => applyChange(card, order.id, "close", { quantity: 1 }));
    }));

    if (total > 1) {
        actions.appendChild(mk(esCompra ? t.boughtAll : t.sellAll, "ok", () => {
            globalThis.showCustomConfirm((esCompra ? t.confirmBoughtAll : t.confirmSellAll).replace("{n}", total),
                () => applyChange(card, order.id, "close", { quantity: total }));
        }));
    }

    actions.appendChild(mk(t.remove, "danger", () => {
        globalThis.showCustomConfirm(t.confirmDelete, () => applyChange(card, order.id, "delete"));
    }));

    return actions;
}

function openEditor(card, order) {
    const t = txt();

    const { caja: modal, cerrar: close, mostrar } = creaVentana(order.itemName || order.itemSlug || "-", t.close);

    const form = el("div", "orders-modal-form");

    const platInput = el("input", "orders-input");
    platInput.type = "number";
    platInput.min = "1";
    platInput.value = order.platinum ?? 1;

    const qty = el("input", "orders-input");
    qty.type = "number";
    qty.min = "1";
    qty.value = order.quantity ?? 1;

    form.append(field(t.yourPrice, platInput), field(t.amount, qty));

    const maxRank = Number(order.itemMaxRank) || 0;
    let rankSelect = null;
    if (maxRank > 0) {
        rankSelect = el("select", "orders-input");
        for (let r = 0; r <= maxRank; r++) {
            let label = String(r);
            if (r === 0) label = t.rankUnranked;
            else if (r === maxRank) label = `${r} (${t.rankMax})`;
            const opt = el("option", null, label);
            opt.value = String(r);
            rankSelect.appendChild(opt);
        }
        rankSelect.value = String(Number(order.rank) || 0);
        form.appendChild(field(t.rank, rankSelect));
    }

    modal.appendChild(form);

    const marketBox = el("div", "orders-market");
    marketBox.appendChild(el("p", "orders-state-text", t.loadingMarket));
    modal.appendChild(marketBox);

    const foot = el("div", "orders-modal-foot");
    const save = el("button", "orders-btn", t.save);
    save.type = "button";
    const cancel = el("button", "orders-btn-ghost", t.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", close);
    foot.append(cancel, save);
    modal.appendChild(foot);

    save.addEventListener("click", async () => {
        const patch = {};
        const p = entero(platInput.value);
        const q = entero(qty.value);
        if (!p || !q) {
            (p ? qty : platInput).focus();
            globalThis.showToast?.(t.invalidNumber);
            return;
        }
        if (p !== order.platinum) patch.platinum = p;
        if (q !== order.quantity) patch.quantity = q;

        if (rankSelect) {
            const r = parseInt(rankSelect.value, 10);
            // rank 0 is a real value: compare against normalized current rank so it is not sent twice
            if (r >= 0 && r <= maxRank && r !== (Number(order.rank) || 0)) patch.rank = r;
        }

        close();
        if (!Object.keys(patch).length) return;
        await applyChange(card, order.id, "update", patch);
    });

    mostrar(platInput);
    platInput.select();

    const marketRank = () => (rankSelect ? parseInt(rankSelect.value, 10) : null);
    loadMarket(marketBox, order, platInput, marketRank());

    if (rankSelect) {
        rankSelect.addEventListener("change", () => {
            marketBox.replaceChildren(el("p", "orders-state-text", t.loadingMarket));
            loadMarket(marketBox, order, platInput, marketRank());
        });
    }
}

async function loadMarket(box, order, priceInput, rank = null) {
    const t = txt();
    const slug = order.itemSlug || order.item?.slug;
    if (!slug) {
        box.replaceChildren(el("p", "orders-state-text", t.noListings));
        return;
    }

    const token = {};
    box._loadToken = token;

    const res = await fetchItemMarket(slug, rank);
    if (box._loadToken !== token) return;

    if (!res.ok || !res.market) {
        box.replaceChildren(el("p", "orders-state-text", t.noListings));
        return;
    }
    const m = res.market;
    box.replaceChildren();

    box.appendChild(el("div", "orders-section-title", t.marketTitle));

    const stats = el("div", "market-stats");
    const stat = (label, value) => {
        const b = el("div", "market-stat");
        const val = typeof value === "string"
            ? el("span", "market-stat-value", value)
            : value;
        b.append(el("span", "market-stat-label", label), val);
        return b;
    };
    if (m.median != null) stats.appendChild(stat(t.median, plat(m.median, "market-stat-value")));
    if (m.avg != null) stats.appendChild(stat(t.avgPrice, plat(Math.round(m.avg), "market-stat-value")));
    if (m.volume != null) stats.appendChild(stat(t.volume, String(m.volume)));
    if (m.min != null && m.max != null) {
        stats.appendChild(stat(t.range, plat(`${m.min}–${m.max}`, "market-stat-value")));
    }
    if (stats.childElementCount) box.appendChild(stats);

    const isBuy = (order.type || "").toLowerCase() === "buy";
    const best = isBuy ? m.buy?.[0]?.platinum : m.sell?.[0]?.platinum;
    const quick = el("div", "market-quick");

    if (best != null) {
        const target = isBuy ? best + 1 : best - 1;
        if (target > 0) {
            const b = el("button", "order-act", `${isBuy ? t.outbid : t.undercut} `);
            b.type = "button";
            b.appendChild(plat(target, "order-act-plat"));
            b.addEventListener("click", () => { priceInput.value = target; priceInput.focus(); });
            quick.appendChild(b);
        }
    }
    if (m.median != null) {
        const median = Math.round(m.median);
        const b = el("button", "order-act", `${t.matchMedian} `);
        b.type = "button";
        b.appendChild(plat(median, "order-act-plat"));
        b.addEventListener("click", () => { priceInput.value = median; priceInput.focus(); });
        quick.appendChild(b);
    }
    if (quick.childElementCount) box.appendChild(quick);

    const rows = isBuy ? m.buy : m.sell;
    box.appendChild(el("div", "orders-section-title", isBuy ? t.onlineBuy : t.onlineSell));

    if (!rows?.length) {
        box.appendChild(el("p", "orders-state-text", t.noListings));
        return;
    }
    const list = el("div", "market-listings");
    for (const o of rows) {
        const row = el("div", "market-row");
        row.append(
            el("span", `market-dot ${o.status === "ingame" ? "ingame" : "online"}`),
            el("span", "market-user", o.user),
            el("span", "market-qty", `x${o.quantity}`),
            plat(o.platinum, "market-plat")
        );
        list.appendChild(row);
    }
    box.appendChild(list);
}

function patchOrder(card, orderId, patch) {
    if (!listCtx || patch === undefined || (card && !card.isConnected)) return false;

    const i = listCtx.orders.findIndex(o => o.id === orderId);
    if (i === -1) return false;

    let repinta = false;
    if (patch === null) {
        listCtx.orders.splice(i, 1);
        if (!listCtx.orders.length) return false;
        card?.remove();
    } else {
        const next = { ...listCtx.orders[i], ...patch };
        listCtx.orders[i] = next;

        card?.replaceWith(orderCard(next));

        repinta = !FILTER_TESTS[filters.type]?.(next);
    }

    const tipo = filters.type;
    listCtx.refreshAggregates();
    if (repinta || filters.type !== tipo || !listCtx.list.childElementCount) listCtx.repaint();
    else listCtx.pintaCuenta();
    refreshWatchlist(listCtx.orders);
    return true;
}

async function applyChange(card, orderId, action, payload, okToast) {
    const t = txt();
    card.classList.add("is-busy");

    const res = await editOrder(orderId, action, payload);
    card.classList.remove("is-busy");

    if (!res.ok) {
        if (esCaducada(res)) {
            sesionCaducada();
            return;
        }
        const err = el("p", "orders-msg error", t.errEdit);
        card.appendChild(err);
        setTimeout(() => err.remove(), 3000);
        return;
    }
    if (okToast) globalThis.showToast?.(okToast);

    if (patchOrder(card, orderId, localPatchFor(action, payload, orderId))) return;

    setView(VIEW.LOADING);
    loadOrders();
}

function localPatchFor(action, payload, orderId) {
    if (action === "update") return { ...payload };
    if (action === "delete") return null;

    if (action === "close") {
        const order = listCtx?.orders.find(o => o.id === orderId);
        if (!order) return undefined;
        const left = (Number(order.quantity) || 0) - (Number(payload?.quantity) || 0);
        // WFM closes the order when the last unit sells
        return left > 0 ? { quantity: left } : null;
    }
    return undefined;
}

const RENDERERS = {
    [VIEW.LOGIN]: renderLogin,
    [VIEW.LOADING]: renderLoading,
    [VIEW.ORDERS]: renderOrders,
    [VIEW.ERROR]: renderError
};

function setView(next, data = null) {
    view.current = next;
    view.data = data;
    if (next === VIEW.LOGIN) {
        turnoSesion++;
        vigilancia?.stopWatching();
        if (enVivo) renuevaSocket();
    }

    const root = document.getElementById("orders-content");
    if (!root) return;

    listCtx = null;

    root.replaceChildren();
    (RENDERERS[next] || renderLogin)(root, data);
}

const ESPERA_FRENO_MS = 130 * 1000;
let turnoSesion = 0;

function recargaTrasPrecios(frenado) {
    if (view.current === VIEW.LOGIN) return;
    loadOrders(frenado ? 2 : 0);
}

async function loadOrders(intentosTrasFreno = 0) {
    const previos = view.data;
    const turno = turnoSesion;
    const res = await fetchMyOrders();
    if (turno !== turnoSesion) return;

    if (!res.ok) {
        if (res.error === "unauthorized" || res.error === "no_token") {
            clearToken();
            setView(VIEW.LOGIN, res.error === "unauthorized" || huboSesion ? { error: "unauthorized" } : null);
            return;
        }
        if (intentosTrasFreno > 0 && view.current === VIEW.ORDERS) {
            if (intentosTrasFreno > 1) setTimeout(() => {
                if (view.current === VIEW.ORDERS && view.data === previos) loadOrders(intentosTrasFreno - 1);
            }, ESPERA_FRENO_MS);
            return;
        }
        setView(VIEW.ERROR, { error: res.error });
        return;
    }
    huboSesion = true;
    setView(VIEW.ORDERS, res.orders);
}

let paneActual = "orders";

state.subscribe?.("currentLang", () => {
    const root = document.getElementById("orders-content");
    if (!root?.childElementCount) return;
    if (!wfmPrivado()) {
        renderOrdersUnderConstruction(root);
        return;
    }
    const campos = () => ["wfm-email", "wfm-pass", "wfm-platform"].map((id) => document.getElementById(id));
    const antes = view.current === VIEW.LOGIN ? campos() : [];
    if (antes[0]?.disabled) return;
    setView(view.current, view.data);
    if (antes.length) campos().forEach((c, i) => {
        if (c && antes[i]) c.value = antes[i].value;
    });
});

export function initOrdersTab() {
    const root = document.getElementById("orders-content");
    if (!root) return;
    if (wfmPrivado()) loadOrders(); else renderOrdersUnderConstruction(root);
}

export function isSetListed(slug) {
    return linkApi?.isListed(slug) ?? false;
}

export function isArcaneListed(slug, rank = null) {
    return isLoggedIn() && (linkApi?.isOrderListed(slug, rank) ?? false);
}

export function canPublishToWfm() {
    return isLoggedIn() && getScope() === "full";
}

export async function sellArcaneFromInventory(spec) {
    const t = txt();
    if (!spec?.slug) return;
    if (!isLoggedIn()) {
        openSessionWarning(huboSesion ? t.errExpired : t.sellNoSession, t.sellNoSessionHint);
        return;
    }
    if (getScope() !== "full") {
        openSessionWarning(t.sellPublicSession, t.sellNoSessionHint);
        return;
    }
    const link = await import("../../services/market/wfm_link.service.js");
    linkApi = link;
    await preparaVentaArcano(spec, {
        t,
        link,
        fetchMarketBatch,
        esCaducada,
        sesionCaducada,
        openSessionWarning,
        avisoPublicar,
        openSellModal,
    });
}

export async function sellSetFromInventory(setName) {
    const t = txt();
    if (!setName) return;

    if (!isLoggedIn()) {
        openSessionWarning(huboSesion ? t.errExpired : t.sellNoSession, t.sellNoSessionHint);
        return;
    }
    if (getScope() !== "full") {
        openSessionWarning(t.sellPublicSession, t.sellNoSessionHint);
        return;
    }

    const { getSlug } = await import("../../utils/slugs.utils.js");
    const slug = getSlug(setName + " Set");

    const link = await import("../../services/market/wfm_link.service.js");
    linkApi = link;

    const previas = await link.yaPublicado({ slug });
    if (esCaducada(previas)) {
        sesionCaducada();
        openSessionWarning(t.errExpired, t.sellNoSessionHint);
        return;
    }
    if (!previas.ok || previas.publicado) {
        globalThis.showToast?.(avisoPublicar(setName, previas.ok ? "ya_publicado" : "sin_ordenes"));
        return;
    }

    const [ids, market] = await Promise.all([
        link.resolveIds([slug]),
        fetchMarketBatch([slug])
    ]);

    const meta = ids[slug];
    if (!meta?.id) {
        globalThis.showToast?.(t.errPublish);
        return;
    }

    openSellModal({
        name: `${setName} Set`,
        slug,
        itemId: meta.id,
        thumb: meta.thumb,
        suggested: market[slug]?.median != null ? Math.round(market[slug].median) : null
    });
}

function openSessionWarning(text, hint) {
    const t = txt();

    const { caja: modal, cerrar: close, mostrar } = creaVentana(t.sellConfirmTitle, t.close);

    modal.appendChild(message("note", text, hint));

    const foot = el("div", "orders-modal-foot");
    const cancel = el("button", "orders-btn-ghost", t.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", close);

    const go = el("button", "orders-btn", text === t.errExpired ? t.enter : t.goToOrders);
    go.type = "button";
    go.addEventListener("click", () => {
        close();
        globalThis.switchTab?.("orders");
    });

    foot.append(cancel, go);
    modal.appendChild(foot);

    mostrar(go);
}

function openSellModal(item) {
    const t = txt();
    const opciones = Array.isArray(item.rankOptions) && item.rankOptions.length ? item.rankOptions : null;
    let chosenRank = opciones
        ? (Number.isInteger(item.rank) ? item.rank : opciones[0].rank)
        : (Number.isInteger(item.rank) ? item.rank : null);
    const titulo = opciones?.length === 1
        ? `${t.sellConfirmTitle}: ${item.name} · R${chosenRank}`
        : `${t.sellConfirmTitle}: ${item.name}`;

    const { caja: modal, cerrar: close, mostrar } = creaVentana(titulo, t.close);

    modal.appendChild(message("note", t.sellConfirmWarn));

    const form = el("div", "orders-modal-form");

    const price = el("input", "orders-input");
    price.type = "number";
    price.min = "1";
    if (item.suggested) price.value = String(item.suggested);

    const qty = el("input", "orders-input");
    qty.type = "number";
    qty.min = "1";
    qty.value = String(item.defaultQty || 1);

    const hint = el("p", "orders-inv-hint");
    const pintaHint = (sugerido) => {
        if (sugerido) {
            hint.replaceChildren(document.createTextNode(`${t.invSuggested}: `), plat(sugerido));
        } else {
            hint.textContent = t.invNoPrice;
        }
    };
    pintaHint(item.suggested);

    if (opciones && opciones.length > 1) {
        const rankSel = el("select", "orders-input");
        for (const op of opciones) {
            const opt = el("option", null, op.label);
            opt.value = String(op.rank);
            if (op.rank === chosenRank) opt.selected = true;
            rankSel.appendChild(opt);
        }
        rankSel.addEventListener("change", () => {
            const sel = opciones.find((o) => o.rank === Number(rankSel.value)) || opciones[0];
            chosenRank = sel.rank;
            price.value = sel.suggested ? String(sel.suggested) : "";
            qty.value = String(sel.qty || 1);
            pintaHint(sel.suggested);
        });
        form.append(field(t.rank, rankSel));
    }

    form.append(field(t.invPrice, price), field(t.amount, qty));
    modal.appendChild(form);
    modal.appendChild(hint);

    const foot = el("div", "orders-modal-foot");
    const cancel = el("button", "orders-btn-ghost", t.cancel);
    cancel.type = "button";
    cancel.addEventListener("click", close);
    const publish = el("button", "orders-btn", t.sellConfirmBtn);
    publish.type = "button";

    publish.addEventListener("click", async () => {
        const asking = entero(price.value);
        if (!asking) {
            price.focus();
            return;
        }
        const amount = entero(qty.value);
        if (!amount) {
            qty.focus();
            return;
        }
        publish.disabled = true;
        publish.textContent = t.invPublishing;

        const res = await publicaVenta(item, asking, amount, chosenRank);

        if (!res.ok) {
            publish.disabled = false;
            publish.textContent = t.sellConfirmBtn;
            if (esCaducada(res)) {
                close();
                sesionCaducada();
                openSessionWarning(t.errExpired, t.sellNoSessionHint);
                return;
            }
            globalThis.showToast?.(avisoPublicar(item.name, res.error));
            return;
        }

        close();
        globalThis.showToast?.(`${item.name} · ${t.invPublished}`);
        globalThis.renderPrimeInventory?.();
        globalThis.renderArcaneInventory?.();
    });

    foot.append(cancel, publish);
    modal.appendChild(foot);

    mostrar(price);
    price.select();
}

exposeGlobals(
    { initOrdersTab, isSetListed, isArcaneListed, canPublishToWfm, sellSetFromInventory, sellArcaneFromInventory },
    "ui.components/market/ui_orders.js"
);
