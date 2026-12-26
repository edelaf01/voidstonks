import crypto from "node:crypto";
import fs from "node:fs";
import { DIA, juega, MIN } from "./jugador.mjs";
import { NUMEROS } from "./numeros.mjs";
import { PRUEBA } from "./prueba.mjs";

const O = PRUEBA.objetivos;
const JSON_SALIDA = new URL("./resultados.json", import.meta.url);
const MD_SALIDA = new URL("./resultados.md", import.meta.url);
const codigo = ["economia.mjs", "jugador.mjs"].map((f) => fs.readFileSync(new URL(f, import.meta.url), "utf8")).join("");
const clave = crypto.createHash("sha1").update(JSON.stringify([NUMEROS, PRUEBA]) + codigo).digest("hex");
const semillaAjuste = PRUEBA.semillas[0];
const NUEVAS = [404, 505, 606];

const casos = [];
const caso = (grupo, x) => casos.push({ id: [grupo, x.perfil ?? "normal", x.estrategia ?? "normal", x.modo ?? "optimo", x.semilla ?? semillaAjuste].join("|"), grupo, x });
for (const grupo of ["con", "sin"]) {
  const fisura = grupo === "con";
  for (const semilla of PRUEBA.semillas) caso(grupo, { fisura, semilla });
  for (const estrategia of ["barata", "renta"]) caso(grupo, { fisura, estrategia });
}
for (const semilla of NUEVAS) caso("con", { semilla });
for (const perfil of ["activo", "casual", "ausente"]) for (const semilla of PRUEBA.semillas) caso("con", { perfil, semilla });
for (const modo of ["notocar", "igual", "tablero"]) for (const semilla of [...PRUEBA.semillas, ...NUEVAS]) caso("con", { modo, semilla });
for (const estrategia of ["normal", "barata", "renta"]) caso("largo", { estrategia, dias: 365 });
for (const semilla of PRUEBA.semillas) caso("suave", { semilla, dias: 10 });

const guardado = fs.existsSync(JSON_SALIDA) ? JSON.parse(fs.readFileSync(JSON_SALIDA, "utf8")) : {};
const partidas = guardado.clave === clave ? guardado.partidas : {};
const hasta = Date.now() + 55000;
let faltan = 0;
for (const { id, grupo, x } of casos) {
  if (partidas[id]) continue;
  if (Date.now() > hasta) {
    faltan++;
    continue;
  }
  const numeros = structuredClone(NUMEROS);
  if (grupo === "suave") numeros.fisura.efectos.sobrecarga.mult = 4;
  partidas[id] = juega({ ...x, numeros, prueba: PRUEBA });
}
fs.writeFileSync(JSON_SALIDA, JSON.stringify({ clave, partidas }));
if (faltan) {
  console.log("faltan", faltan);
  process.exit();
}

const de = (grupo, perfil = "normal", estrategia = "normal", modo = "optimo", semillas = PRUEBA.semillas) => semillas.map((s) => partidas[[grupo, perfil, estrategia, modo, s].join("|")]).filter(Boolean);
const dias = (x) => (x === undefined || x === null ? "no llega" : (x / DIA).toFixed(1));
const pct = (x) => (x * 100).toFixed(1);
const media = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const rango = (l, f) => {
  if (l.some((x) => x === undefined || Number.isNaN(x))) return `${l.filter((x) => x !== undefined).map(f).join(" / ") || "no llega"}*`;
  const [a, b] = [f(Math.min(...l)), f(Math.max(...l))];
  return a === b ? a : `${a}-${b}`;
};
const uno = (x) => x.toFixed(1);
const enDias = (l) => rango(l.map((x) => (x === undefined ? undefined : x / DIA)), uno);
const tabla = (cabeza, filas) => [`| ${cabeza.join(" | ")} |`, `|${cabeza.map(() => "---").join("|")}|`, ...filas.map((f) => `| ${f.join(" | ")} |`), ""].join("\n");
const entre = (x, [a, b]) => x >= a && x <= b;
const TERRENOS = Object.keys(NUMEROS.terrenos).slice(1);

const OBJETIVOS = [
  ["Corpus en 4 min o menos", (r) => r.hitos.C / MIN <= O.corpusMin, (l) => rango(l.map((r) => r.hitos.C / MIN), uno)],
  ["Infestado en 18 min o menos", (r) => r.hitos.I / MIN <= O.infestadoMin, (l) => rango(l.map((r) => r.hitos.I / MIN), uno)],
  ["Primera Forma, día 2 a 5", (r) => entre(r.formas[0] / DIA, O.forma), (l) => enDias(l.map((r) => r.formas[0]))],
  ...["G", "C", "I"].map((c) => [`${{ G: "Grineer", C: "Corpus", I: "Infestado" }[c]} al día 14, 5 % o más`, (r) => r.fotos[14].cuota[c] >= O.cuotaDia14, (l) => rango(l.map((r) => r.fotos[14].cuota[c] * 100), uno)]),
  ["Día 30, 5 compras o más", (r) => r.porDia[29] >= O.comprasDia30, (l) => rango(l.map((r) => r.porDia[29]), String)],
  ["Hollvania, día 30 a 50", (r) => entre(r.hitos.terreno_hollvania / DIA, O.hollvania), (l) => enDias(l.map((r) => r.hitos.terreno_hollvania))],
  ["Primer Acero, día 45 a 70", (r) => entre(r.aceros[0]?.t / DIA, O.acero), (l) => enDias(l.map((r) => r.aceros[0]?.t))],
  ["Dos vueltas o más, todas de 7 días o más", (r) => r.vueltas.length >= 2 && r.vueltas.every((x) => x >= O.vueltaMinima), (l) => rango(l.map((r) => r.vueltas.length), String) + " vueltas"],
  ["Cada vuelta más corta que la anterior", (r) => r.vueltas.every((x, i) => !i || x < r.vueltas[i - 1]), (l) => l.map((r) => r.vueltas.map((x) => x.toFixed(0)).join(" ")).join(" / ")],
  ["Sin huecos de más de 3 días hasta el 120", (r) => r.hueco / DIA <= O.huecoNovedad, (l) => enDias(l.map((r) => r.hueco))],
  ["Sin números rotos en 180 días", (r) => !r.malo && Number.isFinite(r.maximo), (l) => (l.some((r) => r.malo) ? "rotos" : "bien")],
];
const ESTRATEGIAS = ["normal", "barata", "renta"];
const partes = ["# Resultados de la simulación v6\n"];
for (const [grupo, titulo] of [["con", "con fisura"], ["sin", "sin fisura"]]) {
  partes.push(`## Objetivos, ${titulo}\n`, tabla(["Objetivo", ...ESTRATEGIAS, "Cumple"], OBJETIVOS.map(([nombre, vale, dice]) => {
    const grupos = ESTRATEGIAS.map((s) => de(grupo, "normal", s));
    return [nombre, ...grupos.map(dice), grupos.every((l) => l.every(vale)) ? "sí" : `no: ${ESTRATEGIAS.filter((_, i) => !grupos[i].every(vale)).join(", ")}`];
  })));
}
const nuevas = de("con", "normal", "normal", "optimo", NUEVAS);
partes.push("## Jugador normal con tres semillas que no se usaron al ajustar\n", tabla(["Objetivo", "Valor", "Cumple"], OBJETIVOS.map(([nombre, vale, dice]) => [nombre, dice(nuevas), nuevas.every(vale) ? "sí" : "no"])));

const semillas = [...PRUEBA.semillas, ...NUEVAS];
const optimas = de("con", "normal", "normal", "optimo", semillas);
partes.push("## Días que se adelanta por colocar el campo\n", tabla(["Campo", "Hollvania", "Primer Acero", "Días por detrás del óptimo, Hollvania", "Días por detrás, Acero"], ["optimo", "tablero", "igual", "notocar"].map((modo) => {
  const l = de("con", "normal", "normal", modo, semillas);
  const atras = (f) => rango(l.map((r, i) => (f(r) - f(optimas[i])) / DIA), uno);
  return [modo, enDias(l.map((r) => r.hitos.terreno_hollvania)), enDias(l.map((r) => r.aceros[0]?.t)), atras((r) => r.hitos.terreno_hollvania), atras((r) => r.aceros[0]?.t)];
})));
const campo = JSON.parse(fs.readFileSync(new URL("../arrozal-simulacion-v5-2026-12-25/campo_v5.json", import.meta.url), "utf8"));
const firmas = Object.keys(NUMEROS.terrenos).map((t) => JSON.stringify(campo[t][9][16].optimo.parcelas));
partes.push(`Terrenos con campo óptimo distinto: ${new Set(firmas).size} de ${firmas.length}.\n`);

const perfiles = Object.keys(PRUEBA.perfiles);
partes.push("## Perfiles, estrategia normal\n", tabla(["Perfil", "Forma 1", ...TERRENOS, "Acero", "Vueltas", "Visitas sin compra"], perfiles.map((p) => {
  const l = de("con", p);
  return [p, enDias(l.map((r) => r.formas[0])), ...TERRENOS.map((t) => enDias(l.map((r) => r.hitos[`terreno_${t}`]))), enDias(l.map((r) => r.aceros[0]?.t)), l[0].vueltas.map((x) => x.toFixed(0)).join(" "), `${pct(media(l.map((r) => r.vacias)))} %`];
})));

for (const dia of [14, 30, 60]) {
  for (const s of ESTRATEGIAS) {
    const l = de("con", "normal", s);
    partes.push(`### Día ${dia}, ${s}: parte de la producción que sale de cada edificio, y lo que se perdería sin él\n`, tabla(["", ...NUMEROS.orden], [
      ["Produce %", ...NUMEROS.orden.map((c) => pct(media(l.map((r) => r.fotos[dia].cuota[c]))))],
      ["Sin él se pierde %", ...NUMEROS.orden.map((c) => pct(media(l.map((r) => r.fotos[dia].aporta[c]))))],
      ["Unidades", ...NUMEROS.orden.map((c) => media(l.map((r) => r.fotos[dia].n[c])).toFixed(0))],
    ]));
  }
}

const largos = ESTRATEGIAS.map((s) => [s, partidas[["largo", "normal", s, "optimo", semillaAjuste].join("|")]]);
partes.push("## Huecos sin novedades y vueltas, a 180 y 365 días\n", tabla(["Estrategia", "Hueco hasta 120", "Hueco 120-180", "Hueco 120-365", "Nunca visto hasta 120", "Nunca visto 120-365", "Vueltas en 365 días"], largos.map(([s, r]) => [s, enDias(de("con", "normal", s).map((x) => x.hueco)), enDias(de("con", "normal", s).map((x) => x.huecoTarde)), dias(r.huecoTarde), dias(r.huecoPrimeras), dias(r.huecoPrimerasTarde), r.vueltas.map((x) => x.toFixed(0)).join(" ")])));

partes.push("## Con y sin fisura, jugador normal\n", tabla(["", "Con", "Sin", "Con / sin"], [
  ...[1, 7, 30, 60, 180].map((d) => {
    const [a, b] = ["con", "sin"].map((g) => media(de(g).map((r) => r.fotos[d].historico)));
    return [`Grano total al día ${d}`, a.toExponential(1), b.toExponential(1), (a / b).toFixed(2)];
  }),
  ["Hollvania, día", enDias(de("con").map((r) => r.hitos.terreno_hollvania)), enDias(de("sin").map((r) => r.hitos.terreno_hollvania)), ""],
  ["Primer Acero, día", enDias(de("con").map((r) => r.aceros[0]?.t)), enDias(de("sin").map((r) => r.aceros[0]?.t)), ""],
]));
const origen = (r) => {
  const total = Object.values(r.origen).reduce((a, b) => a + b, 0);
  return Object.values(r.origen).map((x) => pct(x / total));
};
partes.push("### De dónde sale el grano en 180 días, en %\n", tabla(["Perfil", ...Object.keys(optimas[0].origen)], perfiles.map((p) => [p, ...origen(de("con", p)[0])])));
const suaves = de("suave");
partes.push("### Sobrecarga por 7 o por 4\n", tabla(["", "x7", "x4"], [["Primera Forma, día", enDias(de("con").map((r) => r.formas[0])), enDias(suaves.map((r) => r.formas[0]))], ["Grano total al día 1", ...[de("con"), suaves].map((l) => media(l.map((r) => r.fotos[1].historico)).toExponential(1))]]));

partes.push("## Ritmo del jugador normal, semilla 101\n", tabla(["Día", "Producción/min", "Formas", "Rango", "Abonos", "Pactos", "Logros", "Casillas", "Luz", "Esencia", "Vueltas"], Object.entries(largos[0][1].fotos).map(([d, f]) => [d, f.prod.toExponential(1), f.formas, f.rango, f.abonos, f.pactos, f.logros, f.casillas, f.luz.toFixed(2), f.esencia, f.vueltas])));
partes.push("### Primer día de cada edificio\n", tabla(["Estrategia", ...NUMEROS.orden], ESTRATEGIAS.map((s) => [s, ...NUMEROS.orden.map((c) => enDias(de("con", "normal", s).map((r) => r.hitos[c])))])));
fs.writeFileSync(MD_SALIDA, partes.join("\n"));
console.log("hecho");
