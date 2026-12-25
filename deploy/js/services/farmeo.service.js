import { FARMEO_TEXTS } from "../assets/farmeo_texts.js";
import { PREGUNTAS_TEXTS } from "../assets/preguntas_texts.js";
import { cargaJson } from "../repositories/json.repository.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { AYUDAS, AYUDA_AL_RECOGER, FACCION_DE, MODO_DE, NODOS_DE } from "../utils/preguntas/farmeo_datos.js";
import { lugarDeTexto } from "../utils/preguntas/lugares.js";

const RUTA_FARMEO = "assets/json/farmeo.json";
const MAX_NODOS = 6;
const NODOS_POR_RECURSO = 2;
const CON_AYUDA_AL_RECOGER = new Set(["contenedores", "excavacion", "reactivo"]);
const MAX_TEXTO = 90;
const INFINITOS = ["Survival", "Defense"];

export const cargaFarmeo = () => cargaJson(RUTA_FARMEO).catch(() => null);

const mayuscula =(s) => s.charAt(0).toUpperCase() + s.slice(1);

function nodosDe(nombre, sitio, planetas) {
  const citados = NODOS_DE[nombre];
  if (!citados) return [];
  const todos = Object.entries(planetas).flatMap(([planeta, lista]) => lista.map(([n, modo, faccion, min, max, extra = 0]) => ({ n, planeta, modo, faccion, nivel: `${min}-${max}`, extra })));
  const primeros = citados.map((n) => todos.find((x) => x.n === n)).filter(Boolean);
  if (MODO_DE[nombre]) return primeros;
  const resto = Object.keys(planetas)
    .filter((p) => sitio.includes(p) && !primeros.some((x) => x.planeta === p))
    .map((p) => todos
      .filter((x) => x.planeta === p && INFINITOS.includes(x.modo) && (!FACCION_DE[nombre] || x.faccion === FACCION_DE[nombre]))
      .sort((a, b) => b.extra - a.extra || INFINITOS.indexOf(a.modo) - INFINITOS.indexOf(b.modo))[0])
    .filter(Boolean);
  return [...primeros, ...resto].slice(0, MAX_NODOS);
}

function filaNodo(x, t, idioma) {
  const sitio = lugarDeTexto(`${x.planeta}/${x.n} (${x.modo})`, PREGUNTAS_TEXTS[idioma], idioma);
  return { n: `${sitio}, ${t.faccion[x.faccion]}, ${plantilla(t.nivel, { n: x.nivel })}`, ...(x.extra && { v: plantilla(t.extra, { n: x.extra }) }) };
}

function bloqueAyudas({ grupo, filas }, t, imagen) {
  return {
    titulo: t.grupos[grupo],
    filas: filas.map(([clave, prob, frame]) => ({ n: t.ayudas[clave], ...(prob && { v: `${fmtNumero(prob)} %` }), ...(frame && { img: imagen(frame) }) })),
  };
}

export async function farmeoDeRecurso(nombre, recursos, idioma, imagen) {
  const t = FARMEO_TEXTS[idioma];
  const datos = await cargaFarmeo();
  if (!datos) return { lineas: NODOS_DE[nombre] ? [t.sinNodos] : [], bloques: [] };
  const modo = MODO_DE[nombre] || (NODOS_DE[nombre] ? "matar" : "");
  const nodos = nodosDe(nombre, recursos[nombre].en || "", datos.planetas);
  const ayudas = modo === "matar" ? AYUDAS : CON_AYUDA_AL_RECOGER.has(modo) ? [AYUDA_AL_RECOGER] : [];
  const bloques = [];
  if (nodos.length) bloques.push({ titulo: t.nodos, filas: nodos.map((x) => filaNodo(x, t, idioma)) });
  bloques.push(...ayudas.map((a) => bloqueAyudas(a, t, imagen)));
  const receta = datos.recetas[nombre];
  if (receta) bloques.push({ titulo: t.fabricarlo, filas: filasRecursos(receta, datos, recursos, idioma, imagen) });
  return {
    lineas: [t.porque[nombre], modo !== "matar" && t.porque[modo]].filter(Boolean),
    bloques,
    nota: [modo === "matar" && t.porque.matar, ayudas.length && t.notaAyudas, nodos.some((x) => x.extra) && t.notaExtra].filter(Boolean).join(" "),
  };
}

function sitioDe(nombre, recurso, planetas, idioma) {
  const nodos = nodosDe(nombre, recurso?.en || "", planetas).slice(0, NODOS_POR_RECURSO);
  if (nodos.length) {
    const lista = nodos.map((x) => lugarDeTexto(`${x.planeta}/${x.n}`, PREGUNTAS_TEXTS[idioma], idioma));
    return new Intl.ListFormat(idioma, { type: "disjunction" }).format(lista);
  }
  const texto = (recurso?.[idioma] || "").split(". ")[0].replace(/\.$/, "");
  return texto.length <= MAX_TEXTO ? mayuscula(texto) : "";
}

function filasRecursos(receta, { planetas, otros }, recursos, idioma, imagen) {
  const filas = Object.entries(receta.r).sort((a, b) => a[1] - b[1]).map(([nombre, n]) => {
    const recurso = recursos[nombre] || otros[nombre];
    const visible = idioma === "es" ? recurso?.s || nombre : nombre;
    const sitio = sitioDe(nombre, recurso, planetas, idioma);
    return { n: sitio ? `${visible}: ${sitio}` : visible, v: fmtNumero(n), img: imagen(nombre) };
  });
  return receta.c ? [...filas, { n: FARMEO_TEXTS[idioma].creditos, v: fmtNumero(receta.c) }] : filas;
}

export async function recursosPara(nombre, recursos, idioma, imagen, piezasDeReliquia) {
  const t = FARMEO_TEXTS[idioma];
  const datos = await cargaFarmeo();
  if (!datos) return { lineas: [PREGUNTAS_TEXTS[idioma].sinDatos], sinDato: true };
  const receta = datos.recetas[nombre];
  if (!receta) return { lineas: [t.sinReceta], sinDato: true };
  const cuenta = (grupo) => Object.entries(grupo).map(([n, veces]) => ({ n, v: `x${fmtNumero(veces)}`, img: imagen(n) }));
  const bloques = [{ titulo: t.recursos, filas: filasRecursos(receta, datos, recursos, idioma, imagen) }];
  if (receta.a) bloques.push({ titulo: t.armas, filas: cuenta(receta.a) });
  if (piezasDeReliquia?.length) bloques.push({ titulo: t.piezas, filas: piezasDeReliquia });
  else if (receta.p) bloques.push({ titulo: t.piezas, filas: cuenta(receta.p) });
  const incluidas = Object.keys(receta.a || {}).every((n) => / Prime$/.test(n));
  return { bloques, nota: receta.a ? (incluidas ? t.armasDentro : t.armasAparte) : "" };
}
