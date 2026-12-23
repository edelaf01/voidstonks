// reads fissure rewards from photos using scout anchor, ROI crop, union and column filters
import { rawWords as palabrasCrudas } from "./ocr_words.js";

const MAX_SIDE = 1800;

const SCOUT_SIDE = 1500;

const PADDLE_SIDE = 1400;
const REPASO_SIDE = 2000;
const REPASO_AMPLIA = 3;
const RATIO_NUEVA = 0.8;
const MAX_RECOMPENSAS = 4;


const BLUR_THRESHOLD = 9.5;

const ROI_MARGINS = [
    [0.20, 0.08],
    [0.32, 0.14],
    [0.45, 0.20],
];

const cleanToken = (t) => t.replace(/[^A-Za-z]/g, "").toUpperCase();

function fitSize(w, h, maxSide) {
    const k = maxSide / Math.max(w, h);
    return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

const MAIN_PASSES = [
    { name: "gray", filter: "grayscale(100%)", cvMode: null },
    { name: "cvsoft", filter: null, cvMode: "soft" },
    { name: "graycontrast", filter: "grayscale(100%) contrast(160%)", cvMode: null },
    { name: "unsharp", filter: "grayscale(100%)", cvMode: null, unsharp: true },
];

// fixed unsharp kernel [-1..9..-1] raises numeric sharpness but ruins OCR
function applyUnsharp(canvas, engine) {
    if (!engine?.isReady || typeof cv === "undefined") return;
    let src = null, blurred = null, out = null;
    try {
        src = cv.imread(canvas);
        blurred = new cv.Mat();
        out = new cv.Mat();
        cv.GaussianBlur(src, blurred, new cv.Size(0, 0), 2.0);
        cv.addWeighted(src, 2.2, blurred, -1.2, 0, out);
        cv.imshow(canvas, out);
    } catch {
    } finally {
        src?.delete();
        blurred?.delete();
        out?.delete();
    }
}

const SCOUT_PASSES = [
    { name: "gray", filter: "grayscale(100%)", cvMode: null },
    { name: "graycontrast", filter: "grayscale(100%) contrast(160%)", cvMode: null },
    { name: "cvsoft", filter: null, cvMode: "soft" },
];

export function frameSharpness(source) {
    const W = source.naturalWidth || source.videoWidth || source.width;
    const H = source.naturalHeight || source.videoHeight || source.height;
    if (!W || !H) return 0;
    const tw = 160, th = Math.max(1, Math.round((H / W) * 160));
    const cvs = document.createElement("canvas");
    cvs.width = tw; cvs.height = th;
    const ctx = cvs.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, tw, th);
    const d = ctx.getImageData(0, 0, tw, th).data;
    let sum = 0, n = 0;
    for (let y = 0; y < th; y++) {
        for (let x = 1; x < tw; x++) {
            const i = (y * tw + x) * 4, j = i - 4;
            const a = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            const b = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
            sum += Math.abs(a - b);
            n++;
        }
    }
    return n ? sum / n : 0;
}

function drawTo(src, sx, sy, sw, sh, tw, th, pass, engine) {
    const cvs = document.createElement("canvas");
    cvs.width = tw; cvs.height = th;
    const ctx = cvs.getContext("2d", { willReadFrequently: true });
    if (pass.filter) ctx.filter = pass.filter;
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, tw, th);
    ctx.filter = "none";
    if (pass.unsharp) applyUnsharp(cvs, engine);
    if (pass.cvMode && engine?.isReady) engine.processForOCR(cvs, pass.cvMode);
    return cvs;
}

export function filterByColumns(items) {
    if (items.length <= 2) return { kept: [...items], pitch: null };

    const xs = items.map((i) => i.xFrac);
    let best = null;

    for (let a = 0; a < xs.length; a++) {
        for (let b = a + 1; b < xs.length; b++) {
            const pitch = xs[b] - xs[a];
            if (pitch < 0.07 || pitch > 0.35) continue;

            for (const origin of xs) {
                const byColumn = new Map();
                for (const it of items) {
                    const k = Math.round((it.xFrac - origin) / pitch);
                    if (Math.abs(it.xFrac - (origin + k * pitch)) > pitch * 0.22) continue;
                    const prev = byColumn.get(k);
                    if (!prev || (it.ratio ?? 0) > (prev.ratio ?? 0)) byColumn.set(k, it);
                }
                const kept = [...byColumn.values()];
                const ks = kept.map((it) => Math.round((it.xFrac - origin) / pitch));
                const span = ks.length ? Math.max(...ks) - Math.min(...ks) + 1 : 0;
                const holes = span - kept.length;
                const ratioSum = kept.reduce((s, it) => s + (it.ratio ?? 0), 0);
                const score = kept.length * 1000 - holes * 100 + ratioSum;
                if (!best || score > best.score) best = { score, pitch, kept };
            }
        }
    }

    if (!best) return { kept: [...items], pitch: null };
    return { kept: best.kept.sort((p, q) => p.xFrac - q.xFrac), pitch: best.pitch };
}

// badge belongs to column width not nearest name which can be closer to neighbour
export function assignBadges(items, pitch, words, imageW, nameRowY) {
    if (!items.length || !pitch || !words?.length || !nameRowY) return items;

    const numbers = words
        .filter((w) => /^\d{1,3}$/.test(w.text.trim()) && parseInt(w.text, 10) > 0)
        .map((w) => ({
            value: parseInt(w.text, 10),
            xFrac: (w.bbox.x0 + w.bbox.x1) / 2 / imageW,
            y: w.bbox.y1,
        }))
        .filter((n) => n.y < nameRowY);
    if (!numbers.length) return items;

    return items.map((it) => {
        if (it.owned || it.crafted) return it;
        const claim = (item, n) => {
            const rel = n.xFrac - item.xFrac;
            return rel >= -pitch * 0.55 && rel <= pitch * 0.15 ? Math.abs(rel + pitch * 0.2) : Infinity;
        };
        const mine = numbers
            .map((n) => ({ n, d: claim(it, n) }))
            .filter(({ n, d }) => d !== Infinity &&
                !items.some((other) => other !== it && claim(other, n) < d))
            .sort((a, b) => a.d - b.d);
        return mine.length ? { ...it, owned: mine[0].n.value } : it;
    });
}

// tilt measured in image not gyroscope because screen angle hurts OCR not gravity
export function measureTextSkew(words) {
    const pts = words
        .filter((w) => cleanToken(w.text) === "PRIME")
        .map((w) => ({ x: (w.bbox.x0 + w.bbox.x1) / 2, y: (w.bbox.y0 + w.bbox.y1) / 2 }));
    if (pts.length < 3) return null;

    const n = pts.length;
    const mx = pts.reduce((acc, p) => acc + p.x, 0) / n;
    const my = pts.reduce((acc, p) => acc + p.y, 0) / n;
    const num = pts.reduce((acc, p) => acc + (p.x - mx) * (p.y - my), 0);
    const den = pts.reduce((acc, p) => acc + (p.x - mx) ** 2, 0);
    if (!den) return null;
    return Math.atan(num / den) * 180 / Math.PI;
}

export function findNameRowY(words, bucketSize = 0.02) {
    const buckets = new Map();
    for (const w of words) {
        if (cleanToken(w.text) !== "PRIME") continue;
        const key = Math.round(w.cy / bucketSize);
        buckets.set(key, (buckets.get(key) || 0) + 1);
    }
    let bestKey = null, bestCount = 0;
    for (const [key, count] of buckets) {
        if (count > bestCount) { bestCount = count; bestKey = key; }
    }
    return bestKey === null ? null : { y: bestKey * bucketSize, count: bestCount };
}

const sumaRatio = (items) => items.reduce((s, it) => s + (it.ratio ?? 0), 0);
const mediana = (nums) => [...nums].sort((a, b) => a - b)[nums.length >> 1];
const sinInsignia = (it) => !it.crafted && it.owned == null;

export function fusionaLecturas(primera, segunda, margen) {
    const salida = [...primera];
    for (const it of segunda) {
        const cerca = salida
            .map((otro, i) => ({ i, d: Math.abs(otro.xFrac - it.xFrac) }))
            .filter(({ d }) => d <= margen)
            .sort((a, b) => a.d - b.d)[0];
        if (!cerca) {
            if ((it.ratio ?? 0) >= RATIO_NUEVA) salida.push(it);
            continue;
        }
        const previa = salida[cerca.i];
        const gana = (it.ratio ?? 0) > (previa.ratio ?? 0) ? it : previa;
        const otra = gana === it ? previa : it;
        salida[cerca.i] = otra.name === gana.name && sinInsignia(gana) && !sinInsignia(otra)
            ? { ...gana, owned: otra.owned, crafted: otra.crafted, ownedRead: otra.ownedRead, sinCifra: otra.sinCifra }
            : gana;
    }
    return salida.sort((a, b) => a.xFrac - b.xFrac);
}

export function eligeLectura(primera, fusionada) {
    const { kept } = filterByColumns(fusionada);
    const tope = kept.length > MAX_RECOMPENSAS
        ? [...kept].sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0)).slice(0, MAX_RECOMPENSAS).sort((a, b) => a.xFrac - b.xFrac)
        : kept;
    if (tope.length !== primera.length) return tope.length > primera.length ? tope : primera;
    return sumaRatio(tope) >= sumaRatio(primera) ? tope : primera;
}

function filaDePrimes(words, w, h) {
    const primes = words.filter((p) => cleanToken(p.text) === "PRIME").map((p) => ({
        x: (p.bbox.x0 + p.bbox.x1) / 2, y: (p.bbox.y0 + p.bbox.y1) / 2, alto: p.bbox.y1 - p.bbox.y0,
    }));
    if (!primes.length) return null;
    const alto = mediana(primes.map((p) => p.alto));
    const angulo = measureTextSkew(words);
    if (angulo !== null && Math.abs(angulo) >= 1.5 && Math.abs(angulo) <= 20) {
        const cx = primes.reduce((s, p) => s + p.x, 0) / primes.length;
        const cy = primes.reduce((s, p) => s + p.y, 0) / primes.length;
        const pendiente = Math.tan(angulo * Math.PI / 180);
        if (primes.every((p) => Math.abs(p.y - cy - (p.x - cx) * pendiente) <= alto * 1.5)) {
            return { cy: (cy + (w / 2 - cx) * pendiente) / h, xs: primes.map((p) => p.x / w), alto: alto / h, angulo };
        }
    }
    const { y } = findNameRowY(words.map((p) => ({ text: p.text, cy: (p.bbox.y0 + p.bbox.y1) / 2 / h })));
    const suyas = primes.filter((p) => Math.abs(p.y / h - y) < 0.03);
    return { cy: y, xs: suyas.map((p) => p.x / w), alto: alto / h, angulo: 0 };
}

export function recorteDeFila(fila, columnas, paso, W, H) {
    const xs = [...fila.xs, ...columnas];
    const izq = Math.min(...xs), der = Math.max(...xs);
    const hueco = paso || der - izq;
    const x0 = hueco > 0.05 ? Math.max(0, Math.min(izq - hueco * 0.7, der - hueco * 3.7)) * W : 0;
    const x1 = hueco > 0.05 ? Math.min(1, Math.max(der + hueco * 0.7, izq + hueco * 3.7)) * W : W;
    const ancho = x1 - x0;
    const linea = fila.alto * H;
    const cx = (x0 + x1) / 2;
    const pendiente = Math.tan(fila.angulo * Math.PI / 180);
    const cy = fila.cy * H + (cx - W / 2) * pendiente;
    const holgura = fila.angulo ? 0 : ancho * (fila.xs.length < 3 ? 0.09 : 0.03);
    const arriba = linea * 9 + holgura, abajo = linea * 3.5 + holgura;
    if (fila.angulo) return { cx, cy: cy + (abajo - arriba) / 2, w: ancho, h: arriba + abajo, angulo: fila.angulo };
    const y0 = Math.max(0, cy - arriba), y1 = Math.min(H, cy + abajo);
    return { cx, cy: (y0 + y1) / 2, w: ancho, h: y1 - y0, angulo: 0 };
}

export function xEnFuente(u, v, recorte, k) {
    const rad = recorte.angulo * Math.PI / 180;
    return recorte.cx + Math.cos(rad) * (u / k - recorte.w / 2) - Math.sin(rad) * (v / k - recorte.h / 2);
}

function pintaRecorte(source, W, H, recorte, k) {
    const cvs = document.createElement("canvas");
    cvs.width = Math.max(1, Math.round(recorte.w * k));
    cvs.height = Math.max(1, Math.round(recorte.h * k));
    const ctx = cvs.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#0a0e16";
    ctx.fillRect(0, 0, cvs.width, cvs.height);
    ctx.imageSmoothingQuality = "high";
    ctx.translate(cvs.width / 2, cvs.height / 2);
    ctx.rotate(-recorte.angulo * Math.PI / 180);
    ctx.scale(k, k);
    ctx.drawImage(source, -recorte.cx, -recorte.cy, W, H);
    return cvs;
}

async function repasaFila(source, W, H, primera, deps, trace) {
    const { words, kept, pitch, ancho, alto } = primera;
    const fila = filaDePrimes(words, ancho, alto);
    if (!fila) return kept;
    const recorte = recorteDeFila(fila, kept.map((it) => it.xFrac), pitch, W, H);
    const k = Math.min(REPASO_AMPLIA, REPASO_SIDE / Math.max(recorte.w, recorte.h));
    if (!fila.angulo && k < (ancho / W) * 1.15) return kept;

    const cvs = pintaRecorte(source, W, H, recorte, k);
    try {
        const palabras = await deps.paddleRepository.recognizeWordsWithBoxes(cvs);
        const ys = palabras.filter((w) => cleanToken(w.text) === "PRIME").map((w) => w.bbox.y0);
        const filaY = ys.length ? mediana(ys) : 0;
        const propias = deps.ocrService.parseRewards({ words: palabras, imageW: cvs.width })
            .filter((it) => typeof it.xPos === "number")
            .map((it) => ({ ...it, xFrac: it.xPos / cvs.width, from: "repaso" }))
            .sort((a, b) => a.xFrac - b.xFrac);
        const paso = filterByColumns(propias).pitch;
        const leidas = assignBadges(propias, paso, palabras, cvs.width, filaY)
            .map((it) => ({ ...it, xFrac: xEnFuente(it.xFrac * cvs.width, filaY || cvs.height / 2, recorte, k) / W }))
            .filter((it) => it.xFrac >= 0 && it.xFrac <= 1);
        const elegida = eligeLectura(kept, fusionaLecturas(kept, leidas, pitch ? pitch * 0.45 : 0.04));
        trace.push(`repaso x${k.toFixed(2)} giro ${fila.angulo.toFixed(1)}: ${kept.length} + ${leidas.length} → ${elegida.length}`);
        return elegida;
    } finally {
        cvs.width = 0;
        cvs.height = 0;
    }
}

export async function scanRewardPhoto(source, deps, onProgress, opts = {}) {
    const { ocrRepository, ocrService, opencvEngine, paddleRepository } = deps;
    const t0 = performance.now();
    const trace = [];
    const progress = (label, pct) => { if (onProgress) onProgress(label, pct); };

    const W = source.naturalWidth || source.videoWidth || source.width;
    const H = source.naturalHeight || source.videoHeight || source.height;
    if (!W || !H) return { items: [], roi: null, ms: 0, trace: ["fuente sin dimensiones"] };

    let soloPaddle = null;
    if (paddleRepository && !opts.skipPaddle) {
        try {
            progress(null, 40);
            const [tw, th] = fitSize(W, H, PADDLE_SIDE);
            const cvs = drawTo(source, 0, 0, W, H, tw, th, { filter: null }, opencvEngine);
            const words = await paddleRepository.recognizeWordsWithBoxes(cvs);
            const items = ocrService.parseRewards({ words, imageW: cvs.width })
                .filter((it) => typeof it.xPos === "number")
                .map((it) => ({ ...it, xFrac: it.xPos / cvs.width, from: "paddle" }));
            const skew = measureTextSkew(words);
            const { kept, pitch } = filterByColumns(items.sort((a, b) => a.xFrac - b.xFrac));
            trace.push(`paddle: ${items.length} → ${kept.length} (paso ${pitch ? pitch.toFixed(3) : "n/d"})`);
            const repasa = !opts.sinRepaso && kept.length < MAX_RECOMPENSAS;
            if (kept.length >= 2 || repasa) {
                const primeYs = words
                    .filter((w) => cleanToken(w.text) === "PRIME")
                    .map((w) => w.bbox.y0)
                    .sort((a, b) => a - b);
                const nameRowY = primeYs.length ? primeYs[Math.floor(primeYs.length / 2)] : 0;
                let withBadges = assignBadges(kept, pitch, words, cvs.width, nameRowY);
                if (repasa) {
                    progress(null, 65);
                    withBadges = await repasaFila(source, W, H,
                        { words, kept: withBadges, pitch, ancho: cvs.width, alto: cvs.height }, deps, trace)
                        .catch((e) => { trace.push(`repaso fallido: ${String(e).slice(0, 60)}`); return withBadges; });
                }
                const resultado = {
                    items: withBadges.map((it) => ({ ...it, xPos: it.xFrac * W })),
                    roi: { x: 0, y: 0, w: W, h: H, auto: false },
                    debugCanvas: cvs,
                    ms: Math.round(performance.now() - t0),
                    trace,
                    skew,
                    engine: "paddle",
                };
                if (withBadges.length >= 2) return resultado;
                if (withBadges.length) soloPaddle = resultado;
            }
        } catch (e) {
            trace.push(`paddle no disponible: ${String(e).slice(0, 60)}`);
        }
    }

    const runPasses = async (sx, sy, sw, sh, maxSide, passes) => {
        const [tw, th] = fitSize(sw, sh, maxSide);
        return Promise.all(passes.map(async (p, i) => {
            const cvs = drawTo(source, sx, sy, sw, sh, tw, th, p, opencvEngine);
            const worker = ocrRepository.workers[i % ocrRepository.workers.length] || ocrRepository.workers[0];
            const { data } = await ocrRepository.recognize(worker, cvs, {}, { blocks: true });
            const rawWords = palabrasCrudas(data);
            return {
                pass: p.name,
                width: cvs.width,
                canvas: cvs,
                items: ocrService.parseRewards({ words: rawWords, imageW: cvs.width }),
                words: rawWords.map((w) => ({
                    text: w.text,
                    cy: (w.bbox.y0 + w.bbox.y1) / 2 / cvs.height,
                    cx: (w.bbox.x0 + w.bbox.x1) / 2 / cvs.width,
                    hFrac: (w.bbox.y1 - w.bbox.y0) / cvs.height,
                })),
            };
        }));
    };

    progress(null, 20);
    let row = null, scoutPass = null, scoutResult = null;
    for (const pass of SCOUT_PASSES) {
        const scout = await runPasses(0, 0, W, H, SCOUT_SIDE, [pass]);
        row = findNameRowY(scout.flatMap((p) => p.words));
        scoutPass = pass.name;
        scoutResult = scout[0];
        if (row && row.count >= 2) break;
    }
    trace.push(row ? `ancla PRIME y=${row.y.toFixed(3)} (${row.count}, ${scoutPass})` : "sin ancla PRIME");

    if (scoutResult) {
        const merged = new Map();
        for (const it of scoutResult.items) {
            if (typeof it.xPos !== "number") continue;
            merged.set(it.name, { ...it, xFrac: it.xPos / scoutResult.width, from: `scout:${scoutPass}` });
        }
        const early = filterByColumns([...merged.values()].sort((a, b) => a.xFrac - b.xFrac));
        if (early.kept.length >= 4) {
            trace.push(`atajo: el scout ya leyó ${early.kept.length}`);
            return {
                items: early.kept.map((it) => ({ ...it, xPos: it.xFrac * W })),
                roi: { x: 0, y: 0, w: W, h: H, auto: false },
                debugCanvas: scoutResult.canvas,
                ms: Math.round(performance.now() - t0),
                trace,
            };
        }
    }

    if (!row && opts.skipIfNoAnchor) {
        return { items: [], roi: null, ms: Math.round(performance.now() - t0), trace, skipped: true };
    }

    await ocrRepository.ensureSecondWorker?.().catch(() => {});

    const candidateRois = [];
    if (row && scoutResult) {
        const rowWords = scoutResult.words.filter((w) => Math.abs(w.cy - row.y) < 0.03);
        const heights = rowWords.map((w) => w.hFrac).filter((h) => h > 0).sort((a, b) => a - b);
        const lineH = heights.length ? heights[Math.floor(heights.length / 2)] : 0.02;

        const yTop = Math.max(0, Math.round((row.y - lineH * 9) * H));
        const yBot = Math.min(H, Math.round((row.y + lineH * 3) * H));

        const xs = rowWords.map((w) => w.cx);
        let x0 = 0, x1 = W;
        if (xs.length >= 2) {
            const pad = 0.06;
            x0 = Math.max(0, Math.round((Math.min(...xs) - pad) * W));
            x1 = Math.min(W, Math.round((Math.max(...xs) + pad) * W));
        }
        if (yBot - yTop > H * 0.04 && x1 - x0 > W * 0.3) {
            candidateRois.push({ x: x0, y: yTop, w: x1 - x0, h: yBot - yTop, auto: true, up: lineH * 9, down: lineH * 3 });
        }
    }
    if (row) {
        for (const [up, down] of ROI_MARGINS) {
            const yTop = Math.max(0, Math.round((row.y - up) * H));
            const yBot = Math.min(H, Math.round((row.y + down) * H));
            if (yBot - yTop > H * 0.08) candidateRois.push({ x: 0, y: yTop, w: W, h: yBot - yTop, auto: true, up, down });
        }
    }
    candidateRois.push({ x: 0, y: 0, w: W, h: H, auto: false });

    const blurry = frameSharpness(source) < BLUR_THRESHOLD;
    const preferred = blurry ? "unsharp" : scoutPass;
    const ordered = [...MAIN_PASSES].sort((a, b) => (b.name === preferred) - (a.name === preferred));
    if (blurry) trace.push("imagen poco nítida: se realzan bordes primero");

    const evaluate = async (cand, passesToRun) => {
        const passes = await runPasses(cand.x, cand.y, cand.w, cand.h, MAX_SIDE, passesToRun);
        const merged = new Map();
        for (const p of passes) {
            for (const it of p.items) {
                if (typeof it.xPos !== "number") continue;
                const c = { ...it, xFrac: it.xPos / p.width, from: p.pass };
                const prev = merged.get(it.name);
                if (!prev || (it.ratio ?? 0) > (prev.ratio ?? 0)) merged.set(it.name, c);
            }
        }
        const union = [...merged.values()].sort((a, b) => a.xFrac - b.xFrac);
        const { kept, pitch } = filterByColumns(union);
        const label = cand.auto ? `${cand.up.toFixed(2)}/${cand.down.toFixed(2)}` : "completa";
        trace.push(`roi ${label} (y=${cand.y} h=${cand.h}): unión ${union.length} → ${kept.length}`);
        return { roi: cand, kept, pitch, passes };
    };

    const workerCount = Math.max(1, ocrRepository.workers?.length || 1);
    const activePasses = ordered.slice(0, workerCount);

    let best = null;
    for (const [idx, cand] of candidateRois.entries()) {
        progress(null, 45 + idx * 12);
        const r = await evaluate(cand, activePasses);
        if (!best || r.kept.length > best.kept.length) best = r;
        if (best.kept.length >= 4) break;
    }

    const { roi, kept, pitch, passes } = best;
    trace.push(`elegido: y=${roi.y} h=${roi.h} · paso=${pitch ? pitch.toFixed(3) : "n/d"} · ${kept.length} recompensas`);

    if (soloPaddle && kept.length <= soloPaddle.items.length) {
        return { ...soloPaddle, ms: Math.round(performance.now() - t0) };
    }

    const items = kept.map((it) => ({ ...it, xPos: roi.x + it.xFrac * roi.w }));

    return {
        items,
        roi,
        debugCanvas: passes[0]?.canvas || null,
        ms: Math.round(performance.now() - t0),
        trace,
    };
}

export async function scanRewardBurst(grabFrame, deps, opts = {}) {
    const { frames = 3, delayMs = 120, budgetMs = 6000, onProgress } = opts;
    const t0 = performance.now();
    const trace = [];
    const perFrame = [];

    const shots = [];
    for (let i = 0; i < frames; i++) {
        const source = grabFrame();
        if (!source) break;
        shots.push(source);
        if (i < frames - 1 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    }

    shots.sort((a, b) => frameSharpness(b) - frameSharpness(a));

    for (const [i, source] of shots.entries()) {
        if (onProgress) onProgress(null, 15 + (i / shots.length) * 70);

        const isLast = i === shots.length - 1;
        const res = await scanRewardPhoto(source, deps, null, { skipIfNoAnchor: !isLast, sinRepaso: true });
        perFrame.push(res);
        trace.push(`frame ${i + 1}: ${res.items.length}${res.skipped ? " (sin ancla, descartado)" : ""} (${res.ms}ms)`);

        if (res.items.length >= 4) break;

        if (performance.now() - t0 > budgetMs) {
            trace.push(`presupuesto agotado tras ${perFrame.length} frame(s)`);
            break;
        }
    }

    if (perFrame.length === 0) {
        return { items: [], roi: null, ms: 0, trace: ["sin fotogramas"], frames: 0 };
    }

    const votes = new Map();
    for (const res of perFrame) {
        for (const it of res.items) {
            const prev = votes.get(it.name);
            if (prev) {
                prev.count++;
                if ((it.ratio ?? 0) > (prev.item.ratio ?? 0)) prev.item = it;
            } else {
                votes.set(it.name, { count: 1, item: it });
            }
        }
    }

    const minVotes = perFrame.length >= 2 ? 2 : 1;
    let items = [...votes.values()].filter((v) => v.count >= minVotes).map((v) => v.item);

    const bestFrame = perFrame.reduce((a, b) => (b.items.length > a.items.length ? b : a));
    if (items.length < bestFrame.items.length) {
        trace.push(`consenso ${items.length} < mejor frame ${bestFrame.items.length}: se usa el frame`);
        items = bestFrame.items;
    }

    items.sort((a, b) => (a.xPos ?? 0) - (b.xPos ?? 0));
    trace.push(`consenso (≥${minVotes} de ${perFrame.length}): ${items.length}`);

    return {
        items,
        roi: bestFrame.roi,
        debugCanvas: bestFrame.debugCanvas,
        ms: Math.round(performance.now() - t0),
        trace,
        frames: perFrame.length,
    };
}
