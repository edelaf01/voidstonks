// stacks multiple crops into a single canvas to pay PaddleOCR detection cost once

const ALTO_MAXIMO = 6000;

const ESCALA = 1.5;

export function montaTiras(fuente, tiras, { escala = ESCALA, hueco = 10, fondo = "#0a0e16", columnas = 1, huecoX = Math.max(hueco, 28) } = {}) {
    if (!tiras?.length) return [];
    const cols = Math.max(1, Math.min(Math.floor(columnas) || 1, tiras.length));
    const alto = (t) => Math.max(1, Math.round(t.sh * escala));
    const anchoCelda = Math.max(1, ...tiras.map((t) => Math.round(t.sw * escala)));

    const filas = [];
    for (let i = 0; i < tiras.length; i += cols) {
        const items = tiras.slice(i, i + cols);
        filas.push({ items, h: Math.max(...items.map(alto)) });
    }

    const grupos = [];
    let actual = [], acumulado = 0;
    for (const fila of filas) {
        if (actual.length && acumulado + hueco + fila.h > ALTO_MAXIMO) {
            grupos.push(actual); actual = []; acumulado = 0;
        }
        actual.push(fila);
        acumulado += (actual.length > 1 ? hueco : 0) + fila.h;
    }
    if (actual.length) grupos.push(actual);

    return grupos.map((grupo) => {
        const total = grupo.reduce((s, f, i) => s + f.h + (i ? hueco : 0), 0);
        const canvas = document.createElement("canvas");
        canvas.width = cols === 1 ? anchoCelda : cols * anchoCelda + (cols - 1) * huecoX;
        canvas.height = total;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.imageSmoothingEnabled = true;
        // gaps use the game background color because a jump to white is detected as text
        ctx.fillStyle = fondo;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const tramos = [];
        let y = 0;
        for (const fila of grupo) {
            fila.items.forEach((tira, c) => {
                const x = c * (anchoCelda + huecoX);
                const w = Math.round(tira.sw * escala);
                const h = alto(tira);
                ctx.drawImage(fuente, tira.sx, tira.sy, tira.sw, tira.sh, x, y, w, h);
                tramos.push(cols === 1 ? { clave: tira.clave, y, h } : { clave: tira.clave, x, y, w, h });
            });
            y += fila.h + hueco;
        }
        return { canvas, tramos };
    });
}

export function repartePorTramos(lineas, tramos) {
    const salida = new Map(tramos.map((t) => [t.clave, []]));
    for (const linea of lineas) {
        const cx = linea.box.x + linea.box.width / 2;
        const cy = linea.box.y + linea.box.height / 2;
        let mejor = null, mejorDist = Infinity;
        for (const t of tramos) {
            const dy = cy < t.y ? t.y - cy : (cy > t.y + t.h ? cy - (t.y + t.h) : 0);
            const dx = t.x == null ? 0 : (cx < t.x ? t.x - cx : (cx > t.x + t.w ? cx - (t.x + t.w) : 0));
            const dist = dx + dy;
            if (dist < mejorDist) { mejorDist = dist; mejor = t; }
            if (dist === 0) break;
        }
        if (mejor) salida.get(mejor.clave).push(linea);
    }
    for (const lista of salida.values()) {
        lista.sort((a, b) => Math.abs(a.box.y - b.box.y) < Math.min(a.box.height, b.box.height) * 0.5 ? a.box.x - b.box.x : a.box.y - b.box.y);
    }
    return salida;
}
