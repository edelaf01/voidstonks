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
    return { ...r, pregunta: pregunta || r.tipo === "recursos" || r.tipo === "fisuras" || (r.tipo === "tema" && trozos(texto).length > 1) || Boolean(tipoAparte(limpio)) };
  }

  function resuelve(limpio) {
    const { halladas, falta, resto } = sacaReliquias(limpio);
    if (falta) return callate("no_existe", [...reliquias].filter((r) => r.toLowerCase().startsWith(falta)).slice(-3).map(reliquia));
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
