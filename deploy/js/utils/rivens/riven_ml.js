import { classifyWeaponMarket, esNegativaBrick } from "./riven_logic.js";
import { state } from "../../state.js";
import { RIVEN_DISPOSITION } from "../../config.js";
import { tipoDeArma, claveStat, esFusionado } from "./riven_cycling.js";
import { pesoDeFusionado, pesosFinosDeArma } from "./riven_weights.js";
import { cargarCombinados } from "./riven_combinados.js";
import { cargarNivelTirada, cargarDe10, atributosAWfm, residuosTirada, precisionNivel, nivelPorMape, registroSinWfm, nombreArma, filaDe10, nivelSinWfm, poblacionTirada, percentilTirada, tiradaDe, preciosDe10, primaDe10, pesoMezcla, filaConNivelModelo, POP_FIABLE } from "./riven_nivel.js";

let _ml = null;
let _loading = null;

export async function loadRivenML() {
  if (_ml) return _ml;
  if (_loading) return _loading;
  _loading = (async () => {
    const base = "assets/ml/";
    const [bands, statWeights, cal] = await Promise.all([
      fetch(base + "price_bands.json").then(r => r.json()).catch(() => ({})),
      fetch(base + "stat_weights.json").then(r => r.json()).catch(() => ({})),
      fetch(base + "calibracion_por_arma.json").then(r => r.json()).catch(() => ({})),
      cargarCombinados(),
    ]);

    _ml = {
      bands: bands || {}, statWeights: statWeights || {},
      cal: cal || {}, drift: (cal && cal.drift) || {}, synlo: (cal && cal.synlo) || {}, nsamp: (cal && cal.nsamp) || {},
    };
    // global stat prior, in state so the appraisal can interpolate stats without weapon data
    const _prior = statWeights && statWeights._global && statWeights._global.pos;
    if (_prior && typeof _prior === "object" && !state.rivenStatPrior) {
      state.rivenStatPrior = _prior;
    }
    if (cal && cal.nsamp && typeof cal.nsamp === "object" && !state.rivenStatNsamp) {
      state.rivenStatNsamp = cal.nsamp;
    }
    cargarNivelTirada().then(m => {
      if (!m || state.rivenNivelTirada === m) return;
      state.rivenNivelTirada = m;
      if (typeof globalThis.refreshCurrentRivenMetaStats === "function") {
        try { globalThis.refreshCurrentRivenMetaStats(); } catch {}
      }
    }).catch(() => {});
    if (statWeights && typeof statWeights === "object" && !state.rivenStatWeights) {
      state.rivenStatWeights = statWeights;
      // through globalThis to avoid the ui_rivens -> riven_ml -> ui_rivens cycle
      if (typeof globalThis.refreshCurrentRivenMetaStats === "function") {
        try { globalThis.refreshCurrentRivenMetaStats(); } catch {}
      }
    }
    if (cal && typeof cal.peso_magnitud === "number" && cal.peso_magnitud > 0) {
      state.rivenPesoMagnitud = cal.peso_magnitud;
    }
    return _ml;
  })();
  return _loading;
}

function _byWeapon(table, weaponName) {
  if (!table || weaponName == null) return undefined;
  if (table[weaponName] != null) return table[weaponName];
  const nl = String(weaponName).toLowerCase();
  const k = Object.keys(table).find(x => x.toLowerCase() === nl);
  return k ? table[k] : undefined;
}

export async function getWeaponMarket(weaponName, meta) {
  const ml = await loadRivenML();
  const bands = ml.bands || {};
  let band = bands[weaponName];
  if (!band) {
    const nl = String(weaponName || "").toLowerCase();
    const k = Object.keys(bands).find(x => x.toLowerCase() === nl);
    band = k ? bands[k] : null;
  }
  return classifyWeaponMarket(meta || (band ? { official_median: band.typical } : null), band);
}

const CORTES_PERCENTIL = [0.95, 0.81, 0.68, 0.35];

async function _tiradaModelo(weaponName, stats) {
  const [nt, de10] = await Promise.all([cargarNivelTirada(), cargarDe10()]);
  if (!nt) return null;
  const t = state.weaponMap?.[weaponName]?.t;
  const { positivos, negativo } = atributosAWfm(stats, tipoDeArma(t));
  if (!positivos.length) return null;
  const tipoCrudo = state.weaponDetailsDB?.find?.(w => w.name === weaponName)?.type ?? null;
  const conocida = nombreArma(nt, weaponName);
  const fila = filaConNivelModelo(nt, weaponName, filaDe10(de10, weaponName, null));
  const registro = fila && !conocida ? registroSinWfm(nt, nivelSinWfm(nt, weaponName, fila), RIVEN_DISPOSITION, tipoCrudo) : null;
  const residuos = fila ? residuosTirada(nt, weaponName, positivos, negativo, registro) : null;
  if (!residuos || !Number.isFinite(residuos[1])) return null;
  return tiradaDe(nt, weaponName, tipoCrudo ?? nt.armas?.[conocida]?.tipo ?? t, residuos[1]);
}

async function _percentilModelo(weaponName, stats) {
  const tirada = await _tiradaModelo(weaponName, stats);
  if (!tirada) return null;
  const u = tirada.u ?? 0.5;
  return Number.isFinite(u) ? u : null;
}

export async function tiradaRiven(weaponName, stats) {
  const tirada = await _tiradaModelo(weaponName, stats);
  if (!tirada || tirada.u == null || !Number.isFinite(tirada.u) || !tirada.fuente) return null;
  return {
    u: tirada.u,
    fuente: tirada.fuente,
    top: Math.max(1, Math.round((1 - tirada.u) * 100)),
  };
}

export async function gradeRiven(weaponName, stats) {
  const g = await _gradoCrudo(weaponName, stats);
  const u = await _percentilModelo(weaponName, stats);
  if (u == null) return g;
  const [cs, ca, cb, cc] = CORTES_PERCENTIL;
  const grade = u >= cs ? "S" : u >= ca ? "A" : u >= cb ? "B" : u >= cc ? "C" : "F";
  return { weapon: weaponName, score: Math.round(u * 100), grade, stats: g.stats };
}

async function _gradoCrudo(weaponName, stats) {
  const ml = await loadRivenML();
  const sw = ml.statWeights || {};
  const findWeapon = (name) => {
    if (sw[name]) return sw[name];
    const nl = String(name || "").trim().toLowerCase();
    const k = Object.keys(sw).find(x => x.toLowerCase() === nl);
    return k ? sw[k] : undefined;
  };
  const W = findWeapon(weaponName) || {};
  const base = sw.__baseline || sw._global || {};
  const lookup = (table, name) => {
    if (!table) return undefined;
    const direct = (t) => {
      if (t[name] != null) return t[name];
      const nl = name.toLowerCase();
      const clave = claveStat(name, tipo);
      const k = Object.keys(t).find(x => x.toLowerCase() === nl) ?? (clave && Object.keys(t).find(x => claveStat(x, tipo) === clave));
      return k ? t[k] : undefined;
    };
    const v = direct(table);
    if (typeof v === "number") return v;
    for (const tier of Object.values(table)) {
      if (tier && typeof tier === "object") {
        const tv = direct(tier);
        if (typeof tv === "number") return tv;
      }
    }
    return undefined;
  };
  const posTier = (w) => w >= 0.75 ? "S" : w >= 0.45 ? "A" : w >= 0.15 ? "B" : "F";
  const isEs = state.currentLang === "es";
  const negLabel = (b) => isEs
    ? (b >= 0.70 ? "RUINOSA" : b >= 0.40 ? "MEDIA" : "INOFENSIVA")
    : (b >= 0.70 ? "RUINOUS" : b >= 0.40 ? "AVERAGE" : "HARMLESS");

  const tipo = tipoDeArma(state.weaponMap?.[weaponName]?.t);

  const out = [];
  const posW = [];
  let negFactor = 1;
  for (const s of stats) {
    if (s.isPositive) {
      const w = (esFusionado(s.name, tipo)
        ? pesoDeFusionado(s.name, weaponName, state.weaponMap?.[weaponName]?.t, W.pos || base.pos)
        : (lookup(W.pos, s.name) ?? lookup(base.pos, s.name))) ?? 0.30;
      posW.push(w);
      out.push({ name: s.name, isPositive: true, weight: +w.toFixed(2), tier: posTier(w), popular: w >= 0.45 });
    } else {
      const wn = lookup(pesosFinosDeArma(weaponName, "neg"), s.name);
      let b = wn != null ? 1 - wn : (lookup(W.pos, s.name) ?? lookup(base.pos, s.name) ?? 0.30);
      b = Math.max(0.05, Math.min(1, b));
      if (b >= 0.40) negFactor *= (1 - 0.6 * b);
      out.push({ name: s.name, isPositive: false, badness: +b.toFixed(2), label: negLabel(b) });
    }
  }
  const top = [...posW].sort((x, y) => y - x).slice(0, 2);
  const posAvg = top.length ? (top.reduce((a, b) => a + b, 0) / top.length) : 0;
  const best = posW.length ? Math.max(...posW) : 0;
  const score = Math.round(Math.max(0, Math.min(100, (0.6 * posAvg + 0.4 * best) * negFactor * 100)));
  const grade = score >= 85 ? "S" : score >= 70 ? "A" : score >= 50 ? "B" : score >= 30 ? "C" : "F";
  return { weapon: weaponName, score, grade, stats: out };
}

export async function weaponPrecision(weaponName) {
  const rec = precisionNivel(await cargarNivelTirada(), weaponName);
  if (!rec) return null;
  const mape = Math.round(rec.mape);
  const nivel = nivelPorMape(mape) || "baja";
  const grade = state.currentLang === "es" ? nivel : { alta: "high", media: "medium", baja: "low" }[nivel];
  return { mape, grade, n: rec.n || null };
}

export async function rivenScores(weaponName, itemAttributes) {
  const g = await gradeRiven(weaponName, itemAttributes);
  const _grade = (s) => s >= 85 ? "S" : s >= 70 ? "A" : s >= 50 ? "B" : s >= 30 ? "C" : "F";
  const rollPerStat = [];
  const posPcts = [];
  for (const a of itemAttributes) {
    const v = Math.abs(a.value || 0), lo = Math.abs(a.minIdeal || 0), hi = Math.abs(a.maxIdeal || 0);
    let pct = hi > lo ? (v - lo) / (hi - lo) : (v > 0 ? 1 : 0);
    pct = Math.max(0, Math.min(1, pct));
    rollPerStat.push({ name: a.name, isPositive: !!a.isPositive, pct: Math.round(pct * 100) });
    if (a.isPositive) posPcts.push(pct);
  }
  const rollScore = posPcts.length ? Math.round(posPcts.reduce((x, y) => x + y, 0) / posPcts.length * 100) : 0;
  return {
    weapon: weaponName,
    stat: { score: g.score, grade: g.grade, perStat: g.stats },
    roll: { score: rollScore, grade: _grade(rollScore), perStat: rollPerStat },
  };
}

export async function mlBandEstimate(weaponName, itemAttributes, scoreOverride = null, de = null) {
  const ml = await loadRivenML();
  const bands = ml.bands || {};
  let b = bands[weaponName];
  if (!b) {
    const nl = String(weaponName || "").toLowerCase();
    const k = Object.keys(bands).find(x => x.toLowerCase() === nl);
    b = k ? bands[k] : null;
  }
  const [g, crudo] = await Promise.all([gradeRiven(weaponName, itemAttributes), _gradoCrudo(weaponName, itemAttributes)]);
  const score = (scoreOverride != null && Number.isFinite(scoreOverride)) ? scoreOverride : crudo.score;
  const s = Math.max(0, Math.min(1, (score || 0) / 100));

  const med = (de && de.median > 0) ? de.median : (b ? b.typical : 50);
  let mx = (de && de.max > med) ? de.max : med * 10;
  if (b && b.ceiling > med) {
    mx = Math.min(mx, b.ceiling);
  } else {
    mx = Math.min(mx, med * 8);
  }
  // the floor can never exceed the median: on low volume unrolled can sell above rerolled
  const floor = Math.min((de && de.floor > 0) ? de.floor : Math.round(med * 0.5), Math.round(med * 0.5));
  let sale;
  if (s <= 0.5) {
    sale = Math.round(floor + (med - floor) * (s / 0.5));
  } else {
    const frac = (s - 0.5) / 0.5;
    const skew = Math.max(1.2, mx / med);
    sale = Math.round(med * Math.pow(skew, Math.pow(frac, 1.5)));
  }
  sale = Math.max(floor, sale);

  let list = sale;
  const q = b && Array.isArray(b.q) && b.q.length === 9 ? b.q : null;
  if (q) {
    const hi = Math.max(b.ceiling, q[8]);
    if (s <= 0.1) list = Math.round(b.floor + (q[0] - b.floor) * (s / 0.1));
    else if (s >= 0.9) list = Math.round(q[8] + (hi - q[8]) * ((s - 0.9) / 0.1));
    else { const pos = (s - 0.1) / 0.1, i = Math.floor(pos), f = pos - i; list = Math.round(q[i] + (q[Math.min(8, i + 1)] - q[i]) * f); }
  }
  return { price: sale, list, floor, median: med, max: mx, score: Math.round(score), grade: g.grade };
}

export function robustPriceBand(weapon, history) {
  const served = (_ml && _ml.bands && weapon) ? _ml.bands[weapon.name] : null;
  const days = Array.isArray(history?.data) ? history.data
    : (Array.isArray(history) ? history : []);
  const median = (arr) => {
    const v = arr.filter(x => typeof x === "number" && x > 0).sort((a, b) => a - b);
    return v.length ? v[Math.floor((v.length - 1) / 2)] : 0;
  };
  const deUn = weapon?.de_unrolled || {};
  const deRe = weapon?.de_rerolled || {};

  let floor = (weapon && weapon.official_median > 0 ? weapon.official_median : 0)
    || median(days.map(d => d.official_median)) || deUn.median || (served && served.floor) || 15;

  let typical;
  if (deRe.median > 0 && deRe.median >= floor && (deRe.pop || 0) >= 1) {
    typical = deRe.median;
  } else {
    const histPrem = median(days.map(d => d.rerolled_premium_ratio).filter(x => x > 1.05));
    typical = histPrem > 1 ? Math.round(floor * histPrem)
      : (served && served.typical > floor ? served.typical : Math.round(floor * 1.7));
  }
  if (typical < floor) typical = Math.round(floor * 1.5);

  let ceiling = (served && served.ceiling > typical) ? served.ceiling : 0;
  if (!ceiling) {
    ceiling = typical * 5;
    const obsMax = Math.max(deUn.max_price || 0, deRe.max_price || 0, median(days.map(d => d.web_max)) || 0);
    if (obsMax > typical) ceiling = Math.max(ceiling, typical + (obsMax - typical) * 0.35);
    ceiling = Math.min(ceiling, typical * 8);
  }
  ceiling = Math.max(ceiling, typical * 3);

  return { floor: Math.round(floor), typical: Math.round(typical), ceiling: Math.round(ceiling) };
}

function _synergy(weapon, itemAttributes, weaponData) {
  const dw = weapon.dynamic_weights || (weaponData && weaponData.dynamic_weights) || {};
  if (Object.keys(dw).length === 0) return null;
  const tipo = tipoDeArma((weaponData && weaponData.t) || weapon.t);
  const dwKey = (name) => {
    const nl = name.toLowerCase();
    const clave = claveStat(name, tipo);
    return Object.keys(dw).find(k => k.toLowerCase() === nl) ?? (clave ? Object.keys(dw).find(k => claveStat(k, tipo) === clave) : undefined);
  };
  let synergy = 0;
  for (const a of itemAttributes) {
    if (!a.isPositive) continue;
    if (esFusionado(a.name, tipo)) {
      synergy += pesoDeFusionado(a.name, weapon.name || (weaponData && weaponData.name), (weaponData && weaponData.t) || weapon.t, dw) ?? 0.05;
      continue;
    }
    const k = dwKey(a.name);
    synergy += k ? (parseFloat(dw[k]) || 0.05) : 0.05;
  }
  return synergy;
}

const BANDA_LOG = [
  [3.2581, { 0.25: -0.3716, 0.8: 0.9416, 0.9: 1.5141, 0.95: 2.1147 }],
  [4.4067, { 0.25: -0.47, 0.8: 1.5512, 0.9: 2.139, 0.95: 2.551 }],
  [5.5835, { 0.25: -0.1989, 0.8: 1.2022, 0.9: 1.7545, 0.95: 2.1531 }],
  [6.7075, { 0.25: -0.3159, 0.8: 0.4565, 0.9: 0.8751, 0.95: 1.2579 }],
];

function offsetBanda(p50, q) {
  const lp = Math.log(p50);
  if (lp <= BANDA_LOG[0][0]) return BANDA_LOG[0][1][q];
  for (let i = 1; i < BANDA_LOG.length; i++) {
    const [x1, y1] = BANDA_LOG[i];
    if (lp <= x1) {
      const [x0, y0] = BANDA_LOG[i - 1];
      return y0[q] + (y1[q] - y0[q]) * (lp - x0) / (x1 - x0);
    }
  }
  return BANDA_LOG[BANDA_LOG.length - 1][1][q];
}

export async function predictRivenMLBand(weapon, itemAttributes, weaponData = null, rerolls = 0, scoreOverride = null) {
  const [ml, nt, de10] = await Promise.all([loadRivenML(), cargarNivelTirada(), cargarDe10()]);
  const synergy = _synergy(weapon, itemAttributes, weaponData);
  const wname = weapon.name || weapon.weaponName;
  const qs = [0.25, 0.5, 0.8, 0.9, 0.95];
  const drift = _byWeapon(ml.drift, wname) || 1.0;

  let scoreVal = scoreOverride;
  if (!Number.isFinite(scoreVal)) { const g = await _gradoCrudo(wname, itemAttributes); scoreVal = g.score; }
  const s = Math.max(0, Math.min(1, (scoreVal || 0) / 100));

  const b = _byWeapon(ml.bands, wname);
  const deRe = weapon.de_rerolled || (weaponData && weaponData.de_rerolled) || {};
  const deUn = weapon.de_unrolled || (weaponData && weaponData.de_unrolled) || {};
  const usaDE = (deRe.median > 0 || deUn.median > 0);
  let deMedRaw = usaDE ? (deRe.median > 0 ? deRe.median : deUn.median) : (b ? b.typical : 50);
  if (deRe.median > 0 && (deRe.pop || 0) < 3 && deUn.median > 0 && deMedRaw > deUn.median * 4) {
    deMedRaw = deUn.median * 4;
  }
  const deMed = deMedRaw;
  let deMax = (deRe.max_price || deRe.max || 0);
  const deSd = (deRe.stddev > 0 && (deRe.pop || 0) >= 3) ? deRe.stddev : 0;
  const robustMax = deSd > 0 ? Math.max(deMed + 2 * deSd, deMed * 3) : 0;
  if (robustMax > deMed) deMax = deMax > deMed ? Math.min(deMax, robustMax) : robustMax;
  deMax = deMax > deMed ? Math.min(deMax, deMed * 8) : deMed * 5;
  const deFloor = Math.max(1, Math.round(Math.min(deMed, deUn.median || deMed) * 0.45));
  const popSuelo = (deUn.median > 0 && deUn.median < deMed) || !(deRe.median > 0) ? deUn.pop : deRe.pop;
  const levelMap = (f) => {
    if (f <= 0.5) return deFloor + (deMed - deFloor) * (f / 0.5);
    const fr = (f - 0.5) / 0.5, skew = Math.max(1.3, deMax / deMed);
    return deMed * Math.pow(skew, Math.pow(fr, 1.5));
  };

  const neg = itemAttributes.find(a => !a.isPositive);
  const esBrick = !!neg && esNegativaBrick({ ...weapon, dynamic_weights: weapon.dynamic_weights || (weaponData && weaponData.dynamic_weights) }, neg.name, (weaponData && weaponData.t) || weapon.t, wname);

  const OFF = { 0.25: -0.12, 0.50: 0.0, 0.80: 0.10, 0.90: 0.15, 0.95: 0.20 };
  const floor = deFloor;
  const out = {};

  const { positivos, negativo } = atributosAWfm(itemAttributes, tipoDeArma((weaponData && weaponData.t) || weapon.t));
  const tipoCrudo = state.weaponDetailsDB?.find?.(w => w.name === wname)?.type ?? null;
  const conocida = nombreArma(nt, wname);
  const filaDe = filaDe10(de10, wname, deRe);
  const pesoDe = pesoMezcla(nt, wname, filaDe);
  const registro = filaDe && !conocida ? registroSinWfm(nt, nivelSinWfm(nt, wname, filaDe), RIVEN_DISPOSITION, tipoCrudo) : null;
  const residuos = filaDe ? residuosTirada(nt, wname, positivos, negativo, registro) : null;
  if (residuos) {
    const suelo = usaDE && (Number(popSuelo) || 0) >= POP_FIABLE ? floor : 1;
    const pDe = pesoDe > 0 ? preciosDe10(filaDe, percentilTirada(poblacionTirada(nt, wname, tipoCrudo ?? nt.armas[conocida]?.tipo ?? ((weaponData && weaponData.t) || weapon.t)), residuos[1]), qs, nt.rho, primaDe10(nt, filaDe[3])) : null;
    const nivel = pesoDe < 1 ? nt.armas[conocida].nivel : 0;
    qs.forEach((a, i) => {
      const v = pesoDe === 1 ? pDe[i] : Math.exp(pesoDe > 0 ? pesoDe * Math.log(pDe[i]) + (1 - pesoDe) * (nivel + residuos[i]) : nivel + residuos[i]);
      out[a] = Math.max(suelo, Math.round(v));
    });
    const techo = filaDe[2] > 0 ? filaDe[2] : Infinity;
    for (const a of qs) if (a !== 0.5) out[a] = Math.max(suelo, Math.round(Math.min(techo, out[0.5] * Math.exp(offsetBanda(out[0.5], a)))));
    out[0.25] = Math.min(out[0.25], out[0.5]);
  } else {
    for (const a of qs) {
      const f = Math.max(0, Math.min(1, s + (OFF[a] != null ? OFF[a] : 0)));
      out[a] = Math.max(floor, Math.round(levelMap(f)));
    }
  }
  let prev = 0;
  for (const a of qs) { out[a] = Math.max(out[a], prev); prev = out[a]; }

  const synlo = _byWeapon(ml.synlo, wname);
  const nsamp = _byWeapon(ml.nsamp, wname) || 0;
  const esTrash = (synlo != null) && (synergy != null) && (synergy <= synlo);
  const lowConf = esTrash || nsamp < 40;
  const p = (a) => out[a] != null ? out[a] : out[0.5];
  return {
    p25: p(0.25), p50: p(0.5), p80: p(0.8), p90: p(0.9), p95: p(0.95),
    price: p(0.5), floor, drift: +drift.toFixed(3),
    fuente: residuos ? (pesoDe === 1 ? "de10" : pesoDe > 0 ? "mezcla" : "modelo") : "curva",
    confianza: lowConf ? "baja" : "alta",
    aviso: lowConf ? (esTrash ? "trash" : "pocosDatos") : null,
    regla: esBrick ? "BRICK" : (rerolls === 0 ? "0roll" : "q"),
  };
}

export async function predictRivenMLPrice(weapon, itemAttributes, weaponData = null, rerolls = 0) {
  const band = await predictRivenMLBand(weapon, itemAttributes, weaponData, rerolls);
  return band.p50;
}

let _comp = null;
const LN51 = Math.log(51);
const BAJAR_CONFIANZA = { alta: "media", media: "baja", baja: "baja" };

function _indexStats(stats) {
  const statIdx = new Map();
  const multIdx = new Set();
  for (let i = 0; i < stats.length; i++) {
    const s = stats[i];
    statIdx.set(s, i);
    if (atributosAWfm([{ name: s, value: 0, isPositive: true }], 0).positivos[0]?.[1] === 1) {
      multIdx.add(i);
    }
  }
  return { statIdx, multIdx };
}

function _expandirFilasComparables(datos, ns, multIdx, inicio, count, ei0, eVal0, eLeft0, mc0) {
  const mc = new Int32Array(mc0);
  const filas = new Array(count);
  let ei = ei0;
  let eVal = eVal0;
  let eLeft = eLeft0;
  for (let j = 0; j < count; j++) {
    const row = inicio + j;
    if (eLeft === 0) {
      eVal = datos.e[ei++];
      eLeft = datos.e[ei++];
    }
    eLeft--;
    const pos = datos.c[datos.g[row]];
    const neg = datos.n[row];
    const attrs = new Array((pos.length + (neg ? 1 : 0)) * 2);
    let ai = 0;
    for (let pi = 0; pi < pos.length; pi++) {
      const idx = pos[pi];
      const raw = datos.m[idx][mc[idx]++];
      attrs[ai++] = idx;
      attrs[ai++] = raw == null ? null : (multIdx.has(idx) ? raw : raw / 10);
    }
    if (neg) {
      const idx = neg - 1;
      const bucket = ns + idx;
      const raw = datos.m[bucket][mc[bucket]++];
      attrs[ai++] = -neg;
      attrs[ai++] = raw == null ? null : (multIdx.has(idx) ? raw : raw / 10);
    }
    filas[j] = [datos.p[row], datos.t[row], eVal, attrs];
  }
  return filas;
}

function _crearArmaComparables(datos, ns, multIdx, ref, inicio, count, ei0, eVal0, eLeft0, mc0) {
  return {
    ref,
    get filas() {
      return _expandirFilasComparables(datos, ns, multIdx, inicio, count, ei0, eVal0, eLeft0, mc0);
    },
  };
}

function _unpackComparables(d) {
  if (!d) return null;
  if (d.version === 2) {
    if (!Array.isArray(d.s) || !Array.isArray(d.w) || !Array.isArray(d.c) || !Array.isArray(d.p)) return null;
    const stats = d.s;
    const { statIdx, multIdx } = _indexStats(stats);
    const ns = stats.length;
    const mc = new Int32Array(2 * ns);
    const datos = { p: d.p, t: d.t, g: d.g, n: d.n, e: d.e, m: d.m, c: d.c };
    const armas = {};
    let row = 0;
    let rpos = 0;
    let ei = 0;
    let eVal = 0;
    let eLeft = 0;
    for (let wi = 0; wi < d.w.length; wi++) {
      const ref = {};
      const rEnd = rpos + d.rk[wi];
      for (; rpos < rEnd; rpos++) {
        ref[String(d.ri[rpos])] = d.rv[rpos];
      }
      const inicio = row;
      const count = d.k[wi];
      const ei0 = ei;
      const eVal0 = eVal;
      const eLeft0 = eLeft;
      const mc0 = new Int32Array(mc);
      for (let j = 0; j < count; j++, row++) {
        if (eLeft === 0) {
          eVal = d.e[ei++];
          eLeft = d.e[ei++];
        }
        eLeft--;
        const pos = d.c[d.g[row]];
        for (let pi = 0; pi < pos.length; pi++) {
          mc[pos[pi]]++;
        }
        const neg = d.n[row];
        if (neg) {
          mc[ns + neg - 1]++;
        }
      }
      armas[d.w[wi]] = _crearArmaComparables(datos, ns, multIdx, ref, inicio, count, ei0, eVal0, eLeft0, mc0);
    }
    return { version: d.version, fecha_datos: d.f, stats, armas, statIdx, multIdx };
  }
  if (!Array.isArray(d.stats) || !d.armas) return null;
  return { ...d, ..._indexStats(d.stats) };
}

export function loadComparables() {
  if (!_comp) {
    _comp = fetch("assets/ml/comparables.json")
      .then(r => (r.ok ? r.json() : null))
      .then(_unpackComparables)
      .catch(() => null);
  }
  return _comp;
}

export async function comparablesRiven(weaponName, itemAttributes, weaponData = null, rerolls = 0) {
  const comp = await loadComparables();
  if (!comp) return null;
  const arma = _byWeapon(comp.armas, weaponName);
  const filas = arma?.filas;
  if (!Array.isArray(filas) || filas.length < 5) return null;
  const t = (weaponData && weaponData.t) || state.weaponMap?.[weaponName]?.t;
  const { positivos, negativo } = atributosAWfm(itemAttributes, tipoDeArma(t));
  const ref = arma.ref || {};
  const qPos = new Map();
  let extra = comp.stats.length;
  for (const [name, val] of positivos) {
    const idx = comp.statIdx.has(name) ? comp.statIdx.get(name) : extra++;
    qPos.set(idx, Number.isFinite(val) ? (comp.multIdx.has(idx) ? Math.abs(val - 1) : Math.abs(val)) : NaN);
  }
  const qNeg = negativo ? (comp.statIdx.has(negativo[0]) ? comp.statIdx.get(negativo[0]) : -1) : null;
  const ln1Rq = Math.log(1 + Math.max(0, Number(rerolls) || 0));
  const scored = new Array(filas.length);
  for (let fi = 0; fi < filas.length; fi++) {
    const [precio, tiradas, edadDias, paresRaw] = filas[fi];
    const pares = paresRaw || [];
    let rPosCount = 0;
    let inter = 0;
    let magSum = 0;
    let rNeg = null;
    for (let i = 0; i < pares.length; i += 2) {
      const rawIdx = pares[i];
      if (rawIdx < 0) {
        rNeg = -rawIdx - 1;
      } else {
        rPosCount++;
        if (qPos.has(rawIdx)) {
          inter++;
          const qMag = qPos.get(rawIdx);
          const rRaw = pares[i + 1];
          const refMag = Number(ref[rawIdx]);
          if (Number.isFinite(qMag) && rRaw != null && Number.isFinite(rRaw) && refMag > 0) {
            const rMag = comp.multIdx.has(rawIdx) ? Math.abs(rRaw - 1) : Math.abs(rRaw);
            magSum += Math.min(1, Math.abs(qMag - rMag) / refMag);
          } else {
            magSum += 1;
          }
        }
      }
    }
    const union = qPos.size + rPosCount - inter;
    const dPos = union > 0 ? 1 - inter / union : 0;
    const dNeg = qNeg === rNeg ? 0 : (qNeg === null || rNeg === null) ? 0.5 : 1;
    const dMag = inter > 0 ? magSum / inter : 1;
    const dRoll = Math.min(1, Math.abs(ln1Rq - Math.log(1 + Math.max(0, Number(tiradas) || 0))) / LN51);
    const dAge = Math.min(1, Math.max(0, Number(edadDias) || 0) / 180);
    const d = 0.45 * dPos + 0.15 * dNeg + 0.20 * dMag + 0.12 * dRoll + 0.08 * dAge;
    scored[fi] = { precio, d, w: 1 / (d + 0.05) };
  }
  scored.sort((a, b) => a.d - b.d);
  const k = Math.min(15, scored.length);
  const top = scored.slice(0, k);
  let totalW = 0;
  let sumD = 0;
  for (let i = 0; i < k; i++) {
    totalW += top[i].w;
    sumD += top[i].d;
  }
  const byPrice = [...top].sort((a, b) => a.precio - b.precio);
  const wq = (q) => {
    const target = q * totalW;
    let acc = 0;
    for (let i = 0; i < byPrice.length; i++) {
      acc += byPrice[i].w;
      if (acc >= target) return byPrice[i].precio;
    }
    return byPrice[byPrice.length - 1].precio;
  };
  const p25 = wq(0.25);
  const p50 = wq(0.5);
  const p75 = wq(0.75);
  const meanD = sumD / k;
  const spread = p50 > 0 ? (p75 - p25) / p50 : Infinity;
  const confianza = (k >= 10 && meanD <= 0.30 && spread <= 0.6)
    ? "alta"
    : (k >= 5 && meanD <= 0.55 && spread <= 1.2)
      ? "media"
      : "baja";
  return { p25, p50, p75, n: k, meanD, confianza, fecha: comp.fecha_datos || null };
}

export async function tasarRiven(weapon, itemAttributes, weaponData = null, rerolls = 0, scoreOverride = null) {
  const wname = weapon.name || weapon.weaponName;
  const wType = (weaponData && weaponData.t) ? weaponData : weapon;
  const [band, comp, nt] = await Promise.all([
    predictRivenMLBand(weapon, itemAttributes, weaponData, rerolls, scoreOverride),
    comparablesRiven(wname, itemAttributes, wType, rerolls),
    cargarNivelTirada(),
  ]);
  const precio = Math.round(band.p50);
  if (comp) {
    const lo = Math.max(1, Math.round(Math.min(comp.p25, precio)));
    const hi = Math.max(lo, Math.round(Math.max(comp.p75, precio)));
    const confianza = band.aviso === "trash" ? (BAJAR_CONFIANZA[comp.confianza] || "baja") : comp.confianza;
    return {
      precio,
      horquilla: [lo, hi],
      confianza,
      fuente: band.fuente,
      fecha: comp.fecha,
      n: comp.n,
      comparables: true,
      banda: band,
    };
  }
  const lo = Math.max(1, Math.round(band.p25));
  const hi = Math.max(lo, Math.round(band.p80));
  const confianza = band.fuente === "curva" ? "baja" : (band.confianza === "alta" ? "media" : "baja");
  return {
    precio,
    horquilla: [lo, hi],
    confianza,
    fuente: band.fuente,
    fecha: nt?.fecha_datos || null,
    n: 0,
    comparables: false,
    banda: band,
  };
}
