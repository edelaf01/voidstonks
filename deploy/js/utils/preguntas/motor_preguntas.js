import { TEXTS } from "../../assets/texts.js";
import { LFG_ROLE_KEYS, squadSizeOf } from "../chat_link.js";
import { CLAVES_TEMA, ORIGENES, PALABRAS_TEMA, temaDe } from "./adversarios_datos.js";

export const limpiaPregunta = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const raiz = (t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t);
const trozos = (s) => {
  const n = limpiaPregunta(s);
  return n ? n.split(" ").map(raiz) : [];
};
const conjunto = (s) => new Set(trozos(s));

const RELLENO = conjunto(`de del la el lo los las un una uno al a y en por para con que se me mi tu es esta estan este esto eso ahora hoy semana hay tiene tienen tengo d q pa quest
  donde dond adonde como cual quiero queria quisiera necesito busco buscar dame dime ver saber puedo puede podria sabeis alguien porfa favor sitio lugar zona mision
  farmeo farmear farmea farmeando farm consigo conseguir consigue saco sacar saca pillo pillar obtener obtengo obtiene encuentro encontrar encuentra cae caen caer cayendo da dan sale salen salir saliendo sacarme suelta sueltan dropea dropean drop sigue siguen todavia aun
  boveda vault vaulted abovedada retirada reliquia relic pieza parte part set plano blueprint bp warframe frame arma weapon recurso resource material
  where what which how hw do does did i im we you can could the an of for from in on to is are it there get getting obtain find found farming want wanna need looking look location place spot drops dropping give gives still any some with this week now that have has please pls guys my`);
const ARTICULOS = conjunto("de del la el lo of the");
const PRECIO = conjunto("cuanto cuanta vale valen valor cuesta cuestan coste precio platino pl platinum plat price worth cost costs much pc check vende venden vender sell sells selling go goes pide piden gente kuanto");
const PRECIO_FLOJO = conjunto("vende venden sell go goes pide piden gente");
const CONTENIDO = conjunto("lleva llevan contiene contienen contenido dentro trae traen inside contents contain contains whats reward rewards recompensa recompensas");
const QUIEN = conjunto("quien who vende venden sells selling vendor vendedor");
const VENDE = conjunto("vende venden trae traen tiene ofrece stock sells sell selling bring brings have offer cuando viene llega vuelve when come coming comes arrive back inventario inventory relic reliquia vendor vendedor");
const INTERROGA = conjunto(`donde dond adonde como cual cuanto cuanta quien cuando que quiero necesito busco dame dime farmeo farmear farmea farm farming consigo conseguir consigue saco sacar pillo pillar obtener encuentro encontrar sale salen cae caen
  precio vale valen cuesta cuestan contiene contienen lleva vende venden boveda vaulted
  where what which how who when why should can does do is are get find price worth cost much sells sell drop drops inside contains best mejor`);
const FARMEO = conjunto("uso usar llevo llevar planeta nodo mascota mejor use bring take should planet node pet best");
const LO_MIO = conjunto("cuanta cuanto falta faltan own missing am many much");
const DUCADOS = conjunto("ducado ducat cuanta cuanto vale valen many much worth");
const FISURAS = conjunto("fisura fissure lith meso neo axi requiem omnia camino acero steel path normal tormenta vacio void storm activa abierta active open current now right");
const PIDE_FISURAS = /^(?!.*\b(?:que (?:es|son)|what (?:is|are) an?)\b).*\b(?:fisuras?|fissures?)\b/;
const PIDE_DUCADOS = /\bduca(?:do|t)s?\b/;
const PIDE_LO_MIO = /\bcuant[oa]s? .*\btengo\b|^ (?:ya )?tengo (?!que\b)|\b(?:tengo|me faltan?) (?:de|del)\b|\b(?:do i (?:have|own)(?! to)|i own|am i missing)\b/;
const PIDE_SITIO = /\b(?:donde|where|no tengo|como|how (?:do|to|can))\b/;
const QUE_DA = / que hay | que tiene | que da | puede salir en | puede dar | what is in | what s in /;
const NOMBRE_RECURSOS = /\b(?:recursos?|materiale?s?|ingredientes?|mats?|resources?|materials?|ingredients?)\b/;
const FABRICAR = /\b(?:craft|crafting|craftear|crafteo|fabricar|fabrico|fabricacion|construir|construyo|hacer|hacerme|hago)\b|\b(?:to|i|can|you) build\b|\bque pide\b|\bwhat does .* requires?\b/;
const QUE_NECESITO = /\b(?:que|cuanto|what)\b.*\b(?:necesito|falta|faltan|need)\b.*\b(?:para|for|to)\b(?! (?:conseguir|sacar|obtener|get)\b)/;
const DE_PRECIO = /\b(?:vale|valen|precio|platino|plat|pl|price|worth)\b/;
const RECURSOS = conjunto(`recursos material materiales ingredientes ingrediente mats mat resources materials ingredients hace hacen falta faltan pide piden necesita necesitan
  craft crafting craftear crafteo fabricar fabrico fabricacion construir construyo build hacer hacerme hago cost cuesta cuestan cuanto cuanta much many needs needed require takes lista list todos all`);
const PIEZAS = {
  chasis: "chassis", sistema: "system", neuroptica: "neuroptic", neuro: "neuroptic", casco: "neuroptic", canon: "barrel", receptor: "receiver", culata: "stock", hoja: "blade", cuchilla: "blade",
  mango: "handle", empunadura: "hilt", guarda: "guard", cabeza: "head", disco: "disc", cuerda: "string", agarre: "grip", caparazon: "carapace", cerebro: "cerebrum", arnes: "harness", ala: "wing",
  cadena: "chain", estrella: "star", guantelete: "gauntlet",
};
const VARIANTES = conjunto("prime wraith vandal prisma umbra mk1 kuva tenet coda dex");
const ERAS = ["lith", "meso", "neo", "axi", "requiem", "vanguard"];
const REQUIEM = { 1: "I", 2: "II", 3: "III", 4: "IV", i: "I", ii: "II", iii: "III", iv: "IV", eterna: "ETERNA", eternal: "ETERNA" };
const FRASE_SITIO = /\b(?:cual es )?(?:el |la |the )?(?:mejor|mejores|best) (?:sitio|lugar|zona|mision|place|spot|mission|way|forma)\b(?: (?:de|para|to))?/g;
const ERRATAS_TIPICAS = trozos("donde farmeo farmear consigo conseguir consigue encuentro encontrar obtener reliquia where farming location cuanto cuesta precio price");
const PARECIDO_FIABLE = 0.8;
const MAX_OPCIONES = 5;
const MAX_COMPARADAS = 64;

const ARTICULOS_LFG = conjunto("de del la el lo los las en of the y");
const GENERICAS_LFG = conjunto("caza hunt farm vacio void orbe orb camino acero steel path prime");
const NO_LFG = /\b(?:donde|dond|adonde|where|como|how|cuant[oa]s?|precio|platino|plat|pl|price|worth|cost|vale|valen|cuesta|cuestan|quien|who|cuando|when|contiene|inside|ducado|ducat|craft|craftear|fabricar|construir|build|builds|tengo|own|mejore?|best|guia|guide|consejos?|tips?|mods?|armas?|weapons?)\b|\b(?:que (?:es|son|necesito|falta|faltan|da|hay|tiene|warframe|frame|wraith|vandal|fisuras?)|what (?:is|are|do i need))\b/;
const LFG_FUERTE = /\b(?:lf(?:[1-9]m?|m|g)?|reclut[ao]\w*|recruiting|hosting|hosteo|hosteando)\b/;
const LFG_GRUPO = /\b(?:escuadra|squad|grupo|group|party)\b/;
const LFG_VERBO = /\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|me faltan?|nos faltan?|need|looking for)\b/;
const LFG_GENTE = /\b(?:gente|jugadore?s?|personas?|companer[oa]s?|compas?|people|players?|more)\b/;
const NUMEROS_LFG = { un: 1, una: 1, uno: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5 };
const IGNORA_LFG = new Set(["radshareInfo", "radshareNeedRelic", "orion"]);
const ALIAS_LFG = {
  radshare: ["rad", "rad share", "radiante", "radiant"],
  eidolon: ["eidolon", "tridolon", "eido", "teralyst", "gantulyst", "hydrolyst"],
  profit: ["profit", "pt"],
  eda: ["eda", "da", "arquimedia profunda"],
  temporal: ["eta", "ta", "temporal", "arquimedia temporal"],
  netra: ["netra", "netraceldas", "netracell"],
  archon: ["arconte", "archon"],
  sortie: ["sortie", "incursion"],
  arbi: ["arbi", "arbitraje", "arbitracion", "arbitration"],
  circuit: ["duviri"],
  eso: ["santuario elite", "elite sanctuary", "masacre elite"],
  so: ["so", "santuario", "sanctuary"],
  isovault: ["isovault", "iso vault", "boveda aislamiento"],
  kuva: ["kuva"],
  sirius: ["sirius", "orion"],
  follie: ["follie", "vesper"],
  icebind: ["icebind"],
  lich: ["liches", "kuva lich", "tenet sister", "hermana de parvos", "sister of parvos", "technocyte", "tecnocito", "murmullo", "murmur", "thrallshare"],
  cascade: ["cascada", "cascade"],
  spdisruption: ["spdisruption", "disrupcion", "disruption", "interrupcion", "sp disruption", "disrupcion sp"],
  isleweaver: ["isleweaver"],
  perita: ["perita", "dactolyst", "hunhullus", "prime vanguard"],
  exploiter: ["exploiter", "explotador"],
  railjack: ["rj"],
};
const ROLES_DE_ACTIVIDAD = {
  eidolon: ["DPS", "VS", "Lures", "Volt", "Harrow", "Wisp"],
  profit: ["Volt", "Mirage", "Wisp", "Chroma"],
  eso: ["Saryn", "Mirage", "Volt", "Support", "DPS"],
  so: ["Saryn", "Mirage", "Volt", "Support", "DPS"],
  icebind: ["Support", "Tank", "CC", "DPS"],
  cascade: ["Nuke", "Support"],
  spdisruption: ["Nuke", "Speed"],
  exploiter: ["Volt", "Gauss", "Wisp", "Titania"],
  railjack: ["Pilot", "Gunner"],
};
const ALIAS_ROL = {
  VS: ["vs", "void strike", "ataque del vacio"],
  Lures: ["lures"],
  Support: ["supp", "healer"],
  Speed: ["speedva"],
};
const MODIFICADORES_LFG = conjunto(`busco buscamos necesito necesitamos falta faltan me nos need looking for para lf lfm lfg recluto reclutar reclutamiento recruiting hosting hosteo hosteando
  escuadra squad grupo group party gente jugador jugadores persona personas companero companera compa people players more un una uno dos tres cuatro cinco one two three four five
  3x3 5x3 6x3 casual meta elite normal sp steel path camino acero t1 t2 t3 tier nivel survival supervivencia flood inundacion siphon sifon
  murmur murmullos kill convert matar convertir confrontation confrontacion thrall esbirro compartir share levelcap level cap 20 40 rondas rounds any cualquiera`);

const frasesDeTexto = (lista) => {
  const vistas = new Set();
  const out = [];
  for (const raw of lista) {
    if (!raw) continue;
    for (const parte of String(raw).split("/")) {
      const f = trozos(parte).filter((w) => !ARTICULOS_LFG.has(w));
      const clave = f.join(" ");
      if (f.length && !vistas.has(clave)) {
        vistas.add(clave);
        out.push(f);
      }
    }
  }
  return out;
};

const ACTIVIDADES_LFG = Object.keys(TEXTS.es.lfgOpts || {})
  .filter((id) => !IGNORA_LFG.has(id))
  .map((id) => ({
    id,
    frases: frasesDeTexto([TEXTS.es.lfgOpts?.[id], TEXTS.en.lfgOpts?.[id], ...(ALIAS_LFG[id] || [])]),
  }));

const ROLES_LFG = Object.fromEntries(
  [...new Set(Object.values(ROLES_DE_ACTIVIDAD).flat())].map((val) => {
    const key = LFG_ROLE_KEYS[val] || val.toLowerCase();
    return [val, frasesDeTexto([val, TEXTS.es.lfgRoles?.[key], TEXTS.en.lfgRoles?.[key], ...(ALIAS_ROL[val] || [])])];
  }),
);
const PALABRAS_ROL = new Set(Object.values(ROLES_LFG).flat(2));

function tieneFrase(T, frase) {
  for (let i = 0; i <= T.length - frase.length; i++) {
    let ok = true;
    for (let j = 0; j < frase.length; j++) {
      if (T[i + j] !== frase[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function extraeCuentaLFG(limpio, resto) {
  const num = (v) => (v ? Number(v) || NUMEROS_LFG[v] || 0 : 0);
  const texto = resto || limpio;
  const m1 = texto.match(/\blf([1-9])m?\b/) || limpio.match(/\blf([1-9])m?\b/);
  if (m1) return Number(m1[1]);
  const m2 = texto.match(/\blf[mg]?\s+([1-9]|one|two|three|four|five|un|una|uno|dos|tres|cuatro|cinco)\b(?!\s*(?:rondas?|rounds?)\b)/);
  if (m2) return num(m2[1]);
  const m3 = limpio.match(/\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|recluto|reclutamos|need|looking for|recruiting|hosting)\s+(?:a\s+)?([1-9]|uno|dos|tres|cuatro|cinco|one|two|three|four|five)\b(?!\s*(?:rondas?|rounds?)\b)/);
  if (m3) return num(m3[1]);
  const m4 = limpio.match(/\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|need|looking for)\s+(un|una|a|an)\s+([a-z]+)\b/);
  if (m4 && (PALABRAS_ROL.has(raiz(m4[2])) || LFG_GENTE.test(` ${m4[2]} `))) return 1;
  const m5 = texto.match(/\b([1-9])\s+(?:jugadores?|personas?|companer[oa]s?|compas?|gente|players?|people|more)\b/);
  if (m5) return Number(m5[1]);
  return 0;
}

function buscaActividadLFG(Tfull) {
  const T = Tfull.filter((w) => !ARTICULOS_LFG.has(w));
  let mejor = 0;
  const exactas = new Set();
  for (const { id, frases } of ACTIVIDADES_LFG) {
    for (const f of frases) {
      if (!tieneFrase(T, f)) continue;
      if (f.length > mejor) {
        mejor = f.length;
        exactas.clear();
      }
      if (f.length === mejor) exactas.add(id);
    }
  }
  if (exactas.size) {
    const ids = [...exactas].map((id) => (id === "so" && Tfull.includes("elite") ? "eso" : id));
    return { estado: ids.length > 1 ? "duda" : "ok", ids: [...new Set(ids)] };
  }
  const candidatas = T.filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !MODIFICADORES_LFG.has(w) && !PALABRAS_ROL.has(w) && !GENERICAS_LFG.has(w));
  if (!candidatas.length) return null;
  const parciales = new Set();
  for (const w of candidatas) {
    for (const { id, frases } of ACTIVIDADES_LFG) {
      const casaPalabra = frases.some((f) => f.some((p) => p.length >= 4 && !GENERICAS_LFG.has(p) && (p === w || p.startsWith(w) || parecido(w, p) >= PARECIDO_FIABLE)));
      if (casaPalabra) parciales.add(id);
    }
  }
  if (!parciales.size || parciales.size > 3) return null;
  const ids = [...parciales].map((id) => (id === "so" && Tfull.includes("elite") ? "eso" : id));
  return { estado: ids.length > 1 ? "duda" : "ok", ids: [...new Set(ids)] };
}

function extraeRolesLFG(act, Tfull) {
  const T = Tfull.filter((w) => !ARTICULOS_LFG.has(w));
  return (ROLES_DE_ACTIVIDAD[act] || []).filter((rol) => ROLES_LFG[rol].some((f) => tieneFrase(T, f)));
}

function extraeOpcionesLFG(act, Tfull, limpio) {
  const esSP = /\b(?:sp|steel path|camino de acero|acero)\b/.test(limpio);
  const esCasual = Tfull.includes("casual");
  const esElite = Tfull.includes("elite");
  const esNormal = Tfull.includes("normal");
  const selects = {};
  let elite;
  let eliteTemp;

  if (act === "eidolon") {
    selects["lfg-eidolon-runs"] = ["6x3", "5x3", "3x3", "casual"].find((v) => Tfull.includes(v)) || "3x3";
  } else if (act === "eda") {
    elite = !(esNormal || /\b(?:sin|no|non) elite\b/.test(limpio) || (Tfull.includes("da") && !Tfull.includes("eda") && !esElite));
  } else if (act === "temporal") {
    eliteTemp = esElite || Tfull.includes("eta");
  } else if (act === "arbi") {
    selects["lfg-arbi-type"] = esCasual || esNormal ? "Casual" : "Meta";
  } else if (act === "circuit") {
    selects["lfg-circuit-mode"] = esSP ? "SP" : "normal";
  } else if (act === "isovault") {
    selects["lfg-isovault-tier"] = /\b(?:t1|tier 1|nivel 1)\b/.test(limpio) ? "T1" : /\b(?:t2|tier 2|nivel 2)\b/.test(limpio) ? "T2" : "T3";
  } else if (act === "kuva") {
    selects["lfg-kuva-type"] = Tfull.some((t) => t === "flood" || t === "inundacion")
      ? "Flood"
      : Tfull.some((t) => t === "siphon" || t === "sifon") ? "Siphon" : "Survival";
  } else if (act === "lich") {
    selects["lfg-lich-type"] = Tfull.some((t) => t === "coda" || t === "technocyte" || t === "tecnocito")
      ? "Coda"
      : Tfull.some((t) => t === "sister" || t === "hermana" || t === "tenet") ? "Sister" : "Lich";
    selects["lfg-lich-mode"] = Tfull.some((t) => t === "thrallshare" || t === "thrall" || t === "esbirro" || t === "compartir" || t === "share")
      ? "thrallshare"
      : Tfull.some((t) => t === "killconvert" || t === "kill" || t === "convert" || t === "matar" || t === "convertir" || t === "confrontation" || t === "confrontacion") ? "killconvert" : "murmur";
  } else if (act === "cascade") {
    selects["lfg-cascade-mode"] = esSP ? "SP" : "normal";
    selects["lfg-cascade-pace"] = esCasual ? "casual" : "levelcap";
  } else if (act === "spdisruption") {
    selects["lfg-disruption-pace"] = /\b(?:level ?cap|cap)\b/.test(limpio) ? "levelcap" : /\b(?:rounds?40|40)\b/.test(limpio) ? "rounds40" : "rounds20";
  } else if (act === "isleweaver") {
    selects["lfg-isleweaver-mode"] = esSP ? "SP" : "normal";
  } else if (act === "perita") {
    selects["lfg-perita-boss"] = Tfull.includes("dactolyst") ? "Dactolyst" : Tfull.includes("hunhullu") ? "Hunhullus" : Tfull.includes("vanguard") ? "Prime Vanguard" : "any";
  } else if (act === "railjack") {
    selects["lfg-railjack-mode"] = esSP ? "SP" : "normal";
  }
  return { selects, elite, eliteTemp };
}

function objetoLFG(act, cuenta, Tfull, limpio, extra = "") {
  const count = Math.max(1, Math.min(squadSizeOf(act) - 1, cuenta || 1));
  const roles = extraeRolesLFG(act, Tfull);
  const { selects, elite, eliteTemp } = extraeOpcionesLFG(act, Tfull, limpio);
  return {
    n: extra ? `${act}:${extra}` : act,
    k: "lfg",
    lfg: {
      activity: act,
      count,
      roles,
      selects,
      extra,
      ...(elite !== undefined ? { elite } : {}),
      ...(eliteTemp !== undefined ? { eliteTemp } : {}),
    },
  };
}

function resuelveLFG(limpio, resto, halladas) {
  if (NO_LFG.test(limpio)) return null;
  const fuerte = LFG_FUERTE.test(limpio);
  const grupo = LFG_GRUPO.test(limpio);
  const verbo = LFG_VERBO.test(limpio);
  const cuenta = extraeCuentaLFG(limpio, resto);
  const gente = LFG_GENTE.test(limpio);
  const conPara = /\b(?:para|for)\b/.test(limpio);
  if (!(fuerte || grupo || (gente && conPara) || (verbo && (cuenta > 0 || gente)))) return null;

  const Tfull = trozos(limpio);
  let match = buscaActividadLFG(Tfull);
  if (!match && halladas.length && (fuerte || grupo || gente || conPara)) {
    match = { estado: "ok", ids: ["radshare"] };
  }
  if (!match) {
    const soloInicio = verbo && cuenta > 0 && (Tfull.length <= 2 || /\b(?:para|for)$/.test(limpio.trim()));
    if (fuerte || (grupo && conPara) || (verbo && gente) || soloInicio) {
      return { estado: "nose", tipo: "lfg", motivo: "sin_actividad", objs: [], cerca: [] };
    }
    return null;
  }

  if (match.ids.length === 1 && match.ids[0] === "radshare") {
    if (halladas.length > 1) {
      return { estado: "duda", tipo: "lfg", objs: halladas.map((rel) => objetoLFG("radshare", cuenta, Tfull, limpio, rel)) };
    }
    const extra = halladas[0] || "";
    return {
      estado: "ok",
      tipo: "lfg",
      ...(extra ? {} : { motivo: "falta_reliquia" }),
      objs: [objetoLFG("radshare", cuenta, Tfull, limpio, extra)],
    };
  }

  return {
    estado: match.estado,
    tipo: "lfg",
    objs: match.ids.map((id) => objetoLFG(id, cuenta, Tfull, limpio)),
  };
}

function distanciaConCruce(a, b, max) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let anterior = [];
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(fila[j - 1] + 1, previa[j] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) fila[j] = Math.min(fila[j], anterior[j - 2] + 1);
    }
    anterior = previa;
    previa = fila;
  }
  return previa[b.length];
}

const erratasAdmitidas = (n) => (n <= 3 ? 0 : n <= 7 ? 1 : 2);

const comparadas = new Map();

function parecido(q, c) {
  if (q === c) return 1;
  if (Math.abs(q.length - c.length) > 2) return 0;
  let suyas = comparadas.get(q);
  if (!suyas) {
    if (comparadas.size >= MAX_COMPARADAS) comparadas.clear();
    comparadas.set(q, (suyas = new Map()));
  }
  let valor = suyas.get(c);
  if (valor === undefined) suyas.set(c, (valor = midePar(q, c)));
  return valor;
}

function midePar(q, c) {
  if (/\d/.test(q) || /\d/.test(c)) return 0;
  if (q.length > 4 && (q === `${c}e` || c === `${q}e`)) return 1;
  const max = erratasAdmitidas(Math.min(q.length, c.length));
  if (!max) return 0;
  const d = distanciaConCruce(q, c, max);
  if (d > max) return 0;
  return d === 1 ? PARECIDO_FIABLE : 0.6;
}

const esErrataDeRelleno = (t) => t.length >= 5 && !VARIANTES.has(t) && ERRATAS_TIPICAS.some((r) => parecido(t, r) === PARECIDO_FIABLE);
const enIngles = (T) => T.map((t) => PIEZAS[t] || t);
const nombraReliquia = (T) => T.includes("reliquia") || T.includes("relic");
const quiereRecursos = (limpio) => NOMBRE_RECURSOS.test(limpio) || FABRICAR.test(limpio) || QUE_NECESITO.test(limpio);
const datosDe = (f) => ({ n: f.n, k: f.k, ...(f.de ? { de: f.de } : {}), ...(f.id ? { id: f.id } : {}) });
const reliquia = (n) => ({ n, k: "reliquia" });
const callate = (motivo, cerca = []) => ({ estado: "nose", motivo, objs: [], cerca });
const tema = (n) => ({ n, k: "tema" });
const CLAVES = Object.entries(CLAVES_TEMA).map(([n, palabras]) => [n, conjunto(palabras)]);
const TODAS_LAS_CLAVES = CLAVES.flatMap(([, palabras]) => [...palabras]);
const DE_TEMA = conjunto(`${TODAS_LAS_CLAVES.join(" ")} ${PALABRAS_TEMA}`);

function temaEn(T0, deCatalogo) {
  const conoce = (t) => DE_TEMA.has(t) || RELLENO.has(t);
  if (T0.some((t) => deCatalogo.has(t) && !conoce(t))) return "";
  const T = T0.map((t) => (conoce(t) ? t : TODAS_LAS_CLAVES.find((c) => c.length >= 5 && parecido(t, c) >= PARECIDO_FIABLE) || t));
  return T.every((t) => conoce(t) || esErrataDeRelleno(t)) ? temaDe(T.join(" ")) : "";
}

function casa(T, alias) {
  if (T.length > alias.length) return { s: 0, min: 0 };
  const libres = alias.slice();
  let suma = 0;
  let min = 1;
  for (const t of T) {
    let mejor = 0;
    let donde = -1;
    libres.forEach((c, i) => {
      const v = c === null ? 0 : parecido(t, c);
      if (v > mejor) {
        mejor = v;
        donde = i;
      }
    });
    if (!mejor) return { s: 0, min: 0 };
    libres[donde] = null;
    suma += mejor;
    min = Math.min(min, mejor < 1 && t.length <= 4 ? 0.6 : mejor);
  }
  return { s: suma / T.length, min };
}

function creaFichas({ sets, primes, normales, recursos, vendedores }) {
  const fichas = [];
  const pon = (n, k, alias, extra = {}) => {
    const a = [...new Set(alias.filter(Boolean).map((x) => trozos(x).filter((w) => !ARTICULOS.has(w)).join(" ")))].map((x) => x.split(" "));
    fichas.push({ n, k, a, ...extra });
  };
  for (const [s, piezas] of Object.entries(sets)) {
    pon(s, "set", [s]);
    for (const p of piezas) if (p !== `${s} Blueprint`) pon(p, "pieza", [p.replace(/ Blueprint$/, "")], { de: s });
  }
  for (const n of primes) if (!sets[n]) pon(n, "raro", [n]);
  for (const [n, x] of Object.entries(normales)) {
    if (sets[n]) continue;
    pon(n, x.k, [n]);
    if (x.k === "warframe") for (const c of ["Chassis", "Neuroptics", "Systems"]) pon(`${n} ${c}`, "piezaNormal", [`${n} ${c}`], { de: n });
  }
  for (const [n, x] of Object.entries(recursos)) {
    if (!normales[n] && !sets[n]) pon(n, "recurso", [n, x.s], { hueco: !x.en && !x.l && !x.explicado && !/Forma/.test(n) });
  }
  for (const v of vendedores) pon(v.nombre.en, "vendedor", [v.nombre.en, v.nombre.es, ...(v.alias || [])], { id: v.id });
  return fichas;
}

export function creaMotorPreguntas(catalogo) {
  const reliquias = new Set(catalogo.reliquias);
  const fichas = creaFichas(catalogo);
  const deCatalogo = new Set(fichas.flatMap((f) => f.a.flat()));
  const porCodigo = {};
  for (const n of reliquias) (porCodigo[limpiaPregunta(n.split(" ")[1])] ??= []).push(n);

  function busca(T, filtro) {
    const llenas = [];
    const parciales = [];
    for (const f of fichas) {
      if (!filtro(f)) continue;
      let llena = { s: 0, min: 0 };
      let parcial = { s: 0, min: 0 };
      for (const a of f.a) {
        const r = casa(T, a);
        if (!r.s) continue;
        if (a.length === T.length) llena = r.s > llena.s ? r : llena;
        else parcial = r.s > parcial.s ? r : parcial;
      }
      if (llena.s) llenas.push({ f, ...llena });
      else if (parcial.s) parciales.push({ f, ...parcial });
    }
    const mejorAntes = (x, y) => y.s - x.s;
    return { llenas: llenas.sort(mejorAntes), parciales: parciales.sort(mejorAntes) };
  }

  function cercanas(T, max = 3) {
    const v = [];
    for (const f of fichas) {
      if (f.k === "piezaNormal" || f.k === "pieza") continue;
      let m = 0;
      for (const a of f.a) {
        let s = 0;
        for (const t of T) {
          let mejor = 0;
          for (const c of a) mejor = Math.max(mejor, parecido(t, c) || (t.length > 3 && c.startsWith(t) ? 0.7 : 0));
          s += mejor;
        }
        m = Math.max(m, s / Math.max(T.length, a.length));
      }
      if (m >= 0.34) v.push({ f, m });
    }
    return v.sort((x, y) => y.m - x.m || x.f.n.length - y.f.n.length).slice(0, max).map((x) => datosDe(x.f));
  }

  function sacaReliquias(texto) {
    const halladas = [];
    let falta = null;
    let resto = texto.replace(/ requiem (eternal?|iv|i{1,3}|[1-4])(?= )/g, (todo, c) => {
      const nombre = `Requiem ${REQUIEM[c]}`;
      if (!reliquias.has(nombre)) return todo;
      halladas.push(nombre);
      return " ";
    });
    resto = resto.replace(/ (lith|meso|neo|axi|vanguard|lit|mesos|axis|neos)\s?([a-z])\s?(\d{1,3})(?= )/g, (_, e, l, d) => {
      const era = ERAS.find((x) => e.startsWith(x) || x.startsWith(e));
      const nombre = `${era[0].toUpperCase()}${era.slice(1)} ${l.toUpperCase()}${d}`;
      if (reliquias.has(nombre)) halladas.push(nombre);
      else falta = `${era} ${l}`;
      return " ";
    });
    if (!halladas.length && !falta) {
      const m = resto.match(/ ([a-z]) ?(\d{1,2}) /);
      if (m && porCodigo[m[1] + m[2]]) {
        halladas.push(...porCodigo[m[1] + m[2]]);
        resto = resto.replace(m[0], " ");
      }
    }
    return { halladas: [...new Set(halladas)], falta, resto };
  }

  function tipoDe({ precio, quien }) {
    if (precio) return "precio";
    return quien ? "quien" : "donde";
  }

  function tipoAparte(limpio) {
    if (PIDE_DUCADOS.test(limpio)) return "ducados";
    return PIDE_LO_MIO.test(limpio) && !PIDE_SITIO.test(limpio) ? "tengo" : "";
  }

  function resuelveAparte(tipo, T0, halladas) {
    const propias = tipo === "tengo" ? LO_MIO : DUCADOS;
    const T = T0.filter((t) => !RELLENO.has(t) && !propias.has(t));
    if (halladas.length) {
      if (T.length || tipo === "ducados") return callate("palabras", halladas.slice(0, 3).map(reliquia));
      return { estado: halladas.length > 1 ? "duda" : "ok", tipo, objs: halladas.map(reliquia) };
    }
    if (!T.length) return callate("sin_objeto");
    const r = buscaObjeto(T0, T, tipo);
    return r.motivo === "no_encontrado" ? callate("palabras", r.cerca) : r;
  }

  function comoRecursos(r) {
    if (r.estado === "nose") return r;
    if (r.objs.every((o) => o.k === "recurso")) return { ...r, tipo: "donde" };
    const objs = r.objs.map((o) => (o.de ? { n: o.de, k: o.k === "pieza" ? "set" : "warframe" } : o));
    return {
      ...r,
      estado: r.objs.some((o) => o.de) ? "duda" : r.estado,
      objs: objs.filter((o, i) => objs.findIndex((x) => x.n === o.n) === i),
    };
  }

  function conVariantes(sel, filtro) {
    const base = sel[0];
    const todas = sel.slice();
    for (const f of fichas) {
      if (todas.includes(f) || !filtro(f)) continue;
      const esVariante = base.a.some((b) => f.a.some((a) => a.length === b.length + 1 && b.every((t) => a.includes(t)) && VARIANTES.has(a.find((t) => !b.includes(t)))));
      if (esVariante) todas.push(f);
    }
    return todas;
  }

  function entiende(texto) {
    const limpio = ` ${limpiaPregunta(texto).replace(FRASE_SITIO, " ")} `;
    const pregunta = /[?¿]/.test(texto) || trozos(texto).some((t) => INTERROGA.has(t) || esErrataDeRelleno(t));
    const r = resuelve(limpio);
    return { ...r, pregunta: pregunta || r.tipo === "recursos" || r.tipo === "fisuras" || r.tipo === "lfg" || (r.tipo === "tema" && trozos(texto).length > 1) || Boolean(tipoAparte(limpio)) };
  }

  function resuelve(limpio) {
    const { halladas, falta, resto } = sacaReliquias(limpio);
    if (falta) return callate("no_existe", [...reliquias].filter((r) => r.toLowerCase().startsWith(falta)).slice(-3).map(reliquia));
    const lfg = resuelveLFG(limpio, resto, halladas);
    if (lfg) return lfg;
    const T0 = trozos(resto);
    if (!halladas.length && PIDE_FISURAS.test(limpio) && T0.every((t) => RELLENO.has(t) || FISURAS.has(t))) return { estado: "ok", tipo: "fisuras", objs: [{ n: "Fisuras", k: "apartado" }] };
    const pedido = halladas.length ? "" : temaEn(T0, deCatalogo);
    if (pedido === "no_se") return callate("palabras");
    if (pedido) return { estado: "ok", tipo: "tema", objs: [tema(pedido)] };
    const aparte = tipoAparte(limpio);
    if (aparte) return resuelveAparte(aparte, T0, halladas);
    const tiene = (c) => T0.some((t) => c.has(t));
    const cuando = T0.includes("cuando") || T0.includes("when");
    const quien = T0.includes("quien") || T0.includes("who");
    const precio = !quien && T0.some((t) => PRECIO.has(t) && !PRECIO_FLOJO.has(t));
    const dentro = tiene(CONTENIDO) || / drops $/.test(resto) || QUE_DA.test(resto);

    const vendedor = fichas.find((f) => f.k === "vendedor" && f.a.some((a) => a.every((t) => T0.some((q) => parecido(q, t) >= PARECIDO_FIABLE))));
    if (vendedor && !precio && !halladas.length) {
      const suyas = new Set(vendedor.a.flat());
      const sobra = T0.filter((t) => !suyas.has(t) && !RELLENO.has(t) && !VENDE.has(t) && ![...suyas].some((d) => parecido(t, d)));
      return sobra.length ? callate("palabras", [datosDe(vendedor)]) : { estado: "ok", tipo: "vendedor", objs: [datosDe(vendedor)] };
    }

    const pideRecursos = !halladas.length && !quien && quiereRecursos(resto);
    if (pideRecursos && DE_PRECIO.test(resto)) return callate("palabras");
    const seEntiende = (t) => RELLENO.has(t) || (pideRecursos && RECURSOS.has(t)) || (precio && PRECIO.has(t)) || (quien && QUIEN.has(t)) || (dentro && (halladas.length || nombraReliquia(T0)) && CONTENIDO.has(t));
    const T = T0.filter((t) => !seEntiende(t));

    if (halladas.length) {
      if (cuando || T.some((t) => !esErrataDeRelleno(t))) return callate("palabras", halladas.slice(0, 3).map(reliquia));
      const tipo = !precio && !quien && dentro ? "contenido" : tipoDe({ precio, quien });
      return { estado: halladas.length > 1 ? "duda" : "ok", tipo, objs: halladas.map(reliquia) };
    }
    if (T0.includes("requiem") && T.length === 1) return { estado: "duda", tipo: tipoDe({ precio, quien }), objs: [...reliquias].filter((n) => n.startsWith("Requiem ")).map(reliquia) };
    if (T0.some((t) => ERAS.includes(t) && t !== "vanguard")) return callate("falta_codigo");
    if (!T.length) return callate("sin_objeto");
    if (cuando) return callate("palabras", cercanas(T.filter((t) => t !== "cuando" && t !== "when")));
    if (pideRecursos) return comoRecursos(buscaObjeto(T0, T, "recursos"));
    const r = buscaObjeto(T0, T, tipoDe({ precio, quien }));
    const sinFarmeo = T.filter((t) => !FARMEO.has(t));
    if (r.estado !== "nose" || precio || quien || !sinFarmeo.length || sinFarmeo.length === T.length) return r;
    const farmeo = buscaObjeto(T0, sinFarmeo, "donde");
    return farmeo.objs.length && farmeo.objs.every((o) => o.k === "recurso") ? farmeo : r;
  }

  function buscaObjeto(T0, T, tipo) {
    const precio = tipo === "precio";
    const propio = tipo === "tengo" || tipo === "ducados";
    const filtro = propio
      ? (f) => f.k === "set" || f.k === "pieza"
      : precio
      ? (f) => f.k === "set" || f.k === "pieza" || f.k === "raro" || f.k === "warframe" || f.k === "arma"
      : (f) => f.k !== "vendedor";

    if (!precio) {
      const enteras = fichas.filter((f) => filtro(f) && f.a.some((a) => a.some((w) => RELLENO.has(w)) && a.every((w) => T0.includes(w)) && T.every((w) => a.includes(w))));
      const largas = enteras.filter((f) => !enteras.some((g) => g !== f && g.a[0].length > f.a[0].length));
      if (largas.length === 1) return { estado: "ok", tipo, objs: largas.map(datosDe) };
    }

    const corto = T.filter((t) => !esErrataDeRelleno(t));
    const pruebas = [T, enIngles(T)];
    if (corto.length && corto.length < T.length) pruebas.push(corto, enIngles(corto));
    let halladas = null;
    for (const p of pruebas) {
      const { llenas } = busca(p, filtro);
      if (llenas.length && (!halladas || llenas[0].s > halladas[0].s)) halladas = llenas;
    }
    if (halladas) return eligeEntre(halladas, T0, T, tipo, filtro);

    for (const p of pruebas) {
      const r = busca(p, filtro).parciales.filter((x) => x.s === 1 && x.f.k !== "piezaNormal" && !x.f.hueco);
      const principales = r.filter((x) => x.f.k !== "pieza");
      const v = (principales.length ? principales : r).map((x) => x.f);
      if (!propio && !p.includes("prime")) {
        for (const f of v.slice()) {
          const normal = (f.de || f.n).replace(/ Prime$/, "");
          const g = fichas.find((y) => y.n === normal && y.k !== "set");
          if (g && !v.includes(g)) v.unshift(g);
        }
      }
      if (v.length && v.length <= 3) return { estado: "duda", tipo, objs: v.map(datosDe) };
      if (v.length) return callate("muchos", v.slice(0, MAX_OPCIONES).map(datosDe));
    }
    const nombradas = fichas
      .filter((f) => f.k !== "pieza" && f.k !== "piezaNormal" && f.a.some((x) => x.every((w) => T.includes(w)) && x.join("").length > 3))
      .sort((x, y) => y.n.length - x.n.length);
    if (nombradas.length) return callate("palabras", nombradas.slice(0, 2).map(datosDe));
    return callate("no_encontrado", cercanas(corto.length ? corto : T));
  }

  function deNombreLargo(T0, T, filtro) {
    return fichas.filter((f) => filtro(f) && f.a.some((a) => a.some((w) => RELLENO.has(w) && T0.includes(w)) && casa(T, a).s && a.length === T.length + 1));
  }

  function eligeEntre(halladas, T0, T, tipo, filtro) {
    const { s: mejor, min } = halladas[0];
    let sel = halladas.filter((x) => x.s >= mejor - 0.11).map((x) => x.f);
    if (min < 1) sel = [...new Set([...sel, ...deNombreLargo(T0, T, filtro)])];
    if (sel[0].k !== "recurso") sel = conVariantes(sel, filtro);
    let dudosa = min < PARECIDO_FIABLE;
    if (tipo === "precio") {
      let conPrecio = sel.filter((f) => f.k === "set" || f.k === "pieza");
      if (!conPrecio.length) conPrecio = sel.filter((f) => f.n in ORIGENES);
      if (!conPrecio.length) return callate("sin_precio", sel.slice(0, 3).map(datosDe));
      dudosa ||= conPrecio.length < sel.length;
      sel = conPrecio;
    }
    if (sel.length > MAX_OPCIONES) return callate("muchos", sel.slice(0, MAX_OPCIONES).map(datosDe));
    return { estado: sel.length > 1 || dudosa ? "duda" : "ok", tipo, objs: sel.map(datosDe) };
  }

  function pistaDeTipo(T) {
    if (T.includes("quien") || T.includes("who")) return "quien";
    if (T.some((t) => PRECIO.has(t) && !PRECIO_FLOJO.has(t))) return "precio";
    if (T.some((t) => t === "vende" || t === "venden" || t === "sell" || t === "vendor" || t === "vendedor")) return "vendedor";
    if (!nombraReliquia(T) && T.some((t) => CONTENIDO.has(t))) return "contenido";
    return "donde";
  }

  function sirvePara(tipo, k) {
    if (tipo === "vendedor") return k === "vendedor";
    if (tipo === "recursos") return k === "set" || k === "warframe" || k === "arma";
    if (tipo === "contenido") return k === "reliquia";
    if (tipo === "ducados") return k === "set" || k === "pieza";
    if (tipo === "tengo") return k === "set" || k === "pieza" || k === "reliquia";
    if (tipo === "precio") return k === "set" || k === "pieza" || k === "reliquia";
    return tipo === "quien" ? k !== "vendedor" && k !== "reliquia" : true;
  }

  function completa(texto, max = 6) {
    const limpio = limpiaPregunta(texto).replace(FRASE_SITIO, " ").trim();
    const palabras = limpio ? limpio.split(/\s+/).map(raiz) : [];
    const aparte = tipoAparte(` ${limpio} `);
    const propias = { tengo: LO_MIO, ducados: DUCADOS }[aparte];
    const tipo = aparte || (quiereRecursos(limpio) ? "recursos" : pistaDeTipo(palabras));
    const era = palabras.findIndex((t) => ERAS.includes(t));
    const q = era >= 0 ? palabras.slice(era) : palabras.filter((t) => !RELLENO.has(t) && !propias?.has(t) && !(tipo === "recursos" && RECURSOS.has(t)) && !PRECIO.has(t) && !QUIEN.has(t) && !CONTENIDO.has(t));
    const junto = q.join("");
    if (!junto && tipo === "vendedor") return { tipo, objs: fichas.filter((f) => f.k === "vendedor").map(datosDe) };
    if (junto.length < (tipo === "vendedor" ? 1 : 2)) return { tipo, objs: [] };
    const v = [];
    if (sirvePara(tipo, "reliquia")) {
      for (const n of reliquias) {
        const m = limpiaPregunta(n);
        const directo = m.replace(" ", "").startsWith(junto);
        if (directo || m.split(" ")[1].startsWith(junto)) v.push({ ...reliquia(n), p: (directo ? 1.05 : 1) + (catalogo.activas?.has(n) ? 0.1 : 0) });
      }
    }
    if (tipo === "donde") {
      for (const [n, claves] of CLAVES) {
        if (q.every((t) => t.length > 2 && [...claves].some((c) => c.startsWith(t)))) v.push({ ...tema(n), p: 1.3 });
      }
    }
    for (const f of fichas) {
      if (f.k === "piezaNormal" || f.hueco || !sirvePara(tipo, f.k)) continue;
      let m = 0;
      for (const a of f.a) {
        let s = 0;
        for (const t of q) {
          let mejor = 0;
          for (const c of a) mejor = Math.max(mejor, c === t ? 1 : c.startsWith(t) ? 0.9 : t.length > 3 ? parecido(t, c) * 0.7 : 0);
          if (!mejor) {
            s = 0;
            break;
          }
          s += mejor;
        }
        if (s) m = Math.max(m, s / q.length + 0.3 * (q.length / a.length) + (a[0].startsWith(q[0]) ? 0.1 : 0));
      }
      if (m) v.push({ ...datosDe(f), p: m - (f.k === "pieza" ? 0.15 : 0) });
    }
    v.sort((x, y) => y.p - x.p || x.n.length - y.n.length || x.n.localeCompare(y.n, undefined, { numeric: true }));
    return { tipo, objs: v.slice(0, max).map(({ p, ...o }) => o) };
  }

  return { entiende, completa, objetos: fichas.filter((f) => f.k !== "vendedor").map(datosDe) };
}
