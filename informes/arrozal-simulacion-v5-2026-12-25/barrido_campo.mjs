import fs from "node:fs";
import { DIA, mediana } from "./comun.mjs";
import { CONFIG_V5 } from "./config_v5.mjs";
import { simulaV5 } from "./economia_v5.mjs";

const mide = (config, etiqueta, estrategia) => {
  const semillas = estrategia === "normal" ? [101, 202, 303] : [101];
  const pares = semillas.map((semilla) => ["optimo", "notocar"].map((modo) => simulaV5({ config, estrategia, modo, dias: 180, semilla }).r));
  const m = (f) => mediana(pares.map(([o, n]) => f(o, n))) ?? NaN;
  const fila = { etiqueta, estrategia };
  for (const d of [14, 30, 45, 90]) {
    fila[`estado${d}`] = m((o, n) => n.fotos[d].campoFijo.optimo / n.fotos[d].campoFijo.notocar).toFixed(2);
    fila[`prod${d}`] = m((o, n) => o.fotos[d].prod / n.fotos[d].prod).toFixed(2);
    fila[`grano${d}`] = m((o, n) => o.fotos[d].historico / n.fotos[d].historico).toFixed(2);
  }
  fila.hollOpt = m((o) => o.hitos.terreno_hollvania / DIA).toFixed(1);
  fila.hollNo = m((o, n) => n.hitos.terreno_hollvania / DIA).toFixed(1);
  return fila;
};

const filas = [];
for (const estrategia of ["normal", "barata", "renta"]) {
  for (const peso of [1, 0.5, 0.25, 0.1]) {
    const menos = structuredClone(CONFIG_V5);
    for (const t of Object.values(menos.terrenos)) t.parte *= peso;
    filas.push(mide(menos, `campo entero al ${peso * 100} %`, estrategia));
  }
  for (const peso of [0.6, 0.4, 0.3, 0.2, 0.1]) {
    filas.push(mide({ ...structuredClone(CONFIG_V5), pesoColocar: peso }, `colocar al ${peso * 100} %`, estrategia));
  }
}
console.table(filas);
fs.writeFileSync(new URL("barrido_campo.json", import.meta.url), JSON.stringify(filas, null, 1));
