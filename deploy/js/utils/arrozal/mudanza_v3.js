import { edificiosNuevos } from "./edificios.js";
import { efecto, fuerzaPasivas, hitos, luzDelLoto, ritmoVoidy } from "./mejoras.js";
import { pasivasDe, VERSION_PARTIDA } from "./motor.js";
import { CULTIVOS, MEJORAS, MINUTO_ARROZAL, ORDEN_CULTIVOS, PARCELAS_INICIO, POSICIONES } from "./reglas.js";

export const VIDA_V3 = { G: 0, C: 150, I: 1500, O: 60000, S: 3e6, N: 6e7, M: 6e8, R: 6e9, L: 6e9 };
const PAGO_V3 = { G: 1, C: 1.1, I: 1.2, O: 1.35, S: 1.5, N: 1.65, M: 1.8, R: 2, L: 2 };
const PACTOS_V3 = [
  ["pactoGC", ["G", "C"]],
  ["pactoIO", ["I", "O"]],
  ["pactoSN", ["S", "N"]],
  ["pactoMR", ["M", "R", "L"]],
];
const PUNTOS_RETIRADOS = {
  aspas: { coste: 1, tope: 3 },
  alianza: { coste: 1, tope: 3 },
  ahorro: { coste: 2, tope: 2 },
};
const REGLAS_V3 = { granoMinuto: 10, pacto: 0.4, polo: 0.5, rangoMejora: 1.08, formaMejora: 1.25, oroMultiplica: 5, molinoMs: 5000, molinoMinuto: 1 };

export const desbloqueadosV3 = (vida) => ORDEN_CULTIVOS.filter((c) => vida >= VIDA_V3[c]);

function esperaDeCola(tiempos, ritmo) {
  const cortes = (espera) => tiempos.reduce((n, d) => n + 1 / (d + espera), 0);
  if (ritmo === Infinity || cortes(0) <= 1 / ritmo) return 0;
  let [bajo, alto] = [0, ritmo * tiempos.length];
  for (let k = 0; k < 30; k++) {
    const medio = (bajo + alto) / 2;
    if (cortes(medio) > 1 / ritmo) bajo = medio;
    else alto = medio;
  }
  return alto;
}

export function produccionV3(v) {
  const e = {
    ...v,
    rango: v.rango ?? 0,
    formas: v.formas ?? 0,
    mejoras: v.mejoras && typeof v.mejoras === "object" ? v.mejoras : {},
    logros: Array.isArray(v.logros) ? v.logros : [],
    album: v.album && typeof v.album === "object" ? v.album : {},
    parcelas: Array.isArray(v.parcelas) ? v.parcelas : [],
  };
  const nivel = (id) => e.mejoras[id] ?? 0;
  const abono = (1 + 0.08 * nivel("abono")) * 1.5 ** hitos(nivel("abono"));
  const ofrenda = 1 + 0.05 * nivel("ofrenda");
  const lineas = ORDEN_CULTIVOS.reduce((m, c) => {
    const n = nivel(`linea${c}`);
    return m * (1 + 0.01 * n) * 1.15 ** hitos(n);
  }, 1);
  const mult = REGLAS_V3.rangoMejora ** e.rango * REGLAS_V3.formaMejora ** e.formas * abono * ofrenda * lineas * (1 + luzDelLoto(e));
  const molino = REGLAS_V3.molinoMinuto * nivel("molino") * 1.5 ** hitos(nivel("molino"));
  const aspas = 1 + 0.5 * nivel("aspas");
  const giro = (molino * aspas * mult * REGLAS_V3.molinoMs) / MINUTO_ARROZAL;
  const porMolino = (giro * MINUTO_ARROZAL) / REGLAS_V3.molinoMs;
  const ritmo = nivel("resiembra") > 0 ? ritmoVoidy(e) : Infinity;
  if (!(ritmo < Infinity)) return porMolino;
  const pacto = 1 + (REGLAS_V3.pacto + 0.2 * nivel("alianza"));
  const propio = Object.fromEntries(ORDEN_CULTIVOS.map((c) => [c, 1]));
  for (const [id, par] of PACTOS_V3) if (nivel(id)) for (const c of par) propio[c] *= pacto;
  const polo = 1 + (REGLAS_V3.polo + 0.25 * nivel("polaridad"));
  const base = e.parcelas.map(({ c, polo: conPolo }) => PAGO_V3[c] * (conPolo ? polo : 1) * propio[c]);
  const campo = pasivasDe(e, fuerzaPasivas(e), base);
  const vel = efecto(e, "riego");
  const vivas = e.parcelas.flatMap((p, i) => (p.viva ? [i] : []));
  const tiempos = vivas.map((i) => (CULTIVOS[e.parcelas[i].c].min * MINUTO_ARROZAL) / (vel * (1 + campo[i].vel)));
  const espera = esperaDeCola(tiempos, ritmo);
  const nOro = efecto(e, "oro");
  const oro = nOro ? 1 + (REGLAS_V3.oroMultiplica - 1) / nOro : 1;
  const porCampo = vivas.reduce((total, i, k) => {
    const { c, polo: conPolo } = e.parcelas[i];
    const planton = CULTIVOS[c].min * PAGO_V3[c] * REGLAS_V3.granoMinuto * (1 + campo[i].bono) * (conPolo ? polo : 1) * propio[c] * mult;
    return total + (planton * oro * MINUTO_ARROZAL) / (tiempos[k] + espera);
  }, 0);
  return porCampo + porMolino;
}

export function desdeV3(v) {
  if (!v || typeof v !== "object" || !Array.isArray(v.parcelas)) return null;
  if (v.parcelas.length < PARCELAS_INICIO || v.parcelas.length > POSICIONES.length) return null;
  if (![v.t, v.vida, v.grano].every((n) => Number.isFinite(n) && n >= 0)) return null;
  if (v.parcelas.some((p) => !p || !Object.hasOwn(CULTIVOS, p.c))) return null;
  const mejorasV3 = v.mejoras && typeof v.mejoras === "object" ? v.mejoras : {};
  const devueltos = Object.entries(PUNTOS_RETIRADOS).reduce((s, [id, { coste, tope }]) => {
    const n = mejorasV3[id];
    return s + (Number.isInteger(n) && n >= 1 && n <= tope ? (coste * n * (n + 1)) / 2 : 0);
  }, 0);
  const mejoras = Object.fromEntries(Object.entries(mejorasV3).filter(([id]) => Object.hasOwn(MEJORAS, id) && id !== "rango" && id !== "parcela"));
  const parcelas = v.parcelas.map((p) => {
    const copia = { ...p };
    delete copia.gota;
    return copia;
  });
  const resto = { ...v };
  delete resto.molino;
  return {
    ...resto,
    ...edificiosNuevos(),
    terrenos: { casa: parcelas.length },
    version: VERSION_PARTIDA,
    puntos: (Number.isInteger(v.puntos) && v.puntos >= 0 ? v.puntos : 0) + devueltos,
    mejoras,
    parcelas,
    previo: { porMinuto: produccionV3(v), cultivos: desbloqueadosV3(v.vida) },
  };
}
