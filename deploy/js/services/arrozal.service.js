import { partidaNueva } from "../utils/arrozal/motor.js";
import { abrePartida, esPartidaFutura } from "../utils/arrozal/partida.js";
import { leeFacciones } from "../utils/arrozal/piezas.js";
import { guardaPref, leePref } from "./ui_prefs.service.js";

export const CLAVE_ARROZAL = "vs_arrozal";
const CLAVE_ROTA = "vs_arrozal_rota";

export function cargaArrozal(ahora = Date.now()) {
  const texto = leePref(CLAVE_ARROZAL);
  if (!texto) return { partida: partidaNueva(ahora), rota: false, futura: null };
  const partida = abrePartida(texto);
  if (partida) return { partida, rota: false, futura: null };
  const futura = esPartidaFutura(texto) ? texto : null;
  if (!futura) guardaPref(CLAVE_ROTA, texto);
  return { partida: partidaNueva(ahora), rota: !futura, futura };
}

export function guardaArrozal(partida) {
  try {
    localStorage.setItem(CLAVE_ARROZAL, JSON.stringify(partida));
    return true;
  } catch (error) {
    console.warn("[arrozal] no se pudo guardar", error);
    return false;
  }
}

let piezas = null;

export function cargaPiezasArrozal() {
  piezas ??= fetch("assets/arrozal/facciones/facciones.json")
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(leeFacciones)
    .catch((error) => {
      piezas = null;
      throw error;
    });
  return piezas;
}
