const PIXELES_MAX = 12e6;
const LADO_MAX = 4096;
const LADO_MIN = 10;

export function tamanoSeguro(w, h, maxPx = PIXELES_MAX, maxLado = LADO_MAX) {
    const k = Math.min(1, Math.sqrt(maxPx / (w * h)), maxLado / Math.max(w, h));
    return [Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(h * k))];
}

export async function cargaImagen(file) {
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        await new Promise((res, rej) => {
            img.onload = res;
            img.onerror = () => rej(new Error("img"));
            img.src = url;
        });
        const w = img.naturalWidth, h = img.naturalHeight;
        if (w < LADO_MIN || h < LADO_MIN) throw new Error("pequena");
        const canvas = document.createElement("canvas");
        [canvas.width, canvas.height] = tamanoSeguro(w, h);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas;
    } finally {
        URL.revokeObjectURL(url);
    }
}
