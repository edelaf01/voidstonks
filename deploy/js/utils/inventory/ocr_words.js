// normalizes OCR words by splitting glued tokens and matching against catalog terms
import { recoverClippedToken } from "../vision/clipped_token.js";
import { sinAcentos } from "../vision/ocr_words.js";
import { splitFusedWords, catalogVocab } from "../vision/word_split.js";

export function palabrasDeSuTarjeta(palabras, ancla, anclas) {
    const masCerca = (x) => anclas.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a), ancla);
    return palabras.filter((w) => masCerca(w.x) === ancla);
}

export function normalizeOCRWords(ocrData, ctx) {
    const metaTokens = ["OWNED", "CRAFTED", "FORJA", "FABRICADO", "FORJADO", "CONSTRUIDO", "PROPIO", "PRDPIO", "0WNED", "OWN", "OWED"];
    const validWords = [];
    const knownTokens = Array.from(ctx.knownParts);

    ctx._vocabCache ||= catalogVocab(ctx.cachedDbItems);
    const palabras = splitFusedWords(ocrData.words, ctx._vocabCache, { pareceConocida: ctx._pareceConocida });

    palabras.forEach(w => {
        let text = sinAcentos(w.text).toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
        if (text.length < 1) return;

        if (metaTokens.includes(text) || (/^\d+$/.test(text) && !/\d[:/.]\d/.test(w.text))) {
            validWords.push({
                text: text,
                x: (w.bbox.x0 + w.bbox.x1) / 2,
                y: (w.bbox.y0 + w.bbox.y1) / 2,
                x0: w.bbox.x0,
                x1: w.bbox.x1,
                y0: w.bbox.y0,
                y1: w.bbox.y1,
                raw: w.text
            });
            return;
        }

        const cifras = /^\d+/.exec(text)?.[0].length || 0;
        const k = cifras && text.length > cifras
            ? [...Array(cifras).keys()].map((i) => i + 1).find((i) => metaTokens.includes(text.slice(i)))
            : 0;
        if (k) {
            const corte = w.bbox.x0 + (w.bbox.x1 - w.bbox.x0) * k / text.length;
            const y = (w.bbox.y0 + w.bbox.y1) / 2;
            validWords.push({ text: text.slice(0, k), x: (w.bbox.x0 + corte) / 2, y, x0: w.bbox.x0, x1: corte, y0: w.bbox.y0, y1: w.bbox.y1, raw: w.text },
                { text: text.slice(k), x: (corte + w.bbox.x1) / 2, y, x0: corte, x1: w.bbox.x1, y0: w.bbox.y0, y1: w.bbox.y1, raw: w.text });
            return;
        }

        let matchedToken = knownTokens.includes(text) ? text : null;
        if (!matchedToken) {
            // high threshold: foreign background word "POST" became "FROST" at 0.72
            const minScore = 0.85;
            let best = null, bestScore = 0, segundo = 0;
            for (const token of knownTokens) {
                const s = ctx.similarityOCR(text, token);
                if (s > bestScore) { segundo = bestScore; bestScore = s; best = token; }
                else if (s > segundo) segundo = s;
            }
            const cx = (w.bbox.x0 + w.bbox.x1) / 2 / (ocrData.imageW || 1);
            const dentro = ocrData.columnas?.some((c) => cx >= c.x0 && cx <= c.x1);
            matchedToken = (bestScore >= minScore || (best && text.length >= (dentro ? 5 : 6)
                && ctx.editDistance(text, best) === 1 && bestScore - segundo >= 0.12)) ? best : null;
            if (!matchedToken) {
                matchedToken = recoverClippedToken(
                    text, knownTokens, (a, b) => ctx.similarityOCR(a, b));
            }
        }

        if (!matchedToken && !/\d[:/.]\d/.test(w.text) && /^[1-9]\d{0,2}[A-Z]{2,}$/.test(text)) {
            matchedToken = text;
        }

        if (matchedToken) {
            validWords.push({
                text: matchedToken,
                x: (w.bbox.x0 + w.bbox.x1) / 2,
                y: (w.bbox.y0 + w.bbox.y1) / 2,
                x0: w.bbox.x0,
                x1: w.bbox.x1,
                y0: w.bbox.y0,
                y1: w.bbox.y1,
                raw: w.text
            });
        }
    });
    return validWords;
}

export function confirmaPrime(words, ctx, umbral) {
    const limpio = (w) => sinAcentos(w || "").toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
    return words.some((w, i) => ctx.similarityOCR(limpio(w), "PRIME") >= umbral
        || ctx.similarityOCR(limpio(w) + limpio(words[i + 1]), "PRIME") >= umbral);
}

export function tokensSinInformacion(items, frac = 0.20, minMuestra = 20) {
    if (items.length < minMuestra) return new Set();
    const cuenta = new Map();
    for (const item of items) {
        for (const t of new Set(item.searchWords)) cuenta.set(t, (cuenta.get(t) || 0) + 1);
    }
    return new Set([...cuenta.entries()].filter(([, c]) => c > items.length * frac).map(([t]) => t));
}

export function tieneEvidenciaPropia(searchTokens, localWords, genericos) {
    return searchTokens.some((t) => t.length >= 3 && !genericos.has(t)
        && localWords.some((w) => w.text === t));
}

export function palabrasDePieza(items) {
    return new Set(items.flatMap((item) => item.searchWords.slice(1)).filter((w) => w.length >= 4 && w !== "BLUEPRINT"));
}

export function contradicePieza(words, usados, propias, piezas, similar, umbralPropia, umbral = 0.85) {
    const lee = (t, p) => similar(t, p) >= umbral || (t.length < p.length && p.startsWith(t));
    return words.some((w, k) => {
        if (usados.has(k)) return false;
        const t = sinAcentos(w).toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
        if (t.length < 4 || /^\d+$/.test(t) || propias.some((p) => similar(t, p) >= umbralPropia || lee(t, p))) return false;
        for (const p of piezas) {
            if (!propias.includes(p) && lee(t, p)) return true;
        }
        return false;
    });
}
