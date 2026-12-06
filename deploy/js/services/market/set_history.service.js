const CLAVE = "voidstonks_historial_sets_v3";
const DIA_MS = 86400000;
let carga = null;
let eventosCarga = null;

export function eventosPrime() {
    eventosCarga ??= fetch("assets/json/eventos_prime.json")
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => { eventosCarga = null; return {}; });
    return eventosCarga;
}

function deCache() {
    try {
        const c = JSON.parse(localStorage.getItem(CLAVE));
        return c && Date.now() - c.ts < DIA_MS ? c.datos : null;
    } catch { return null; }
}

export function historialSets() {
    const c = deCache();
    if (c) return Promise.resolve(c);
    carga ??= Promise.all([
        fetch("assets/json/historial_sets.json").then((r) => (r.ok ? r.json() : null)),
        eventosPrime(),
    ]).then(([h, e]) => {
        const d = { h, e: e || {} };
        if (h && Object.keys(d.e).length) try { localStorage.setItem(CLAVE, JSON.stringify({ ts: Date.now(), datos: d })); } catch {}
        return d;
    }).finally(() => { carga = null; });
    return carga;
}
