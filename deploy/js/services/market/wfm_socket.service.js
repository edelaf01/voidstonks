import { getToken } from "./wfm_auth.service.js";

const WS_URL = "wss://ws.warframe.market/socket";
const SUBPROTOCOL = "wfm";
const CLAVE_VETO = "vs_wfm_socket_veto";
const ESPERAS_MS = [1, 5, 15, 60].map((m) => m * 60 * 1000);
const CONEXION_ESTABLE_MS = 5 * 60 * 1000;

const ROUTES = {
    SIGN_IN: "@wfm|cmd/auth/signIn",
    SIGN_IN_OK: "@wfm|cmd/auth/signIn:ok",
    SIGN_IN_ERR: "@wfm|cmd/auth/signIn:error",
    SUB_ORDERS: "@wfm|cmd/subscribe/newOrders",
    UNSUB_ORDERS: "@wfm|cmd/unsubscribe/newOrders",
    NEW_ORDER: "@wfm|event/subscriptions/newOrder"
};

let socket = null;
let signedIn = false;
let conectando = null;
let tokenUsado = null;
const orderListeners = new Set();
let subscribedOrders = false;
let subPayload = null;
let vetoHasta = 0;
let intentos = 0;
let ultimoIntento = 0;
let reintento = null;
let estadoVivo = "inactivo";
const estadoListeners = new Set();

function ponEstado(nuevo) {
    if (estadoVivo === nuevo) return;
    estadoVivo = nuevo;
    for (const fn of estadoListeners) {
        try {
            fn(nuevo);
        } catch {}
    }
}

export function estadoEnVivo() {
    return estadoVivo;
}

export function onEstadoEnVivo(fn) {
    estadoListeners.add(fn);
    return () => estadoListeners.delete(fn);
}

function cancelaReintento() {
    clearTimeout(reintento);
    reintento = null;
}

function programaReintento() {
    if (reintento || !orderListeners.size) return;
    if (intentos >= ESPERAS_MS.length) {
        ponEstado("parado");
        return;
    }
    const espera = Math.max(ESPERAS_MS[intentos], vetoHasta - Date.now()) + 500;
    intentos++;
    reintento = setTimeout(() => {
        reintento = null;
        conectaYSuscribe();
    }, espera);
    reintento?.unref?.();
    ponEstado("reintentando");
}

export function reintentaEnVivo() {
    if (subscribedOrders || !orderListeners.size || Date.now() - ultimoIntento < ESPERAS_MS[0]) return;
    cancelaReintento();
    intentos = 0;
    olvidaVeto();
    conectaYSuscribe();
}

export function renuevaSesion() {
    if (socket?.readyState !== WebSocket.OPEN || (getToken() || null) === tokenUsado) return;
    const viejo = socket;
    socket = null;
    signedIn = false;
    subscribedOrders = false;
    try { viejo.close(); } catch {}
    if (orderListeners.size) conectaYSuscribe();
}

async function conectaYSuscribe() {
    const abierto = await conecta();
    if (subscribedOrders || !orderListeners.size) return;
    if (abierto) {
        try {
            socket.send(JSON.stringify({
                route: ROUTES.SUB_ORDERS,
                id: "suborders",
                payload: subPayload
            }));
            subscribedOrders = true;
            cancelaReintento();
            ponEstado("vivo");
            return;
        } catch {}
    }
    programaReintento();
}

function handleMessage(raw) {
    let msg;
    try {
        msg = JSON.parse(raw);
    } catch {
        return;
    }

    if (msg.route === ROUTES.NEW_ORDER && msg.payload) {
        for (const fn of orderListeners) {
            try {
                fn(msg.payload);
            } catch {}
        }
    }
}

export async function subscribeNewOrders(fn, opts = {}) {
    const { platform = "pc", crossplay = false } = opts;
    orderListeners.add(fn);

    if (!subscribedOrders) {
        // wfm requires unsubscribe to repeat the exact subscribe payload
        subPayload = { platform, crossplay };
        await conectaYSuscribe();
    }

    return () => {
        orderListeners.delete(fn);
        if (orderListeners.size) return;
        cancelaReintento();
        ponEstado("inactivo");
        if (subscribedOrders && socket?.readyState === WebSocket.OPEN) {
            try {
                socket.send(JSON.stringify({
                    route: ROUTES.UNSUB_ORDERS,
                    id: "unsuborders",
                    payload: subPayload
                }));
                //TODO handle the catch
            } catch {}
            subscribedOrders = false;
            subPayload = null;
        }
    };
}

function vetado() {
    if (!vetoHasta) {
        try { vetoHasta = Number(localStorage.getItem(CLAVE_VETO)) || 0; } catch {}
    }
    if (vetoHasta - Date.now() > ESPERAS_MS.at(-1)) olvidaVeto();
    return Date.now() < vetoHasta;
}

function olvidaVeto() {
    vetoHasta = 0;
    try { localStorage.removeItem(CLAVE_VETO); } catch {}
}

function veta() {
    vetoHasta = Date.now() + ESPERAS_MS[Math.min(intentos, ESPERAS_MS.length - 1)];
    try { localStorage.setItem(CLAVE_VETO, String(vetoHasta)); } catch {}
}

async function conecta() {
    if (socket?.readyState === WebSocket.OPEN) return true;
    if (conectando) return conectando;
    const mio = connect();
    conectando = mio;
    try {
        return await mio;
    } finally {
        if (conectando === mio) conectando = null;
    }
}

async function connect() {
    if (vetado()) return false;
    ultimoIntento = Date.now();

    if (socket && socket.readyState !== WebSocket.CLOSED) {
        const viejo = socket;
        socket = null;
        try { viejo.close(); } catch {}
    }

    return new Promise((resolve) => {
        let settled = false;
        const done = (ok) => {
            if (settled) return;
            settled = true;
            resolve(ok);
        };

        let abierto = false;
        let abiertoEn = 0;
        let ws;
        try {
            ws = new WebSocket(WS_URL, [SUBPROTOCOL]);
        } catch {
            veta();
            done(false);
            return;
        }
        socket = ws;
        const falla = () => {
            if (!abierto && socket === ws) veta();
            done(false);
        };

        const timeout = setTimeout(() => {
            falla();
            try { ws.close(); } catch {}
        }, 8000);

        ws.addEventListener("message", (e) => {
            const raw = String(e.data);
            handleMessage(raw);

            let route = null;
            try {
                route = JSON.parse(raw).route;
            } catch {
                return;
            }

            if (route === ROUTES.SIGN_IN_OK) signedIn = true;
            else if (route === ROUTES.SIGN_IN_ERR) signedIn = false;
        });

        ws.addEventListener("open", () => {
            abierto = true;
            abiertoEn = Date.now();
            clearTimeout(timeout);

            const token = getToken();
            tokenUsado = token || null;
            if (token) {
                try {
                    ws.send(JSON.stringify({
                        route: ROUTES.SIGN_IN,
                        id: "signin",
                        payload: { token }
                    }));
                } catch {}
            }
            done(true);
        });

        ws.addEventListener("close", () => {
            signedIn = false;
            clearTimeout(timeout);
            falla();
            if (!abierto || socket !== ws) return;
            if (Date.now() - abiertoEn >= CONEXION_ESTABLE_MS) intentos = 0;
            subscribedOrders = false;
            programaReintento();
        });

        ws.addEventListener("error", () => {
            clearTimeout(timeout);
            falla();
        });
    });
}

export function closeSocket() {
    signedIn = false;
    subscribedOrders = false;
    orderListeners.clear();
    conectando = null;
    cancelaReintento();
    intentos = 0;
    olvidaVeto();
    ponEstado("inactivo");
    if (socket) {
        const s = socket;
        socket = null;
        try { s.close(); } catch {}
    }
}
