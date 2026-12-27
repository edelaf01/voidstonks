import { isGarbledCellText } from "./cell_text_guard.js";

const HUELLA_COLS = 64;
const HUELLA_FILAS = 16;
const MAX_DIFF_MUESTRA = 10;
const MEDIA_DIFF_MAX = 4;

function recortaLuma(img, x0, y0, x1, y1, cols, filas) {
    const { data, width: w, height: h } = img;
    const cx0 = Math.max(0, Math.floor(x0)), cy0 = Math.max(0, Math.floor(y0));
    const cx1 = Math.min(w, Math.floor(x1)), cy1 = Math.min(h, Math.floor(y1));
    const rw = cx1 - cx0, rh = cy1 - cy0;
    if (rw < 2 || rh < 2) return null;
    const out = new Float32Array(cols * filas);
    let tieneAlpha = false;
    for (let oy = 0; oy < filas; oy++) {
        const py0 = cy0 + Math.floor((oy * rh) / filas);
        const py1 = Math.min(cy1, Math.max(py0 + 1, cy0 + Math.floor(((oy + 1) * rh) / filas)));
        for (let ox = 0; ox < cols; ox++) {
            const px0 = cx0 + Math.floor((ox * rw) / cols);
            const px1 = Math.min(cx1, Math.max(px0 + 1, cx0 + Math.floor(((ox + 1) * rw) / cols)));
            let acc = 0, cnt = 0;
            for (let y = py0; y < py1; y++) {
                let i = (y * w + px0) * 4;
                for (let x = px0; x < px1; x++, i += 4) {
                    if (data[i + 3] > 0) tieneAlpha = true;
                    acc += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
                    cnt++;
                }
            }
            out[oy * cols + ox] = cnt ? acc / cnt : 0;
        }
    }
    return tieneAlpha ? out : null;
}

export function energiaBorde(img, x0, y0, x1, y1, cols = 18, filas = 18) {
    const luma = recortaLuma(img, x0, y0, x1, y1, cols, filas);
    if (!luma) return null;
    let suma = 0, n = 0;
    for (let y = 1; y < filas - 1; y++) {
        for (let x = 1; x < cols - 1; x++) {
            const gx = -luma[(y - 1) * cols + x - 1] + luma[(y - 1) * cols + x + 1]
                - 2 * luma[y * cols + x - 1] + 2 * luma[y * cols + x + 1]
                - luma[(y + 1) * cols + x - 1] + luma[(y + 1) * cols + x + 1];
            const gy = -luma[(y - 1) * cols + x - 1] - 2 * luma[(y - 1) * cols + x] - luma[(y - 1) * cols + x + 1]
                + luma[(y + 1) * cols + x - 1] + 2 * luma[(y + 1) * cols + x] + luma[(y + 1) * cols + x + 1];
            suma += Math.sqrt(gx * gx + gy * gy);
            n++;
        }
    }
    return n ? suma / n : null;
}

export function celdaVaciaPorBorde(img, rx, ry, cw, ch) {
    if (!img?.data || cw < 16 || ch < 16) return false;
    const icono = energiaBorde(img, rx + cw * 0.24, ry + ch * 0.14, rx + cw * 0.88, ry + ch * 0.60, 18, 18);
    if (icono === null || icono >= 6) return false;
    const banda = energiaBorde(img, rx + cw * 0.06, ry + ch * 0.62, rx + cw * 0.94, ry + ch * 0.95, 24, 10);
    return banda !== null && banda < 8;
}

export function paddleConfiable(lineas, palabras, minConf = 0.88) {
    if (!Array.isArray(palabras) || !palabras.length) return false;
    if (isGarbledCellText(palabras)) return false;
    if (!palabras.some((p) => String(p).length >= 3)) return false;
    if (!Array.isArray(lineas) || !lineas.length) return false;
    return lineas.every((l) => typeof l?.confidence === "number" && l.confidence >= minConf);
}

export function huellaBandaNombre(img, rx, ry, cw, ch) {
    if (!img?.data || cw < 16 || ch < 16) return null;
    const luma = recortaLuma(img, rx + cw * 0.04, ry + ch * 0.62, rx + cw * 0.96, ry + ch * 0.96, HUELLA_COLS, HUELLA_FILAS);
    if (!luma) return null;
    const out = new Uint8Array(luma.length);
    for (let i = 0; i < luma.length; i++) out[i] = Math.round(luma[i]);
    return out;
}

export function mismaBandaNombre(a, b) {
    if (!a || !b || a.length !== b.length || a.length !== HUELLA_COLS * HUELLA_FILAS) return false;
    let sumaTotal = 0;
    for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d > MAX_DIFF_MUESTRA) return false;
        sumaTotal += d;
    }
    return sumaTotal / a.length < MEDIA_DIFF_MAX;
}

export function creaCacheCeldas({ max = 160 } = {}) {
    const porAmbito = new Map();
    const lista = (ambito) => {
        let items = porAmbito.get(ambito);
        if (!items) { items = []; porAmbito.set(ambito, items); }
        return items;
    };
    return {
        busca(ambito, huella) {
            if (!huella) return null;
            const items = porAmbito.get(ambito);
            if (!items?.length) return null;
            for (let i = items.length - 1; i >= 0; i--) {
                if (mismaBandaNombre(huella, items[i].huella)) {
                    const [hit] = items.splice(i, 1);
                    items.push(hit);
                    return hit.valor;
                }
            }
            return null;
        },
        guarda(ambito, huella, valor) {
            if (!huella) return;
            const items = lista(ambito);
            for (let i = items.length - 1; i >= 0; i--) {
                if (mismaBandaNombre(huella, items[i].huella)) {
                    items.splice(i, 1);
                    break;
                }
            }
            items.push({ huella, valor });
            if (items.length > max) items.splice(0, items.length - max);
        },
        limpia() {
            porAmbito.clear();
        },
        get size() {
            let n = 0;
            for (const items of porAmbito.values()) n += items.length;
            return n;
        },
    };
}
