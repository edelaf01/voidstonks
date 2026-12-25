import { TEXTS } from "../../assets/texts.js";
import { LFG_ROLE_KEYS, squadSizeOf } from "../chat_link.js";
import { ERAS, PARECIDO_FIABLE, conjunto, limpiaPregunta, parecidoPalabra, raiz, trozos } from "./palabras.js";

export const COMERCIO = /\b(?:wt[sbt]|vendo|compro)\b/;
const ARTICULOS_LFG = conjunto("de del la el lo los las en of the y");
const GENERICAS_LFG = conjunto("caza hunt farm vacio void orbe orb camino acero steel path prime");
const NO_LFG = /\b(?:donde|dond|adonde|where|como|how|cuant[oa]s?|precio|platino|plat|pl|price|worth|cost|vale|valen|cuesta|cuestan|quien|who|cuando|when|contiene|inside|ducado|ducat|craft|craftear|fabricar|construir|build|builds|tengo|own|mejore?|best|guia|guide|consejos?|tips?|mods?|armas?|weapons?)\b|\b(?:que (?:es|son|necesito|falta|faltan|da|hay|tiene|warframe|frame|wraith|vandal|fisuras?)|what (?:is|are|do i need))\b/;
const LFG_FUERTE = /\b(?:lf(?:[1-9]m?|m|g)?|reclut[ao]\w*|recruiting|hosting|hosteo|hosteando|mensaje para|message for)\b/;
const LFG_H = /^ h(?= )/;
const LFG_GRUPO = /\b(?:escuadra|squad|grupo|group|party)\b/;
const LFG_VERBO = /\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|me faltan?|nos faltan?|need|looking for)\b/;
const LFG_GENTE = /\b(?:gente|jugadore?s?|personas?|companer[oa]s?|compas?|people|players?|more)\b/;
const LFG_HUECO = /\b(?:busco|buscamos|necesito|need|looking for)\s+(?:(?:un|una|a)\s+)?(?:escuadra|squad|grupo|group|party)\b/;
const PEDIDO_CON_CUENTA = /\b(?:busco|buscamos|necesito|necesitamos|(?:me |nos )?faltan?|need|looking for)\s+(?:[1-9]|uno|dos|tres|cuatro|cinco|one|two|three|four|five)\b/;
const ESCUADRA = /(?<![\d/])([1-5])\s*\/\s*([46])(?![\d/])/;
const NUMEROS_LFG = { un: 1, una: 1, uno: 1, a: 1, an: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5 };
const IGNORA_LFG = new Set(["radshareInfo", "radshareNeedRelic", "orion"]);
const ALIAS_LFG = {
  radshare: ["rad", "rad share", "radiante", "radiant", "intshare", "int share"],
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
const CON_CAMINO = ["circuit", "cascade", "spdisruption", "isleweaver", "railjack"];
const PALABRAS_CAMINO = conjunto("steel path sp camino acero");
const AMBIGUAS = new Set(["eso"]);
const REFINADOS = {
  Flawless: conjunto("flawless fla impecable imp"),
  Exceptional: conjunto("exceptional excepcional exc"),
  Intact: conjunto("intact intacta int intshare"),
  Rad: conjunto("rad radiant radiante"),
};
const PALABRAS_REFINADO = new Set(Object.values(REFINADOS).flatMap((s) => [...s]));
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
const SENALES_LFG = conjunto(`busco buscamos necesito necesitamos falta faltan me nos need looking for para lf lfm lfg lf1m lf2m lf3m lf1 lf2 lf3 recluto reclutar reclutamiento recruiting hosting hosteo hosteando
  mensaje message escuadra squad grupo group party gente jugador jugadores persona personas companero companera compa people players more un una uno dos tres cuatro cinco one two three four five`);
const OPCIONES_LFG = conjunto(`3x3 5x3 6x3 casual meta elite normal sp steel path camino acero t1 t2 t3 tier nivel survival supervivencia flood inundacion siphon sifon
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

const ACTIVIDADES_LFG = Object.keys(TEXTS.es.lfgOpts)
  .filter((id) => !IGNORA_LFG.has(id))
  .map((id) => ({
    id,
    frases: frasesDeTexto([TEXTS.es.lfgOpts[id], TEXTS.en.lfgOpts[id], ...(ALIAS_LFG[id] || [])]),
  }));

const ROLES_LFG = Object.fromEntries(
  [...new Set(Object.values(ROLES_DE_ACTIVIDAD).flat())].map((val) => {
    const key = LFG_ROLE_KEYS[val] || val.toLowerCase();
    return [val, frasesDeTexto([val, TEXTS.es.lfgRoles?.[key], TEXTS.en.lfgRoles?.[key], ...(ALIAS_ROL[val] || [])])];
  }),
);
const PALABRAS_ROL = new Set(Object.values(ROLES_LFG).flat(2));

export const INICIOS_LFG = ["relic", ...ERAS, ...Object.values(ALIAS_LFG).flat().filter((alias) => alias.length > 2)];
export const esRefinado = (palabra) => PALABRAS_REFINADO.has(raiz(palabra));
export const esActividadLFG = (id) => ACTIVIDADES_LFG.some((a) => a.id === id);
export const rolesDeActividad = (id) => ROLES_DE_ACTIVIDAD[id] || [];

const tieneFrase = (T, frase) => T.some((_, i) => frase.every((w, j) => T[i + j] === w));
const empiezaPor = (palabra, w) => w.length >= 3 && palabra.startsWith(w);
const nombraReliquia = (w) => empiezaPor("relic", w) || empiezaPor("reliquia", w);
const eraDe = (T) => ERAS.find((e) => T.some((w) => empiezaPor(e, w)));

export function sacaEscuadra(texto) {
  const m = ESCUADRA.exec(String(texto ?? ""));
  if (!m || Number(m[1]) >= Number(m[2])) return { texto, escuadra: 0 };
  return { texto: texto.replace(m[0], " "), escuadra: Number(m[2]) - Number(m[1]) };
}

export function quitaPedidoLFG(resto, conRefinado) {
  const palabras = resto.replace(PEDIDO_CON_CUENTA, " ").trim().split(/\s+/);
  return ` ${palabras.filter((w) => !/^(?:h|lf(?:[1-9]m?|m|g)?|[1-9])$/.test(w) && !(conRefinado && esRefinado(w))).join(" ")} `;
}

function extraeCuentaLFG(limpio, resto) {
  const num = (v) => Number(v) || NUMEROS_LFG[v] || 0;
  const m1 = limpio.match(/\blf([1-9])m?\b/);
  if (m1) return Number(m1[1]);
  const m2 = resto.match(/\blf[mg]?\s+([1-9]|one|two|three|four|five|un|una|uno|dos|tres|cuatro|cinco)\b(?!\s*(?:rondas?|rounds?)\b)/);
  if (m2) return num(m2[1]);
  const m3 = limpio.match(/\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|recluto|reclutamos|need|looking for|recruiting|hosting)\s+(?:a\s+)?([1-9]|uno|dos|tres|cuatro|cinco|one|two|three|four|five)\b(?!\s*(?:rondas?|rounds?)\b)/);
  if (m3) return num(m3[1]);
  const m4 = limpio.match(/\b(?:busco|buscamos|necesito|necesitamos|falta|faltan|need|looking for)\s+(un|una|a|an)\s+([a-z]+)\b/);
  if (m4 && (PALABRAS_ROL.has(raiz(m4[2])) || LFG_GENTE.test(` ${m4[2]} `))) return num(m4[1]);
  const m5 = resto.match(/\b([1-9])\s+(?:jugadores?|personas?|companer[oa]s?|compas?|gente|players?|people|more)\b/);
  return m5 ? Number(m5[1]) : 0;
}

const conElite = (ids, T) => [...new Set([...ids].map((id) => (id === "so" && T.includes("elite") ? "eso" : id)))];

function actividadExacta(T, vale) {
  let mejor = 0;
  let ids = new Set();
  for (const { id, frases } of ACTIVIDADES_LFG) {
    for (const f of frases) {
      if (f.length < mejor || !tieneFrase(T, f) || !vale(f)) continue;
      if (f.length > mejor) {
        mejor = f.length;
        ids = new Set();
      }
      ids.add(id);
    }
  }
  if (!ids.size) return null;
  const usadas = ACTIVIDADES_LFG.filter((a) => ids.has(a.id)).flatMap((a) => a.frases).filter((f) => tieneFrase(T, f)).flat();
  return { ids: conElite(ids, T), usadas };
}

function actividadParcial(T, minimo) {
  const usadas = T.filter((w) => w.length >= minimo && !/^\d+$/.test(w) && !SENALES_LFG.has(w) && !OPCIONES_LFG.has(w) && !PALABRAS_ROL.has(w) && !GENERICAS_LFG.has(w));
  const casa = (w, p) => p.length >= 4 && !GENERICAS_LFG.has(p) && (p.startsWith(w) || parecidoPalabra(w, p) >= PARECIDO_FIABLE);
  const ids = ACTIVIDADES_LFG.filter(({ frases }) => usadas.some((w) => frases.some((f) => f.some((p) => casa(w, p))))).map((a) => a.id);
  return ids.length && ids.length <= 3 ? { ids: conElite(ids, T), usadas } : null;
}

function extraeRolesLFG(act, T) {
  return rolesDeActividad(act).filter((rol) => ROLES_LFG[rol].some((f) => tieneFrase(T, f)));
}

function extraeOpcionesLFG(act, T, limpio) {
  const esSP = /\b(?:sp|steel path|camino de acero|acero)\b/.test(limpio);
  const esCasual = T.includes("casual");
  const esElite = T.includes("elite");
  const alguna = (...palabras) => palabras.some((p) => T.includes(p));
  const selects = {};
  let elite;
  let eliteTemp;

  if (act === "radshare") {
    selects["lfg-radshare-ref"] = Object.keys(REFINADOS).find((r) => T.some((w) => REFINADOS[r].has(w))) || "Rad";
  } else if (act === "eidolon") {
    selects["lfg-eidolon-runs"] = ["6x3", "5x3", "3x3", "casual"].find((v) => T.includes(v)) || "3x3";
  } else if (act === "eda") {
    elite = !(T.includes("normal") || /\b(?:sin|no|non) elite\b/.test(limpio) || (T.includes("da") && !T.includes("eda") && !esElite));
  } else if (act === "temporal") {
    eliteTemp = esElite || T.includes("eta");
  } else if (act === "arbi") {
    selects["lfg-arbi-type"] = esCasual ? "Casual" : T.includes("meta") ? "Meta" : "";
  } else if (act === "circuit") {
    selects["lfg-circuit-mode"] = esSP ? "SP" : "normal";
  } else if (act === "isovault") {
    selects["lfg-isovault-tier"] = /\b(?:t1|tier 1|nivel 1)\b/.test(limpio) ? "T1" : /\b(?:t2|tier 2|nivel 2)\b/.test(limpio) ? "T2" : "T3";
  } else if (act === "kuva") {
    selects["lfg-kuva-type"] = alguna("flood", "inundacion") ? "Flood" : alguna("siphon", "sifon") ? "Siphon" : "Survival";
  } else if (act === "lich") {
    selects["lfg-lich-type"] = alguna("coda", "technocyte", "tecnocito") ? "Coda" : alguna("sister", "hermana", "tenet") ? "Sister" : "Lich";
    selects["lfg-lich-mode"] = alguna("thrallshare", "thrall", "esbirro", "compartir", "share")
      ? "thrallshare"
      : alguna("killconvert", "kill", "convert", "matar", "convertir", "confrontation", "confrontacion") ? "killconvert" : "murmur";
  } else if (act === "cascade") {
    selects["lfg-cascade-mode"] = esSP ? "SP" : "normal";
    selects["lfg-cascade-pace"] = esCasual ? "casual" : "levelcap";
  } else if (act === "spdisruption") {
    selects["lfg-disruption-pace"] = /\b(?:level ?cap|cap)\b/.test(limpio) ? "levelcap" : /\b(?:rounds?40|40)\b/.test(limpio) ? "rounds40" : "rounds20";
  } else if (act === "isleweaver") {
    selects["lfg-isleweaver-mode"] = esSP ? "SP" : "normal";
  } else if (act === "perita") {
    selects["lfg-perita-boss"] = T.includes("dactolyst") ? "Dactolyst" : T.includes("hunhullu") ? "Hunhullus" : T.includes("vanguard") ? "Prime Vanguard" : "any";
  } else if (act === "railjack") {
    selects["lfg-railjack-mode"] = esSP ? "SP" : "normal";
  }
  return { selects, elite, eliteTemp };
}

function objetoLFG(act, { cuenta, T, limpio, hueco }, extra = "") {
  const { selects, elite, eliteTemp } = extraeOpcionesLFG(act, T, limpio);
  return {
    n: extra ? `${act}:${extra}` : act,
    k: "lfg",
    lfg: {
      activity: act,
      count: Math.max(1, Math.min(squadSizeOf(act) - 1, cuenta || 1)),
      roles: extraeRolesLFG(act, T),
      selects,
      extra,
      ...(elite !== undefined ? { elite } : {}),
      ...(eliteTemp !== undefined ? { eliteTemp } : {}),
      ...(hueco ? { hueco } : {}),
    },
  };
}

function respuestaLFG(ids, datos, halladas) {
  if (ids.length > 1 || ids[0] !== "radshare") return { estado: ids.length > 1 ? "duda" : "ok", tipo: "lfg", objs: ids.map((id) => objetoLFG(id, datos)) };
  if (!halladas.length) return { estado: "ok", tipo: "lfg", motivo: "falta_reliquia", era: eraDe(datos.T), objs: [objetoLFG("radshare", datos)] };
  return { estado: halladas.length > 1 ? "duda" : "ok", tipo: "lfg", objs: halladas.map((rel) => objetoLFG("radshare", datos, rel)) };
}

export const leeSoloH = (texto) => (limpiaPregunta(texto) === "h"
  ? { ...respuestaLFG(["radshare"], { cuenta: 0, T: [], limpio: "" }, []), sola: true, pregunta: true }
  : null);

export function resuelveLFG({ limpio, resto, halladas, escuadra, otraLectura }) {
  if (NO_LFG.test(limpio)) return null;
  const h = LFG_H.test(resto);
  const fuerte = LFG_FUERTE.test(limpio) || h || escuadra > 0;
  const grupo = LFG_GRUPO.test(limpio);
  const verbo = LFG_VERBO.test(limpio);
  const gente = LFG_GENTE.test(limpio);
  const conPara = /\b(?:para|for)\b/.test(limpio.replace("looking for", ""));
  const cuenta = escuadra || extraeCuentaLFG(limpio, resto);
  const T = trozos(resto).slice(h ? 1 : 0).filter((w) => !ARTICULOS_LFG.has(w));

  const directo = fuerte || grupo || (gente && (conPara || verbo)) || (verbo && cuenta > 0 && conPara);
  const dudoso = !directo && verbo && cuenta > 0;
  const solo = !directo && !dudoso && T.length > 0 && !T.some((w) => SENALES_LFG.has(w));
  if (!directo && !dudoso && !solo) return null;

  const hueco = LFG_HUECO.test(limpio) && !fuerte && !gente && !cuenta;
  const datos = { cuenta, T, limpio, hueco };
  const accesoria = (w) => SENALES_LFG.has(w) || OPCIONES_LFG.has(w) || PALABRAS_ROL.has(w) || /^\d$/.test(w);
  const vale = (f) => {
    if (f.length > 1) return true;
    if (solo && f[0].length < 3) return false;
    return !AMBIGUAS.has(f[0]) || ((fuerte || solo) && T.every((w) => w === f[0] || accesoria(w)));
  };

  let hallada = actividadExacta(T, vale);
  const delCamino = T.filter((w) => !SENALES_LFG.has(w) && !/^\d$/.test(w));
  const soloCamino = delCamino.length > 0 && delCamino.every((w) => PALABRAS_CAMINO.has(w)) && (directo || delCamino.length > 1);
  if (!hallada && soloCamino && !halladas.length) return respuestaLFG(CON_CAMINO, datos, []);
  if (!hallada && ((halladas.length && !solo) || (directo && (eraDe(T) || T.some(nombraReliquia))))) hallada = { ids: ["radshare"], usadas: [] };
  if (!hallada && !solo) hallada = actividadParcial(T, directo ? 3 : 4);
  if (!hallada) {
    const soloInicio = dudoso && T.length <= 2;
    const aMedias = verbo && cuenta > 0 && /\b(?:para|for)$/.test(limpio.trim());
    return fuerte || (grupo && conPara) || (verbo && gente) || soloInicio || aMedias
      ? { estado: "nose", tipo: "lfg", motivo: "sin_actividad", objs: [], cerca: [] }
      : null;
  }

  const lfg = respuestaLFG(hallada.ids, datos, halladas);
  if (directo) return lfg;
  const deRadshare = hallada.ids.includes("radshare");
  const roles = new Set(hallada.ids.flatMap((id) => rolesDeActividad(id).flatMap((rol) => ROLES_LFG[rol].flat())));
  const sobra = T.filter((w) => !hallada.usadas.includes(w) && !OPCIONES_LFG.has(w) && !roles.has(w)
    && !(dudoso && (SENALES_LFG.has(w) || /^\d$/.test(w)))
    && !(deRadshare && (PALABRAS_REFINADO.has(w) || nombraReliquia(w) || eraDe([w]))));
  if (solo && sobra.length) return null;
  const otra = otraLectura();
  if (sobra.length && otra.objs.length) return otra;
  const otras = otra.motivo === "muchos" ? otra.cerca : otra.objs;
  return otras.length ? { estado: "duda", tipo: otra.tipo || "donde", objs: [...lfg.objs, ...otras] } : lfg;
}
