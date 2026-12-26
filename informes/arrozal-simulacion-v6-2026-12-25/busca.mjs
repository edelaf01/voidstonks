import fs from "node:fs";
import { DIA, juega, MIN } from "./jugador.mjs";
import { NUMEROS } from "./numeros.mjs";
import { PRUEBA } from "./prueba.mjs";

const [, , fichero, segundos = "50", tamano = "0.25"] = process.argv;
const O = PRUEBA.objetivos;
const TERRENOS = ["lua", "orbe", "deimos", "hollvania"];
const MANDOS = [
  ...["C", "I", "O", "S", "N", "M", "R", "L"].map((c) => `edificios.base.${c}.coste`),
  ...TERRENOS.map((t) => `terrenos.${t}.formas`),
  ...["C", "O", "S", "N", "M", "R", "L"].map((c) => `edificios.base.${c}.porMinuto`),
  "terrenos.casa.parcela",
  ...["manos.porOtro", "pactos.alMenor", "pactos.precio.0", "pactos.precio.1", "campo.peso", "rango.sube", "rango.encareceForma", "rango.coste"],
  ...["forma.suma", "forma.polo", "abonos.sube", "abonos.suma", "acero.divide"],
  ...TERRENOS.map((t) => `terrenos.${t}.coste`),
];
const SUELO = { "rango.sube": 1, "abonos.sube": 1 };
const LIMITES = { "campo.peso": [0.05, 1], "pactos.alMenor": [0.01, 0.06], "abonos.suma": [0.01, 0.03], "forma.polo": [0.2, 1], "forma.suma": [0.31, 1] };

const donde = (n, ruta) => {
  const partes = ruta.split(".");
  return [partes.slice(0, -1).reduce((x, p) => x[p], n), partes.at(-1)];
};
const redondea = (x) => Number(x.toPrecision(2));
const fuera = (x, [a, b]) => (x === undefined ? 1.5 : Math.max(0, Math.log(a / x), Math.log(x / b)));

const faltas = (r) => {
  const primero = r.aceros[0]?.t;
  const f = {
    corpus: Math.max(0, r.hitos.C / MIN / O.corpusMin - 1),
    infestado: Math.max(0, r.hitos.I / MIN / O.infestadoMin - 1),
    forma: fuera(r.formas[0] && r.formas[0] / DIA, [O.forma[0] * 1.02, O.forma[1] * 0.99]),
    hollvania: fuera(r.hitos.terreno_hollvania && r.hitos.terreno_hollvania / DIA, [O.hollvania[0] * 1.02, O.hollvania[1] * 0.99]),
    acero: fuera(primero && primero / DIA, [O.acero[0] * 1.02, O.acero[1] * 0.99]),
    hueco: Math.max(0, r.hueco / DIA / O.huecoNovedad - 1),
    compras: Math.max(0, 1 - r.porDia[29] / O.comprasDia30) * 0.3,
    vueltas: r.vueltas.length < 2 ? 1 : 0,
  };
  for (const c of ["G", "C", "I"]) f[c] = Math.max(0, 1 - r.fotos[14].cuota[c] / (O.cuotaDia14 * 1.2)) * 0.7;
  r.vueltas.forEach((x, i) => {
    if (i) f.vueltas += Math.max(0, x / r.vueltas[i - 1] - 0.99);
    f.vueltas += Math.max(0, 1 - x / O.vueltaMinima);
  });
  if (r.vueltas.length) f.vueltas += 0.5 * Math.max(0, (PRUEBA.dias - r.aceros.at(-1).t / DIA) / r.vueltas.at(-1) - 1);
  return f;
};

const mide = (numeros, corte) => {
  const p = { nota: 0, detalle: {}, numeros };
  if (TERRENOS.some((t, i) => i && numeros.terrenos[t].formas <= numeros.terrenos[TERRENOS[i - 1]].formas)) return { ...p, nota: Infinity };
  const apunta = (id, f) => {
    p.detalle[id] = f;
    p.nota += Object.values(f).reduce((a, b) => a + b, 0);
    return p.nota < corte;
  };
  const tarda = numeros.orden.map((c) => numeros.edificios.base[c].coste / numeros.edificios.base[c].porMinuto);
  const escalon = tarda.slice(1).reduce((s, x, i) => s + 0.3 * Math.max(0, Math.log(tarda[i] / x), Math.log(x / tarda[i] / 40)), 0);
  if (!apunta("precios", { escalon })) return p;
  const optimo = juega({ numeros, prueba: PRUEBA });
  if (!apunta("normal", faltas(optimo))) return p;
  for (const semilla of PRUEBA.semillas.slice(1)) if (!apunta(`normal ${semilla}`, faltas(juega({ numeros, prueba: PRUEBA, semilla })))) return p;
  for (const estrategia of ["barata", "renta"]) if (!apunta(estrategia, faltas(juega({ numeros, prueba: PRUEBA, estrategia })))) return p;
  const quieto = juega({ numeros, prueba: PRUEBA, modo: "notocar", dias: 90 });
  const dias = (quieto.hitos.terreno_hollvania - optimo.hitos.terreno_hollvania) / DIA;
  apunta("campo", { adelanto: Number.isFinite(dias) ? Math.max(0, (O.adelantoCampo[0] + 1 - dias) / 4, (dias - O.adelantoCampo[1] + 1) / 8) : 1 });
  return p;
};

const hasta = Date.now() + Number(segundos) * 1000;
const guardado = fs.existsSync(fichero) ? JSON.parse(fs.readFileSync(fichero, "utf8")) : { valores: {}, pruebas: 0 };
const base = structuredClone(NUMEROS);
for (const [ruta, v] of Object.entries(guardado.valores)) {
  const [x, k] = donde(base, ruta);
  x[k] = v;
}
const normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
let mejor = mide(base, Infinity);
let actual = mejor;
let pruebas = 1;
console.log("salida", mejor.nota.toFixed(3));
while (Date.now() < hasta) {
  const n = structuredClone(actual.numeros);
  const cuantos = 1 + Math.floor(Math.random() * 4);
  for (let i = 0; i < cuantos; i++) {
    const ruta = MANDOS[Math.floor(Math.random() * MANDOS.length)];
    const [x, k] = donde(n, ruta);
    if (k === "formas") {
      x[k] = Math.max(1, x[k] + (Math.random() < 0.5 ? -1 : 1));
      continue;
    }
    const suelo = SUELO[ruta] ?? 0;
    const grande = /coste|divide|precio/.test(ruta) ? 2.5 : 1;
    const [a, b] = LIMITES[ruta] ?? [0, Infinity];
    x[k] = suelo + redondea((x[k] - suelo) * Math.exp(normal() * Number(tamano) * grande));
    x[k] = Math.min(b, Math.max(a, x[k]));
    if (ruta.startsWith("terrenos") && k === "coste") x.parcela = redondea(x.coste / 8);
  }
  const corte = actual.nota - 0.06 * Math.log(1 - Math.random());
  const p = mide(n, corte);
  pruebas++;
  if (p.nota < corte) actual = p;
  if (p.nota < mejor.nota) mejor = p;
}
const valores = {};
for (const ruta of [...MANDOS, ...TERRENOS.flatMap((t) => [`terrenos.${t}.parcela`])]) {
  const [x, k] = donde(mejor.numeros, ruta);
  if (x[k] !== undefined) valores[ruta] = x[k];
}
fs.writeFileSync(fichero, JSON.stringify({ valores, pruebas: guardado.pruebas + pruebas, nota: mejor.nota }, null, 1));
console.log(pruebas, "pruebas, nota", mejor.nota.toFixed(3));
for (const [id, f] of Object.entries(mejor.detalle)) console.log(id, Object.entries(f).filter(([, v]) => v > 0.001).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ") || "todo cumple");
