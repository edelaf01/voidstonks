import { getWeeklyVendors } from "../../repositories/api.repository.js";
import { mergeWeeklyVendorsData } from "../../utils/farms/weekly_vendors_merge.js";
import { inicioSemana, indiceCiclo } from "../../utils/semana_wf.js";
import { serverNow } from "../server_clock.service.js";

const CLAVE_VISITADOS = "vs_farms_weekly_v1";

let vendedoresPromise = null;

export function cargaVendedores() {
  vendedoresPromise ??= Promise.all([
    fetch("assets/json/vendedores_semanales.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    getWeeklyVendors()
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]).then(([staticData, workerDoc]) => {
    if (!staticData) {
      vendedoresPromise = null;
      return null;
    }
    return mergeWeeklyVendorsData(staticData, workerDoc);
  });
  return vendedoresPromise;
}

export function stockDeLaSemana(vendedor, ms = serverNow(), avisos = []) {
  if (!vendedor) return { exacto: [], fijos: [], posible: [], sinConfirmar: false, confirmado: false, pendienteSemana: false };
  const fijos = Array.isArray(vendedor.fijos) ? vendedor.fijos : [];
  const posible = Array.isArray(vendedor.posible) ? vendedor.posible : [];
  if (
    Array.isArray(vendedor.rotacionConfirmada)
    && vendedor.rotacionConfirmada.length > 0
    && vendedor.semanaConfirmada === isoLunesDe(ms)
  ) {
    return {
      exacto: vendedor.rotacionConfirmada,
      fijos,
      posible: [],
      sinConfirmar: false,
      confirmado: true,
      pendienteSemana: false,
    };
  }
  const id = typeof vendedor.id === "string" ? vendedor.id.toLowerCase() : "";
  const tieneAviso = Boolean(
    id && Array.isArray(avisos) && avisos.some((a) => typeof a === "string" && a.toLowerCase().includes(id))
  );
  let sinConfirmar = Boolean(vendedor.sinConfirmar || tieneAviso);
  let exacto = [];
  if (Array.isArray(vendedor.ciclo) && vendedor.ancla) {
    const { ciclo, ancla } = vendedor;
    if (!ciclo.length || ciclo.length !== ancla.longitud) {
      sinConfirmar = true;
    } else if (!sinConfirmar) {
      const item = ciclo[indiceCiclo(ancla.lunes, ancla.indice, ciclo.length, ms)];
      if (item) exacto = [item];
    }
  }
  return { exacto, fijos, posible, sinConfirmar, confirmado: false, pendienteSemana: Boolean(vendedor.pendienteSemana) };
}

function isoLunesDe(ms) {
  return new Date(inicioSemana(ms)).toISOString().slice(0, 10);
}

export function leeVisitados(ms = serverNow()) {
  const semana = isoLunesDe(ms);
  try {
    const data = JSON.parse(localStorage.getItem(CLAVE_VISITADOS));
    if (!data || data.semana !== semana || !data.visto || typeof data.visto !== "object" || Array.isArray(data.visto)) {
      return {};
    }
    const visto = {};
    for (const [k, v] of Object.entries(data.visto)) {
      if (v) visto[k] = true;
    }
    return visto;
  } catch {
    return {};
  }
}

export function marcaVisitado(id, bool, ms = serverNow()) {
  if (!id) return leeVisitados(ms);
  const semana = isoLunesDe(ms);
  const visto = leeVisitados(ms);
  if (bool) visto[id] = true;
  else delete visto[id];
  try {
    localStorage.setItem(CLAVE_VISITADOS, JSON.stringify({ semana, visto }));
  } catch {}
  return visto;
}
