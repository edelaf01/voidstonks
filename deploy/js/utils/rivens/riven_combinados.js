import { state } from "../../state.js";
import { RIVEN_SPLICED_BASE_STATS } from "../../config.js";
import { extractFamilyName } from "./riven_family.js";
import { claveStat, tipoDeArma } from "./riven_cycling.js";

const INCARNON_DISTANCIA = new Set([
  "angstrum",
  "atomos",
  "ballistica",
  "boar",
  "boltor",
  "braton",
  "bronco",
  "burston",
  "cestra",
  "dera",
  "despair",
  "dread",
  "dual toxocyst",
  "felarx",
  "furis",
  "gammacor",
  "gorgon",
  "kunai",
  "laetum",
  "lato",
  "latron",
  "lex",
  "miter",
  "onos",
  "paris",
  "phenmor",
  "sicarus",
  "soma",
  "strun",
  "stug",
  "sybaris",
  "torid",
  "vasto",
  "vectis",
  "zylok",
]);

let _promesa = null;

export function cargarCombinados() {
  if (_promesa === null) {
    _promesa = fetch("assets/ml/combinados.json")
      .then(r => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then(d => {
        if (!d || typeof d.armas !== "object" || !d.armas) throw new Error("combinados");
        const indice = new Map();
        for (const k of Object.keys(d.armas)) {
          indice.set(k.trim().toLowerCase(), k);
        }
        state.rivenCombinados = { fecha: d.fecha || "", armas: d.armas, indice };
        return state.rivenCombinados;
      })
      .catch(err => {
        console.warn("No se pudo cargar assets/ml/combinados.json", err);
        _promesa = null;
        return null;
      });
  }
  return _promesa;
}

export function combinadosPermitidos(tipoIdx) {
  return Object.entries(RIVEN_SPLICED_BASE_STATS)
    .filter(([, vals]) => Array.isArray(vals) && vals[tipoIdx] > 0)
    .map(([nombre]) => nombre);
}

export function datosCombinadosArma(modelo, weaponName) {
  if (!modelo || !modelo.armas || !weaponName) return null;
  const texto = String(weaponName).trim();
  if (Object.hasOwn(modelo.armas, texto)) return modelo.armas[texto];
  const lower = texto.toLowerCase();
  const directo = modelo.indice?.get(lower);
  if (directo !== undefined) return modelo.armas[directo];
  const fam = extractFamilyName(texto);
  if (fam) {
    if (Object.hasOwn(modelo.armas, fam)) return modelo.armas[fam];
    const porFam = modelo.indice?.get(String(fam).trim().toLowerCase());
    if (porFam !== undefined) return modelo.armas[porFam];
  }
  return null;
}

export function esIncarnonDistancia(weaponName, weaponType) {
  if (!weaponName) return false;
  if (weaponType && tipoDeArma(weaponType) === 3) return false;
  const texto = String(weaponName).trim();
  if (INCARNON_DISTANCIA.has(texto.toLowerCase())) return true;
  const fam = extractFamilyName(texto);
  return !!fam && INCARNON_DISTANCIA.has(String(fam).trim().toLowerCase());
}

function mediana(valores) {
  const n = valores.length;
  if (!n) return 0;
  const ord = [...valores].sort((a, b) => a - b);
  const m = Math.floor(n / 2);
  return n % 2 ? ord[m] : (ord[m - 1] + ord[m]) / 2;
}

export function clasificarCombinados({ stats = [], datosArma = null, esIncarnon = false, tipoIdx = 0 } = {}) {
  const norm = (s) => claveStat(s, tipoIdx) || String(s).trim().toLowerCase();
  const mapa = new Map();
  if (datosArma && typeof datosArma === "object") {
    for (const [k, v] of Object.entries(datosArma)) {
      if (!Array.isArray(v) || v.length < 2) continue;
      const vend = Number(v[0]);
      const rel = Number(v[1]);
      if (!Number.isFinite(vend) || !Number.isFinite(rel)) continue;
      mapa.set(norm(k), { vend, rel });
    }
  }

  const vistos = new Set();
  const unicos = [];
  for (const s of stats) {
    const k = norm(s);
    if (!vistos.has(k)) {
      vistos.add(k);
      unicos.push({ nombre: s, clave: k });
    }
  }

  const best = [];
  const mid = [];
  const meh = [];
  const pocos = [];
  const provisionales = [];
  const elegibles = [];

  for (const item of unicos) {
    const info = mapa.get(item.clave);
    if (!info || info.vend < 5) {
      pocos.push(item);
      continue;
    }
    if (esIncarnon && item.clave === "Ammo Efficiency") {
      meh.push({ ...item, rel: info.rel });
      continue;
    }
    elegibles.push({ ...item, rel: info.rel });
  }

  if (elegibles.length === 1) {
    const unico = elegibles[0];
    if (unico.rel >= 1.5) {
      best.push(unico);
      provisionales.push(unico.nombre);
    } else if (unico.rel >= 1) {
      mid.push(unico);
    } else {
      meh.push(unico);
    }
  } else if (elegibles.length > 1) {
    const med = mediana(elegibles.map(e => e.rel));
    const corteBest = Math.max(1.25, 0.85 * med);
    for (const item of elegibles) {
      if (item.rel >= corteBest) best.push(item);
      else if (item.rel >= 1) mid.push(item);
      else meh.push(item);
    }
  }

  const porRelDesc = (a, b) => b.rel - a.rel;
  best.sort(porRelDesc);
  mid.sort(porRelDesc);
  meh.sort(porRelDesc);

  return {
    best: best.map(x => x.nombre),
    mid: mid.map(x => x.nombre),
    meh: meh.map(x => x.nombre),
    pocos: pocos.map(x => x.nombre),
    provisionales,
  };
}
