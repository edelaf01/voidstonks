import { get, rawState, set } from "../store/state.store.js";
import { HUECOS_ROPA, ROPA_PADDY, ROPA_VACIA, normalizaRopa } from "../utils/voidy_ropa.js";
import { guardaPref, leePref } from "./ui_prefs.service.js";

export const CLAVE_ROPA_VOIDY = "vs:voidy:ropa";
const CLAVE_FIESTA_VOIDY = "vs:voidy:fiesta";

function parseaGuardada(crudo) {
  if (!crudo) return null;
  try {
    return normalizaRopa(JSON.parse(crudo));
  } catch (error) {
    console.warn("[voidy]", error);
    return null;
  }
}

function sincroniza() {
  if (get("voidyRopa") === undefined) rawState.voidyRopa = parseaGuardada(leePref(CLAVE_ROPA_VOIDY));
  return get("voidyRopa");
}

export function leeRopaVoidy({ arrozal = false } = {}) {
  const actual = sincroniza();
  return { ...(actual ?? (arrozal ? ROPA_PADDY : ROPA_VACIA)) };
}

export function cambiaRopaVoidy(cambios) {
  const base = sincroniza() ?? ROPA_VACIA;
  const mezcla = { ...base };
  if (cambios && typeof cambios === "object" && !Array.isArray(cambios)) {
    for (const hueco of HUECOS_ROPA) {
      if (Object.hasOwn(cambios, hueco)) mezcla[hueco] = cambios[hueco];
    }
  }
  const nueva = normalizaRopa(mezcla) ?? { ...ROPA_VACIA };
  guardaPref(CLAVE_ROPA_VOIDY, JSON.stringify(nueva));
  set("voidyRopa", nueva);
  return { ...nueva };
}

export function limpiaRopaVoidy(permitidas) {
  const actual = sincroniza();
  if (!actual) return null;
  const hay = new Set(permitidas);
  let cambia = false;
  const limpia = {};
  for (const hueco of HUECOS_ROPA) {
    const id = actual[hueco];
    const vale = Boolean(id && hay.has(id));
    if (id && !vale) cambia = true;
    limpia[hueco] = vale ? id : null;
  }
  return cambia ? cambiaRopaVoidy(limpia) : { ...actual };
}

export function leeFiestaVoidy() {
  if (get("voidyFiesta") === undefined) rawState.voidyFiesta = leePref(CLAVE_FIESTA_VOIDY) !== "0";
  return get("voidyFiesta");
}

export function ponFiestaVoidy(encendida) {
  guardaPref(CLAVE_FIESTA_VOIDY, encendida ? "1" : "0");
  set("voidyFiesta", encendida);
}

globalThis.addEventListener?.("storage", (ev) => {
  if (ev.key === CLAVE_FIESTA_VOIDY) set("voidyFiesta", ev.newValue !== "0");
  if (ev.key === CLAVE_ROPA_VOIDY) set("voidyRopa", parseaGuardada(ev.newValue));
});
