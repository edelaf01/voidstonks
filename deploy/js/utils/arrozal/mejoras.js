import { CULTIVOS, HORA_ARROZAL, LUZ, MEJORAS, ORDEN_CULTIVOS, ORDEN_MEJORAS, PARCELAS_INICIO, REGLAS } from "./reglas.js";

const HITOS = [10, 25, 50, 100];

export const hitos = (n) => (n >= 200 ? HITOS.length - 1 + Math.floor(n / 100) : HITOS.filter((h) => n >= h).length);
export const siguienteHito = (n) => HITOS.find((h) => n < h) ?? (Math.floor(n / 100) + 1) * 100;

export function nivelDe(e, id) {
  if (id === "rango") return e.rango;
  if (id === "parcela") return e.parcelas.length - PARCELAS_INICIO;
  return e.mejoras[id] ?? 0;
}

export const EFECTOS = {
  toque: (n) => 1 + 0.05 * n,
  voidy: (n) => (n ? 4 * 0.82 ** (n - 1) : 0),
  abono: (n) => (1 + 0.08 * n) * 1.5 ** hitos(n),
  parcela: (n) => PARCELAS_INICIO + n,
  rango: (n) => REGLAS.rangoMejora ** n,
  riego: (n) => (1 + 0.02 * n) * 1.1 ** hitos(n),
  molino: (n) => REGLAS.molinoMinuto * n * 1.5 ** hitos(n),
  ...Object.fromEntries(ORDEN_CULTIVOS.map((c) => [`linea${c}`, (n) => (1 + 0.01 * n) * 1.15 ** hitos(n)])),
  farolillos: (n) => 1 + 0.4 * n,
  silo: (n) => REGLAS.ausenciaHoras * (n + 1),
  lindes: (n) => 1 + 0.15 * n,
  campana: (n) => 1 + 0.25 * n,
  trato: (n) => 1 + 0.1 * n,
  ofrenda: (n) => 1 + 0.05 * n,
  recuerdo: (n) => 5 * n,
  oro: (n) => (n ? 25 - 5 * n : 0),
  polaridad: (n) => REGLAS.polo + 0.25 * n,
  manos: (n) => 1 + 0.6 * n,
  aspas: (n) => 1 + 0.5 * n,
  regalos: (n) => 1 + 0.5 * n,
  vecindad: (n) => 1 + 0.25 * n,
  alianza: (n) => REGLAS.pacto + 0.2 * n,
  ahorro: (n) => 1 - 0.15 * n,
};

export const efecto = (e, id) => EFECTOS[id](nivelDe(e, id));

export const entradasAlbum = ({ album = {} }) => Object.values(album).flat().filter((n) => n > 0).length;
export const luzDelLoto = (e) => LUZ.logro * e.logros.length + LUZ.casilla * entradasAlbum(e);

export function multiplicadorGranja(e) {
  const lineas = ORDEN_CULTIVOS.reduce((m, c) => m * efecto(e, `linea${c}`), 1);
  return efecto(e, "rango") * REGLAS.formaMejora ** e.formas * efecto(e, "abono") * efecto(e, "ofrenda") * lineas * (1 + luzDelLoto(e));
}

export const fuerzaPasivas = (e) => efecto(e, "lindes") * efecto(e, "vecindad");
export const ritmoVoidy = (e) => (nivelDe(e, "voidy") ? (efecto(e, "voidy") * 1000) / efecto(e, "manos") : Infinity);
export const topeAusencia = (e) => efecto(e, "silo") * HORA_ARROZAL;
export const premioMolino = (e, mult) => (efecto(e, "molino") * efecto(e, "aspas") * mult * REGLAS.molinoMs) / 60000;

export const monedaDe = (id) => MEJORAS[id].moneda ?? "grano";

function costeNivel(e, id, n) {
  const m = MEJORAS[id];
  if (m.moneda) return m.coste * (n + 1);
  const encarece = id === "rango" ? REGLAS.formaEncarece ** e.formas : 1;
  const rebaja = m.semilla ? efecto(e, "ahorro") : 1;
  return Math.ceil(m.coste * m.sube ** n * encarece * rebaja);
}

export function oferta(e, id, veces) {
  const n = nivelDe(e, id);
  const quedan = MEJORAS[id].tope - n;
  const saldo = e[monedaDe(id)];
  let total = 0;
  let coste = 0;
  while (total < Math.min(veces, quedan)) {
    const suma = coste + costeNivel(e, id, n + total);
    if (veces === Infinity && total && suma > saldo) break;
    coste = suma;
    total++;
  }
  return { veces: total, coste };
}

function requisitos(e, id) {
  const { semilla, vida = 0, pide = {} } = MEJORAS[id];
  return e.vida >= Math.max(vida, semilla ? CULTIVOS[semilla].vida : 0) && Object.entries(pide).every(([otra, n]) => nivelDe(e, otra) >= n);
}

export function asoma(e, id) {
  const { moneda, coste } = MEJORAS[id];
  if (nivelDe(e, id)) return true;
  if (!requisitos(e, id)) return false;
  if (moneda === "sellos") return e.pedidos > 0;
  if (moneda === "puntos") return e.formas > 0;
  return e.vida >= coste * 0.5;
}

export function siguienteOculta(e, grupo) {
  const ocultas = ORDEN_MEJORAS.filter((id) => MEJORAS[id].grupo === grupo && !MEJORAS[id].moneda && requisitos(e, id) && !asoma(e, id));
  return ocultas.sort((a, b) => MEJORAS[a].coste - MEJORAS[b].coste)[0] ?? null;
}
