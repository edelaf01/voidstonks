const cargas = new Map();

async function pideJson(ruta) {
    const res = await fetch(ruta);
    if (!res.ok) throw new Error(`HTTP Error: ${res.status}`);
    return res.json();
}

export function sueltaJson(ruta) {
    cargas.delete(ruta);
}

export function cargaJson(ruta) {
    if (!cargas.has(ruta)) {
        cargas.set(ruta, pideJson(ruta).catch((e) => {
            sueltaJson(ruta);
            console.warn(`No se pudo cargar ${ruta}:`, e);
            throw e;
        }));
    }
    return cargas.get(ruta);
}
