const lineal = (max, rangoMax) =>
  Object.freeze(Array.from({ length: rangoMax + 1 }, (_, r) => (max * (r + 1)) / (rangoMax + 1)));

const modLineal = (name, max, rangoMax, extra) =>
  Object.freeze({ name, valores: lineal(max, rangoMax), ...extra });

const modLiteral = (name, valores, extra) =>
  Object.freeze({ name, valores: Object.freeze(valores), ...extra });

export const BR_MODS = Object.freeze({
  bloodRush: modLineal("Blood Rush", 40, 10, { img: "assets/mods/blood_rush.webp" }),
  steel: Object.freeze({
    true_steel: modLineal("True Steel", 120, 5, { img: "assets/mods/true_steel.webp" }),
    flawed_true_steel: modLineal("Flawed True Steel", 80, 3, { img: "assets/mods/true_steel.webp" }),
    sacrificial_steel: modLineal("Sacrificial Steel", 220, 10, { img: "assets/mods/sacrificial_steel.webp" }),
    galvanized_steel: modLineal("Galvanized Steel", 110, 10, { cdPorCarga: lineal(30, 10), img: "assets/mods/galvanized_steel.webp" }),
    amalgam_ripkas: modLiteral("Amalgam Ripkas True Steel", [31, 62, 93, 125, 156, 187], { img: "assets/mods/amalgam_ripkas_true_steel.webp" }),
  }),
  organ: Object.freeze({
    organ_shatter: modLineal("Organ Shatter", 90, 5, { img: "assets/mods/organ_shatter.webp" }),
    flawed_organ_shatter: modLineal("Flawed Organ Shatter", 60, 3, { img: "assets/mods/organ_shatter.webp" }),
    amalgam_organ_shatter: modLiteral("Amalgam Organ Shatter", [14, 28, 42, 56, 71, 85], { img: "assets/mods/amalgam_organ_shatter.webp" }),
  }),
  gladiatorMight: modLineal("Gladiator Might", 60, 5, { img: "assets/mods/gladiator_might.webp" }),
  maimingStrike: modLineal("Maiming Strike", 150, 5, { img: "assets/mods/maiming_strike.webp" }),
});

export const BR_ARCANOS = Object.freeze({
  duplicate: modLiteral("Melee Duplicate", [25, 40, 55, 70, 85, 100], { img: "assets/relic_contents/melee_duplicate.webp" }),
});

const FORMA_MELEE = Object.freeze({ nota: "danoMelee" });
const FORMA_MISMO_CRIT = Object.freeze({ nota: "mismoCritico" });
const FORMA_CAMPO = Object.freeze({ nota: "campo" });
const FORMA_COMBO30 = Object.freeze({ comboInicial: 30, nota: "combo30" });
const FORMA_OBEX = Object.freeze({ cdEvoDoble: "critical_coefficient", nota: "obex" });
const FORMA_FRAGMENTOS = Object.freeze({ nota: "fragmentos" });
const VACIO = Object.freeze([]);

const evo = (id, name, tier, stats) => Object.freeze({ id, name, tier, ...stats });
const cond = (id, name, tier, motivo) => Object.freeze({ id, name, tier, motivo });
const ataque = (id, name, cc, cd, nota) => Object.freeze({ id, name, cc, cd, nota });
const incarnon = ({ evo: e = VACIO, cond: c = VACIO, forma = FORMA_MELEE, adept, ataques } = {}) => {
  const entry = {
    evo: e.length ? Object.freeze(e) : VACIO,
    cond: c.length ? Object.freeze(c) : VACIO,
    forma,
  };
  if (adept !== undefined) entry.adept = adept;
  if (ataques !== undefined) entry.ataques = Object.freeze(ataques);
  return Object.freeze(entry);
};

const evoAbsValor = (cc) => evo("absolute_valor", "Absolute Valor", "IV", { cc });
const evoSubtle = (cc) => evo("subtle_force", "Subtle Force", "IV", { cc });
const evoSurvivors = (cc) => evo("survivors_edge", "Survivor's Edge", "IV", { cc });
const evoVersatile = (cc) => evo("versatile_creed", "Versatile Creed", "IV", { cc });
const evoCommodore = (cc) => evo("commodores_fortune", "Commodore's Fortune", "IV", { cc });
const evoCritForte = (cd) => evo("critical_forte", "Critical Forte", "IV", { cd });
const evoCritParallel = (cc, cd) => evo("critical_parallel", "Critical Parallel", "IV", { cc, cd });
const evoCritCoeff = (cd) => evo("critical_coefficient", "Critical Coefficient", "IV", { cd });

const COND_RED_RIGHT_HAND = cond("red_right_hand", "Red Right Hand", "IV", "primerGolpe");
const COND_DECISIVE_STATURE = cond("decisive_stature", "Decisive Stature", "IV", "estado");

const INC_SKANA = incarnon({ evo: [evoSurvivors(12), evoAbsValor(25)] });
const INC_FURAX = incarnon({ cond: [cond("kinetic_killer", "Kinetic Killer", "IV", "deslizado")], forma: FORMA_CAMPO });
const INC_OBEX = incarnon({ evo: [evoSubtle(10), evoCritCoeff(0.6)], forma: FORMA_OBEX });
const INC_ADEPT = incarnon({ adept: 20 });

export const BR_INCARNON = Object.freeze({
  "Skana": INC_SKANA,
  "Prisma Skana": INC_SKANA,
  "Skana Prime": incarnon({ evo: [evoSurvivors(2), evoAbsValor(4)] }),
  "Ack & Brunt": incarnon({
    evo: [evoAbsValor(17), evoVersatile(9)],
    ataques: [ataque("spectral_axe", "Spectral Axe", 13, 2, "axe")],
  }),
  "Anku": incarnon({ evo: [evoSubtle(6), evoAbsValor(12)] }),
  "Bo": incarnon({ evo: [evoSubtle(12)] }),
  "Mk1-Bo": incarnon({ evo: [evoSubtle(15)] }),
  "Bo Prime": incarnon({ evo: [evoSubtle(6)] }),
  "Ceramic Dagger": incarnon({
    evo: [evoAbsValor(30)],
    adept: 20,
    cond: [COND_RED_RIGHT_HAND, cond("gun_and_blade", "Gun and Blade", "II", "comboCondicional")],
  }),
  "Destreza": incarnon({ evo: [evoCritForte(1.2)], adept: 20, cond: [COND_DECISIVE_STATURE], forma: FORMA_MISMO_CRIT }),
  "Destreza Prime": incarnon({ evo: [evoCritForte(0.6)], adept: 20, cond: [COND_DECISIVE_STATURE], forma: FORMA_MISMO_CRIT }),
  "Dual Ichor": incarnon({ forma: FORMA_CAMPO }),
  "Furax": INC_FURAX,
  "Mk1-Furax": INC_FURAX,
  "Furax Wraith": INC_FURAX,
  "Hate": incarnon({
    evo: [evoAbsValor(10), evoSubtle(6)],
    cond: [cond("stalkers_legacy", "Stalker's Legacy", "II", "comboCondicional")],
  }),
  "Magistar": incarnon({ evo: [evoSubtle(8), evoCritParallel(16, 1)], forma: FORMA_COMBO30 }),
  "Sancti Magistar": incarnon({ evo: [evoSubtle(8), evoCritParallel(12, 0.2)], forma: FORMA_COMBO30 }),
  "Nami Solo": incarnon({ evo: [evoAbsValor(21), evoVersatile(14)], forma: FORMA_MISMO_CRIT }),
  "Obex": INC_OBEX,
  "Prisma Obex": INC_OBEX,
  "Okina": incarnon({ evo: [evoCommodore(12), evoSurvivors(6)], forma: FORMA_MISMO_CRIT }),
  "Okina Prime": incarnon({ evo: [evoCommodore(6), evoSurvivors(2)], forma: FORMA_MISMO_CRIT }),
  "Sibear": incarnon({
    evo: [evoAbsValor(25)],
    cond: [COND_RED_RIGHT_HAND, cond("mounting_avalanche", "Mounting Avalanche", "IV", "comboCondicional")],
  }),
  "Praedos": INC_ADEPT,
  "Ruvox": INC_ADEPT,
  "Thalys": incarnon({
    adept: 20,
    cond: [cond("void_splinters", "Void Splinters", "V", "fragmentos")],
    forma: FORMA_FRAGMENTOS,
  }),
  "Innodem": incarnon(),
});

export const BR_CONFIG_DEFECTO = Object.freeze({
  arma: "",
  manual: false,
  ccManual: 25,
  cdManual: 2,
  bloodRush: 10,
  steel: "sacrificial_steel",
  steelRango: 10,
  setSacrificial: false,
  cargas: 4,
  organ: "organ_shatter",
  organRango: 5,
  might: false,
  mightRango: 5,
  piezas: 0,
  maiming: false,
  maimingRango: 5,
  duplicate: true,
  duplicateRango: 5,
  rivenCC: 0,
  rivenCD: 0,
  planaCC: 0,
  planaCD: 0,
  comboInicial: 0,
  incarnonForma: false,
  incarnonEvo: "",
  incarnonAdept: false,
  incarnonAtaque: "",
});

const num = (v, def, min, max, entero = false) => {
  if (typeof v !== "number" && (typeof v !== "string" || v.trim() === "")) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  const acotado = Math.min(max, Math.max(min, entero ? Math.round(n) : n));
  return acotado === 0 ? 0 : acotado;
};

const claveMod = (v, grupo, def) =>
  typeof v === "string" && (v === "" || Object.hasOwn(grupo, v)) ? v : def;

const maxRango = (mod) => (mod ? mod.valores.length - 1 : 0);

const red6 = (n) => Math.round(n * 1e6) / 1e6;

const entradaIncarnon = (arma) =>
  typeof arma === "string" && Object.hasOwn(BR_INCARNON, arma) ? BR_INCARNON[arma] : null;

export function normalizaConfigBR(datos) {
  const d = datos && typeof datos === "object" && !Array.isArray(datos) ? datos : {};
  const arma = typeof d.arma === "string" ? d.arma : BR_CONFIG_DEFECTO.arma;
  const inc = entradaIncarnon(arma);
  const steel = claveMod(d.steel, BR_MODS.steel, BR_CONFIG_DEFECTO.steel);
  const organ = claveMod(d.organ, BR_MODS.organ, BR_CONFIG_DEFECTO.organ);
  const maxSteel = maxRango(BR_MODS.steel[steel]);
  const maxOrgan = maxRango(BR_MODS.organ[organ]);
  const incarnonEvo = typeof d.incarnonEvo === "string" && inc &&
    (inc.evo.some((e) => e.id === d.incarnonEvo) ||
      inc.cond.some((c) => c.id === d.incarnonEvo && inc.evo.some((e) => e.tier === c.tier)))
    ? d.incarnonEvo
    : BR_CONFIG_DEFECTO.incarnonEvo;
  const incarnonAtaque = typeof d.incarnonAtaque === "string" && inc?.ataques?.some((a) => a.id === d.incarnonAtaque)
    ? d.incarnonAtaque
    : BR_CONFIG_DEFECTO.incarnonAtaque;

  return {
    arma,
    manual: d.manual === true,
    ccManual: num(d.ccManual, BR_CONFIG_DEFECTO.ccManual, 0, 1000),
    cdManual: num(d.cdManual, BR_CONFIG_DEFECTO.cdManual, 1, 100),
    bloodRush: num(d.bloodRush, BR_CONFIG_DEFECTO.bloodRush, 0, maxRango(BR_MODS.bloodRush), true),
    steel,
    steelRango: num(d.steelRango, Math.min(BR_CONFIG_DEFECTO.steelRango, maxSteel), 0, maxSteel, true),
    setSacrificial: d.setSacrificial === true,
    cargas: typeof d.cargas === "string" && d.cargas.trim() === "" ? 0 : num(d.cargas, BR_CONFIG_DEFECTO.cargas, 0, 4, true),
    organ,
    organRango: num(d.organRango, Math.min(BR_CONFIG_DEFECTO.organRango, maxOrgan), 0, maxOrgan, true),
    might: d.might === true,
    mightRango: num(d.mightRango, BR_CONFIG_DEFECTO.mightRango, 0, maxRango(BR_MODS.gladiatorMight), true),
    piezas: num(d.piezas, BR_CONFIG_DEFECTO.piezas, 0, 6, true),
    maiming: d.maiming === true,
    maimingRango: num(d.maimingRango, BR_CONFIG_DEFECTO.maimingRango, 0, maxRango(BR_MODS.maimingStrike), true),
    duplicate: d.duplicate !== false,
    duplicateRango: num(d.duplicateRango, BR_CONFIG_DEFECTO.duplicateRango, 0, maxRango(BR_ARCANOS.duplicate), true),
    rivenCC: num(d.rivenCC, BR_CONFIG_DEFECTO.rivenCC, -1000, 1000),
    rivenCD: num(d.rivenCD, BR_CONFIG_DEFECTO.rivenCD, -1000, 1000),
    planaCC: num(d.planaCC, BR_CONFIG_DEFECTO.planaCC, 0, 1000),
    planaCD: num(d.planaCD, BR_CONFIG_DEFECTO.planaCD, 0, 1000),
    comboInicial: num(d.comboInicial, BR_CONFIG_DEFECTO.comboInicial, 0, 240, true),
    incarnonForma: d.incarnonForma === true,
    incarnonEvo,
    incarnonAdept: d.incarnonAdept === true,
    incarnonAtaque,
  };
}

export function baseIncarnonBR(arma, base, config) {
  const cfg = normalizaConfigBR(config && typeof config === "object" && !Array.isArray(config) ? { ...config, arma } : { arma });
  const entry = entradaIncarnon(arma);
  if (!entry || cfg.manual) return { ...base };

  let cc = Number.isFinite(base?.cc) ? base.cc : 0;
  let cd = Number.isFinite(base?.cd) ? base.cd : 0;

  if (cfg.incarnonForma && cfg.incarnonAtaque) {
    const atq = entry.ataques?.find((a) => a.id === cfg.incarnonAtaque);
    if (atq) {
      cc = atq.cc;
      cd = atq.cd;
    }
  }

  if (cfg.incarnonEvo) {
    const e = entry.evo.find((x) => x.id === cfg.incarnonEvo);
    if (e) {
      if (e.cc) cc += e.cc;
      if (e.cd) {
        const mult = cfg.incarnonForma && entry.forma.cdEvoDoble === e.id ? 2 : 1;
        cd += e.cd * mult;
      }
    }
  }

  const extra =
    (cfg.incarnonAdept && entry.adept ? entry.adept : 0) +
    (cfg.incarnonForma && entry.forma?.comboInicial ? entry.forma.comboInicial : 0);

  return { ...base, cc: red6(cc), cd: red6(cd), comboInicial: extra };
}

export function condIncarnonBR(arma, config) {
  const cfg = normalizaConfigBR(config && typeof config === "object" && !Array.isArray(config) ? { ...config, arma } : { arma });
  const entry = entradaIncarnon(arma);
  if (!entry || cfg.manual || !cfg.incarnonEvo) return null;
  return entry.cond.find((c) => c.id === cfg.incarnonEvo) || null;
}

const COMBO_DEFECTO = Object.freeze({ max: 12, golpes: 20 });

const COMBO_ARMAS = Object.freeze({
  "Venka Prime": Object.freeze({ max: 13, golpes: 20 }),
  "Dex Nikana": Object.freeze({ max: 11, golpes: 11 }),
});

export function comboArmaBR(nombre) {
  return typeof nombre === "string" && Object.hasOwn(COMBO_ARMAS, nombre)
    ? COMBO_ARMAS[nombre]
    : COMBO_DEFECTO;
}

export function golpesParaCombo(M, comboInicial = 0, golpesNivel = 20) {
  return Math.max(0, golpesNivel * (M - 1) - comboInicial);
}

const amarillo = (c) => (c <= 0 || c >= 2 ? 0 : c <= 1 ? c : 2 - c);

export function optimoDuplicate(p, M) {
  if (!(p > 0)) return null;
  const k = M - 1;
  const c = k > 0 ? Math.min(2, Math.max(1, 1 + 1 / (2 * p) - 1 / (2 * k))) : 1;
  return { cc: red6(c * 100), sinTope: c === 2 };
}

export function calculaBR(base, config, { sinBloodRush = false } = {}) {
  const cfg = normalizaConfigBR(config);
  const baseCC = Number.isFinite(base?.cc) ? base.cc : 0;
  const baseCD = Number.isFinite(base?.cd) ? base.cd : 0;
  const comboMax = Number.isFinite(base?.comboMax) ? Math.floor(base.comboMax) : 12;
  const golpesNivel = Number.isFinite(base?.golpesNivel) ? base.golpesNivel : 20;
  const comboInicial = cfg.comboInicial + (Number.isFinite(base?.comboInicial) ? base.comboInicial : 0);

  const modSteel = cfg.steel ? BR_MODS.steel[cfg.steel] : null;
  const steelCC = modSteel
    ? modSteel.valores[cfg.steelRango] * (cfg.steel === "sacrificial_steel" && cfg.setSacrificial ? 1.25 : 1)
    : 0;
  const maimingCC = cfg.maiming ? BR_MODS.maimingStrike.valores[cfg.maimingRango] : 0;
  const ccMods = steelCC + maimingCC + cfg.rivenCC;

  const piezasEfectivas = Math.max(cfg.piezas, cfg.might ? 1 : 0);
  const brPorCombo = sinBloodRush ? 0 : BR_MODS.bloodRush.valores[cfg.bloodRush];
  const porComboCC = brPorCombo + 10 * piezasEfectivas;

  const organCD = cfg.organ ? BR_MODS.organ[cfg.organ].valores[cfg.organRango] : 0;
  const mightCD = cfg.might ? BR_MODS.gladiatorMight.valores[cfg.mightRango] : 0;
  const galvCD = cfg.steel === "galvanized_steel"
    ? BR_MODS.steel.galvanized_steel.cdPorCarga[cfg.steelRango] * cfg.cargas
    : 0;
  const cdMods = organCD + mightCD + galvCD + cfg.rivenCD;
  const cd = red6(Math.max(1, baseCD * (1 + cdMods / 100) + cfg.planaCD));

  const probDup = cfg.duplicate ? BR_ARCANOS.duplicate.valores[cfg.duplicateRango] / 100 : 0;
  const opt = cfg.duplicate ? optimoDuplicate(probDup, cd) : null;

  const filas = [];
  const hitos = [];
  let sigHito = 1;
  let comboCercano = null;
  let menorDist = Infinity;
  let comboMaxDano = null;
  let mayorDano = -Infinity;

  for (let M = 1; M <= comboMax; M++) {
    const golpes = golpesParaCombo(M, comboInicial, golpesNivel);
    const cc = red6(Math.max(0, baseCC * (1 + (ccMods + porComboCC * (M - 1)) / 100) + cfg.planaCC));
    const c = cc / 100;
    const nivel = Math.floor(c);
    const siguiente = Math.round((cc - nivel * 100) * 1e6) / 1e8;
    const medio = 1 + c * (cd - 1);
    const duplicado = probDup * amarillo(c);
    const medioDup = (1 + duplicado) * medio;
    const multNivel = 1 + nivel * (cd - 1);
    const multSiguiente = 1 + (nivel + 1) * (cd - 1);

    filas.push({ combo: M, golpes, cc, cd, nivel, siguiente, medio, duplicado, medioDup, multNivel, multSiguiente });

    if (opt) {
      const dist = red6(Math.abs(cc - opt.cc));
      if (dist < menorDist) {
        menorDist = dist;
        comboCercano = M;
      }
      const dano = red6(medioDup);
      if (dano > mayorDano) {
        mayorDano = dano;
        comboMaxDano = M;
      }
    }

    while (nivel >= sigHito) {
      hitos.push({ nivel: sigHito, combo: M, golpes });
      sigHito += 1;
    }
  }

  const duplicate = opt
    ? { optimo: opt.cc, sinTope: opt.sinTope, comboCercano, comboMaxDano }
    : null;

  return { filas, hitos, cd, duplicate };
}

export function comparaSinBloodRush(base, config) {
  const con = calculaBR(base, config);
  if (!con.duplicate || con.duplicate.sinTope) return null;
  const sin = calculaBR(base, config, { sinBloodRush: true });
  const optimo = con.duplicate.optimo;
  const i = con.filas.findIndex((f) => f.cc > optimo);
  const primera = i >= 0 ? con.filas[i] : null;
  if (!primera) return null;
  const ultCon = con.filas.at(-1);
  const ultSin = sin.filas.at(-1);
  const cruza = sin.filas[i].cc <= optimo;
  const resta = ultSin.medioDup - ultCon.medioDup >= 0.005;
  if (!cruza && !resta) return null;
  return {
    desde: primera.combo,
    combo: ultCon.combo,
    con: { cc: ultCon.cc, medioDup: ultCon.medioDup },
    sin: { cc: ultSin.cc, medioDup: ultSin.medioDup },
  };
}

export function bisBloodRush(base, config) {
  const cfg = normalizaConfigBR(config);
  if (!cfg.duplicate) return { sinDuplicate: true };
  const entradas = BR_MODS.bloodRush.valores.map((_, r) => {
    const res = calculaBR(base, { ...cfg, bloodRush: r });
    const f = res.filas.at(-1);
    return { rango: r, cc: f.cc, medioDup: f.medioDup, combo: f.combo, optimo: res.duplicate.optimo };
  });
  const enZona = entradas.filter((e) => e.cc <= 200);
  const sobraCC = enZona.length === 0;
  let mejor;
  if (sobraCC) {
    mejor = entradas[0];
  } else {
    const maxZona = Math.max(...enZona.map((e) => e.medioDup));
    mejor = enZona.find((e) => maxZona - e.medioDup < 0.005);
  }
  const fuera = entradas.filter((e) => e.cc > 200);
  const mejorFuera = fuera.length
    ? fuera.reduce((acc, e) => (e.medioDup > acc.medioDup ? e : acc))
    : null;
  const alternativa = mejorFuera && mejorFuera.medioDup - mejor.medioDup >= 0.005
    ? { rango: mejorFuera.rango, cc: mejorFuera.cc, medioDup: mejorFuera.medioDup }
    : null;
  return {
    sinDuplicate: false,
    rango: mejor.rango,
    cc: mejor.cc,
    medioDup: mejor.medioDup,
    combo: mejor.combo,
    optimo: mejor.optimo,
    sobraCC,
    alternativa,
  };
}
