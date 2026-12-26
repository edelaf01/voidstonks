const puente = () => globalThis.voidstonksNativo;

export function modoDesarrollo() {
  return puente()?.desarrollo === true;
}

export async function capacidadesDelLanzador() {
  return puente()?.capacidades().catch(() => null) ?? null;
}

export async function guardarPermisosEnLanzador(permisos) {
  return puente()?.guardarPermisos(permisos).catch(() => false) ?? false;
}

export async function copiarConLanzador(texto) {
  return puente()?.copiar(texto).catch(() => false) ?? false;
}

export async function panelesEnJuego(datos) {
  return puente()?.paneles(datos).catch(() => false) ?? false;
}

export function wfmEnLanzador() {
  return typeof puente()?.wfm === "function";
}

export function pideWfmAlLanzador(tipo, peticion) {
  return puente().wfm(tipo, peticion);
}

export function googleEnLanzador() {
  return typeof puente()?.google === "function";
}

export function pideGoogleAlLanzador(accion, datos) {
  return puente().google(accion, datos);
}

export function escucharAccionesDelOverlay(fn) {
  return puente()?.alAccion?.(fn) || (() => {});
}

export function seguirEELogDelLanzador({ cola = 0, alLeer, alEstado }) {
  if (!puente()) return () => {};
  return puente().seguirEELog(cola, (nombre, datos) => (nombre === "lineas" ? alLeer(datos.split("\n")) : alEstado?.(nombre, datos)));
}

export function seguirJuegoDelLanzador(alCambio) {
  return puente()?.seguirJuego?.(alCambio) || (() => {});
}

export async function actualizacionDelLanzador() {
  return puente()?.actualizacion?.().catch(() => null) ?? null;
}

export async function abrirReleasesEnLanzador() {
  return puente()?.abrirReleases?.().catch(() => false) ?? false;
}

export async function atajoEscaneoEnLanzador(activo) {
  return puente()?.atajoEscaneo?.(activo)?.catch(() => false) ?? false;
}
