import { getArcaneUpdated } from "../../repositories/api.repository.js";

let fecha = NaN;
let peticion = null;

async function pideFecha() {
  try {
    const res = await getArcaneUpdated();
    if (!res.ok) return;
    const ts = Date.parse((await res.json())?.updated);
    if (Number.isFinite(ts)) fecha = ts;
  } catch (error) {
    console.warn("[arcanos]", error);
  }
}

export function ensureArcanePricesUpdated() {
  peticion ||= pideFecha();
  return peticion;
}

export function refrescaFechaArcanos() {
  peticion = null;
  return ensureArcanePricesUpdated();
}

export function getArcanePricesAge() {
  return Number.isFinite(fecha) ? Math.max(0, Date.now() - fecha) : null;
}
