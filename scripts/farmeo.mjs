import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NODOS_DE } from "../deploy/js/utils/preguntas/farmeo_datos.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const JSON_DIR = join(ROOT, "deploy", "assets", "json");
const OUT_PATH = join(JSON_DIR, "farmeo.json");
const PEP_BASE = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/";

const MODOS = new Set(["Survival", "Defense"]);
const FACCIONES = { FC_GRINEER: "Grineer", FC_CORPUS: "Corpus", FC_INFESTATION: "Infested", FC_OROKIN: "Orokin" };
const MINIMO_NODOS = 40;
const MINIMO_RECETAS = 500;

const leeJson = (ruta) => JSON.parse(readFileSync(ruta, "utf8"));
const limpiaTexto = (s) => String(s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const conMayusculas = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

async function pep(fichero) {
 const res = await fetch(PEP_BASE + fichero);
 if (!res.ok) throw new Error(`HTTP ${res.status} en ${fichero}`);
 return res.json();
}

function creaNodos(regiones, en) {
 const citados = new Set(Object.values(NODOS_DE).flat());
 const planetas = {};
 for (const r of Object.values(regiones)) {
  const nombre = limpiaTexto(en[r.name]);
  const planeta = limpiaTexto(en[r.systemName]);
  const modo = conMayusculas(limpiaTexto(en[r.missionName]));
  const faccion = FACCIONES[r.faction];
  if (r.hidden || !faccion || / Proxima$/.test(planeta) || !(MODOS.has(modo) || citados.has(nombre))) continue;
  const extra = Math.round((r.darkSectorData?.resourceBonus || 0) * 100);
  (planetas[planeta] ??= []).push([nombre, modo, faccion, r.minEnemyLevel, r.maxEnemyLevel, ...(extra ? [extra] : [])]);
 }
 const hay = new Set(Object.values(planetas).flat().map(([n]) => n));
 const faltan = [...citados].filter((n) => !hay.has(n));
 if (faltan.length) throw new Error(`nodos citados que ya no existen: ${faltan.join(", ")}`);
 return planetas;
}

function creaRecetas({ recetas, armas, warframes, companeros, recursos, en, conocidos }) {
 const nombreDe = {};
 for (const lista of [recursos, companeros, warframes, armas]) for (const [ruta, x] of Object.entries(lista)) nombreDe[ruta] = limpiaTexto(en[x.name]);
 const esPieza = (ruta) => /\/Recipes\/|\/Mechs\/(?!Damaged)/.test(ruta);
 const porResultado = {};
 for (const r of Object.values(recetas)) (porResultado[r.resultType] ??= []).push(r);
 const recetaDe = (ruta) => {
  const todas = porResultado[ruta] || [];
  return todas.find((r) => r.ingredients.some((i) => esPieza(i.ItemType))) || todas[0];
 };
 const suma = (grupo, nombre, n) => { grupo[nombre] = (grupo[nombre] || 0) + n; };

 function desglosa(receta, veces, total) {
  total.c += (receta.buildPrice || 0) * veces;
  for (const { ItemType: ruta, ItemCount } of receta.ingredients) {
   const nombre = nombreDe[ruta];
   const n = ItemCount * veces;
   if (!nombre) {
    total.falta = true;
    continue;
   }
   const esEquipo = armas[ruta] || warframes[ruta] || companeros[ruta];
   if (esEquipo) suma(total.a, nombre, n);
   else if (!esPieza(ruta)) {
    suma(total.r, nombre, n);
    continue;
   }
   const suya = esEquipo && !/ Prime$/.test(nombre) ? null : recetaDe(ruta);
   if (suya) desglosa(suya, n, total);
   else if (!esEquipo) suma(total.p, nombre, n);
  }
  return total;
 }

 const out = {};
 for (const [ruta, nombre] of Object.entries(nombreDe)) {
  const receta = conocidos.has(nombre) && !out[nombre] ? recetaDe(ruta) : null;
  if (!receta) continue;
  const { c, r, a, p, falta } = desglosa(receta, 1, { c: 0, r: {}, a: {}, p: {} });
  if (falta || !Object.keys({ ...r, ...a, ...p }).length) continue;
  out[nombre] = { c, r, ...(Object.keys(a).length && { a }), ...(Object.keys(p).length && { p }) };
 }
 return out;
}

const ultimoParrafo = (s) => limpiaTexto(String(s || "").trim().split(/[\r\n]+/).at(-1));

function creaOtros(recetas, recursos, { en, es, conocidos }) {
 const pedidos = new Set(Object.values(recetas).flatMap((x) => Object.keys(x.r)).filter((n) => !conocidos[n]));
 const out = {};
 for (const x of Object.values(recursos)) {
  const nombre = limpiaTexto(en[x.name]);
  if (!pedidos.has(nombre) || out[nombre]) continue;
  const sitio = /^(?:(?:Location|Source): |(?=Blueprint sold by ))(.+)/.exec(ultimoParrafo(en[x.description]))?.[1];
  const sitioEs = ultimoParrafo(es[x.description]).replace(/^(?:Ubicaci[oó]n(?:es)?|Fuente|Origen): */, "");
  out[nombre] = { s: limpiaTexto(es[x.name]) || nombre, ...(sitio && { en: sitio, es: sitioEs || sitio }) };
 }
 return out;
}

async function main() {
 const [en, es, regiones, recetas, armas, warframes, companeros, recursos] = await Promise.all(
  ["dict.en", "dict.es", "ExportRegions", "ExportRecipes", "ExportWeapons", "ExportWarframes", "ExportSentinels", "ExportResources"].map((f) => pep(`${f}.json`)),
 );
 const fuentes = leeJson(join(JSON_DIR, "fuentes_objetos.json"));
 const fabricables = Object.keys(fuentes.recursos).filter((n) => /^(Forma|Fieldron|Mutagen Mass|Detonite Injector|Orokin Catalyst|Orokin Reactor|Exilus \w+ Adapter)$/.test(n));
 const conocidos = new Set([...fuentes.primes, ...Object.keys(fuentes.normales), ...fabricables]);
 const deFundicion = creaRecetas({ recetas, armas, warframes, companeros, recursos, en, conocidos });
 const datos = {
  planetas: creaNodos(regiones, en),
  recetas: deFundicion,
  otros: creaOtros(deFundicion, recursos, { en, es, conocidos: fuentes.recursos }),
 };
 const nNodos = Object.values(datos.planetas).flat().length;
 const nRecetas = Object.keys(datos.recetas).length;
 if (nNodos < MINIMO_NODOS || nRecetas < MINIMO_RECETAS) throw new Error(`salen ${nNodos} nodos y ${nRecetas} recetas: faltan`);
 if (existsSync(OUT_PATH)) {
  const { version, generado, ...previos } = leeJson(OUT_PATH);
  if (JSON.stringify(previos) === JSON.stringify(datos)) {
   console.log("Farmeo sin cambios.");
   return;
  }
 }
 writeFileSync(OUT_PATH, `${JSON.stringify({ version: 1, generado: new Date().toISOString().slice(0, 10), ...datos })}\n`);
 console.log(`Farmeo: ${nNodos} nodos y ${nRecetas} recetas.`);
}

main().catch((e) => {
 console.log(`::warning::farmeo: ${e.message}`);
});
