const memorias = new Set();
const MemoriaOriginal = WebAssembly.Memory;
WebAssembly.Memory = class extends MemoriaOriginal {
    constructor(d) { super(d); memorias.add(this); }
};
for (const nombre of ["instantiate", "instantiateStreaming"]) {
    const original = WebAssembly[nombre]?.bind(WebAssembly);
    if (!original) continue;
    WebAssembly[nombre] = async (...args) => {
        const r = await original(...args);
        for (const v of Object.values((r.instance ?? r).exports ?? {})) if (v instanceof MemoriaOriginal) memorias.add(v);
        return r;
    };
}

const CDN = "https://esm.sh/ppu-paddle-ocr@6.4.3/web?alias=onnxruntime-web:onnxruntime-web/wasm&deps=onnxruntime-web@1.30.0";
let servicio = null;
let lienzo = null;
let ctx = null;

const memoriaMotor = () => [...memorias].reduce((s, m) => s + m.buffer.byteLength, 0);

function tiempoDescarga(desde) {
    const tramos = performance.getEntriesByType("resource")
        .filter((e) => e.startTime >= desde && e.responseEnd > e.startTime)
        .map((e) => [e.startTime, e.responseEnd])
        .sort((a, b) => a[0] - b[0]);
    let total = 0, fin = -1;
    for (const [a, b] of tramos) {
        if (b <= fin) continue;
        total += b - Math.max(a, fin);
        fin = b;
    }
    return tramos.length ? total : null;
}

async function arranca() {
    performance.setResourceTimingBufferSize?.(500);
    const t0 = performance.now();
    const mod = await import(CDN);
    const url = (r) => new URL(r, self.location.href).href;
    servicio = new mod.PaddleOcrService({
        model: { detection: url("modelos/det.ort"), recognition: url("modelos/rec.ort"), charactersDictionary: url("modelos/dict.txt") },
        recognition: { strategy: "per-box" },
        session: { executionProviders: ["wasm"], graphOptimizationLevel: "all" },
    });
    await servicio.initialize();
    const total = performance.now() - t0;
    const descarga = tiempoDescarga(t0);
    return { total, descarga, memoria: memoriaMotor() };
}

async function lee(imagen) {
    const t0 = performance.now();
    if (lienzo?.width !== imagen.width || lienzo?.height !== imagen.height) {
        lienzo = new OffscreenCanvas(imagen.width, imagen.height);
        ctx = lienzo.getContext("2d", { willReadFrequently: true });
    }
    ctx.drawImage(imagen, 0, 0);
    imagen.close();
    const res = await servicio.recognize(lienzo, { noCache: true });
    const cajas = (res?.lines ?? []).flat().filter((l) => l?.box && l?.text)
        .map((l) => ({ texto: l.text, x: l.box.x, y: l.box.y, w: l.box.width, h: l.box.height }));
    return { cajas, ms: performance.now() - t0, memoria: memoriaMotor() };
}

self.onmessage = async ({ data }) => {
    try {
        const resultado = data.tipo === "arranca" ? await arranca() : await lee(data.imagen);
        self.postMessage({ id: data.id, resultado });
    } catch (e) {
        self.postMessage({ id: data.id, error: e?.message || String(e) });
    }
};
