import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SCRIPT_DIR, "..");
const EXTRA_PATH = join(SCRIPT_DIR, "vendedores_semanales_extra.json");
const OUT_PATH = join(ROOT, "deploy", "assets", "json", "vendedores_semanales.json");
const MODS_DIR = join(ROOT, "deploy", "assets", "mods");

const PEP_BASE = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai/";
const DE_INDEX_URL = "https://origin.warframe.com/PublicExport/index_en.txt.lzma";
const DE_MANIFEST_BASE = "https://content.warframe.com/PublicExport/Manifest/";
const DE_CONTENT_BASE = "https://content.warframe.com/PublicExport";

const MANIFIESTOS = {
 teshin: "/Lotus/Types/Game/VendorManifests/Hubs/TeshinHardModeVendorManifest",
 bird3: "/Lotus/Types/Game/VendorManifests/EntratiLabs/EntratiLabVendorManifest",
 yonta: "/Lotus/Types/Game/VendorManifests/Zariman/ArchimedeanVendorManifest",
 palladino: "/Lotus/Types/Game/VendorManifests/Hubs/IronwakeDondaVendorManifest",
 acrithis: "/Lotus/Types/Game/VendorManifests/Duviri/AcrithisVendorManifest"
};

const PEP_FILES = [
 "ExportVendors.json",
 "ExportUpgrades.json",
 "ExportResources.json",
 "ExportRecipes.json",
 "ExportBoosterPacks.json",
 "ExportBoosters.json",
 "ExportBundles.json",
 "ExportCreditBundles.json",
 "ExportFusionBundles.json",
 "ExportGear.json",
 "ExportRelics.json",
 "ExportSyndicates.json",
 "dict.en.json",
 "dict.es.json"
];

async function fetchJson(url) {
 const res = await fetch(url);
 if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
 return res.json();
}

async function fetchBytes(url) {
 const res = await fetch(url);
 if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
 return Buffer.from(await res.arrayBuffer());
}

function stripStore(u) {
 return typeof u === "string" ? u.replace(/^\/Lotus\/StoreItems\//, "/Lotus/") : "";
}

function tipoPublico(u, encontrado) {
 if (encontrado?.tipo === "boosters" && typeof encontrado.entry?.typeName === "string") {
  return stripStore(encontrado.entry.typeName);
 }
 return stripStore(u).replace(/^\/Lotus\/Types\/StoreItems\//, "/Lotus/Types/");
}

function limpiaTexto(s) {
 return typeof s === "string" ? s.replace(/<[^>]+>\s*/g, "").trim() : "";
}

function normalizaMayusculas(s) {
 if (!s || s !== s.toUpperCase() || s === s.toLowerCase()) return s;
 return s
  .toLowerCase()
  .split(/\s+/)
  .map(w => w.replace(/\p{L}/u, c => c.toUpperCase()))
  .join(" ");
}

const PROPIOS_ES = new Map([
 "Kuva", "Endo", "Forma", "Exilus", "Umbra", "Omni", "Réquiem",
 "Arconte", "Orokin", "Vacío", "Cavia", "Pathos", "Riven", "Tau", "Vósforo"
].map(w => [w.toLowerCase(), w]));
const ROMANOS = new Set(["i", "ii", "iii", "iv", "v"]);

function normalizaEs(s) {
 if (!s) return s;
 return s
  .trim()
  .split(/\s+/)
  .map((w, i) => {
   const low = w.toLowerCase();
   if (ROMANOS.has(low)) return low.toUpperCase();
   if (PROPIOS_ES.has(low)) return PROPIOS_ES.get(low);
   return i === 0 ? low.replace(/\p{L}/u, c => c.toUpperCase()) : low;
  })
  .join(" ");
}

function lunesActualUtc(ahora = new Date()) {
 const d = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()));
 d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
 return d.toISOString().slice(0, 10);
}

function normalizaWikiTexto(s) {
 return String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizaUnique(u) {
 return stripStore(u).replace(/^\/Lotus\/Types\/StoreItems\//, "/Lotus/Types/");
}

function escapeRegExp(s) {
 return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extraeLineasWiki(wikitext) {
 const out = [];
 for (const linea of wikitext.split(/\r?\n/)) {
  const trim = linea.trim();
  if (!trim || trim === "|-" || trim === "|}" || trim.startsWith("{|")) continue;
  if (trim.startsWith("|") || trim.startsWith("!")) {
   out.push(normalizaWikiTexto(trim));
   continue;
  }
  const tokens = trim.match(/\[\[[^\]]+\]\]|\{\{[^}]+\}\}/g);
  if (tokens) {
   for (const t of tokens) out.push(normalizaWikiTexto(t));
  }
 }
 return out;
}

function extraeSeccionesActuales(wikitext) {
 const headingRe = /^(=+)\s*(.+?)\s*\1\s*$/gm;
 const headings = [];
 let m;
 while ((m = headingRe.exec(wikitext)) !== null) {
  headings.push({
   level: m[1].length,
   title: m[2],
   end: m.index + m[0].length,
   start: m.index
  });
 }
 if (headings.length === 0) return [];
 const sections = [];
 for (let i = 0; i < headings.length; i++) {
  if (!/current|this week|active|weekly stock|rotation/i.test(headings[i].title)) continue;
  let endIdx = wikitext.length;
  for (let j = i + 1; j < headings.length; j++) {
   if (headings[j].level <= headings[i].level) {
    endIdx = headings[j].start;
    break;
   }
  }
  sections.push(wikitext.slice(headings[i].end, endIdx));
 }
 return sections;
}

function construyeCandidatosWiki(poolEntries) {
 const base = poolEntries
  .map(entry => ({
   uniqueName: normalizaUnique(entry?.uniqueName),
   name: normalizaWikiTexto(entry?.nombre?.en)
  }))
  .filter(c => c.uniqueName && c.name);
 const aliases = [];
 for (const cand of base) {
  const stripped = cand.name.replace(/^\d+\s+day\s+/i, "").trim();
  if (!stripped || stripped === cand.name) continue;
  const hasShorter = base.some(other => {
   if (other === cand) return false;
   if (other.name === stripped) return true;
   return other.name.replace(/^\d+\s+day\s+/i, "").trim() === stripped && other.name.length < cand.name.length;
  });
  if (!hasShorter) aliases.push({ uniqueName: cand.uniqueName, name: stripped });
 }
 return [...base, ...aliases].sort((a, b) => b.name.length - a.name.length);
}

function escaneaCandidatosWiki(wikitext, candidates, poolLength) {
 const lineas = extraeLineasWiki(wikitext);
 if (lineas.length === 0) return null;
 let scannable = lineas.join("\n");
 const matches = [];
 const seen = new Set();
 for (const cand of candidates) {
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(cand.name)}(?![a-z0-9])`, "gi");
  let firstIdx = -1;
  scannable = scannable.replace(re, (m, offset) => {
   if (firstIdx === -1) firstIdx = offset;
   return " ".repeat(m.length);
  });
  if (firstIdx !== -1 && !seen.has(cand.uniqueName)) {
   seen.add(cand.uniqueName);
   matches.push({ uniqueName: cand.uniqueName, idx: firstIdx });
  }
 }
 if (matches.length < 4) return null;
 if (poolLength >= 10 && matches.length >= poolLength) return null;
 return matches.sort((a, b) => a.idx - b.idx).map(m => m.uniqueName);
}

export function parseNatahgasaWiki(wikitext, poolEntries) {
 if (typeof wikitext !== "string" || !wikitext.trim() || !Array.isArray(poolEntries) || poolEntries.length === 0) {
  return null;
 }
 const candidates = construyeCandidatosWiki(poolEntries);
 if (candidates.length === 0) return null;
 for (const section of extraeSeccionesActuales(wikitext)) {
  const found = escaneaCandidatosWiki(section, candidates, poolEntries.length);
  if (found) return found;
 }
 return escaneaCandidatosWiki(wikitext, candidates, poolEntries.length);
}

function aSlug(s) {
 return limpiaTexto(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function convertirAWebp(buf, dstPath) {
 mkdirSync(MODS_DIR, { recursive: true });
 const tmpSrc = join(tmpdir(), `wf-mod-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
 writeFileSync(tmpSrc, buf);
 try {
  try {
   execFileSync("cwebp", ["-quiet", "-q", "85", tmpSrc, "-o", dstPath], { stdio: "ignore" });
  } catch {
   execFileSync(
    "python3",
    ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], 'WEBP', quality=85)", tmpSrc, dstPath],
    { stdio: "ignore" }
   );
  }
 } finally {
  rmSync(tmpSrc, { force: true });
 }
}

function asignaProbabilidad(items) {
 const ordenados = [...items].sort((a, b) => (b.peso ?? 0) - (a.peso ?? 0));
 const pesos = [...new Set(ordenados.map(i => i.peso ?? 0))].sort((a, b) => b - a);
 return ordenados.map(it => {
  const p = it.peso ?? 0;
  let prob = "posible";
  if (p === pesos[0]) prob = "muy_probable";
  else if (pesos.length > 1 && p === pesos[1]) prob = "probable";
  return { ...it, prob };
 });
}

async function main() {
 const extra = JSON.parse(readFileSync(EXTRA_PATH, "utf8"));
 const pepEntries = await Promise.all(PEP_FILES.map(async f => [f, await fetchJson(PEP_BASE + f)]));
 const pep = Object.fromEntries(pepEntries);

 const vendors = pep["ExportVendors.json"];
 const dictEn = pep["dict.en.json"];
 const dictEs = pep["dict.es.json"];
 const syndicates = pep["ExportSyndicates.json"];
 const catalogos = [
  ["upgrades", pep["ExportUpgrades.json"]],
  ["resources", pep["ExportResources.json"]],
  ["recipes", pep["ExportRecipes.json"]],
  ["boosterPacks", pep["ExportBoosterPacks.json"]],
  ["boosters", pep["ExportBoosters.json"]],
  ["bundles", pep["ExportBundles.json"]],
  ["creditBundles", pep["ExportCreditBundles.json"]],
  ["fusionBundles", pep["ExportFusionBundles.json"]],
  ["gear", pep["ExportGear.json"]],
  ["relics", pep["ExportRelics.json"]]
 ];

 let manifestMap = null;
 const webpNuevos = [];

 async function getManifestMap() {
  if (manifestMap) return manifestMap;
  const idxBuf = await fetchBytes(DE_INDEX_URL);
  const idxText = execFileSync("xz", ["--format=lzma", "-dc"], { input: idxBuf }).toString("utf8");
  const manifestFile = idxText.split(/\r?\n/).find(l => l.startsWith("ExportManifest.json"));
  if (!manifestFile) throw new Error("ExportManifest.json no encontrado en index_en.txt.lzma");
  const manifestJson = await fetchJson(DE_MANIFEST_BASE + manifestFile.trim());
  manifestMap = new Map((manifestJson.Manifest || []).map(e => [e.uniqueName, e.textureLocation]));
  return manifestMap;
 }

 async function aseguraArteMod(slug, textureUniqueName) {
  if (!slug) return null;
  const rel = `assets/mods/${slug}.webp`;
  const dst = join(MODS_DIR, `${slug}.webp`);
  if (existsSync(dst)) return rel;
  const mapa = await getManifestMap();
  const tex = mapa.get(stripStore(textureUniqueName));
  if (!tex) return null;
  const bytes = await fetchBytes(DE_CONTENT_BASE + tex);
  convertirAWebp(bytes, dst);
  webpNuevos.push(rel);
  return rel;
 }

 function buscaCatalogo(u) {
  const norm = stripStore(u);
  const candidatos = norm === u ? [u] : [norm, u];
  for (const [tipo, cat] of catalogos) {
   for (const k of candidatos) {
    if (cat && cat[k]) return { tipo, key: k, entry: cat[k] };
   }
  }
  return null;
 }

 function resuelveNombre(u, fallback = null) {
  const encontrado = u ? buscaCatalogo(u) : null;
  let en = "";
  let es = "";
  if (encontrado) {
   const { tipo, entry } = encontrado;
   if (tipo === "recipes" && entry.resultType) {
    const base = resuelveNombre(entry.resultType);
    const tplEn = dictEn["/Lotus/Language/Items/BlueprintAndItem"] || "|ITEM| Blueprint";
    const tplEs = dictEs["/Lotus/Language/Items/BlueprintAndItem"] || "Plano de |ITEM|";
    en = base.en ? tplEn.replace("|ITEM|", base.en) : "";
    es = base.es ? tplEs.replace("|ITEM|", base.es) : "";
   } else if (tipo === "relics" && entry.era && entry.category) {
    const eraKey = `/Lotus/Language/Relics/Era_${String(entry.era).toUpperCase()}`;
    const eraEn = limpiaTexto(dictEn[eraKey]) || entry.era;
    const eraEs = limpiaTexto(dictEs[eraKey]) || eraEn;
    const tplEn = dictEn["/Lotus/Language/Relics/VoidProjectionName"] || "|ERA| |CATEGORY| Relic";
    const tplEs = dictEs["/Lotus/Language/Relics/VoidProjectionName"] || "Reliquia |ERA| |CATEGORY|";
    en = tplEn.replace("|ERA|", eraEn).replace("|CATEGORY|", entry.category);
    es = tplEs.replace("|ERA|", eraEs).replace("|CATEGORY|", entry.category);
   } else if (entry.name) {
    en = limpiaTexto(dictEn[entry.name]);
    es = limpiaTexto(dictEs[entry.name]);
   }
  }
  if (!en && fallback?.en) en = limpiaTexto(fallback.en);
  if (!es && fallback?.es) es = limpiaTexto(fallback.es);
  if (!en && u) en = u.split("/").pop();
  const pub = u ? tipoPublico(u, encontrado) : "";
  const norm = stripStore(u);
  const ov = (pub && extra.nombres?.[pub]) || (norm && extra.nombres?.[norm]) || (u && extra.nombres?.[u]);
  const out = {};
  if (ov?.en || en) out.en = ov?.en || normalizaMayusculas(en);
  if (ov?.es || es) out.es = normalizaEs(ov?.es || es);
  return out;
 }

 function resuelveItem(rawUnique, { cantidad = 1, lotes = null, duracionDias = null, fallback = null } = {}) {
  const baseQty = cantidad ?? 1;
  const origNorm = stripStore(rawUnique);
  let lookupName = rawUnique || "";
  let encontrado = lookupName ? buscaCatalogo(lookupName) : null;
  let outCantidad = baseQty;
  let outLotes = lotes > 1 ? lotes : null;
  let outDuracion = typeof duracionDias === "number" ? duracionDias : null;
  let nombreFallback = fallback;

  if (encontrado?.tipo === "bundles" && Array.isArray(encontrado.entry.components) && encontrado.entry.components.length === 1) {
   const comp = encontrado.entry.components[0];
   if (typeof comp.durabilityDays === "number") {
    if (outDuracion == null) outDuracion = comp.durabilityDays;
   } else {
    lookupName = stripStore(comp.typeName);
    encontrado = buscaCatalogo(lookupName);
    outCantidad = baseQty * (comp.purchaseQuantity || 1);
    if (baseQty > 1) outLotes = baseQty;
    nombreFallback = null;
   }
  } else if (encontrado?.tipo === "creditBundles" && typeof encontrado.entry.credits === "number") {
   outCantidad = baseQty * encontrado.entry.credits;
  } else if (encontrado?.tipo === "fusionBundles" && encontrado.entry.fusionPoints) {
   outCantidad = baseQty * encontrado.entry.fusionPoints;
  }

  const uniqueName = lookupName ? tipoPublico(lookupName, encontrado) : "";
  const nombre = resuelveNombre(lookupName, nombreFallback);
  const esBooster = encontrado?.tipo === "boosters" || /\/Boosters\//.test(uniqueName);
  if (outDuracion == null && esBooster) {
   const m = `${origNorm} ${uniqueName}`.match(/(\d+)Day/);
   if (m) outDuracion = Number(m[1]);
  }

  const obj = {};
  if (uniqueName) obj.uniqueName = uniqueName;
  obj.nombre = nombre;
  if (outCantidad > 1) obj.cantidad = outCantidad;
  if (outLotes > 1) obj.lotes = outLotes;
  if (outDuracion > 0) obj.duracionDias = outDuracion;
  return { obj, lookupName, encontrado };
 }

 function esRiven(u, encontrado) {
  const norm = stripStore(u);
  if (norm.startsWith("/Lotus/Upgrades/Mods/Randomized/") || /RandomMod$/.test(norm)) return true;
  if (encontrado?.tipo === "boosterPacks" && Array.isArray(encontrado.entry.components) && encontrado.entry.components.length > 0) {
   return encontrado.entry.components.every(c => /RandomMod$/.test(c.Item || ""));
  }
  return false;
 }

 function resuelveCoste(it, manifest) {
  if (Array.isArray(it.itemPrices) && it.itemPrices.length > 0) {
   const p = it.itemPrices[0];
   const monedaId = stripStore(p.ItemType);
   const monedaPub = tipoPublico(monedaId, buscaCatalogo(monedaId));
   return {
    cantidad: p.ItemCount,
    moneda: { uniqueName: monedaPub, ...resuelveNombre(monedaId) }
   };
  }
  if (it.syndicate) {
   const tag = it.syndicate.tag;
   const synNameKey = syndicates[tag]?.name;
   const synEn = limpiaTexto(dictEn[synNameKey]) || tag;
   const synEs = limpiaTexto(dictEs[synNameKey]) || synEn;
   const coste = {
    cantidad: it.syndicate.standingCost,
    moneda: { uniqueName: tag, en: `${synEn} Standing`, es: normalizaEs(`Reputación de ${synEs}`) }
   };
   if (it.syndicate.minRank) coste.rangoMinimo = it.syndicate.minRank;
   return coste;
  }
  if (it.numRandomItemPrices && typeof it.bin === "number") {
   const lista = manifest?.randomItemPricesPerBin?.[it.bin];
   if (Array.isArray(lista) && lista.length === 1) {
    const rp = lista[0];
    const monedaId = stripStore(rp.type);
    const monedaPub = tipoPublico(monedaId, buscaCatalogo(monedaId));
    const cantidad = typeof rp.count === "object" ? rp.count.minValue : rp.count;
    return {
     cantidad,
     moneda: { uniqueName: monedaPub, ...resuelveNombre(monedaId) }
    };
   }
  }
  return null;
 }

 async function armaObjeto(it, manifest, opciones = {}) {
  const { obj, lookupName, encontrado } = resuelveItem(it.storeItem, { cantidad: it.quantity });
  const coste = resuelveCoste(it, manifest);
  if (coste) obj.coste = coste;
  if (it.purchaseLimit > 0) obj.limiteSemanal = it.purchaseLimit * ((it.duplicates || 0) + 1);
  if (it.rotatedWeekly) obj.rotatedWeekly = true;
  if (typeof it.bin === "number") obj.bin = it.bin;
  if (opciones.incluirPeso && typeof it.probability === "number") obj.peso = it.probability;
  if (esRiven(lookupName, encontrado)) {
   obj.riven = true;
   const texKey = encontrado?.tipo === "boosterPacks" && encontrado.entry.components?.[0]?.Item
    ? encontrado.entry.components[0].Item
    : lookupName;
   const img = await aseguraArteMod("veiled_riven", texKey);
   if (img) obj.img = img;
  } else if (encontrado?.tipo === "upgrades") {
   const u = encontrado.entry;
   obj.mod = {
    rareza: u.rarity || "COMMON",
    polaridad: u.polarity || "AP_ANY",
    drenajeBase: u.baseDrain ?? 0,
    rangoMax: u.fusionLimit ?? 0,
    rango: 0
   };
   const img = await aseguraArteMod(aSlug(obj.nombre.en || lookupName.split("/").pop()), lookupName);
   if (img) obj.img = img;
  }
  return obj;
 }

 const avisos = [];
 const vendedores = [];

 const metaDe = id => ({
  id,
  nombre: extra.vendedores[id].nombre,
  lugar: extra.vendedores[id].lugar
 });

 {
  const mKey = MANIFIESTOS.teshin;
  const manifest = vendors[mKey];
  if (!manifest) throw new Error(`Manifiesto ausente: ${mKey}`);
  const cicloRaw = (manifest.items || []).filter(it => it.rotatedWeekly && (it.probability ?? 0) < 1);
  const cicloSet = new Set(cicloRaw);
  const fijosRaw = (manifest.items || []).filter(it => !cicloSet.has(it) && (it.durationHours === 168 || it.rotatedWeekly));
  const ciclo = [];
  for (const it of cicloRaw) ciclo.push(await armaObjeto(it, manifest));
  const fijos = [];
  for (const it of fijosRaw) fijos.push(await armaObjeto(it, manifest));
  const anclaExtra = extra.teshin;
  const coincide = ciclo.length === anclaExtra.longitud
   && ciclo.length === anclaExtra.orden.length
   && ciclo.every((it, i) => it.uniqueName === anclaExtra.orden[i]);
  const v = {
   ...metaDe("teshin"),
   manifiesto: mKey,
   ancla: { lunes: anclaExtra.lunes, indice: anclaExtra.indice, longitud: anclaExtra.longitud },
   ciclo,
   fijos
  };
  if (!coincide) {
   v.sinConfirmar = true;
   avisos.push("teshin: ciclo rotatorio cambiado en el export respecto al ancla guardada");
  }
  vendedores.push(v);
 }

 {
  const mKey = MANIFIESTOS.bird3;
  const manifest = vendors[mKey];
  if (!manifest) throw new Error(`Manifiesto ausente: ${mKey}`);
  const rotRaw = (manifest.items || []).filter(it => it.rotatedWeekly);
  const porUnique = new Map(rotRaw.map(it => [stripStore(it.storeItem), it]));
  const ciclo = [];
  for (const clave of extra.bird3.orden) {
   const u = extra.bird3.fragmentos[clave];
   const raw = porUnique.get(u);
   if (raw) {
    ciclo.push({ clave, ...(await armaObjeto(raw, manifest)) });
   } else {
    avisos.push(`bird3: fragmento ausente en el export (${clave})`);
   }
  }
  vendedores.push({
   ...metaDe("bird3"),
   manifiesto: mKey,
   ancla: {
    lunes: extra.bird3.lunes,
    indice: extra.bird3.indice,
    longitud: extra.bird3.longitud ?? extra.bird3.orden.length,
    orden: extra.bird3.orden
   },
   ciclo
  });
 }

 {
  const mKey = MANIFIESTOS.yonta;
  const manifest = vendors[mKey];
  if (!manifest) throw new Error(`Manifiesto ausente: ${mKey}`);
  const fijosRaw = (manifest.items || []).filter(it => it.durationHours === 168 || it.rotatedWeekly);
  const fijos = [];
  for (const it of fijosRaw) fijos.push(await armaObjeto(it, manifest));
  vendedores.push({
   ...metaDe("yonta"),
   manifiesto: mKey,
   fijos
  });
 }

 {
  const mKey = MANIFIESTOS.palladino;
  const manifest = vendors[mKey];
  if (!manifest) throw new Error(`Manifiesto ausente: ${mKey}`);
  const fijosRaw = (manifest.items || []).filter(it => it.durationHours === 168 || it.rotatedWeekly);
  const fijos = [];
  for (const it of fijosRaw) fijos.push(await armaObjeto(it, manifest));
  vendedores.push({
   ...metaDe("palladino"),
   manifiesto: mKey,
   fijos
  });
 }

 {
  const mKey = MANIFIESTOS.acrithis;
  const manifest = vendors[mKey];
  if (!manifest) throw new Error(`Manifiesto ausente: ${mKey}`);
  const semanales = (manifest.items || []).filter(it => it.durationHours === 168);
  const bin = semanales[0]?.bin ?? 2;
  const elige = manifest.numItemsPerBin?.[bin] ?? 5;
  const bruto = [];
  for (const it of semanales) bruto.push(await armaObjeto(it, manifest, { incluirPeso: true }));
  const posible = asignaProbabilidad(bruto);
  vendedores.push({
   ...metaDe("acrithis"),
   manifiesto: mKey,
   sorteo: { elige, bin },
   posible
  });
 }

 {
  const nataKey = Object.keys(vendors).find(k => /Natah|Sungazer|Fornax|TauFornax/i.test(k));
  if (nataKey) {
   const manifest = vendors[nataKey];
   const items = manifest.items || [];
   const semanales = items.filter(it => it.rotatedWeekly || it.durationHours === 168);
   const cicloRaw = semanales.filter(it => it.rotatedWeekly && (it.probability ?? 0) < 1);
   const cicloSet = new Set(cicloRaw);
   const resto = semanales.filter(it => !cicloSet.has(it));
   const binsCount = new Map();
   for (const it of resto) {
    if (typeof it.bin === "number") binsCount.set(it.bin, (binsCount.get(it.bin) || 0) + 1);
   }
   const binSorteo = [...binsCount.entries()].find(([b, cnt]) => {
    const cap = manifest.numItemsPerBin?.[b];
    return typeof cap === "number" && cap > 0 && cap < cnt;
   })?.[0];
   const posibleRaw = typeof binSorteo === "number" ? resto.filter(it => it.bin === binSorteo) : [];
   const posibleSet = new Set(posibleRaw);
   const fijosRaw = resto.filter(it => !posibleSet.has(it));
   const v = { ...metaDe("natahgasa"), manifiesto: nataKey };
   if (cicloRaw.length > 0) {
    v.ciclo = [];
    for (const it of cicloRaw) v.ciclo.push(await armaObjeto(it, manifest));
    v.sinConfirmar = true;
    avisos.push("natahgasa: manifiesto encontrado con ciclo semanal sin ancla confirmada");
   }
   if (fijosRaw.length > 0) {
    v.fijos = [];
    for (const it of fijosRaw) v.fijos.push(await armaObjeto(it, manifest));
   }
   if (posibleRaw.length > 0) {
    const bruto = [];
    for (const it of posibleRaw) bruto.push(await armaObjeto(it, manifest, { incluirPeso: true }));
    v.sorteo = { elige: manifest.numItemsPerBin[binSorteo], bin: binSorteo };
    v.posible = asignaProbabilidad(bruto);
   }
   vendedores.push(v);
  } else {
   const armaProvisional = entrada => resuelveItem(entrada.uniqueName, {
    cantidad: entrada.cantidad,
    lotes: entrada.lotes,
    duracionDias: entrada.duracionDias,
    fallback: entrada.nombre
   }).obj;
   const pool = extra.natahgasa.posible.map(armaProvisional);
   const semana = extra.natahgasa.semana;
   const v = {
    ...metaDe("natahgasa"),
    manifiesto: null,
    provisional: true,
    fijos: extra.natahgasa.fijos.map(armaProvisional)
   };
   const porId = new Map();
   extra.natahgasa.posible.forEach((entrada, i) => {
    if (entrada.uniqueName) {
     porId.set(entrada.uniqueName, pool[i]);
     porId.set(normalizaUnique(entrada.uniqueName), pool[i]);
    }
    if (pool[i].uniqueName) porId.set(pool[i].uniqueName, pool[i]);
   });
   const lunesHoy = lunesActualUtc();
   if (semana && semana.lunes === lunesHoy && Array.isArray(semana.objetos)) {
    v.semanaVista = semana.lunes;
    v.posible = semana.objetos.map(u => porId.get(u)).filter(Boolean);
   } else {
    let matchedIds = null;
    try {
     const res = await fetch("https://wiki.warframe.com/api.php?action=parse&prop=wikitext&format=json&formatversion=2&page=Natahgasa", {
      signal: AbortSignal.timeout(8000)
     });
     if (!res.ok) throw new Error(`HTTP ${res.status}`);
     const data = await res.json();
     matchedIds = parseNatahgasaWiki(data?.parse?.wikitext, extra.natahgasa.posible);
    } catch (err) {
     console.warn("[vendedores] natahgasa wiki fallback failed:", err?.message || err);
    }
    const matched = matchedIds ? matchedIds.map(u => porId.get(u)).filter(Boolean) : [];
    if (matched.length >= 4) {
     v.semanaVista = lunesHoy;
     v.fuente = "wiki";
     v.posible = matched;
    } else {
     v.posible = pool;
    }
   }
   vendedores.push(v);
  }
 }

 {
  const { uniqueName, moneda, paquetes } = extra.catulast;
  vendedores.push({
   ...metaDe("catulast"),
   manifiesto: null,
   fijos: paquetes.map(({ cantidad, coste }) => ({
    ...resuelveItem(uniqueName, { cantidad }).obj,
    coste: { cantidad: coste, moneda },
    limiteSemanal: 1
   }))
  });
 }

 const out = {
  version: 1,
  generado: new Date().toISOString(),
  avisos,
  vendedores
 };

 const sinFecha = obj => JSON.stringify({ ...obj, generado: "" });
 if (existsSync(OUT_PATH)) {
  try {
   const prev = JSON.parse(readFileSync(OUT_PATH, "utf8"));
   if (sinFecha(prev) === sinFecha(out)) {
    console.log(`Sin cambios en vendedores_semanales.json (webp nuevos: ${webpNuevos.length}).`);
    return;
   }
  } catch {}
 }

 mkdirSync(dirname(OUT_PATH), { recursive: true });
 writeFileSync(OUT_PATH, JSON.stringify(out, null, 1) + "\n", "utf8");
 console.log(`Escrito ${OUT_PATH} (${vendedores.length} vendedores, ${avisos.length} avisos, ${webpNuevos.length} webp nuevos).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 main().catch(err => {
  console.warn(`::warning::Aviso: fallo al actualizar vendedores semanales (${err?.message || err}); se mantiene el JSON anterior.`);
  process.exitCode = 0;
 });
}
