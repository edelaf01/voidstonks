import { cargaJson } from "../../repositories/json.repository.js";

const CLAVE = "voidstonks_historial_sets_v3";
const DIA_MS = 86400000;

function deCache() {
    try {
        const c = JSON.parse(localStorage.getItem(CLAVE));
        return c && Date.now() - c.ts < DIA_MS ? c.datos : null;
    } catch { return null; }
}

export function historialSets() {
    const c = deCache();
    if (c) return Promise.resolve(c);
    return Promise.all([
        cargaJson("assets/json/historial_sets.json"),
        cargaJson("assets/json/eventos_prime.json").catch(() => ({})),
    ]).then(([h, e]) => {
        const d = { h, e: e || {} };
        if (h && Object.keys(d.e).length) try { localStorage.setItem(CLAVE, JSON.stringify({ ts: Date.now(), datos: d })); } catch {}
        return d;
    });
}
