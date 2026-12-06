// parses trading post slot items, quantities and confirmation dialogs
import { sinAcentos } from "./ocr_words.js";
const PASO = 0.2354, LADO = 0.2028, PRIMERA = -0.5882;
const FILA = { doy: 0.1931, recibo: 0.6243 };
export const TEXTURA_OCUPADA = 10;

export function casillaTradeo(lado, i, W, H) {
    const aspecto = W / H;
    const x = 0.5 + ((PRIMERA + i * PASO) - LADO / 2) / aspecto, w = LADO / aspecto;
    const y = FILA[lado], h = LADO;
    return {
        casilla: { x, y, w, h },
        icono: { x: x + w * 0.1, y: y + h * 0.08, w: w * 0.8, h: h * 0.55 },
        rotulo: { x: x - w * 0.07, y: y + h * 0.66, w: w * 1.14, h: h * 0.36 },
        // starts after the ✓ because reading the mark as a digit turned 80 into 20
        cantidad: { x: x + w * 0.13, y: y - h * 0.03, w: w * 0.36, h: h * 0.19 },
    };
}

export const ANCHO_REJILLA_TRADEO = 0.715;

export const BRILLO_CON_DIALOGO = 100;

export const esTradeoHecho = (texto) => /TRADE\s*WAS\s*SUCCESS|INTERCAMBIO[\s\S]{0,40}[EÉ]XITO/i.test(String(texto || ""));

export function dialogoTradeo(W, H) {
    const mitad = (0.285 * H) / W;
    return { x: 0.5 - mitad, y: 0.28, w: 2 * mitad, h: 0.46 };
}

const normaliza = (s) => sinAcentos(s).toUpperCase().replaceAll(/[^A-Z]/g, "");

function levenshtein(a, b) {
    const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        let diag = fila[0];
        fila[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const arriba = fila[j];
            fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = arriba;
        }
    }
    return fila[b.length];
}

const parecido = (a, b) => 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);

export function arcanoDelRotulo(texto, tradables) {
    const lineas = String(texto || "").split("\n").map(normaliza).filter((l) => l.length >= 4);
    const candidatos = [lineas[0], (lineas[0] || "") + (lineas[1] || "")].filter(Boolean);
    let mejor = null, segundo = 0;
    for (const [slug, [en, es, maxRank]] of Object.entries(tradables || {})) {
        const s = Math.max(...candidatos.flatMap((c) => [parecido(c, normaliza(en)), parecido(c, normaliza(es))]));
        if (!mejor || s > mejor.s) { segundo = mejor?.s ?? 0; mejor = { s, slug, name: en, maxRank }; }
        else if (s > segundo) segundo = s;
    }
    return mejor && mejor.s >= 0.85 && mejor.s - segundo >= 0.08 ? { slug: mejor.slug, name: mejor.name, maxRank: mejor.maxRank } : null;
}

export function leeDialogoTradeo(texto, opciones = {}) {
    const lineas = String(texto || "").split("\n").map((l) => l.trim()).filter(Boolean);
    const i = lineas.findIndex((l) => /OFFERING|OFRECIENDO|OFRECES/i.test(l)), j = lineas.findIndex((l) => /WILL\s*RECEIVE|RECIBIR[AÁ]S/i.test(l));
    if (i < 0 || j < i) return null;
    const k = lineas.findIndex((l, n) => n >= j && /FOLLOWING|SIGUIENTES?/i.test(l));
    const fin = lineas.findIndex((l, n) => n > k && /CANCEL|^OK\b|ACEPTAR/i.test(l));
    const otro = (l) => {
        const palabras = l.replaceAll(/[^A-ZÁÉÍÓÚÜÑ0-9' -]/gi, " ").trim().split(/\s+/);
        while (palabras.length && palabras[0].length < 2) palabras.shift();
        while (palabras.length && palabras.at(-1).length < 2) palabras.pop();
        const name = palabras.join(" ");
        return name.replaceAll(" ", "").length >= 4 ? { tipo: "otro", name, qty: 1 } : null;
    };
    const items = (ls) => ls.map((l) => leeCasillaTradeo(l, opciones) || otro(l)).filter(Boolean);
    return { doy: items(lineas.slice(i + 1, j)), recibo: k < 0 ? [] : items(lineas.slice(k + 1, fin < 0 ? undefined : fin)) };
}

export function leeCasillaTradeo(texto, { tradables, matchPrime } = {}) {
    const t = String(texto || "");
    const miles = String.raw`\d{1,3}(?:[,.]\d{3})+(?!\d)|\d+`;
    const entero = (v) => v ? Number(v.replaceAll(/[,.]/g, "")) : 0;
    const cantidad = entero(new RegExp(String.raw`(?:^|\s)(${miles})\s*[X×]\s`, "i").exec(t)?.[1]
        || new RegExp(String.raw`(?:^|[^A-ZÁÉÍÓÚÜÑ])[X×]\s?(${miles})(?!\d)`, "i").exec(t)?.[1]) || 1;
    if (/PLAT[I1L]N(?:UM|O)/i.test(t)) return { tipo: "platino", name: "Platinum", qty: entero(new RegExp(miles).exec(t.replaceAll(/PLAT[I1L]N(?:UM|O)/gi, " "))?.[0]) };
    const arcano = arcanoDelRotulo(t, tradables);
    if (arcano) return { tipo: "arcano", ...arcano, qty: cantidad };
    const prime = matchPrime?.(t.replaceAll(/\s+/g, " ").trim().toUpperCase());
    return prime?.isPrime ? { tipo: "prime", name: prime.originalName, qty: cantidad } : null;
}
