import { rejillaArcanos, lineasArcano, veredictoArcano, inventoryArcaneCell, isRankedArcanesContext } from "./inventory/arcanos_disolucion.js";
import { botonesDeCartas } from "./rivens/riven_objetivo_fusion.js";
import { plantilla, sinPrime } from "./inventory/reward_labels.js";

export const MAX_FILAS_KIOSKO = 5;

export function panelKiosko(items, titulo) {
  if (!items?.length) return null;
  return {
    x: 0.985, y: 0.085, anclaje: "derecha",
    bloques: [
      { tipo: "titulo", texto: titulo, tono: "ducado" },
      {
        tipo: "lista",
        filas: items.slice(0, MAX_FILAS_KIOSKO).map(({ name, qty, plat, ratio, ducats }) => [
          { texto: `${qty}× ${name}` },
          ...(plat == null ? [] : [{ texto: String(plat), tono: "cian", icono: "plat" }]),
          ...(ratio == null ? [] : [{ texto: `${ratio === Infinity ? "∞" : ratio.toFixed(1)} d/pl` }]),
          ...(ducats == null ? [] : [{ texto: String(ducats), tono: "ducado", icono: "ducado" }]),
        ]),
      },
    ],
  };
}

const POS_RIVEN = { x: 0.015, y: 0.2, anclaje: "izquierda", anchoMax: 0.25 };
const POS_SPLICE = { x: 0.45, y: 0.03, anclaje: "izquierda", anchoMax: 0.22 };
export const enSplice = (panel) => ({ ...panel, ...POS_SPLICE });
const TONO_GRADO = { S: "gradoS", A: "gradoA", B: "gradoB", C: "gradoC", F: "gradoF" };

export const tonoGrado = (grado) => TONO_GRADO[(grado || "")[0]] || "blanco";

const tirada = (s) => (s.grado ? `${s.grado}${Number.isFinite(s.pct) ? ` · p${Math.round(s.pct)}` : ""}` : "");

const LISTA_STATS = { tipo: "lista", alinear: "izquierda", anchos: [7, 7.5] };

const filasStats = (stats, rotulos = {}) => {
  const conCampos = stats.some((s) => s.calidad || s.grado || s.tirada);
  return [
    ...(stats.some((s) => s.calidad || s.grado) && rotulos.tirada ? [[{ texto: "", tono: "gris" }, { texto: rotulos.atributo || "", tono: "gris" }, { texto: rotulos.tirada, tono: "gris" }]] : []),
    ...stats.map((s) => [
      { texto: s.texto, tono: s.positivo ? "verde" : "rojo" },
      ...(conCampos ? [s.calidad ? { texto: s.calidad.texto, tono: s.calidad.tono } : { texto: "", tono: "gris" }, s.tirada || { texto: tirada(s), tono: tonoGrado(s.grado) }] : []),
    ]),
  ];
};

const chipCombinar = (combinados) => {
  const conListas = combinados.find((c) => c?.listas?.length);
  return conListas ? [{ texto: conListas.rotulo, tipo: "set" }] : [];
};

const bloquesDeCarta = (combinar) => {
  const listas = (combinar?.listas || []).flatMap((l) => [
    [{ texto: l.texto, tono: "morado" }, ...(l.veredicto ? [l.veredicto] : [])],
    ...l.vias.map((v) => [{ texto: v, tono: "blanco" }]),
  ]);
  const fila = combinar?.paso || (!listas.length && combinar?.cerca);
  return [
    ...(listas.length ? [{ tipo: "lista", partir: true, filas: listas }] : []),
    ...(fila ? [{ tipo: "lista", partir: true, filas: [fila] }] : []),
  ];
};

function selectorObjetivo(combinados) {
  const base = combinados.find((c) => c?.opciones?.length);
  const botones = botonesDeCartas(combinados);
  const vias = botones.find((o) => o.activo)?.vias ?? [];
  if (!base || !botones.length) return [];
  return [
    { tipo: "separador" },
    { tipo: "lista", filas: [[base.titulo ? { texto: base.titulo, tono: "morado" } : { texto: base.rotuloElige, tono: "gris" }], ...(vias.length > 1 ? vias.map((v) => [{ texto: v, tono: "gris" }]) : [])] },
    {
      tipo: "botones", envolver: true,
      botones: botones.map((o) => ({ texto: o.nombre, accion: `fusion:${o.indice}`, activo: o.activo, lista: o.estado === "lista" })),
    },
  ];
}

export function panelRiven({ arma, valor = null, min = null, max = null, grado = null, score = null, stats = [], combinar = null, rotulos }) {
  const cabecera = [
    ...(valor != null ? [{ texto: rotulos.valor, tono: "gris" }, { texto: `~${valor}`, tono: "oro", icono: "plat" }, { texto: `${min}–${max}`, tono: "gris", icono: "plat" }] : []),
    ...(grado ? [...(valor != null ? [] : [{ texto: rotulos.grado, tono: "gris" }]), { texto: grado, tono: tonoGrado(grado) }, { texto: `${score}/100`, tono: "gris" }] : []),
  ];
  const filas = cabecera.length ? [cabecera] : [];
  const chips = chipCombinar([combinar]);
  return {
    ...POS_RIVEN,
    ...(chips.length ? { borde: "set" } : {}),
    bloques: [
      { tipo: "titulo", texto: arma, tono: "cian" },
      ...(chips.length ? [{ tipo: "chips", chips }] : []),
      ...(filas.length ? [{ tipo: "lista", filas }, { tipo: "separador" }] : []),
      { ...LISTA_STATS, filas: filasStats(stats, rotulos) },
      ...bloquesDeCarta(combinar),
      ...selectorObjetivo([combinar]),
    ],
  };
}

export function panelRivenComparacion({ arma, tiradas, rotulos }) {
  const combinados = tiradas.map((tr) => tr.combinar);
  const chips = chipCombinar(combinados);
  const bloques = [
    { tipo: "titulo", texto: arma, tono: "cian" },
    ...(chips.length ? [{ tipo: "chips", chips }] : []),
  ];
  tiradas.forEach((tr, i) => {
    bloques.push({ tipo: "separador" }, {
      ...LISTA_STATS,
      filas: [
        [{ texto: tr.rotulo, tono: "gris" }, { texto: `~${tr.precio}`, tono: "oro", icono: "plat" }, { texto: `${tr.score}/100`, tono: "gris" }],
        ...filasStats(tr.stats, i === 0 ? rotulos : {}),
      ],
    }, ...bloquesDeCarta(tr.combinar));
  });
  bloques.push(...selectorObjetivo(combinados));
  return { ...POS_RIVEN, ...(chips.length ? { borde: "set" } : {}), bloques };
}

export const MAX_RELIQUIAS = 6;
export const POR_ERA = 2;
export const ORDEN_ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem"];
const POS_RELIQUIAS = { x: 0.985, y: 0.08, anclaje: "derecha", anchoMin: 0.2 };


function piezaClave(parts = []) {
  return parts.find((pz) => pz.missing === 1) || [...parts].sort((a, b) => a.missing - b.missing)[0] || null;
}

function unicasPorSet(picks) {
  const vistas = new Map();
  const out = [];
  for (const p of picks) {
    const clave = `${p.tier}|${(p.clave || piezaClave(p.parts))?.set ?? p.relic}`;
    if (vistas.has(clave)) {
      vistas.get(clave).otras += 1;
      continue;
    }
    const fila = { ...p, otras: 0 };
    vistas.set(clave, fila);
    out.push(fila);
  }
  return out;
}

const conImagen = (celda, ruta) => (ruta ? { ...celda, imagen: ruta } : celda);
const pct = (x) => (x > 0 && x < 0.01 ? "<1%" : `${Math.round((x || 0) * 100)}%`);
const corta = (pieza, set) => String(pieza || "").replace(set ? `${set} ` : "", "").replace(" Prime", "");
const nombreRefino = (r, t) => t.relicsRefNames?.[r] || r || "";
const celdaMejor = (r, t, tono, sufijo = "") => ({ texto: plantilla(t.relicsBestRef, { ref: nombreRefino(r, t) }) + sufijo, tono });
const celdaRefino = (p, t, sufijo = "") => celdaMejor(p.refino, t, "cian", p.refino === "Intact" ? "" : sufijo);

function celdaGanancia(p, pz, t, sufijo = "") {
  const g = p.ganancia;
  if (!p.mejorRefino || p.mejorRefino === p.refino) return [celdaMejor(p.refino, t, "verde")];
  if (!g) return [celdaMejor(p.mejorRefino, t, "naranja", sufijo)];
  const pieza = g.pieza !== pz?.name ? `${corta(g.pieza, g.set)} ` : "";
  return [{ texto: `${plantilla(t.relicsAtRef, { ref: t.relicsRefShort?.[g.refino] || g.refino })} ${pieza}${pct(g.chance)}${sufijo}`, tono: "naranja" }];
}

function celdaVaulted(p, t) {
  return p.vaulted ? { texto: t.relicsVaulted || "Vaulted", tono: "rojo" } : { texto: "", tono: "apagado" };
}

function filaSets(p, t, conRefino, iconoDe, conVaulted = false) {
  const pz = p.clave || piezaClave(p.parts);
  const otras = p.otras ? ` +${p.otras}` : "";
  const estado = !pz ? { texto: "", tono: "apagado" }
    : pz.missing === 1 ? { texto: plantilla(t.relicsCloses, { set: sinPrime(pz.set) }) + otras, tono: "verde" }
      : { texto: plantilla(t.relicsMissing, { set: sinPrime(pz.set), m: pz.missing, t: pz.total }) + otras, tono: "apagado" };
  return [
    { texto: `${p.relic} ×${p.owned}`, tono: "blanco" },
    ...(conVaulted ? [celdaVaulted(p, t)] : []),
    estado,
    conImagen({ texto: pz ? `${corta(pz.name, pz.set)} ${pct(pz.chance)}` : "", tono: "gris" }, pz && iconoDe?.(pz.name)),
    pz?.price ? { texto: String(Math.round(pz.price)), tono: "oro", icono: "plat" } : { texto: "", tono: "oro" },
    ...(conRefino ? [celdaRefino(p, t)] : celdaGanancia(p, pz, t)),
  ];
}

function celdaRuta(m, t) {
  if (m.ruta !== "set") return { texto: "", tono: "apagado" };
  return m.quedan === 0
    ? { texto: plantilla(t.relicsCloses, { set: sinPrime(m.set) }), tono: "verde" }
    : { texto: plantilla(t.relicsMissing, { set: sinPrime(m.set), m: m.quedan + 1, t: m.total }), tono: "apagado" };
}

function filaValor(p, t, conRefino, icono, iconoDe, conRuta = false, conVaulted = false) {
  const m = p.mejor || {};
  const sufijo = p.porVestigio > 0 && p.mejorRefino !== "Intact"
    ? ` · ${plantilla(t.relicsPerTrace, { n: p.porVestigio.toFixed(2), u: icono === "ducado" ? " duc" : " pl" })}` : "";
  return [
    { texto: `${p.relic} ×${p.owned}`, tono: "blanco" },
    ...(conVaulted ? [celdaVaulted(p, t)] : []),
    ...(conRuta ? [celdaRuta(m, t)] : []),
    conImagen({ texto: corta(m.name), tono: "gris" }, m.name && iconoDe?.(m.name)),
    conRuta && m.ruta === "ducats"
      ? { texto: String(Math.round(m.ducados || 0)), tono: "ducado", icono: "ducado" }
      : { texto: String(Math.round(m.valor || 0)), tono: icono === "ducado" ? "ducado" : "oro", icono },
    { texto: pct(m.chance), tono: "gris" },
    ...(conRefino ? [celdaRefino(p, t, sufijo)] : celdaGanancia(p, m, t, sufijo)),
  ];
}

function gruposPorEra(picks, resumenEras = null) {
  const grupos = [];
  let usadas = 0;
  for (const era of ORDEN_ERAS) {
    const suyas = picks.filter((p) => p.tier === era).slice(0, Math.min(POR_ERA, MAX_RELIQUIAS - usadas));
    if (!suyas.length) continue;
    grupos.push({ era, suyas, resumen: resumenEras?.[era] || null });
    usadas += suyas.length;
    if (usadas >= MAX_RELIQUIAS) break;
  }
  return grupos;
}

function cabeceraEra(era, resumen, reliquiasEnApp, t) {
  const titulo = era.toUpperCase();
  if (!reliquiasEnApp || !resumen || !(resumen.n > 0)) return [{ texto: titulo, tono: "cian" }];
  const p = resumen.ev > 0 ? (resumen.ev < 1 ? resumen.ev.toFixed(1) : String(Math.round(resumen.ev))) : "";
  const uno = resumen.n === 1;
  const clave = p
    ? (uno && t.relicsEraChipOne) || t.relicsEraChip
    : (uno && t.relicsEraCountOne) || t.relicsEraCount;
  const chip = plantilla(clave, { n: resumen.n, p });
  return [{ texto: chip ? `${titulo} · ${chip}` : titulo, tono: "cian" }];
}

export const OBJETIVOS_BOTONES = ["valor", "sets", "plat", "ducados"];
export const REFINOS_BOTONES = ["Any", "Intact", "Exceptional", "Flawless", "Rad"];

export function controlesReliquias(t, { refino, escuadra, era, objetivo = "sets" }) {
  return [
    { tipo: "botones", rotulo: t.relicsGoalLabel, botones: OBJETIVOS_BOTONES.map((o) => ({ texto: t.relicsGoals?.[o] || o, accion: `objetivo:${o}`, activo: o === objetivo })) },
    { tipo: "botones", rotulo: t.relicsRefLabel, botones: REFINOS_BOTONES.map((r) => ({ texto: r === "Any" ? t.relicsAnyRef || r : t.relicsRefShort?.[r] || r, accion: `refino:${r}`, activo: r === (refino || "Any") })) },
    { tipo: "botones", rotulo: t.relicsSquadLabel, botones: [1, 2, 3, 4].map((n) => ({ texto: String(n), accion: `escuadra:${n}`, activo: n === escuadra })) },
    { tipo: "botones", rotulo: t.relicsEraLabel, botones: ["ALL", ...ORDEN_ERAS].map((e) => ({ texto: e === "ALL" ? t.relicsAllEras : e.slice(0, 3), accion: `era:${e}`, activo: (era || "ALL") === e })) },
  ];
}

const signo1 = (n, u) => {
  const r = Math.round(n * 10) / 10 || 0;
  return `${r < 0 ? "−" : "+"}${Math.abs(r).toFixed(1)}${u}`;
};

function filaPorQueAhora(pq, t) {
  const celdas = [];
  const pz = pq.piezas?.[0];
  if (pz?.nombre) {
    celdas.push({ texto: `${corta(pz.nombre)} ${Math.round((pz.prob || 0) * 100)}%`, tono: "blanco" });
    const motivo = t.relicsWhyReason?.[pz.motivo];
    if (motivo) celdas.push({ texto: motivo, tono: "gris" });
  }
  const refinos = pq.refinos || [];
  const rad = refinos.find((r) => r.q === "Rad");
  const sel = refinos.find((r) => r.elegido) || refinos.find((r) => r.q === pq.elegido);
  const int = refinos.find((r) => r.q === "Intact");
  const elegido = pq.elegido || sel?.q;
  const u = pq.modo === "ducados" ? " duc" : " pl";
  if (elegido && elegido !== "Rad" && Number.isFinite(rad?.neto) && Number.isFinite(sel?.neto) && t.relicsWhyRadNo) {
    const d = rad.neto - sel.neto;
    const clave = d > 0 && rad.sinTrazas && t.relicsWhyRadNoTraces ? t.relicsWhyRadNoTraces : t.relicsWhyRadNo;
    celdas.push({ texto: plantilla(clave, { d: signo1(d, u) }), tono: "gris" });
  } else if (elegido === "Rad" && Number.isFinite(rad?.neto) && Number.isFinite(int?.neto) && t.relicsWhyRadYes) {
    celdas.push({ texto: plantilla(t.relicsWhyRadYes, { d: signo1(rad.neto - int.neto, u) }), tono: "oro" });
  }
  return celdas;
}

export function panelReliquias(picks, era, t, { reliquiasEnApp = 1, refino = null, escuadra = null, objetivo = "sets", iconoDe = null, ahora = null, resumenEras = null } = {}) {
  const sets = objetivo === "sets";
  const lista = sets ? unicasPorSet(picks || []) : (picks || []);
  const cuenta = sets && picks?.length ? plantilla(t.relicsUseful, { n: picks.length }) : "";
  const bloques = [{ tipo: "titulo", texto: [t.relicsTitle, era, cuenta].filter(Boolean).join(" · "), tono: "cian" }];
  if (escuadra) bloques.push(...controlesReliquias(t, { refino, escuadra, era, objetivo }));
  if (ahora) {
    const esDuc = ahora.modo ? ahora.modo === "ducados" : objetivo === "ducados";
    const celdaValor = ahora.valor > 0 || !ahora.siguiente
      ? (esDuc ? { texto: String(ahora.valor), tono: "ducado", icono: "ducado" } : { texto: String(ahora.valor), tono: "oro", icono: "plat" })
      : (ahora.dato ? { texto: ahora.dato, tono: "gris" } : null);
    bloques.push({
      tipo: "lista",
      filas: [[
        { texto: ahora.siguiente ? (t.relicsNextRelic || t.relicsOpenNow) : t.relicsOpenNow, tono: "cian" },
        { texto: `${ahora.id} ${t.relicsRefShort?.[ahora.refino] || ahora.refino}`, tono: "blanco" },
        ...(ahora.vaulted ? [celdaVaulted(ahora, t)] : []),
        { texto: corta(ahora.nodo), tono: "gris" },
        ...(celdaValor ? [celdaValor] : []),
      ]],
    });
    if (ahora.porQue) {
      const filaPorQue = filaPorQueAhora(ahora.porQue, t);
      if (filaPorQue.length) bloques.push({ tipo: "lista", filas: [filaPorQue] });
    }
  }
  if (!lista.length) {
    const texto = !reliquiasEnApp ? t.relicsEmpty : sets ? t.relicsNone : t.relicsNoValue;
    bloques.push({ tipo: "lista", filas: [[{ texto, tono: "gris" }]] });
    return { ...POS_RELIQUIAS, bloques };
  }
  const grupos = era ? null : gruposPorEra(lista, resumenEras);
  const visibles = era ? lista.slice(0, MAX_RELIQUIAS) : grupos.flatMap((g) => g.suyas);
  const conVaulted = visibles.some((p) => p.vaulted);
  const fila = sets
    ? (p) => filaSets(p, t, !refino, iconoDe, conVaulted)
    : (p) => filaValor(p, t, !refino, objetivo === "ducados" ? "ducado" : "plat", iconoDe, objetivo === "valor", conVaulted);
  const filas = era ? visibles.map(fila) : grupos.flatMap(({ era: e, suyas, resumen }) => [cabeceraEra(e, resumen, reliquiasEnApp, t), ...suyas.map(fila)]);
  bloques.push({ tipo: "separador" }, { tipo: "lista", filas });
  return { ...POS_RELIQUIAS, bloques };
}

export function panelInventario({ detectados = 0, auto = false, escaneando = false, capturada = false }, t) {
  return {
    x: 0.985,
    y: 0.085,
    anclaje: "derecha",
    bloques: [
      { tipo: "titulo", texto: t.statusInventory, tono: "ducado" },
      {
        tipo: "estado",
        texto: capturada ? t.autoScanCaptured : (escaneando ? t.autoScanScanning : `${t.lblDetected}: ${detectados}`),
        tono: capturada ? "verde" : (escaneando ? "cian" : "verde")
      },
      {
        tipo: "botones",
        botones: [
          { texto: t.ovlScanPage, accion: "inv:escanear" },
          { texto: t.ovlAuto, accion: "inv:auto", activo: !!auto },
          { texto: t.ovlSave, accion: "inv:guardar" }
        ]
      }
    ]
  };
}

export function panelArcanos(filas, t, guardados = 0, contexto = "ARCANE_DISSOLUTION") {
  if (!filas?.length) return null;
  const isRanked = isRankedArcanesContext(contexto);
  const title = contexto === "ARCANES_CONSOLE"
    ? (t.scannerHUD.statusArcanesConsole || t.scannerHUD.statusInventoryArcanes || t.scannerHUD.statusArcanes)
    : contexto === "INVENTORY_ARCANES"
      ? (t.scannerHUD.statusInventoryArcanes || t.scannerHUD.statusArcanes)
      : t.scannerHUD.statusArcanes;
  const { cols, celdas } = rejillaArcanos(filas);
  const aviso = !isRanked && guardados > 0
    ? [{ tipo: "estado", texto: (t.scannerHUD.arcanesSaved || "Auto-saving · {n}").replace("{n}", String(guardados)), tono: "verde" }]
    : [];
  return {
    x: 0.985, y: 0.085, anclaje: "derecha",
    bloques: [
      { tipo: "titulo", texto: title, tono: "ducado" },
      ...aviso,
      {
        tipo: "rejilla",
        cols,
        celdas: celdas.map((f) => f && (isRanked ? inventoryArcaneCell(f, t) : { lineas: lineasArcano(f, t), tono: veredictoArcano(f, t).tono })),
      },
    ],
  };
}

function nombreCortoCol(col, es) {
  return (es ? (col.es || col.en) : col.en)
    .replace(/\s+Arcane Collection$/i, "")
    .replace(/^Colección de Arcanos\s+/i, "");
}

function velocidadVentas(vol, packs, es) {
  if (vol >= 15) return { texto: packs.fast || (es ? "Rápido" : "Fast"), tono: "gris" };
  if (vol >= 5) return { texto: packs.med || (es ? "Medio" : "Med"), tono: "gris" };
  if (vol > 0) return { texto: packs.slow || (es ? "Lento" : "Slow"), tono: "naranja" };
  return { texto: "—", tono: "gris" };
}

export function panelColeccionesLoid(colecciones, t, lang = "en") {
  if (!colecciones?.length) return null;
  const es = lang === "es";
  const packs = t.inventory?.arcanePacks || {};
  const mejor = colecciones[0]?.evConInv > 0 ? colecciones[0] : null;
  const mejorBase = colecciones.reduce((acc, c) => ((c.evBase || 0) > (acc?.evBase || 0) ? c : acc), null);
  const mejorInv = mejor
    ? colecciones.reduce((acc, c) => (c.id !== mejor.id && (c.extra || 0) >= 0.3 && (c.extra || 0) > (acc?.extra || 0) ? c : acc), null)
    : null;
  const chips = [];
  if (mejor) {
    const evStr = String(Math.round(mejor.evConInv * 10) / 10);
    const extraStr = mejor.extra >= 0.1 ? ` (+${Math.round(mejor.extra * 10) / 10})` : "";
    chips.push({ tipo: "valor", texto: `★ ${nombreCortoCol(mejor, es)} · ${evStr} pl${extraStr}` });
    if (mejorInv) {
      const p = mejorInv.enProgreso?.[0];
      const prog = p ? ` (${(es ? (p.es || p.en) : p.en).replace(/^Arcane /, "")} ${p.rem}/${p.copiesMax})` : "";
      chips.push({ tipo: "duc", texto: `+Inv: ${nombreCortoCol(mejorInv, es)} +${Math.round(mejorInv.extra * 10) / 10} pl${prog}` });
    } else if (mejorBase && mejorBase.evBase > 0 && mejorBase.id !== mejor.id) {
      const baseTxt = (packs.bestBase || "base: {name} {ev}")
        .replace("{name}", nombreCortoCol(mejorBase, es))
        .replace("{ev}", `${Math.round(mejorBase.evBase * 10) / 10} pl`);
      chips.push({ tipo: "pl", texto: baseTxt });
    }
  }
  const corteDebil = mejor ? mejor.evConInv * 0.6 : 0;
  const cabecera = [
    { texto: "", tono: "gris" },
    { texto: packs.ev || "Total", tono: "gris" },
    { texto: packs.extra || "+Inv", tono: "gris" },
    { texto: packs.sales || (es ? "Ventas" : "Sales"), tono: "gris" },
    { texto: packs.vosfor || "Vosfor", tono: "gris" },
    { texto: packs.target || (es ? "Cerca / Top" : "Near / Top"), tono: "gris" },
  ];
  const filas = colecciones.map((col, i) => {
    const nombre = nombreCortoCol(col, es);
    const debil = mejor && i > 0 && col.evConInv < corteDebil;
    const col0 = i === 0 && mejor ? { texto: `★ ${nombre}`, tono: "verde" } : debil ? { texto: nombre, tono: "gris" } : { texto: nombre };
    if (col.ready === false && !(col.evConInv > 0)) {
      return [
        col0,
        { texto: "…", tono: "gris" },
        { texto: "—", tono: "gris" },
        { texto: "—", tono: "gris" },
        { texto: "—", tono: "gris" },
        { texto: "—", tono: "gris" },
      ];
    }
    const ev = `${Math.round(col.evConInv * 10) / 10}`;
    const extra = col.extra >= 0.1 ? { texto: `+${Math.round(col.extra * 10) / 10}`, tono: "verde" } : { texto: "—", tono: "gris" };
    const ventas = velocidadVentas(Math.round(col.avgVolume || 0), packs, es);
    const vosfor = col.evVosfor > 0 ? { texto: `${Math.round(col.evVosfor)}`, tono: "gris", icono: "vosfor" } : { texto: "—", tono: "gris" };
    let target = { texto: "—", tono: "gris" };
    if (col.enProgreso?.[0]) {
      const p = col.enProgreso[0];
      const nom = (es ? (p.es || p.en) : p.en).replace(/^Arcane /, "");
      target = { texto: `${nom} ${p.rem}/${p.copiesMax} · ${p.sellR5}`, tono: "cian", icono: "plat" };
    } else if (col.top) {
      const nom = (es ? (col.top.es || col.top.en) : col.top.en).replace(/^Arcane /, "");
      target = { texto: `${nom} · ${col.top.sellMax}`, tono: "gris", icono: "plat" };
    }
    return [
      col0,
      { texto: ev, tono: debil ? "gris" : "oro", icono: "plat" },
      extra,
      ventas,
      vosfor,
      target,
    ];
  });
  const leyenda = {
    tipo: "lista",
    partir: true,
    filas: [[{
      texto: packs.legend || (es
        ? "Total = Base + Inv (pl por 200 Vosfor) · Ventas: rapidez · Vosfor: retorno al disolver"
        : "Total = Base + Inv (pl per 200 Vosfor) · Sales: market speed · Vosfor: dissolve return"),
      tono: "gris",
    }]],
  };
  return {
    x: 0.985, y: 0.085, anclaje: "derecha", anchoMin: 0.24,
    bloques: [
      { tipo: "titulo", texto: t.scannerHUD.statusLoidCollections, tono: "ducado" },
      ...(chips.length ? [{ tipo: "chips", chips }] : []),
      { tipo: "separador" },
      { tipo: "lista", filas: [cabecera, ...filas] },
      leyenda,
    ],
  };
}
