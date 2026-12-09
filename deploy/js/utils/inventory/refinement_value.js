import { relicOpenEV } from "./relic_drop_odds.utils.js";

export const TRACE_COST = { intact: 0, exceptional: 25, flawless: 50, radiant: 100 };

export const REFINEMENT_ORDER = ["intact", "exceptional", "flawless", "radiant"];

export const MIN_PLAT_PER_TRACE = 0.05;

export function refinoQueCompensa(ev, corte = 0) {
  const umbral = Math.max(MIN_PLAT_PER_TRACE, corte || 0);
  let best = "intact";
  let mejorNeto = -Infinity;
  for (const ref of REFINEMENT_ORDER) {
    const coste = TRACE_COST[ref];
    if (!coste) continue;
    const gain = (ev[ref] || 0) - (ev.intact || 0);
    if (gain / coste < umbral) continue;
    const neto = gain - umbral * coste;
    if (neto > mejorNeto) { mejorNeto = neto; best = ref; }
  }
  return best;
}

export function refinementValue(drops, opts = {}) {
  const { squadSize = 1 } = opts;
  // cannot destructure valueOf or inherited Object.prototype.valueOf passes typeof function
  const valueOf = Object.hasOwn(opts, "valueOf") ? opts.valueOf : null;
  if (!Array.isArray(drops) || drops.length === 0 || typeof valueOf !== "function") return null;

  const ev = {};
  for (const ref of REFINEMENT_ORDER) {
    ev[ref] = relicOpenEV(drops, { refinement: ref, squadSize, valueOf });
  }
  if (!Object.values(ev).some((v) => v > 0)) return null;

  const best = refinoQueCompensa(ev);
  const gain = ev[best] - ev.intact;
  const traces = TRACE_COST[best];
  const perTrace = traces ? gain / traces : 0;
  return {
    ev, best, gain, traces, perTrace,
    worth: best !== "intact",
  };
}
