import { copiesForMaxRank, maxRankOf } from "../vosfor_math.js";
import { sinAcentos } from "../vision/ocr_words.js";

export const UMBRAL_ARCANO = 0.6;

export const CONTEXTOS_ARCANOS = Object.freeze(["ARCANE_DISSOLUTION", "INVENTORY_ARCANES", "ARCANES_CONSOLE"]);
export function esContextoArcanos(ctx) { return CONTEXTOS_ARCANOS.includes(ctx); }
export function isRankedArcanesContext(ctx) { return ctx === "INVENTORY_ARCANES" || ctx === "ARCANES_CONSOLE"; }
export const CONSOLE_ARCANES_GRID_WIDTH = 0.595;

export const BANDA_NOMBRE_ARCANO = Object.freeze({ y: 0.58, h: 0.26 });
const FRANJA_FIRMA_ARCANO = Object.freeze({ y: 0.70, h: 0.13 });

export function tirasDeNombreArcano({ gridX, gridY, cellW, cellH, cols, rows }, zona, ancho, alto) {
  return Array.from({ length: rows }, (_, r) => ({
    x: (zona.x + gridX) / ancho,
    y: (zona.y + gridY + (r + FRANJA_FIRMA_ARCANO.y) * cellH) / alto,
    w: (cols * cellW) / ancho,
    h: (FRANJA_FIRMA_ARCANO.h * cellH) / alto,
  })).filter((t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= 1 && t.y + t.h <= 1);
}

export function emparejaArcano(texto, tradables, similitud, lang = "eng", umbral = UMBRAL_ARCANO) {
  if (!texto || !tradables || !similitud) return null;
  const esEs = lang === "spa";

  const textoNorm = (esEs ? sinAcentos(texto) : texto).replace(/\n/g, " ").replace(/[^a-z0-9 ]/gi, " ").replace(/\s+/g, " ").trim().toUpperCase();
  if (!textoNorm) return null;

  if (!textoNorm.includes(" ")) {
    let apariciones = 0;
    for (const datos of Object.values(tradables)) {
      const nombre = (esEs ? sinAcentos(datos[1] ?? "") : datos[0]).toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
      if (nombre.split(" ").includes(textoNorm) && ++apariciones >= 2) return null;
    }
  }

  let mejorSlug = null;
  let mejorNombre = null;
  let mejorPuntuacion = -1;

  for (const [slug, datos] of Object.entries(tradables)) {
    const nombreEN = esEs ? sinAcentos(datos[1] ?? "").toUpperCase() : datos[0].toUpperCase();

    const puntuacion = similitud(textoNorm, nombreEN);
    if (puntuacion > mejorPuntuacion) {
      mejorPuntuacion = puntuacion;
      mejorSlug = slug;
      mejorNombre = datos[0];
    }
  }

  if (mejorPuntuacion >= umbral) {
    return { slug: mejorSlug, name: mejorNombre };
  }
  return null;
}

export function mismaListaArcanos(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length
    && a.every((x, i) => x.slug === b[i].slug && x.qty === b[i].qty && x.r === b[i].r && x.c === b[i].c && (x.rank ?? null) === (b[i].rank ?? null));
}

export function fusionaPaginaArcanos(previa, actual) {
  if (!actual?.length) return previa?.length ? previa : [];
  if (!previa?.length) return [...actual];
  const prevPorPos = new Map(previa.map((f) => [`${f.r}:${f.c}`, f]));
  const actualPorPos = new Map(actual.map((f) => [`${f.r}:${f.c}`, f]));
  let coinciden = 0, cambian = 0;
  for (const f of actual) {
    const p = prevPorPos.get(`${f.r}:${f.c}`);
    if (!p) continue;
    if (p.slug === f.slug && (p.rank ?? null) === (f.rank ?? null)) coinciden++;
    else cambian++;
  }
  if (!(cambian === 0 && coinciden >= 1 && actual.length < previa.length)) return [...actual];
  const slugsActuales = new Set(actual.map((f) => f.slug));
  const hasRanks = previa.some((p) => p.rank !== undefined) || actual.some((f) => f.rank !== undefined);
  const out = actual.map((f) => {
    const p = prevPorPos.get(`${f.r}:${f.c}`);
    if (p?.slug !== f.slug || (p.rank ?? null) !== (f.rank ?? null)) return f;
    return p.rank !== undefined || f.rank !== undefined
      ? { ...f, qty: p.qty, rank: f.rank ?? p.rank }
      : { ...f, qty: p.qty };
  });
  for (const p of previa) {
    if (!actualPorPos.has(`${p.r}:${p.c}`) && (hasRanks || !slugsActuales.has(p.slug))) out.push(p);
  }
  return out.sort((a, b) => (a.r - b.r) || (a.c - b.c));
}

export function paginaArcanosBasura({ modoArcanos, reciennacida, calib, lote, reconoce }) {
  if (!modoArcanos || !reciennacida || !calib?.colorAnchored || !lote) return false;
  let conTexto = 0, casan = 0;
  for (const ws of lote.values()) if (ws) { conTexto++; if (reconoce(ws)) casan++; }
  return conTexto >= 3 && casan * 2 < conTexto;
}

export function filaArcano({ name, qty, r, c, rank }, meta, veredicto) {
  const maxRank = maxRankOf(meta);
  const copiesMax = copiesForMaxRank(meta);
  const rangosMax = Math.floor(qty / copiesMax);
  const accion = veredicto?.bestAction || "pending";

  return { name, qty, maxRank, rangosMax, accion, r, c, precioR0: veredicto?.sell ?? null, precioMax: veredicto?.sellR5 ?? null, ...(rank !== undefined ? { rank } : {}) };
}

export function rejillaArcanos(filas, colsSinSitio = 6) {
  if (!filas?.length) return { cols: 0, celdas: [] };
  const conSitio = filas.every((f) => Number.isInteger(f.r) && Number.isInteger(f.c));
  const colocadas = conSitio ? filas : filas.map((f, i) => ({ ...f, r: Math.floor(i / colsSinSitio), c: i % colsSinSitio }));
  const cols = Math.max(...colocadas.map((f) => f.c)) + 1;
  const r0 = Math.min(...colocadas.map((f) => f.r));
  const filasN = Math.max(...colocadas.map((f) => f.r)) - r0 + 1;
  const celdas = Array(cols * filasN).fill(null);
  for (const f of colocadas) celdas[(f.r - r0) * cols + f.c] = f;
  return { cols, celdas };
}

export function veredictoArcano({ accion, maxRank }, t) {
  const mapa = {
    "sell_max": { texto: `${t.vosfor.verdictSell} R${maxRank}`, tono: "verde" },
    "sell_r0": { texto: t.vosfor.verdictSellR0, tono: "verde" },
    "dissolve": { texto: t.vosfor.verdictDissolve, tono: "cian" },
    "even": { texto: t.vosfor.verdictEven, tono: "gris" },
    "nodata": { texto: t.vosfor.verdictNoData, tono: "gris" }
  };
  return mapa[accion] || { texto: "…", tono: "gris" };
}

const pl = (v) => (v > 0 ? `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} pl` : "—");

export function lineasArcano(f, t) {
  return [
    { texto: String(f.name || "").replace(/^Arcane /, "") },
    veredictoArcano(f, t),
    { texto: f.rangosMax > 0 ? `${f.qty} · ${f.rangosMax}×R${f.maxRank}` : String(f.qty) },
    { texto: `R0 ${pl(f.precioR0)}`, tono: "oro" },
    { texto: `R${f.maxRank} ${pl(f.precioMax)}`, tono: "oro" },
  ];
}

export function inventoryArcaneCell(row, t) {
  const shortName = String(row.name || "").replace(/^Arcane /, "");
  if (row.rank === row.maxRank) {
    return {
      lineas: [
        { texto: shortName },
        { texto: `R${row.rank}`, tono: "verde" },
        row.precioMax > 0 ? { texto: pl(row.precioMax), tono: "oro" } : { texto: t.vosfor?.verdictNoData || "—", tono: "gris" },
      ],
      tono: row.precioMax > 0 ? "verde" : "gris",
    };
  }
  if (typeof row.rank === "number" && row.rank > 0) {
    return {
      lineas: [
        { texto: shortName },
        { texto: `R${row.rank}/${row.maxRank}`, tono: "cian" },
        { texto: `R0 ${pl(row.precioR0)}`, tono: "oro" },
        { texto: `R${row.maxRank} ${pl(row.precioMax)}`, tono: "oro" },
      ],
      tono: "cian",
    };
  }
  if (row.rank === 0) {
    return {
      lineas: [
        { texto: shortName },
        { texto: row.qty > 1 ? `R0 · ×${row.qty}` : "R0", tono: "gris" },
        { texto: `R0 ${pl(row.precioR0)}`, tono: "oro" },
        { texto: `R${row.maxRank} ${pl(row.precioMax)}`, tono: "oro" },
      ],
      tono: "gris",
    };
  }
  return {
    lineas: [
      { texto: shortName },
      { texto: `R0 ${pl(row.precioR0)}`, tono: "oro" },
      { texto: `R${row.maxRank} ${pl(row.precioMax)}`, tono: "oro" },
    ],
    tono: "gris",
  };
}
