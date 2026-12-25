import { cuentaEdificios } from "./edificios.js";
import { entradasAlbum, luzDelLoto, nivelDe } from "./mejoras.js";
import { desbloqueados, todasParcelas } from "./motor.js";
import { LOGROS, LUZ, ORDEN_CULTIVOS, ORDEN_MEJORAS, ORDEN_ROPA } from "./reglas.js";

const total = (lista) => lista.reduce((s, n) => s + n, 0);
const plantadas = (e, c) => todasParcelas(e).filter((p) => p.viva && p.c === c).length;
const uno = (ids, mide) => Object.fromEntries(ids.map((id) => [id, (e) => mide(e, id)]));

export const MEDIDAS = {
  ...uno(ORDEN_MEJORAS, nivelDe),
  ...uno(ORDEN_ROPA, (e, id) => Number(e.ropa.includes(id))),
  ...uno(ORDEN_CULTIVOS, plantadas),
  vida: (e) => e.vida,
  cosechas: (e) => total(Object.values(e.cosechas)),
  semillas: (e) => desbloqueados(e).length,
  variado: (e) => ORDEN_CULTIVOS.filter((c) => plantadas(e, c)).length,
  parcelas: (e) => todasParcelas(e).length,
  formas: (e) => e.formas,
  polos: (e) => todasParcelas(e).filter((p) => p.polo).length,
  pactos: (e) => total(Object.values(e.pactos)),
  abonos: (e) => e.abonos,
  edificios: cuentaEdificios,
  visitas: (e) => total(Object.values(e.album).flat()),
  casillas: entradasAlbum,
  pedidos: (e) => e.pedidos,
  cerradas: (e) => e.fisura.cerradas,
  reliquias: (e) => e.fisura.reliquias,
  prendas: (e) => e.ropa.length,
  logros: (e) => e.logros.length,
};

export const cumple = (e, pide) => Object.entries(pide).every(([mide, meta]) => MEDIDAS[mide](e) >= meta);

export function daLogros(e) {
  const nuevos = Object.keys(LOGROS).filter((id) => !e.logros.includes(id) && cumple(e, { [LOGROS[id].mide]: LOGROS[id].meta }));
  e.logros.push(...nuevos);
  return nuevos;
}

export const tramoDeLuz = (e) => LUZ.tramos.filter((desde) => luzDelLoto(e) >= desde).length;
