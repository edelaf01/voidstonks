import { DIA } from "./comun.mjs";
import { CONFIG_V5 } from "./config_v5.mjs";
import { simulaV5 } from "./economia_v5.mjs";

const filas = [];
for (const [holl, primera, abono] of [[4e17, 100, null], [1.2e17, 115, null], [6e16, 115, null], [6e16, 115, { sube: 5, suma: 0.02, tope: 60 }], [6e16, 115, { sube: 3, suma: 0.015, tope: 90 }]]) {
  const config = structuredClone(CONFIG_V5);
  config.terrenos.hollvania.coste = holl;
  config.terrenos.hollvania.parcela = holl / 8;
  config.acero.primera = primera;
  if (abono) Object.assign(config.abonos, abono);
  for (const estrategia of ["normal", "barata", "renta"]) {
    const { r } = simulaV5({ config, estrategia, dias: 365, semilla: 101 });
    const d = (t) => (t === undefined ? "-" : (t / DIA).toFixed(1));
    filas.push({ holl, primera, abono: abono?.sube ?? 8, estrategia, forma1: d(r.formas[0]), deimos: d(r.hitos.terreno_deimos), hollvania: d(r.hitos.terreno_hollvania), aceros: r.aceros.map((a) => (a.t / DIA).toFixed(0)).join(" "), nov120: d(r.huecoNovedad120), resto: d(r.huecoNovedadResto), L2: d(r.hitos.L2) });
  }
}
console.table(filas);
