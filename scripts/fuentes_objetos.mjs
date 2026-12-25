import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ICONOS_ITEMS, rutaIconoContenido } from "../deploy/js/utils/iconos_items.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const JSON_DIR = join(ROOT, "deploy", "assets", "json");
const OUT_PATH = join(JSON_DIR, "fuentes_objetos.json");

const PEP_BASE = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/";
const DROPS_URL = "https://raw.githubusercontent.com/WFCD/warframe-drop-data/gh-pages/data/all.slim.json";

const MAX_SITIOS_PIEZA = 3;
const MAX_SITIOS_RECURSO = 4;
const MINIMO_NORMALES = 300;
const MINIMO_RECURSOS = 150;

const PIEZAS_WARFRAME = { Neuroptics: /Helmet/, Chassis: /Chassis/, Systems: /Systems/ };
const PIEZA_DE_ARMA = /(blueprint|barrel|receiver|stock|blade|blades|handle|hilt|grip|link|string|limb|head|gauntlet|motor|engine|subcortex|cerebrum|casing|disc|pod)$/;
const NOMBRE_DE_PIEZA = new RegExp(`^${PIEZA_DE_ARMA.source}`, "i");

const leeJson = (ruta) => JSON.parse(readFileSync(ruta, "utf8"));

async function bajaJson(url) {
 const res = await fetch(url);
 if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
 return res.json();
}

function limpiaTexto(s) {
 return String(s || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function creaSitios(drops) {
 const porObjeto = {};
 for (const d of drops) {
  if (/ Relic(?: \(\w+\))?$/.test(d.place)) continue;
  (porObjeto[d.item.toLowerCase()] ??= []).push([limpiaTexto(d.place), d.chance]);
 }
 const grupos = (clave) => {
  const juntos = {};
  for (const [sitio, prob] of porObjeto[clave] || []) {
   const m = /^(.*), Rotation ([ABC])$/.exec(sitio);
   const nombre = m ? m[1] : sitio;
   const g = (juntos[`${nombre}|${prob}`] ??= { nombre, prob, rot: new Set() });
   if (m) g.rot.add(m[2]);
  }
  return Object.values(juntos).sort((a, b) => b.prob - a.prob || a.nombre.localeCompare(b.nombre));
 };
 return {
  claves: Object.keys(porObjeto),
  de(clave, max) {
   const todos = grupos(clave);
   if (!todos.length) return null;
   const l = todos.slice(0, max).map((g) => [g.nombre + (g.rot.size ? `, Rotation ${[...g.rot].sort().join(", ")}` : ""), g.prob]);
   return todos.length > l.length ? { l, n: todos.length } : { l };
  },
 };
}

function creaOrigenes(recetas, dojo, vendedores, misiones) {
 const enVendedores = JSON.stringify(vendedores);
 const enMisiones = JSON.stringify(misiones);
 const origenes = {};
 for (const [ruta, r] of Object.entries(recetas)) {
  const tienda = ruta.replace("/Lotus/", "/Lotus/StoreItems/");
  const esta = (texto) => texto.includes(`"${ruta}"`) || texto.includes(`"${tienda}"`);
  const o = (origenes[r.resultType] ??= new Set());
  if (r.creditsCost && !r.excludeFromMarket) o.add("mercado");
  if (dojo[ruta]) o.add("dojo");
  if (esta(enVendedores)) o.add("vendedor");
  if (esta(enMisiones)) o.add("historia");
 }
 return (ruta) => [...(origenes[ruta] || [])];
}

function rutasPorNombre(exportado, en) {
 const rutas = {};
 for (const [ruta, x] of Object.entries(exportado)) rutas[limpiaTexto(en[x.name]).toLowerCase()] = ruta;
 return rutas;
}

function fuentesDeWarframes(lista, { rutas, recetas, sitios, origenes }) {
 const out = {};
 const recetaDe = {};
 for (const r of Object.values(recetas)) recetaDe[r.resultType] ??= r;
 for (const { name } of lista) {
  const ruta = rutas[name.toLowerCase()];
  const piezas = (recetaDe[ruta]?.ingredients || []).map((i) => i.ItemType).filter((t) => /Component|Part[A-Z]/.test(t));
  const p = {};
  for (const [pieza, patron] of Object.entries(PIEZAS_WARFRAME)) {
   const clave = `${name} ${pieza}`.toLowerCase();
   const cae = sitios.de(`${clave} blueprint`, MAX_SITIOS_PIEZA) || sitios.de(clave, MAX_SITIOS_PIEZA);
   const f = origenes(piezas.find((t) => patron.test(t)));
   if (cae) p[pieza] = cae;
   else if (f.length) p[pieza] = { f };
  }
  const f = origenes(ruta);
  out[name] = { k: "warframe", ...(f.length && { f }), ...(Object.keys(p).length && { p }) };
 }
 return out;
}

function fuentesDeArmas(catalogo, { rutas, sitios, origenes }) {
 const out = {};
 const nombres = catalogo.map((w) => w.name.toLowerCase());
 for (const { name } of catalogo.filter((w) => !w.isPrime)) {
  const n = name.toLowerCase();
  const masLargos = nombres.filter((x) => x.startsWith(`${n} `));
  const p = {};
  for (const clave of sitios.claves) {
   const esPieza = clave.startsWith(`${n} `) && PIEZA_DE_ARMA.test(clave) && !masLargos.some((x) => clave.startsWith(x));
   if (clave === n || esPieza) p[clave.slice(n.length + 1)] = sitios.de(clave, MAX_SITIOS_PIEZA);
  }
  const f = origenes(rutas[n]);
  out[name] = { k: "arma", ...(f.length && { f }), ...(Object.keys(p).length && { p }) };
 }
 return out;
}

function iconoDeRecurso(ruta, nombre) {
 const icono = ICONOS_ITEMS[ruta] || (NOMBRE_DE_PIEZA.test(nombre) ? "" : rutaIconoContenido(nombre));
 return icono && existsSync(join(ROOT, "deploy", icono)) ? icono : "";
}

function fuentesDeRecursos(exportado, { en, es, sitios }) {
 const out = {};
 for (const [ruta, x] of Object.entries(exportado)) {
  const nombre = limpiaTexto(en[x.name]);
  if (!nombre || out[nombre]?.en || !/\/(MiscItems|Gameplay|Research|Resources)\b/.test(ruta)) continue;
  const lugarEn = limpiaTexto(/Location:\s*([^\n]+)/.exec(en[x.description] || "")?.[1]);
  const lugarEs = limpiaTexto(/Ubicaci[oó]n(?:es)?:\s*([^\n]+)/.exec(es[x.description] || "")?.[1]);
  const cae = sitios.de(nombre.toLowerCase(), MAX_SITIOS_RECURSO);
  if (!lugarEn && !cae && !ruta.includes("MiscItems")) continue;
  const i = iconoDeRecurso(ruta, nombre) || out[nombre]?.i;
  out[nombre] = { s: limpiaTexto(es[x.name]) || nombre, ...(i && { i }), ...(lugarEn ? { en: lugarEn, es: lugarEs || lugarEn } : cae) };
 }
 return out;
}

function fuentesDeRequiem(sitios) {
 const out = {};
 for (const clave of sitios.claves) {
  const m = /^(requiem .+) relic$/.exec(clave);
  if (m) out[m[1].toUpperCase()] = sitios.de(clave, MAX_SITIOS_RECURSO);
 }
 return out;
}

async function main() {
 const pep = (fichero) => bajaJson(PEP_BASE + fichero);
 const [drops, en, es, recetas, dojo, vendedores, misiones, warframes, armas, recursosPep] = await Promise.all([
  bajaJson(DROPS_URL),
  pep("dict.en.json"),
  pep("dict.es.json"),
  pep("ExportRecipes.json"),
  pep("ExportDojoRecipes.json"),
  pep("ExportVendors.json"),
  pep("ExportKeys.json"),
  pep("ExportWarframes.json"),
  pep("ExportWeapons.json"),
  pep("ExportResources.json"),
 ]);
 const entidades = leeJson(join(JSON_DIR, "cleaned_entities.json"));
 const catalogoArmas = leeJson(join(JSON_DIR, "cleaned_weapons.json"));
 const sitios = creaSitios(drops);
 const origenes = creaOrigenes(recetas, dojo.research, vendedores, misiones);
 const datos = {
  normales: {
   ...fuentesDeArmas(catalogoArmas, { rutas: rutasPorNombre(armas, en), sitios, origenes }),
   ...fuentesDeWarframes(entidades.filter((x) => x.category === "Warframes" && !x.isPrime), { rutas: rutasPorNombre(warframes, en), recetas, sitios, origenes }),
  },
  recursos: fuentesDeRecursos(recursosPep, { en, es, sitios }),
  requiem: fuentesDeRequiem(sitios),
  primes: [...new Set([...entidades, ...catalogoArmas].filter((x) => x.isPrime).map((x) => x.name))].sort(),
 };
 const nNormales = Object.values(datos.normales).filter((x) => x.f || x.p).length;
 const nRecursos = Object.values(datos.recursos).filter((x) => x.en || x.l).length;
 if (nNormales < MINIMO_NORMALES || nRecursos < MINIMO_RECURSOS) {
  throw new Error(`salen ${nNormales} armas y warframes y ${nRecursos} recursos con datos: faltan`);
 }
 if (existsSync(OUT_PATH)) {
  const { version, generado, ...previos } = leeJson(OUT_PATH);
  if (JSON.stringify(previos) === JSON.stringify(datos)) {
   console.log("Fuentes de objetos sin cambios.");
   return;
  }
 }
 writeFileSync(OUT_PATH, `${JSON.stringify({ version: 1, generado: new Date().toISOString().slice(0, 10), ...datos })}\n`);
 console.log(`Fuentes de objetos: ${nNormales} armas y warframes, ${nRecursos} recursos.`);
}

main().catch((e) => {
 console.log(`::warning::fuentes_objetos: ${e.message}`);
});
