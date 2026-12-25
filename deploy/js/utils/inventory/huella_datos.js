import { state } from "../../state.js";

const BASES = [
    "setsDatabase", "itemsDatabase", "relicsDatabase", "relicSourcesDatabase", "relicStatusDB",
    "ducatsDatabase", "primeManifest", "weaponDetailsDB", "setDePieza", "activeResurgenceList",
];

const tamano = (base) => {
    if (!base) return 0;
    return base.size ?? Object.keys(base).length;
};

export function huellaDatos(...extra) {
    return [
        state.currentLang,
        state.refinement,
        state.squadSize,
        JSON.stringify(state.primeInventory || {}),
        JSON.stringify(state.inventory || []),
        JSON.stringify([...(state.completedParts || [])]),
        JSON.stringify([...(globalThis.MEMORY_CACHE || [])]),
        ...BASES.flatMap((clave) => [state[clave], tamano(state[clave])]),
        ...extra,
    ];
}

export function mismaHuella(a, b) {
    return !!a && !!b && a.length === b.length && a.every((valor, i) => valor === b[i]);
}
