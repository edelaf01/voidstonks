import { mapaReliquias, clonaPiezas, preparaDeshacer } from "./cambios_inventario.js";

export const VERSION_SYNC = 1;
export const PREFIJO_ARCHIVO_INV = "vs-inv-";

const MAX_BYTES = 1024 * 1024;
const MAX_CANTIDAD = 999999;
const MAX_NOMBRE = 120;
const MAX_ENTRADAS = 5000;
const MAX_FUTURO_MS = 5 * 60 * 1000;
export const ID_DISPOSITIVO_RE = /^[a-zA-Z0-9_-]{4,64}$/;
export const CLAVES_PROHIBIDAS = new Set(["__proto__", "constructor", "prototype"]);
const CONTROL_RE = /[\x00-\x1f\x7f]/;

const claveReliquia = (nombre) => String(nombre || "").replace(/\s+Relic$/i, "").trim().toUpperCase();

const bytesUtf8 = (texto) => new TextEncoder().encode(texto).byteLength;

const cantidadSegura = (valor) => {
  const n = Math.floor(Number(valor) || 0);
  return Number.isFinite(n) ? Math.min(MAX_CANTIDAD, Math.max(0, n)) : 0;
};

function validaMapa(raw, ahora, esReliquia) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entradas = Object.entries(raw);
  if (entradas.length > MAX_ENTRADAS) return null;
  const limite = ahora + MAX_FUTURO_MS;
  if (!esReliquia) {
    const out = {};
    for (const [nombre, par] of entradas) {
      if (typeof nombre !== "string" || !nombre.trim() || nombre.length > MAX_NOMBRE) return null;
      if (CLAVES_PROHIBIDAS.has(nombre) || CONTROL_RE.test(nombre)) return null;
      if (!Array.isArray(par) || par.length !== 2) return null;
      const [cantidad, marca] = par;
      if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad < 0 || cantidad > MAX_CANTIDAD) return null;
      if (typeof marca !== "number" || !Number.isFinite(marca) || marca < 0 || marca > limite) return null;
      out[nombre] = [cantidad, marca];
    }
    return out;
  }
  const porClave = new Map();
  for (const [nombre, par] of entradas) {
    if (typeof nombre !== "string" || !nombre.trim() || nombre.length > MAX_NOMBRE) return null;
    if (CLAVES_PROHIBIDAS.has(nombre) || CONTROL_RE.test(nombre)) return null;
    if (!Array.isArray(par) || par.length !== 2) return null;
    const [cantidad, marca] = par;
    if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad < 0 || cantidad > MAX_CANTIDAD) return null;
    if (typeof marca !== "number" || !Number.isFinite(marca) || marca < 0 || marca > limite) return null;
    const k = claveReliquia(nombre);
    if (!k) return null;
    const prev = porClave.get(k);
    if (!prev || marca > prev.marca || (marca === prev.marca && cantidad > prev.cantidad)) {
      porClave.set(k, { nombre: nombre.trim(), cantidad, marca });
    }
  }
  const out = {};
  for (const { nombre, cantidad, marca } of porClave.values()) out[nombre] = [cantidad, marca];
  return out;
}

export function validaArchivoSync(texto, ahora = Date.now()) {
  if (typeof texto !== "string" || !texto || bytesUtf8(texto) > MAX_BYTES) {
    return { ok: false, motivo: "invalido" };
  }
  let data;
  try {
    data = JSON.parse(texto);
  } catch (e) {
    console.warn("[sync] archivo JSON ilegible:", e);
    return { ok: false, motivo: "invalido" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, motivo: "invalido" };
  }
  if (typeof data.v !== "number" || !Number.isInteger(data.v) || data.v < 1) {
    return { ok: false, motivo: "invalido" };
  }
  if (data.v > VERSION_SYNC) {
    return { ok: false, motivo: "version_futura", version: data.v };
  }
  if (typeof data.dispositivo !== "string" || !ID_DISPOSITIVO_RE.test(data.dispositivo)) {
    return { ok: false, motivo: "invalido" };
  }
  const reliquias = validaMapa(data.reliquias, ahora, true);
  const piezas = validaMapa(data.piezas, ahora, false);
  if (!reliquias || !piezas) return { ok: false, motivo: "invalido" };
  return { ok: true, datos: { v: VERSION_SYNC, dispositivo: data.dispositivo, reliquias, piezas } };
}

export function creaDocumentoSync(dispositivo, inventory, primeInventory, marca) {
  const reliquias = {};
  for (const e of mapaReliquias(inventory).values()) {
    const c = cantidadSegura(e.count);
    if (c > 0 && e.name.length <= MAX_NOMBRE && !CLAVES_PROHIBIDAS.has(e.name)) {
      reliquias[e.name] = [c, marca];
    }
  }
  const piezas = {};
  for (const [nombre, valor] of Object.entries(clonaPiezas(primeInventory))) {
    const c = cantidadSegura(valor);
    if (c > 0 && nombre.trim() && nombre.length <= MAX_NOMBRE) {
      piezas[nombre] = [c, marca];
    }
  }
  return { v: VERSION_SYNC, dispositivo, reliquias, piezas };
}

export function deduceCambios(copia, inventory, primeInventory, ahora) {
  const relPrev = new Map();
  for (const [nombre, par] of Object.entries(copia?.reliquias || {})) {
    const k = claveReliquia(nombre);
    if (k && Array.isArray(par)) relPrev.set(k, { nombre, cantidad: par[0], marca: par[1] });
  }
  const relActual = mapaReliquias(inventory);
  const reliquias = {};
  let cambio = false;

  for (const [k, e] of relActual) {
    const c = cantidadSegura(e.count);
    const prev = relPrev.get(k);
    if (!prev) {
      reliquias[e.name] = [c, ahora];
      cambio = true;
    } else if (prev.cantidad !== c) {
      reliquias[e.name] = [c, Math.max(ahora, prev.marca + 1)];
      cambio = true;
    } else {
      reliquias[prev.nombre] = [prev.cantidad, prev.marca];
    }
  }
  for (const [k, prev] of relPrev) {
    if (relActual.has(k)) continue;
    if (prev.cantidad > 0) {
      reliquias[prev.nombre] = [0, Math.max(ahora, prev.marca + 1)];
      cambio = true;
    } else {
      reliquias[prev.nombre] = [0, prev.marca];
    }
  }

  const piezasPrev = copia?.piezas || {};
  const actualPrime = clonaPiezas(primeInventory);
  const clavesPiezas = new Set([...Object.keys(actualPrime), ...Object.keys(piezasPrev)]);
  const piezas = {};

  for (const nombre of clavesPiezas) {
    if (CLAVES_PROHIBIDAS.has(nombre) || !nombre.trim() || nombre.length > MAX_NOMBRE) continue;
    const cActual = Object.hasOwn(actualPrime, nombre) ? cantidadSegura(actualPrime[nombre]) : 0;
    const prev = Object.hasOwn(piezasPrev, nombre) ? piezasPrev[nombre] : null;
    if (!prev) {
      if (cActual > 0) {
        piezas[nombre] = [cActual, ahora];
        cambio = true;
      }
      continue;
    }
    if (cActual !== prev[0]) {
      piezas[nombre] = [cActual, Math.max(ahora, prev[1] + 1)];
      cambio = true;
    } else {
      piezas[nombre] = [prev[0], prev[1]];
    }
  }

  return { reliquias, piezas, cambio };
}

const ganaEntrada = (marca, dispositivo, mejor) =>
  !mejor || marca > mejor.marca || (marca === mejor.marca && dispositivo > mejor.dispositivo);

export function mezclaDocumentos(documentos) {
  const relGanadores = new Map();
  const piezasGanadoras = new Map();

  for (const doc of documentos || []) {
    if (!doc) continue;
    const disp = String(doc.dispositivo || "");
    for (const [nombre, [cantidad, marca]] of Object.entries(doc.reliquias || {})) {
      const k = claveReliquia(nombre);
      if (!k) continue;
      if (ganaEntrada(marca, disp, relGanadores.get(k))) {
        relGanadores.set(k, { nombre, cantidad, marca, dispositivo: disp });
      }
    }
    for (const [nombre, [cantidad, marca]] of Object.entries(doc.piezas || {})) {
      if (CLAVES_PROHIBIDAS.has(nombre)) continue;
      if (ganaEntrada(marca, disp, piezasGanadoras.get(nombre))) {
        piezasGanadoras.set(nombre, { cantidad, marca, dispositivo: disp });
      }
    }
  }

  const reliquias = {};
  for (const { nombre, cantidad, marca } of relGanadores.values()) reliquias[nombre] = [cantidad, marca];
  const piezas = {};
  for (const [nombre, { cantidad, marca }] of piezasGanadoras) piezas[nombre] = [cantidad, marca];
  return { reliquias, piezas };
}

export function aplicacionDeDocumento({ reliquias = {}, piezas = {} }, invActual = [], primeActual = {}) {
  const actualRel = mapaReliquias(invActual);
  const nuevoRel = new Map();
  for (const [nombre, [cantidad]] of Object.entries(reliquias)) {
    const k = claveReliquia(nombre);
    if (k && cantidad > 0) nuevoRel.set(k, { name: nombre, count: cantidad });
  }
  const inventory = [];
  const puestas = new Set();
  for (const k of actualRel.keys()) {
    const e = nuevoRel.get(k);
    if (e) {
      inventory.push({ name: e.name, count: e.count });
      puestas.add(k);
    }
  }
  for (const [k, e] of nuevoRel) {
    if (!puestas.has(k)) inventory.push({ name: e.name, count: e.count });
  }

  const primeInventory = clonaPiezas(primeActual);
  for (const [nombre, [cantidad]] of Object.entries(piezas)) {
    if (CLAVES_PROHIBIDAS.has(nombre)) continue;
    if (cantidad > 0) {
      primeInventory[nombre] = cantidad;
    } else if (Object.hasOwn(primeInventory, nombre) && cantidadSegura(primeInventory[nombre]) > 0) {
      delete primeInventory[nombre];
    }
  }

  return { inventory, primeInventory };
}

export function mezclaPrimeraConexion(remotos, inventory, primeInventory, ahora) {
  const remoto = mezclaDocumentos(remotos);
  const hayRemoto = Object.keys(remoto.reliquias).length > 0 || Object.keys(remoto.piezas).length > 0;
  if (!hayRemoto) {
    const doc = creaDocumentoSync("local", inventory, primeInventory, ahora);
    return {
      reliquias: doc.reliquias,
      piezas: doc.piezas,
      inventory,
      primeInventory,
      huboDiferencias: false,
      revierteInv: null,
      reviertePrime: null,
      desdeRemoto: false,
    };
  }

  const reliquias = { ...remoto.reliquias };
  const remRel = new Map();
  for (const [nombre, [cantidad, marca]] of Object.entries(remoto.reliquias)) {
    const k = claveReliquia(nombre);
    if (k) remRel.set(k, { nombre, cantidad, marca });
  }

  let huboDiferencias = false;
  for (const [k, e] of mapaReliquias(inventory)) {
    const c = cantidadSegura(e.count);
    if (c <= 0) continue;
    const enDrive = remRel.get(k);
    if (!enDrive) {
      reliquias[e.name] = [c, ahora];
    } else if (enDrive.cantidad !== c) {
      huboDiferencias = true;
    }
  }

  const piezas = { ...remoto.piezas };
  for (const [nombre, valor] of Object.entries(clonaPiezas(primeInventory))) {
    const c = cantidadSegura(valor);
    if (c <= 0 || !nombre.trim() || nombre.length > MAX_NOMBRE) continue;
    if (!Object.hasOwn(piezas, nombre)) {
      piezas[nombre] = [c, ahora];
    } else if (piezas[nombre][0] !== c) {
      huboDiferencias = true;
    }
  }

  const aplicado = aplicacionDeDocumento({ reliquias, piezas }, inventory, primeInventory);
  return {
    reliquias,
    piezas,
    inventory: aplicado.inventory,
    primeInventory: aplicado.primeInventory,
    huboDiferencias,
    revierteInv: huboDiferencias ? preparaDeshacer(inventory, aplicado.inventory) : null,
    reviertePrime: huboDiferencias ? preparaDeshacer(primeInventory, aplicado.primeInventory) : null,
    desdeRemoto: true,
  };
}
