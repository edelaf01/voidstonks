import { state } from "../state.js";

const REGIONES = { es: "es-ES", en: "en-US" };

const formatos = new Map();

function formatoNumero(lang, opciones) {
    const clave = opciones ? lang + JSON.stringify(opciones) : lang;
    if (!formatos.has(clave)) formatos.set(clave, new Intl.NumberFormat(REGIONES[lang], opciones));
    return formatos.get(clave);
}

export function fmtNumero(n, opciones, lang = state.currentLang) {
    return formatoNumero(lang, opciones).format(Number(n));
}

export function fmtFecha(valor, opciones, lang = state.currentLang) {
    return new Date(valor).toLocaleString(REGIONES[lang], opciones);
}

export function fmtRestante(ms, { dias = true, segundos = true, desde = "m", relleno = false } = {}) {
    const total = Math.max(0, segundos ? Math.floor(ms / 1000) : Math.round(ms / 60000) * 60);
    const d = dias ? Math.floor(total / 86400) : 0;
    const h = Math.floor((total - d * 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    const cola = segundos ? ` ${s}s` : "";
    if (h > 0 || desde === "h") return `${h}h ${relleno ? String(m).padStart(2, "0") : m}m${cola}`;
    if (m > 0 || desde !== "s") return `${m}m${cola}`;
    return `${s}s`;
}
