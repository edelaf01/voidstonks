import { relicOpenEV, relicOpenBreakdown, dropProbability, REFINEMENT_KEYS } from "./relic_drop_odds.utils.js";
import { missionMinutes, normalizeTier } from "./relic_route.js";
import { TRACE_COST, MIN_PLAT_PER_TRACE } from "./refinement_value.js";
import { DUCATS_PER_PLAT } from "./reward_value.js";

export const PRECIO_TRACE = MIN_PLAT_PER_TRACE;
export const COSTE_CAMBIO_MIN = 1.5;
export const MAX_APERTURAS = 60;
export const ERAS_OMNIA = ["Lith", "Meso", "Neo", "Axi"];

const REFINOS = ["Intact", "Exceptional", "Flawless", "Rad"];
const EPS = 1e-12;
const AVISO_CADUCA_MS = 5 * 60000;

function red1(n) {
  return Math.round(n * 10) / 10 || 0;
}

function aSetFiltro(lista) {
  if (!lista) return null;
  const s = lista instanceof Set ? lista : Array.isArray(lista) ? new Set(lista) : null;
  return s && s.size > 0 ? s : null;
}

function aSetMetas(metas) {
  const s = new Set();
  if (!metas || typeof metas === "string" || typeof metas[Symbol.iterator] !== "function") return s;
  for (const m of metas) {
    const nombre = typeof m === "string" ? m : m && typeof m === "object" ? m.set : null;
    if (nombre) s.add(nombre);
  }
  return s;
}

function expiraMs(expiry) {
  if (typeof expiry === "number") return expiry;
  if (expiry instanceof Date) return expiry.getTime();
  if (typeof expiry === "string") return Date.parse(expiry);
  return Infinity;
}

function eraDeReliquia(id) {
  return String(id).trim().split(/\s+/)[0];
}

function tieneSet(invSets, setName) {
  return Boolean(setName) && Object.prototype.hasOwnProperty.call(invSets, setName) && Array.isArray(invSets[setName]) && invSets[setName].length > 0;
}

function setCompleto(setName, invSets, have, reqDe) {
  const partes = invSets[setName];
  if (!Array.isArray(partes) || partes.length === 0) return false;
  for (const p of partes) {
    if ((have[p] || 0) + EPS < reqDe(setName, p)) return false;
  }
  return true;
}

export function ventaCobrable(precio, tendencia) {
  const p = Number.isFinite(precio) ? precio : 0;
  if (!tendencia || typeof tendencia !== "object") return Math.max(0, p);
  const p7 = tendencia.p7;
  if (!Number.isFinite(p7) || p7 <= 0) return Math.max(0, p);
  const actual = Number.isFinite(tendencia.p) ? tendencia.p : p;
  const base = Math.min(actual, Math.max(1.5 * p7, p7 + 5));
  const v = tendencia.v;
  const factor = v >= 10 ? 1 : v >= 3 ? 0.9 : 0.75;
  return Math.max(0, base * factor);
}

function filtrarFisuras(fisuras, { allowSP, allowStorm, tiposSet, fnMinutos }) {
  if (!Array.isArray(fisuras)) return [];
  const res = [];
  for (const f of fisuras) {
    if (!f || typeof f !== "object") continue;
    if (!allowSP && f.isSP) continue;
    if (!allowStorm && f.isStorm) continue;
    if (tiposSet && !tiposSet.has(f.type)) continue;
    const tierNorm = normalizeTier(f.tier);
    const eras = tierNorm === "Omnia" ? ERAS_OMNIA : tierNorm ? [tierNorm] : [];
    if (eras.length === 0) continue;
    res.push({
      node: f.node,
      type: f.type,
      tier: f.tier,
      expiry: f.expiry,
      isSP: Boolean(f.isSP),
      isStorm: Boolean(f.isStorm),
      eras,
      expMs: expiraMs(f.expiry),
      baseMin: fnMinutos(f.type),
    });
  }
  return res;
}

function prepararReliquias(invReliquias, db, erasSet) {
  const stock = {};
  const porEra = new Map();
  for (const [id, rawCant] of Object.entries(invReliquias)) {
    const cant = Number(rawCant) || 0;
    if (cant <= 0) continue;
    const era = eraDeReliquia(id);
    if (erasSet && !erasSet.has(era)) continue;
    const drops = db[id] || db[`${id} Relic`];
    if (!Array.isArray(drops) || drops.length === 0) continue;
    stock[id] = cant;
    let lista = porEra.get(era);
    if (!lista) {
      lista = [];
      porEra.set(era, lista);
    }
    lista.push({ id, drops });
  }
  return { stock, porEra };
}

function crearUtilidad({ modo, invSets, setDe, reqDe, metasSet, pesoMetas, fnValor, fnSet, fnTendencia, fnDucados }) {
  if (modo === "ducados") {
    return (_have, cache, name, motivos) => {
      if (cache.has(name)) return cache.get(name);
      const raw = fnDucados ? fnDucados(name) : 0;
      const val = Number.isFinite(raw) && raw > 0 ? raw : 0;
      cache.set(name, val);
      motivos?.set(name, "ducados");
      return val;
    };
  }

  const ventaCache = new Map();
  const ventaSetCache = new Map();
  const ventaParte = (name) => {
    if (ventaCache.has(name)) return ventaCache.get(name);
    const v = ventaCobrable(fnValor(name) || 0, fnTendencia ? fnTendencia(name) : null);
    ventaCache.set(name, v);
    return v;
  };
  const ventaDeSet = (setName) => {
    if (ventaSetCache.has(setName)) return ventaSetCache.get(setName);
    const v = ventaCobrable(fnSet(setName) || 0, fnTendencia ? fnTendencia(setName) : null);
    ventaSetCache.set(setName, v);
    return v;
  };

  return (have, cache, name, motivos) => {
    if (cache.has(name)) return cache.get(name);
    const v = ventaParte(name);
    const setName = setDe(name);
    if (!tieneSet(invSets, setName)) {
      cache.set(name, v);
      motivos?.set(name, "venta");
      return v;
    }
    const reqN = reqDe(setName, name);
    if ((have[name] || 0) + EPS >= reqN) {
      cache.set(name, v);
      motivos?.set(name, "venta");
      return v;
    }

    const partes = invSets[setName];
    const ventaSet = ventaDeSet(setName);
    let otrasCompletas = true;
    let sumaOtras = 0;
    let sumaTodas = 0;
    let faltan = 0;

    for (const p of partes) {
      const r = reqDe(setName, p);
      const vp = ventaParte(p);
      sumaTodas += vp * r;
      const hp = have[p] || 0;
      if (p !== name) {
        if (hp + EPS < r) otrasCompletas = false;
        sumaOtras += vp * r;
      }
      if (r - hp > EPS) faltan += r - hp;
    }

    let val;
    let motivo;
    if (otrasCompletas) {
      val = Math.max(v, ventaSet - sumaOtras);
      motivo = val > v ? "set" : "venta";
    } else {
      const bonusSet = Math.max(0, ventaSet - sumaTodas);
      const w = 1 + pesoMetas * (metasSet.has(setName) ? 1 : 0);
      const bonus = faltan > EPS ? (w * bonusSet) / faltan : 0;
      val = faltan > EPS ? v + bonus : v;
      motivo = bonus > 0 ? (metasSet.has(setName) && pesoMetas > 0 ? "meta" : "set") : "venta";
    }
    cache.set(name, val);
    motivos?.set(name, motivo);
    return val;
  };
}

function construirPorQue({ rel, q, k, escuadra, valueOf, uMotivos, faltanEnSet, modo, evCache, lambda, trazasAntes }) {
  const fallbackMotivo = modo === "ducados" ? "ducados" : "venta";
  const piezas = relicOpenBreakdown(rel.drops, { refinement: k, squadSize: escuadra, valueOf })
    .map(({ drop, value, p }) => ({
      nombre: drop.name,
      prob: p,
      valor: value,
      aporte: p * value,
      motivo: uMotivos.get(drop.name) || fallbackMotivo,
    }))
    .filter((x) => x.aporte > 0)
    .sort((a, b) => b.aporte - a.aporte)
    .slice(0, 3)
    .map((x) => ({
      nombre: x.nombre,
      prob: Math.round(x.prob * 10000) / 10000 || 0,
      valor: red1(x.valor),
      aporte: red1(x.aporte),
      motivo: x.motivo,
      ...(x.motivo === "set" ? { faltan: faltanEnSet(x.nombre) } : {}),
    }));

  const refinos = REFINOS
    .filter((rq) => rq === "Intact" || rq === q || rq === "Rad")
    .map((rq) => {
      const rk = REFINEMENT_KEYS[rq];
      const evKey = `${rel.id}\0${rk}`;
      let ev = evCache.get(evKey);
      if (ev === undefined) {
        ev = relicOpenEV(rel.drops, { refinement: rk, squadSize: escuadra, valueOf });
      }
      const trazasRef = TRACE_COST[rk];
      const costeTrazas = lambda * trazasRef;
      const neto = ev - costeTrazas;
      return {
        q: rq,
        ev: red1(ev),
        costeTrazas: red1(costeTrazas),
        neto: red1(neto),
        trazas: trazasRef,
        elegido: rq === q,
        sinTrazas: trazasAntes != null && trazasAntes < trazasRef,
      };
    });

  return { modo, piezas, refinos, elegido: q };
}

function actualizarEsperado(drops, k, escuadra, have, uFn) {
  const outcomes = [];
  let sumP = 0;
  for (const d of drops) {
    const p = dropProbability(d, drops, k);
    if (p <= 0) continue;
    sumP += p;
    outcomes.push({ name: d.name, p, u: uFn(d.name) });
  }
  if (sumP > 1) {
    for (const o of outcomes) o.p /= sumP;
  } else if (sumP < 1) {
    outcomes.push({ name: null, p: 1 - sumP, u: 0 });
  }
  outcomes.sort((a, b) => a.u - b.u || (a.name === null ? -1 : b.name === null ? 1 : 0));

  let prevF = 0;
  let prevPow = 0;
  let ev = 0;
  let ev2 = 0;
  for (const o of outcomes) {
    const curF = Math.min(1, prevF + o.p);
    const curPow = curF ** escuadra;
    const prob = curPow - prevPow;
    if (o.name != null) {
      have[o.name] = (have[o.name] || 0) + prob;
    }
    ev += prob * o.u;
    ev2 += prob * o.u * o.u;
    prevF = curF;
    prevPow = curPow;
  }
  return Math.max(0, ev2 - ev * ev);
}

export function planRuns(opts) {
  const {
    inventario,
    reliquias,
    fisuras,
    prefs,
    traces = null,
    metas = [],
    precios,
    minutos = missionMinutes,
    ahora = Date.now(),
  } = opts || {};

  const inv = inventario || {};
  const invPiezas = inv.piezas || {};
  const invReliquias = inv.reliquias || {};
  const invSets = inv.sets || {};
  const setDe = typeof inv.setDe === "function" ? inv.setDe : () => null;
  const reqRaw = typeof inv.requeridas === "function" ? inv.requeridas : () => 1;
  const reqDe = (setName, partName) => reqRaw(setName, partName) || 1;

  const p = prefs || {};
  const modo = p.modo === "ducados" ? "ducados" : "plat";
  const escuadra = Math.min(4, Math.max(1, Math.round(Number.isFinite(p.escuadra) ? p.escuadra : 4)));
  const tiposSet = aSetFiltro(p.tipos);
  const erasSet = aSetFiltro(p.eras);
  const allowSP = p.sp ?? true;
  const allowStorm = p.storm ?? false;
  const limiteMin = Number.isFinite(p.limiteMin) ? p.limiteMin : null;
  const pesoMetas = Number.isFinite(p.pesoMetas) ? p.pesoMetas : 1;

  const pr = precios || {};
  const fnValor = typeof pr.valor === "function" ? pr.valor : () => 0;
  const fnSet = typeof pr.set === "function" ? pr.set : () => 0;
  const fnTendencia = typeof pr.tendencia === "function" ? pr.tendencia : null;
  const fnDucados = typeof pr.ducados === "function" ? pr.ducados : null;
  const fnMinutos = typeof minutos === "function" ? minutos : missionMinutes;
  const nowMs = Number.isFinite(ahora) ? ahora : Date.now();

  const fisurasPermitidas = filtrarFisuras(fisuras, { allowSP, allowStorm, tiposSet, fnMinutos });
  const { stock, porEra } = prepararReliquias(invReliquias, reliquias || {}, erasSet);

  if (fisurasPermitidas.length === 0 || porEra.size === 0) {
    return { pasos: [], totales: { min: 0, valor: 0, rango: [0, 0], sets: [] } };
  }

  const have = {};
  for (const [k, v] of Object.entries(invPiezas)) {
    have[k] = Number(v) || 0;
  }

  const faltanEnSet = (name) => {
    const setName = setDe(name);
    return invSets[setName].reduce(
      (n, parte) => n + Math.max(0, reqDe(setName, parte) - (Number(invPiezas[parte]) || 0)), 0);
  };

  const metasSet = aSetMetas(metas);
  const utilidad = crearUtilidad({ modo, invSets, setDe, reqDe, metasSet, pesoMetas, fnValor, fnSet, fnTendencia, fnDucados });
  const lambda = modo === "ducados" ? PRECIO_TRACE * DUCATS_PER_PLAT : PRECIO_TRACE;

  let trazas = traces != null && Number.isFinite(traces) ? Math.max(0, traces) : null;
  let t = 0;
  let actual = null;
  const pasos = [];

  for (let i = 0; i < MAX_APERTURAS; i++) {
    const uCache = new Map();
    const uMotivos = new Map();
    const evCache = new Map();
    const uIter = (name) => utilidad(have, uCache, name, uMotivos);
    const valueOf = (d) => uIter(d.name);

    let mejor = null;
    let mejorSinTrazas = -Infinity;

    for (const f of fisurasPermitidas) {
      const m = f.baseMin + (f !== actual ? COSTE_CAMBIO_MIN : 0);
      if (!Number.isFinite(m) || m <= 0) continue;
      if (limiteMin != null && t + m > limiteMin + EPS) continue;
      if (!(nowMs + (t + m) * 60000 < f.expMs)) continue;

      for (const era of f.eras) {
        const lista = porEra.get(era);
        if (!lista) continue;
        for (const rel of lista) {
          if ((stock[rel.id] || 0) <= 0) continue;
          for (const q of REFINOS) {
            const k = REFINEMENT_KEYS[q];
            const coste = TRACE_COST[k];
            const evKey = `${rel.id}\0${k}`;
            let v = evCache.get(evKey);
            if (v === undefined) {
              v = relicOpenEV(rel.drops, { refinement: k, squadSize: escuadra, valueOf });
              evCache.set(evKey, v);
            }
            const score = (v - lambda * coste) / m;
            if (trazas != null && trazas < coste) {
              if (score > 0 && score > mejorSinTrazas) mejorSinTrazas = score;
              continue;
            }
            if (score > 0 && (!mejor || score > mejor.score)) {
              mejor = { f, rel, q, k, coste, m, v, score };
            }
          }
        }
      }
    }

    if (!mejor) {
      if (mejorSinTrazas > 0 && pasos.length > 0 && !pasos[pasos.length - 1].avisos.includes("sinTrazas")) {
        pasos[pasos.length - 1].avisos.push("sinTrazas");
      }
      break;
    }

    const { f, rel, q, k, coste, m, v } = mejor;
    const trazasAntes = trazas;
    stock[rel.id] -= 1;
    if (trazas != null) trazas -= coste;
    t += m;
    const mismaFisura = f === actual;
    actual = f;

    const porQue = construirPorQue({ rel, q, k, escuadra, valueOf, uMotivos, faltanEnSet, modo, evCache, lambda, trazasAntes });

    const setsTocados = new Set();
    for (const d of rel.drops) {
      const s = setDe(d.name);
      if (tieneSet(invSets, s)) setsTocados.add(s);
    }
    const incompletosAntes = [];
    for (const s of setsTocados) {
      if (!setCompleto(s, invSets, have, reqDe)) incompletosAntes.push(s);
    }

    const varianza = actualizarEsperado(rel.drops, k, escuadra, have, uIter);

    const ultimo = pasos[pasos.length - 1];
    let paso;
    if (ultimo && mismaFisura) {
      paso = ultimo;
      const entrada = paso.reliquias.find((x) => x.id === rel.id && x.refino === q);
      if (entrada) {
        entrada.n += 1;
      } else {
        paso.reliquias.push({ id: rel.id, refino: q, n: 1, porQue });
      }
    } else {
      paso = {
        fisura: {
          node: f.node,
          type: f.type,
          tier: f.tier,
          expiry: f.expiry,
          isSP: f.isSP,
          isStorm: f.isStorm,
        },
        reliquias: [{ id: rel.id, refino: q, n: 1, porQue }],
        porQue,
        min: 0,
        valor: 0,
        setsCompletados: [],
        avisos: [],
        _var: 0,
        _expMs: f.expMs,
        _finMs: 0,
      };
      pasos.push(paso);
    }

    paso.min += m;
    paso.valor += v;
    paso._var += varianza;
    paso._expMs = f.expMs;
    paso._finMs = nowMs + t * 60000;

    for (const s of incompletosAntes) {
      if (setCompleto(s, invSets, have, reqDe) && !paso.setsCompletados.includes(s)) {
        paso.setsCompletados.push(s);
      }
    }
    if (mejorSinTrazas > mejor.score && !paso.avisos.includes("sinTrazas")) {
      paso.avisos.push("sinTrazas");
    }
  }

  const pasosFinal = [];
  let sumMin = 0;
  let sumValor = 0;
  let sumVar = 0;
  const setsUnion = new Set();

  for (const paso of pasos) {
    if (Number.isFinite(paso._expMs) && paso._expMs - paso._finMs <= AVISO_CADUCA_MS && !paso.avisos.includes("caduca")) {
      paso.avisos.push("caduca");
    }
    const sd = Math.sqrt(paso._var);
    const lo = red1(Math.max(0, paso.valor - sd));
    const hi = red1(paso.valor + sd);
    const min = red1(paso.min);
    const valor = red1(paso.valor);
    sumMin += min;
    sumValor += valor;
    sumVar += paso._var;
    for (const s of paso.setsCompletados) setsUnion.add(s);
    pasosFinal.push({
      fisura: paso.fisura,
      reliquias: paso.reliquias,
      porQue: paso.porQue,
      min,
      valor,
      rango: [lo, hi],
      setsCompletados: paso.setsCompletados,
      avisos: paso.avisos,
    });
  }

  const totalValor = red1(sumValor);
  const totalSd = Math.sqrt(sumVar);

  return {
    pasos: pasosFinal,
    totales: {
      min: red1(sumMin),
      valor: totalValor,
      rango: [red1(Math.max(0, totalValor - totalSd)), red1(totalValor + totalSd)],
      sets: [...setsUnion],
    },
  };
}
