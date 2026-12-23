const RE_GRUPO = /^[a-z]{1,16}$/;
const MAX_PANELES = 8;
const MAX_BLOQUES = 30;
const MAX_FILAS = 48;
const MAX_DURACION_MS = 600000;
const MAX_CADENA = 256;
const MAX_CLAVE = 4096;
const MAX_PROF = 8;
const COORDS = ["x", "y", "anchoMin", "anchoMax"];

function cadenasValidas(v, prof = 0) {
  if (typeof v === "string") return v.length <= MAX_CADENA;
  if (!v || typeof v !== "object") return true;
  if (prof >= MAX_PROF) return false;
  return (Array.isArray(v) ? v : Object.values(v)).every((x) => cadenasValidas(x, prof + 1));
}

export function peticionValida(p) {
  if (!p || typeof p !== "object" || !RE_GRUPO.test(p.grupo ?? "") || !Array.isArray(p.paneles) || p.paneles.length > MAX_PANELES) return false;
  if (p.duracionMs !== undefined && (!Number.isInteger(p.duracionMs) || p.duracionMs < 0 || p.duracionMs > MAX_DURACION_MS)) return false;
  if (p.clave !== undefined && (typeof p.clave !== "string" || p.clave.length > MAX_CLAVE)) return false;
  for (const panel of p.paneles) {
    if (!panel || typeof panel !== "object") return false;
    if (COORDS.some((k) => panel[k] !== undefined && (typeof panel[k] !== "number" || !Number.isFinite(panel[k])))) return false;
    const bloques = Array.isArray(panel.bloques) ? panel.bloques : [];
    const filas = bloques.reduce((n, b) => n + (Array.isArray(b?.filas) ? b.filas.length : 0) + (Array.isArray(b?.celdas) ? b.celdas.length : 0), 0);
    if (bloques.length > MAX_BLOQUES || filas > MAX_FILAS || !cadenasValidas(panel)) return false;
  }
  return true;
}

export function firmaDe(p) {
  return JSON.stringify([p.paneles, !!p.mismoAncho, p.clave]);
}

export function rectEnDip(rect, factor) {
  const f = factor > 0 ? factor : 1;
  return {
    x: Math.round(rect.x / f),
    y: Math.round(rect.y / f),
    width: Math.round(rect.width / f),
    height: Math.round(rect.height / f),
  };
}
