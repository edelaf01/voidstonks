export const PALABRAS_IDIOMA = {
    en: ["INVENTORY", "RELIC", "REWARDS", "TRADE", "BLUEPRINT"],
    es: ["INVENTARIO", "RELIQUIA", "RECOMPENSAS", "INTERCAMBIO", "PLANO"],
};

export function nuevoEstadoIdioma() {
    return { en: 0, es: 0, detectado: null };
}

export function votaIdioma(estado, texto) {
    if (estado.detectado) return estado;
    const palabras = new Set(
        String(texto ?? "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().split(/[^A-Z]+/),
    );
    if (PALABRAS_IDIOMA.en.some((p) => palabras.has(p))) estado.en++;
    if (PALABRAS_IDIOMA.es.some((p) => palabras.has(p))) estado.es++;
    if (estado.en + estado.es >= 3 && Math.abs(estado.en - estado.es) >= 2) {
        estado.detectado = estado.en > estado.es ? "en" : "es";
    }
    return estado;
}
