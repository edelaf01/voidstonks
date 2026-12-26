import { partidaNueva, VERSION_PARTIDA } from "../utils/arrozal/motor.js";
import { abrePartida, versionPartida } from "../utils/arrozal/partida.js";
import { leeFacciones } from "../utils/arrozal/piezas.js";
import { CLAVE_ARROZAL } from "../utils/arrozal/sync_partida.js";
import { avisa } from "../utils/ganchos.js";
import { guardaPref, leePref } from "./ui_prefs.service.js";

export { CLAVE_ARROZAL };
const CLAVE_ROTA = "vs_arrozal_rota";
const CLAVE_V3 = "vs_arrozal_v3";

function guardaClave(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
    return true;
  } catch (error) {
    console.warn("[arrozal] no se pudo guardar", error);
    return false;
  }
}

export function cargaArrozal(ahora = Date.now()) {
  const texto = leePref(CLAVE_ARROZAL);
  if (!texto) return { partida: partidaNueva(ahora), rota: false, futura: null, sinCopia: false };
  const version = versionPartida(texto);
  const partida = abrePartida(texto);
  if (partida) {
    if (version !== null && version < VERSION_PARTIDA && leePref(CLAVE_V3) === null && !guardaClave(CLAVE_V3, texto)) {
      return { partida: partidaNueva(ahora), rota: false, futura: texto, sinCopia: true };
    }
    return { partida, rota: false, futura: null, sinCopia: false };
  }
  const futura = (version ?? 0) > VERSION_PARTIDA ? texto : null;
  if (!futura) {
    guardaPref(CLAVE_ROTA, texto);
    avisa("arrozal-perdida");
  }
  return { partida: partidaNueva(ahora), rota: !futura, futura, sinCopia: false };
}

export function guardaArrozal(partida) {
  const ok = guardaClave(CLAVE_ARROZAL, JSON.stringify(partida));
  if (ok) avisa("arrozal-guardado");
  return ok;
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
