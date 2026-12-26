import { DIA, juega, MIN } from "./jugador.mjs";
import { NUMEROS } from "./numeros.mjs";
import { PRUEBA } from "./prueba.mjs";

const cambios = process.argv[2] ? JSON.parse(process.argv[2]) : {};
const numeros = structuredClone(NUMEROS);
const prueba = structuredClone(PRUEBA);
for (const [ruta, valor] of Object.entries(cambios)) {
  const partes = ruta.split(".");
  let x = partes[0] === "reinicio" ? prueba : numeros;
  if (partes[0] === "porCoste") {
    for (const [c, k] of Object.entries(valor)) numeros.edificios.base[c].coste *= k;
    continue;
  }
  for (const p of partes.slice(0, -1)) x = x[p];
  x[partes.at(-1)] = valor;
}
const d = (x) => (x === undefined ? "-" : (x / DIA).toFixed(1));
const pct = (x) => (x * 100).toFixed(1);
const filas = [];
const casos = [["normal", "normal"], ["normal", "barata"], ["normal", "renta"], ["activo", "normal"], ["casual", "normal"], ["ausente", "normal"]].slice(0, process.argv[4] ? 3 : 6);
for (const [perfil, estrategia] of casos) {
  for (const modo of estrategia === "normal" && perfil === "normal" ? ["optimo", "notocar"] : ["optimo"]) {
    const r = juega({ numeros, prueba, perfil, estrategia, modo, fisura: process.argv[3] !== "sin" });
    filas.push({ caso: `${perfil} ${estrategia} ${modo}`, C: (r.hitos.C / MIN).toFixed(1), I: (r.hitos.I / MIN).toFixed(1), forma: d(r.formas[0]), R: d(r.hitos.R), L: d(r.hitos.L), G14: pct(r.fotos[14].cuota.G), C14: pct(r.fotos[14].cuota.C), I14: pct(r.fotos[14].cuota.I), lua: d(r.hitos.terreno_lua), orbe: d(r.hitos.terreno_orbe), dei: d(r.hitos.terreno_deimos), hol: d(r.hitos.terreno_hollvania), vueltas: r.vueltas.map((x) => x.toFixed(0)).join(" "), hueco: d(r.hueco), tarde: d(r.huecoTarde), d30: r.porDia[29], v45: r.fotos[45].historico.toExponential(1), F: r.fotos[45].formas, E: r.fotos[180].esencia });
  }
}
console.table(filas);
