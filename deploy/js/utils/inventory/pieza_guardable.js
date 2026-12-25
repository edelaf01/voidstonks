const RELIQUIA = /^(?:(?:LITH|MESO|NEO|AXI|OMNIA|VANGUARD)\s+[A-Z]{1,2}\d{1,2}|REQUIEM\s+(?:[IVX]+|ETERNA|[A-Z]{1,2}\d{1,2}))(?:\s+(?:INTACT|EXCEPTIONAL|FLAWLESS|RADIANT))?(?:\s+RELIC)?(?:\s+\(?(?:INTACT|EXCEPTIONAL|FLAWLESS|RADIANT)\)?)?$/i;
const RECURSO = /^(?:\d[\d.,]*\s*[X×]?\s*)?(?:KUVA|ENDO|CREDITS?|DUCATS?|RIVEN\s+SLIVERS?|VOID\s+TRACES?|REFINED\s+VOID\s+TRACES?)(?:\s*[X×]?\s*\d[\d.,]*)?$/i;

export function esReliquia(nombre) {
    return typeof nombre === "string" && RELIQUIA.test(nombre.trim());
}

export function esPiezaGuardable(nombre) {
    if (typeof nombre !== "string") return false;
    const limpio = nombre.trim();
    return Boolean(limpio) && !esReliquia(limpio) && !RECURSO.test(limpio) && !/^AYATAN\b/i.test(limpio);
}

export function separaReliquias(partes, reliquias = []) {
    const sinRefinar = (nombre) => nombre.trim().replace(/\s+(?:RELIC|\(?(?:INTACT|EXCEPTIONAL|FLAWLESS|RADIANT)\)?)(?=\s|$)/gi, "");
    const clave = (nombre) => sinRefinar(nombre).toUpperCase();
    const conocidas = new Set(reliquias.map((r) => clave(r.name)));
    const piezas = {};
    const rescatadas = new Map();
    let ignoradas = 0;
    for (const [nombre, cantidad] of Object.entries(partes)) {
        if (esPiezaGuardable(nombre)) piezas[nombre] = cantidad;
        else if (!esReliquia(nombre)) ignoradas++;
        else if (cantidad > 0 && !conocidas.has(clave(nombre))) {
            const previa = rescatadas.get(clave(nombre));
            if (previa) previa.count += cantidad;
            else rescatadas.set(clave(nombre), { name: sinRefinar(nombre), count: cantidad });
        }
    }
    return { piezas, reliquias: [...reliquias, ...rescatadas.values()], ignoradas };
}
