import { ID_DISPOSITIVO_RE, CLAVES_PROHIBIDAS } from "../inventory/sync_inventario.js";

export const VERSION_SYNC_ARROZAL = 1;
export const PREFIJO_ARCHIVO_ARZ = "vs-arz-";
export const CLAVE_ARROZAL = "vs_arrozal";
export const CLAVE_ARROZAL_SYNC = "vs_arrozal_sync";
export const CLAVE_ARROZAL_OTRA = "vs_arrozal_otra";

const MAX_BYTES = 1024 * 1024;
const MAX_RELOJ = 64;

const bytesUtf8 = (texto) => new TextEncoder().encode(texto).byteLength;

const idValido = (id) => typeof id === "string" && ID_DISPOSITIVO_RE.test(id) && !CLAVES_PROHIBIDAS.has(id);

const tieneClaveProhibida = (obj) => Object.keys(obj).some((k) => CLAVES_PROHIBIDAS.has(k));

export function validaReloj(raw, { permiteVacio = false } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entradas = Object.entries(raw);
  if ((!permiteVacio && entradas.length === 0) || entradas.length > MAX_RELOJ) return null;
  const reloj = {};
  for (const [disp, n] of entradas) {
    if (!idValido(disp)) return null;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0) return null;
    reloj[disp] = n;
  }
  return reloj;
}

export function validaSobrePartida(texto) {
  if (typeof texto !== "string" || !texto || bytesUtf8(texto) > MAX_BYTES) {
    return { ok: false, motivo: "invalido" };
  }
  let data;
  try {
    data = JSON.parse(texto);
  } catch (e) {
    console.warn("[sync-arrozal] archivo JSON ilegible:", e);
    return { ok: false, motivo: "invalido" };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || tieneClaveProhibida(data)) {
    return { ok: false, motivo: "invalido" };
  }
  if (typeof data.v !== "number" || !Number.isSafeInteger(data.v) || data.v < 1) {
    return { ok: false, motivo: "invalido" };
  }
  if (data.v > VERSION_SYNC_ARROZAL) {
    return { ok: false, motivo: "version_futura", version: data.v };
  }
  if (!idValido(data.dispositivo)) {
    return { ok: false, motivo: "invalido" };
  }
  const reloj = validaReloj(data.reloj);
  if (!reloj) {
    return { ok: false, motivo: "invalido" };
  }
  if (typeof data.guardada !== "number" || !Number.isSafeInteger(data.guardada) || data.guardada < 0) {
    return { ok: false, motivo: "invalido" };
  }
  if (!data.partida || typeof data.partida !== "object" || Array.isArray(data.partida) || tieneClaveProhibida(data.partida)) {
    return { ok: false, motivo: "invalido" };
  }
  return {
    ok: true,
    datos: {
      v: VERSION_SYNC_ARROZAL,
      dispositivo: data.dispositivo,
      reloj,
      guardada: data.guardada,
      partida: data.partida,
    },
  };
}

export function comparaRelojes(a, b) {
  const claves = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  let aMayor = false;
  let bMayor = false;
  for (const k of claves) {
    if (CLAVES_PROHIBIDAS.has(k)) continue;
    const va = a && Object.hasOwn(a, k) ? a[k] : 0;
    const vb = b && Object.hasOwn(b, k) ? b[k] : 0;
    if (va > vb) aMayor = true;
    else if (vb > va) bMayor = true;
  }
  if (!aMayor && !bMayor) return "igual";
  if (!aMayor && bMayor) return "antes";
  if (aMayor && !bMayor) return "despues";
  return "choque";
}

export function uneRelojes(a, b) {
  const out = {};
  for (const fuente of [a, b]) {
    for (const [k, v] of Object.entries(fuente || {})) {
      if (CLAVES_PROHIBIDAS.has(k) || !Number.isSafeInteger(v) || v <= 0) continue;
      if (!Object.hasOwn(out, k) || v > out[k]) out[k] = v;
    }
  }
  return out;
}

export function incrementaReloj(reloj, dispositivo) {
  const actual = reloj && Object.hasOwn(reloj, dispositivo) ? reloj[dispositivo] : 0;
  return { ...reloj, [dispositivo]: actual + 1 };
}

export function eligeCandidato(remotos, relojLocal) {
  const utiles = (remotos || []).filter((r) => {
    const cmp = comparaRelojes(r.reloj, relojLocal);
    return cmp === "despues" || cmp === "choque";
  });
  if (!utiles.length) return null;
  const maximos = utiles.filter((r, i) => !utiles.some((o, j) => j !== i && comparaRelojes(r.reloj, o.reloj) === "antes"));
  return maximos.reduce((mejor, r) => (
    !mejor || r.guardada > mejor.guardada || (r.guardada === mejor.guardada && r.dispositivo > mejor.dispositivo)
      ? r
      : mejor
  ), null);
}
