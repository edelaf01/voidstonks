const EPS = 1e-9;
const DUP_TOL = 1;
const SAC_TOL = 5;

export const RIVEN_CC_MIN = -200;
export const RIVEN_CC_MAX = 600;
export const COMBO_DEFECTO = 12;

export const COMBO_ARMAS = Object.freeze({
  "Venka Prime": 13,
  "Dex Nikana": 11,
});

const COMBO_MAX = Math.max(COMBO_DEFECTO, ...Object.values(COMBO_ARMAS));

export const MD_MODS = Object.freeze({
  galvanized_steel: Object.freeze({
    id: "galvanized_steel",
    name: "Galvanized Steel",
    img: "assets/mods/galvanized_steel.webp",
    tier: "galvanized",
    maxRank: 10,
    peso: 1,
  }),
  blood_rush: Object.freeze({
    id: "blood_rush",
    name: "Blood Rush",
    img: "assets/mods/blood_rush.webp",
    tier: "silver",
    maxRank: 10,
    peso: 2,
  }),
  true_steel: Object.freeze({
    id: "true_steel",
    name: "True Steel",
    img: "assets/mods/true_steel.webp",
    tier: "bronze",
    maxRank: 5,
    peso: 3,
  }),
  amalgam_ripkas_true_steel: Object.freeze({
    id: "amalgam_ripkas_true_steel",
    name: "Amalgam Ripkas True Steel",
    img: "assets/mods/amalgam_ripkas_true_steel.webp",
    tier: "amalgam",
    maxRank: 5,
    peso: 4,
  }),
  gladiator_might: Object.freeze({
    id: "gladiator_might",
    name: "Gladiator Might",
    img: "assets/mods/gladiator_might.webp",
    tier: "silver",
    maxRank: 0,
    peso: 5,
  }),
  sacrificial_steel: Object.freeze({
    id: "sacrificial_steel",
    name: "Sacrificial Steel",
    img: "assets/mods/sacrificial_steel.webp",
    tier: "umbra",
    maxRank: 10,
    peso: 6,
  }),
  gladiator_vice: Object.freeze({
    id: "gladiator_vice",
    name: "Gladiator Vice",
    img: null,
    tier: "gold",
    maxRank: 0,
    peso: 7,
  }),
  gladiator_rush: Object.freeze({
    id: "gladiator_rush",
    name: "Gladiator Rush",
    img: null,
    tier: "bronze",
    maxRank: 0,
    peso: 8,
  }),
  sacrificial_pressure: Object.freeze({
    id: "sacrificial_pressure",
    name: "Sacrificial Pressure",
    img: null,
    tier: "umbra",
    maxRank: 0,
    peso: 9,
  }),
  riven: Object.freeze({
    id: "riven",
    name: "Riven",
    img: "assets/mods/veiled_riven.webp",
    tier: "riven",
    maxRank: 0,
  }),
  galvanized_reflex: Object.freeze({
    id: "galvanized_reflex",
    name: "Galvanized Reflex",
    img: null,
    tier: "galvanized",
    maxRank: 0,
  }),
});

export const MD_BONOS = Object.freeze([
  Object.freeze({ id: "voruna", grupo: "warframe", origen: "Voruna", nombre: "Shroud of Dynar", tipo: "fijo", pct: 100 }),
  Object.freeze({ id: "kullervo", grupo: "warframe", origen: "Kullervo", nombre: "Wrathful Advance", tipo: "fijo", opciones: Object.freeze([0, 100, 200]) }),
  Object.freeze({ id: "harrow", grupo: "warframe", origen: "Harrow", nombre: "Covenant", tipo: "fijo", pct: 50 }),
  Object.freeze({ id: "gyre", grupo: "warframe", origen: "Gyre", nombre: "Cathode Grace", tipo: "mods", pct: 50 }),
  Object.freeze({ id: "avenger", grupo: "misc", origen: "", nombre: "Arcane Avenger", tipo: "fijo", pct: 45 }),
  Object.freeze({ id: "naramon", grupo: "misc", origen: "Naramon", nombre: "Killer's Rush", tipo: "mods", pct: 50 }),
  Object.freeze({ id: "gladiator", grupo: "set", origen: "", nombre: "Gladiator", tipo: "combo", pctPorPieza: 10, max: 3 }),
]);

const BONOS_DEFECTO = Object.freeze({
  voruna: false,
  kullervo: 0,
  harrow: false,
  gyre: false,
  avenger: false,
  naramon: false,
  gladiator: 0,
});

const STEEL_IDS = Object.freeze([
  "galvanized_steel",
  "true_steel",
  "amalgam_ripkas_true_steel",
  "sacrificial_steel",
]);

const MODS_FIJABLES = Object.freeze(
  Object.keys(MD_MODS).filter((id) => MD_MODS[id].maxRank > 0)
);

const FIJOS_DEFECTO = Object.freeze({});

export const MD_CONFIG_DEFECTO = Object.freeze({
  arma: "",
  modo: "combo",
  ccManual: null,
  comboPesado: COMBO_DEFECTO,
  riven: 0,
  bonos: BONOS_DEFECTO,
  reflexCargas: 0,
  priorGalv: true,
  fijos: FIJOS_DEFECTO,
});

export function comboMaxArma(nombre) {
  return typeof nombre === "string" && Object.hasOwn(COMBO_ARMAS, nombre)
    ? COMBO_ARMAS[nombre]
    : COMBO_DEFECTO;
}

export function tasaDuplicado(cc) {
  if (!Number.isFinite(cc) || cc <= 0) return 0;
  if (cc <= 100) return cc;
  if (cc < 200) return 200 - cc;
  return 0;
}

const num = (v, def, min, max, entero = false) => {
  if (typeof v !== "number" && (typeof v !== "string" || v.trim() === "")) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  const acotado = Math.min(max, Math.max(min, entero ? Math.round(n) : n));
  return acotado === 0 ? 0 : acotado;
};

const parseCombo = (v, max = COMBO_MAX) => {
  const def = Math.min(COMBO_DEFECTO, max);
  if (typeof v !== "number" && (typeof v !== "string" || v.trim() === "")) return def;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(1, Math.floor(n))) : def;
};

export function normalizaBonosMD(bonos) {
  const b = bonos && typeof bonos === "object" && !Array.isArray(bonos) ? bonos : {};
  const kull = Number(b.kullervo);
  return {
    voruna: b.voruna === true,
    kullervo: kull === 200 || kull === 100 ? kull : 0,
    harrow: b.harrow === true,
    gyre: b.gyre === true,
    avenger: b.avenger === true,
    naramon: b.naramon === true,
    gladiator: num(b.gladiator, 0, 0, 3, true),
  };
}

export function claveFijosMD(arma, modo) {
  const nombre = typeof arma === "string" ? arma.trim() : "";
  return `${nombre}|${modo === "heavy" ? "heavy" : "combo"}`;
}

export function normalizaFijosMod(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!src) return {};
  const out = {};
  for (const id of MODS_FIJABLES) {
    if (!Object.hasOwn(src, id)) continue;
    const rank = num(src[id], null, 0, MD_MODS[id].maxRank, true);
    if (rank !== null) out[id] = rank;
  }
  return out;
}

export function normalizaFijosMD(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!src) return {};
  const out = {};
  for (const [key, val] of Object.entries(src)) {
    if (typeof key !== "string" || !key.length) continue;
    const sep = key.lastIndexOf("|");
    if (sep < 0) continue;
    const modo = key.slice(sep + 1);
    if (modo !== "combo" && modo !== "heavy") continue;
    const normKey = `${key.slice(0, sep).trim()}|${modo}`;
    const mods = normalizaFijosMod(val);
    if (Object.keys(mods).length) out[normKey] = mods;
  }
  return out;
}

export function normalizaConfigMD(datos) {
  const d = datos && typeof datos === "object" && !Array.isArray(datos) ? datos : {};
  const arma = typeof d.arma === "string" ? d.arma : MD_CONFIG_DEFECTO.arma;
  const maxCombo = comboMaxArma(arma);
  const ccManual = d.ccManual === null || d.ccManual === undefined || (typeof d.ccManual === "string" && d.ccManual.trim() === "")
    ? null
    : num(d.ccManual, null, 0, 300);
  return {
    arma,
    modo: d.modo === "heavy" ? "heavy" : "combo",
    ccManual,
    comboPesado: num(d.comboPesado, maxCombo, 1, maxCombo, true),
    riven: num(d.riven, 0, RIVEN_CC_MIN, RIVEN_CC_MAX),
    bonos: normalizaBonosMD(d.bonos),
    reflexCargas: num(d.reflexCargas, 0, 0, 4, true),
    priorGalv: d.priorGalv !== false,
    fijos: normalizaFijosMD(d.fijos),
  };
}

export function totalesBonos(bonos, { modo = "combo", combo = COMBO_DEFECTO, reflexCargas = 0 } = {}) {
  const b = normalizaBonosMD(bonos);
  const isHeavy = modo === "heavy";
  const safeCombo = parseCombo(combo);
  const reflexStacks = isHeavy ? num(reflexCargas, 0, 0, 4, true) : 0;
  const comboInicialReflex = reflexStacks > 0 ? reflexStacks + 1 : 1;
  const reflexActivo = isHeavy && reflexStacks > 0 && comboInicialReflex > safeCombo;
  const comboEfectivo = isHeavy ? Math.max(safeCombo, comboInicialReflex) : safeCombo;
  const steps = Math.max(0, comboEfectivo - 1);

  let fijos = 0;
  let aditivos = 0;
  let activos = 0;

  for (const item of MD_BONOS) {
    if (item.tipo === "combo") {
      if (b[item.id] > 0) activos += 1;
      continue;
    }
    if (item.opciones) {
      const val = b[item.id];
      if (val > 0) {
        if (item.tipo === "fijo") fijos += val;
        else aditivos += val;
        activos += 1;
      }
    } else if (b[item.id]) {
      if (item.tipo === "fijo") fijos += item.pct;
      else aditivos += item.pct;
      activos += 1;
    }
  }

  if (reflexActivo) activos += 1;

  return {
    fijos,
    aditivos,
    gladiator: b.gladiator,
    gladiatorPct: 10 * b.gladiator * steps,
    reflexCargas: reflexStacks,
    comboInicialReflex,
    reflexActivo,
    comboEfectivo,
    activos,
  };
}

function compareTuples(a, b) {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

const makeMod = (id, extra) => ({ ...MD_MODS[id], ...extra });

function isBetter(a, b) {
  if (!b) return true;
  if (Math.abs(a.dup - b.dup) > EPS) return a.dup > b.dup;
  if (a.addedCount !== b.addedCount) return a.addedCount < b.addedCount;
  if (a.nonMax !== b.nonMax) return a.nonMax < b.nonMax;
  const cmp = compareTuples(a.order, b.order);
  if (cmp !== 0) return cmp < 0;
  const aUnder = a.cc <= 100 + EPS;
  const bUnder = b.cc <= 100 + EPS;
  if (aUnder !== bUnder) return aUnder;
  return a.rankSum > b.rankSum;
}

function isBetterGalv(a, b) {
  if (!b) return true;
  if (Math.abs(a.dup - b.dup) > EPS) return a.dup > b.dup;
  if (a.addedCount !== b.addedCount) return a.addedCount < b.addedCount;
  if (a.otherRankSum !== b.otherRankSum) return a.otherRankSum < b.otherRankSum;
  const cmp = compareTuples(a.order, b.order);
  if (cmp !== 0) return cmp < 0;
  const aUnder = a.cc <= 100 + EPS;
  const bUnder = b.cc <= 100 + EPS;
  return aUnder !== bUnder ? aUnder : false;
}

const sameAddedMods = (a, b) =>
  a.length === b.length && a.every((m, i) => m.id === b[i].id && m.rank === b[i].rank);

function parseFijos(raw, isRipkas) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  if (!src) return { steel: null, br: null };
  let steel = null;
  for (const id of STEEL_IDS) {
    if (id === "amalgam_ripkas_true_steel" && !isRipkas) continue;
    if (!Object.hasOwn(src, id)) continue;
    const rank = num(src[id], null, 0, MD_MODS[id].maxRank, true);
    if (rank !== null) {
      steel = { id, rank };
      break;
    }
  }
  const br = Object.hasOwn(src, "blood_rush")
    ? num(src.blood_rush, null, 0, MD_MODS.blood_rush.maxRank, true)
    : null;
  return { steel, br };
}

function buildSteels(heavyMult, ccKind, isRipkas, fixedSteel) {
  const pushGalv = (arr, r) => {
    const pct = 10 * (r + 1) * heavyMult;
    arr.push({
      mods: [makeMod("galvanized_steel", { pct, kind: ccKind, rank: r })],
      pct,
      order: [MD_MODS.galvanized_steel.peso],
      nonMax: r < 10 ? 1 : 0,
      rankSum: r,
    });
  };
  const pushTrue = (arr, r) => {
    const pct = 20 * (r + 1) * heavyMult;
    arr.push({
      mods: [makeMod("true_steel", { pct, kind: ccKind, rank: r })],
      pct,
      order: [MD_MODS.true_steel.peso],
      nonMax: r < 5 ? 1 : 0,
      rankSum: r,
    });
  };
  const pushRipkas = (arr, r) => {
    const pct = (187 / 6) * (r + 1) * heavyMult;
    arr.push({
      mods: [makeMod("amalgam_ripkas_true_steel", { pct, kind: ccKind, rank: r })],
      pct,
      order: [MD_MODS.amalgam_ripkas_true_steel.peso],
      nonMax: r < 5 ? 1 : 0,
      rankSum: r,
    });
  };
  const pushSac = (arr, r) => {
    const soloPct = 20 * (r + 1) * heavyMult;
    arr.push({
      mods: [makeMod("sacrificial_steel", { pct: soloPct, kind: ccKind, rank: r })],
      pct: soloPct,
      order: [MD_MODS.sacrificial_steel.peso],
      nonMax: r < 10 ? 1 : 0,
      rankSum: r,
    });
    const setPct = 25 * (r + 1) * heavyMult;
    arr.push({
      mods: [
        makeMod("sacrificial_steel", { pct: setPct, kind: ccKind, rank: r }),
        makeMod("sacrificial_pressure", { pct: 0, kind: "set", rank: 0 }),
      ],
      pct: setPct,
      order: [MD_MODS.sacrificial_steel.peso, MD_MODS.sacrificial_pressure.peso],
      nonMax: r < 10 ? 1 : 0,
      rankSum: r,
    });
  };
  if (fixedSteel) {
    const list = [];
    if (fixedSteel.id === "galvanized_steel") pushGalv(list, fixedSteel.rank);
    else if (fixedSteel.id === "true_steel") pushTrue(list, fixedSteel.rank);
    else if (fixedSteel.id === "amalgam_ripkas_true_steel") pushRipkas(list, fixedSteel.rank);
    else if (fixedSteel.id === "sacrificial_steel") pushSac(list, fixedSteel.rank);
    return list;
  }
  const list = [null];
  for (let r = 0; r <= 10; r++) pushGalv(list, r);
  for (let r = 0; r <= 5; r++) pushTrue(list, r);
  if (isRipkas) {
    for (let r = 0; r <= 5; r++) pushRipkas(list, r);
  }
  for (let r = 0; r <= 10; r++) pushSac(list, r);
  return list;
}

function buildBrs(steps, fixedBr) {
  const makeBr = (r) => {
    const pct = (40 / 11) * (r + 1) * steps;
    return {
      mods: [makeMod("blood_rush", { pct, kind: "combo", rank: r })],
      pct,
      order: [MD_MODS.blood_rush.peso],
      nonMax: r < 10 ? 1 : 0,
      rankSum: r,
    };
  };
  if (fixedBr !== null) return [makeBr(fixedBr)];
  const list = [null];
  if (steps > 0) {
    for (let r = 0; r <= 10; r++) list.push(makeBr(r));
  }
  return list;
}

export function minimoMods(base, modo = "combo", combo = COMBO_DEFECTO, bonos = {}, opciones = {}) {
  const parsedBase =
    typeof base === "number" || (typeof base === "string" && base.trim() !== "")
      ? Number(base)
      : NaN;
  if (!Number.isFinite(parsedBase) || parsedBase <= EPS) return null;
  const safeBase = parsedBase;
  const safeModo = modo === "heavy" ? "heavy" : "combo";
  const isHeavy = safeModo === "heavy";
  const heavyMult = isHeavy ? 2 : 1;
  const opts = opciones && typeof opciones === "object" ? opciones : {};
  const armaNombre = typeof opts.arma === "string" ? opts.arma.trim() : "";
  const safeCombo = parseCombo(combo, armaNombre ? comboMaxArma(armaNombre) : COMBO_MAX);
  const ext = totalesBonos(bonos, { modo: safeModo, combo: safeCombo, reflexCargas: opts.reflexCargas });
  const steps = Math.max(0, ext.comboEfectivo - 1);
  const rivenRaw = num(opts.riven, 0, RIVEN_CC_MIN, RIVEN_CC_MAX);
  const rivenEff = rivenRaw * heavyMult;
  const isRipkas = armaNombre.toLowerCase() === "ripkas";
  const priorGalv = opts.priorGalv === true;
  const fijos = parseFijos(opts.fijos, isRipkas);
  const hasFijos = fijos.steel !== null || fijos.br !== null;

  const extMods = [];
  if (rivenRaw !== 0) {
    extMods.push(makeMod("riven", {
      pct: rivenEff,
      kind: isHeavy ? "heavy" : "cc",
      rank: 0,
      external: true,
    }));
  }
  if (ext.reflexActivo) {
    extMods.push(makeMod("galvanized_reflex", {
      pct: 0,
      kind: "reflex",
      rank: 0,
      floorCombo: ext.comboInicialReflex,
      external: true,
    }));
  }

  const calcCC = (pct) => Math.max(0, (safeBase * (100 + pct)) / 100) + ext.fijos;
  const extPct = rivenEff + ext.gladiatorPct + ext.aditivos;
  const extCC = calcCC(extPct);
  const ccKind = isHeavy ? "heavy" : "cc";

  let winner;
  let maxDup = 0;
  let altNMinus1 = null;
  let galvPrioCambia = false;

  if (extCC >= 100 - EPS && !hasFijos) {
    winner = {
      addedMods: [],
      addedCount: 0,
      cc: extCC,
      dup: tasaDuplicado(extCC),
      order: [],
      nonMax: 0,
      rankSum: 0,
    };
    maxDup = winner.dup;
  } else {
    const steels = buildSteels(heavyMult, ccKind, isRipkas, fijos.steel);
    const brs = buildBrs(steps, fijos.br);

    const glads = [null];
    if (steps > 0) {
      const piecePct = 10 * steps;
      const g1 = makeMod("gladiator_might", { pct: piecePct, kind: "combo", rank: 0 });
      const g2 = makeMod("gladiator_vice", { pct: piecePct, kind: "combo", rank: 0 });
      const g3 = makeMod("gladiator_rush", { pct: piecePct, kind: "combo", rank: 0 });
      glads.push({
        mods: [g1],
        pct: piecePct,
        order: [MD_MODS.gladiator_might.peso],
        nonMax: 0,
        rankSum: 0,
      });
      glads.push({
        mods: [g1, g2],
        pct: piecePct * 2,
        order: [MD_MODS.gladiator_might.peso, MD_MODS.gladiator_vice.peso],
        nonMax: 0,
        rankSum: 0,
      });
      glads.push({
        mods: [g1, g2, g3],
        pct: piecePct * 3,
        order: [MD_MODS.gladiator_might.peso, MD_MODS.gladiator_vice.peso, MD_MODS.gladiator_rush.peso],
        nonMax: 0,
        rankSum: 0,
      });
    }

    const buildCand = (st, br, gl) => {
      const pct = (st ? st.pct : 0) + (br ? br.pct : 0) + (gl ? gl.pct : 0);
      const cc = calcCC(extPct + pct);
      const addedMods = [];
      const order = [];
      if (st) {
        addedMods.push(...st.mods);
        order.push(...st.order);
      }
      if (br) {
        addedMods.push(...br.mods);
        order.push(...br.order);
      }
      if (gl) {
        addedMods.push(...gl.mods);
        order.push(...gl.order);
      }
      order.sort((a, b) => a - b);
      return {
        addedMods,
        addedCount: addedMods.length,
        cc,
        dup: tasaDuplicado(cc),
        order,
        nonMax: (st ? st.nonMax : 0) + (br ? br.nonMax : 0) + (gl ? gl.nonMax : 0),
        rankSum: (st ? st.rankSum : 0) + (br ? br.rankSum : 0) + (gl ? gl.rankSum : 0),
        otherRankSum: (br ? br.rankSum : 0) + (gl ? gl.rankSum : 0),
      };
    };

    const pickWinner = (arr, cmp = isBetter) => {
      let best = null;
      for (const c of arr) {
        if (c && cmp(c, best)) best = c;
      }
      while (best && best.addedCount > 0) {
        const prev = arr[best.addedCount - 1];
        if (!prev || best.dup - prev.dup > DUP_TOL + EPS) break;
        best = prev;
      }
      return best;
    };

    const makeAlt = (arr, win) => {
      if (win && win.addedCount > 0 && win.dup > EPS) {
        const prev = arr[win.addedCount - 1];
        if (prev) {
          const diff = win.dup - prev.dup;
          if (diff > EPS && diff <= 5 + EPS) {
            return {
              mods: extMods.length + prev.addedCount,
              dup: prev.dup,
              cc: prev.cc,
            };
          }
        }
      }
      return null;
    };

    const select = (allowCand) => {
      const bestByCount = [];
      const bestGalvByCount = [];
      for (const st of steels) {
        const isGalv = st !== null && st.mods[0].id === "galvanized_steel";
        for (const br of brs) {
          for (const gl of glads) {
            const cand = buildCand(st, br, gl);
            if (allowCand && !allowCand(cand)) continue;
            if (isBetter(cand, bestByCount[cand.addedCount])) {
              bestByCount[cand.addedCount] = cand;
            }
            if (isGalv && isBetter(cand, bestGalvByCount[cand.addedCount])) {
              bestGalvByCount[cand.addedCount] = cand;
            }
          }
        }
      }

      let runMaxDup = 0;
      for (const c of bestByCount) {
        if (c && c.dup > runMaxDup) runMaxDup = c.dup;
      }

      const resolved = bestByCount.map((best, k) => {
        const galv = bestGalvByCount[k];
        return best && galv && best.addedMods.some((m) => m.id === "true_steel") && galv.dup >= best.dup - DUP_TOL - EPS
          ? galv
          : best;
      });

      const runWinner = pickWinner(resolved);
      return { winner: runWinner, maxDup: runMaxDup, altNMinus1: makeAlt(resolved, runWinner) };
    };

    const selectGalv = () => {
      const galvSteels = steels.filter((st) => st !== null && st.mods[0].id === "galvanized_steel");
      if (!galvSteels.length) return null;
      const fixedBrPct = fijos.br !== null ? brs[0].pct : 0;
      let fixedGalv = galvSteels[0];
      for (let i = galvSteels.length - 1; i >= 0; i--) {
        if (calcCC(extPct + galvSteels[i].pct + fixedBrPct) <= 100 + DUP_TOL + EPS) {
          fixedGalv = galvSteels[i];
          break;
        }
      }
      const bestByCount = [];
      for (const br of brs) {
        for (const gl of glads) {
          const cand = buildCand(fixedGalv, br, gl);
          if (isBetterGalv(cand, bestByCount[cand.addedCount])) {
            bestByCount[cand.addedCount] = cand;
          }
        }
      }

      let runMaxDup = 0;
      for (const c of bestByCount) {
        if (c && c.dup > runMaxDup) runMaxDup = c.dup;
      }

      const runWinner = pickWinner(bestByCount, isBetterGalv);
      return { winner: runWinner, maxDup: runMaxDup, altNMinus1: makeAlt(bestByCount, runWinner) };
    };

    if (fijos.steel) {
      const only = select();
      winner = only.winner;
      maxDup = only.maxDup;
      altNMinus1 = only.altNMinus1;
    } else {
      const noSac = select((cand) => !cand.addedMods.some((m) => m.id === "sacrificial_steel"));
      const all = select();
      const chosenOff = noSac.winner.dup >= all.winner.dup - SAC_TOL - EPS ? noSac : all;
      const galv = selectGalv();
      const useGalv = Boolean(galv && galv.winner.dup >= chosenOff.winner.dup - SAC_TOL - EPS);
      const chosenOn = useGalv ? galv : chosenOff;
      const chosen = priorGalv ? chosenOn : chosenOff;
      winner = chosen.winner;
      maxDup = chosen.maxDup;
      altNMinus1 = chosen.altNMinus1;
      galvPrioCambia = !sameAddedMods(chosenOn.winner.addedMods, chosenOff.winner.addedMods);
    }
  }

  let rivenIdeal = null;
  if (
    rivenRaw === 0 &&
    extCC < 100 - EPS &&
    winner.addedCount > 0 &&
    winner.cc < 100 - EPS &&
    maxDup < 99 - EPS
  ) {
    const neededPct = (((100 - ext.fijos) * 100) / safeBase) - 100 - ext.gladiatorPct - ext.aditivos;
    const soloRiven = neededPct / heavyMult;
    if (soloRiven > EPS && soloRiven <= 250 + EPS) {
      rivenIdeal = Math.ceil(soloRiven * 10 - EPS) / 10;
    }
  }

  let comboDesde = null;
  if (!isHeavy && winner.cc >= 100 - EPS && winner.cc < 200 - EPS) {
    const brMod = winner.addedMods.find((m) => m.id === "blood_rush");
    const weapGladCount = winner.addedMods.filter((m) => m.id.startsWith("gladiator_")).length;
    const totalGlad = ext.gladiator + weapGladCount;
    if (brMod || totalGlad > 0) {
      const staticModPct = winner.addedMods.reduce(
        (acc, m) => (m.kind === "cc" || m.kind === "heavy" ? acc + m.pct : acc),
        0
      );
      for (let c = 1; c <= safeCombo; c++) {
        const st = c - 1;
        const brP = brMod ? (40 / 11) * (brMod.rank + 1) * st : 0;
        const glP = 10 * totalGlad * st;
        const ccAt = calcCC(rivenEff + ext.aditivos + staticModPct + brP + glP);
        if (ccAt >= 100 - EPS) {
          if (c > 1) comboDesde = c;
          break;
        }
      }
    }
  }

  const mods = [...extMods, ...winner.addedMods];
  return {
    cc: winner.cc,
    dup: winner.dup,
    maxDup,
    noSalta: winner.cc >= 200 - EPS,
    mods,
    modsExtra: winner.addedCount,
    totalMods: mods.length,
    comboEfectivo: ext.comboEfectivo,
    extYaLlega: extCC >= 100 - EPS,
    altNMinus1,
    rivenIdeal,
    comboDesde,
    galvPrioCambia,
  };
}
