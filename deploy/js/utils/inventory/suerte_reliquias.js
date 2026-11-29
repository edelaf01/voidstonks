import { relicOpenEV } from "./relic_drop_odds.utils.js";
import { normalizaRefinamiento } from "./sesiones_farmeo.js";

export const MIN_PERCENTILES = 10;

const ORDEN_REFINAMIENTOS = ["intact", "exceptional", "flawless", "radiant"];

export function esperadoReliquia(drops, refinamiento, squadSize, valueOf) {
  const ref = normalizaRefinamiento(refinamiento);
  if (!Array.isArray(drops) || !drops.length || !ref) return null;
  const ev = relicOpenEV(drops, { refinement: ref, squadSize, valueOf });
  return Number.isFinite(ev) ? ev : null;
}

const percentil = (ordenados, p) => {
  const pos = (ordenados.length - 1) * p;
  const base = Math.floor(pos);
  const resto = pos - base;
  return resto > 0 && base + 1 < ordenados.length
    ? ordenados[base] + resto * (ordenados[base + 1] - ordenados[base])
    : ordenados[base];
};

export function resumenSuerte(sesiones = []) {
  const grupos = { intact: [], exceptional: [], flawless: [], radiant: [] };
  for (const s of Array.isArray(sesiones) ? sesiones : []) {
    if (s?.cerrada !== true) continue;
    const ref = normalizaRefinamiento(s.refinamiento);
    if (!ref) continue;
    if (!Number.isFinite(s.esperado) || s.esperado <= 0) continue;
    if (!Number.isFinite(s.plat) || s.plat < 0) continue;
    grupos[ref].push(s.plat / s.esperado);
  }
  const res = {};
  for (const ref of ORDEN_REFINAMIENTOS) {
    const lista = grupos[ref];
    const n = lista.length;
    if (!n) continue;
    const ordenados = [...lista].sort((a, b) => a - b);
    const media = ordenados.reduce((a, b) => a + b, 0) / n;
    const mediana = percentil(ordenados, 0.5);
    const p25 = n >= MIN_PERCENTILES ? percentil(ordenados, 0.25) : null;
    const p75 = n >= MIN_PERCENTILES ? percentil(ordenados, 0.75) : null;
    res[ref] = { n, media, mediana, p25, p75 };
  }
  return res;
}
