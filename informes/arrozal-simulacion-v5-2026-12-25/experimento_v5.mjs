import fs from "node:fs";
import { DIA, fmtNum, fmtTiempo, mediana, MIN } from "./comun.mjs";
import { CONFIG_V5, ORDEN } from "./config_v5.mjs";
import { simulaV5 } from "./economia_v5.mjs";

const SEMILLAS = [101, 202, 303];
const DIAS = 365;
const TERRENOS = ["lua", "orbe", "deimos", "hollvania"];
const conFisura = structuredClone(CONFIG_V5);
conFisura.fisura.activa = true;

const corre = (opciones) => SEMILLAS.map((semilla) => simulaV5({ config: CONFIG_V5, dias: DIAS, semilla, ...opciones }).r);
const med = (l, f) => mediana(l.map(f));
const rango = (l, f, fmt) => {
  const v = l.map(f);
  if (v.some((x) => x === undefined || x === null)) return "no llega";
  const [a, m, b] = [Math.min(...v), mediana(v), Math.max(...v)].map(fmt);
  return a === b ? m : `${m} (${a} a ${b})`;
};
const pct = (x) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const veces = (x) => `x${x.toFixed(2).replace(".", ",")}`;

const casos = {
  normal: corre({ perfil: "normal", estrategia: "normal" }),
  barata: corre({ perfil: "normal", estrategia: "barata" }),
  renta: corre({ perfil: "normal", estrategia: "renta" }),
  activo: corre({ perfil: "activo" }),
  casual: corre({ perfil: "casual" }),
  ausente: corre({ perfil: "ausente" }),
};
const fisura = Object.fromEntries(["normal", "activo", "casual", "ausente"].map((p) => [p, corre({ perfil: p, config: conFisura })]));

const out = ["# Resultados v5", "", `Semillas ${SEMILLAS.join(", ")}; ${DIAS} días. Mediana y, si cambia, mínimo a máximo.`, ""];
const tabla = (cab, filas) => out.push(`| ${cab.join(" | ")} |`, `|${cab.map(() => "---").join("|")}|`, ...filas.map((f) => `| ${f.join(" | ")} |`), "");

const nombres = Object.keys(casos);
out.push("## Hitos sin fisura", "");
tabla(["Hito", ...nombres], [
  ...ORDEN.slice(1).map((c) => [`Edificio ${c}`, ...nombres.map((n) => rango(casos[n], (r) => r.hitos[c], fmtTiempo))]),
  ...TERRENOS.map((t) => [`Terreno ${t}`, ...nombres.map((n) => rango(casos[n], (r) => r.hitos[`terreno_${t}`], fmtTiempo))]),
  ["Forma 1", ...nombres.map((n) => rango(casos[n], (r) => r.formas[0], fmtTiempo))],
  ["Forma 12", ...nombres.map((n) => rango(casos[n], (r) => r.formas[11], fmtTiempo))],
  ["Formas al año", ...nombres.map((n) => rango(casos[n], (r) => r.formas.length, String))],
  ...[0, 1, 2, 3, 4, 5].map((i) => [`Acero ${i + 1}`, ...nombres.map((n) => rango(casos[n], (r) => r.aceros[i]?.t, fmtTiempo))]),
  ["Aceros al año", ...nombres.map((n) => rango(casos[n], (r) => r.aceros.length, String))],
]);

out.push("## Huecos", "");
tabla(["Medida", ...nombres], [
  ["Mayor rato entre dos compras", ...nombres.map((n) => rango(casos[n], (r) => r.huecoCompra, fmtTiempo))],
  ["Visitas sin comprar nada", ...nombres.map((n) => rango(casos[n], (r) => r.sesionesVacias / r.sesiones, pct))],
  ["Mayor rato sin novedad, días 0 a 120", ...nombres.map((n) => rango(casos[n], (r) => r.huecoNovedad120, fmtTiempo))],
  ["Mayor rato sin novedad, días 120 a 365", ...nombres.map((n) => rango(casos[n], (r) => r.huecoNovedadResto, fmtTiempo))],
  ["Compras el día 30", ...nombres.map((n) => rango(casos[n], (r) => r.porDia[29], String))],
]);

out.push("## Reparto de la producción por edificio, jugador normal, sin fisura", "", "Cada casilla: lo que produce / lo que se perdería sin él.", "");
const dias = [3, 14, 30, 45, 60, 90, 120, 180, 365];
tabla(["Edificio", ...dias.map((d) => `día ${d}`)], ORDEN.map((c) => [c, ...dias.map((d) => `${pct(med(casos.normal, (r) => r.fotos[d].reparto[c]))} / ${pct(med(casos.normal, (r) => r.fotos[d].aporta[c]))}`)]));

const campoModos = Object.fromEntries(["notocar", "igual", "tablero", "optimo"].map((modo) => [modo, corre({ modo, dias: 180 })]));
const campoBarata = Object.fromEntries(["notocar", "optimo"].map((modo) => [modo, corre({ modo, dias: 180, estrategia: "barata" })]));
const campoRenta = Object.fromEntries(["notocar", "optimo"].map((modo) => [modo, corre({ modo, dias: 180, estrategia: "renta" })]));
const ratio = (a, b, d, f = "prod") => SEMILLAS.map((_, i) => a[i].fotos[d][f] / b[i].fotos[d][f]);
const fmtRatios = (l) => rango(l, (x) => x, veces);
const dCampo = [3, 7, 14, 30, 45, 60, 90, 120, 180];
out.push("## Campo", "");
tabla(["Medida", ...dCampo.map((d) => `día ${d}`)], [
  ["Mismo estado: óptimo entre no tocar", ...dCampo.map((d) => veces(med(casos.normal, (r) => r.fotos[d].campoFijo.optimo / r.fotos[d].campoFijo.notocar)))],
  ["Mismo estado: óptimo entre normal", ...dCampo.map((d) => veces(med(casos.normal, (r) => r.fotos[d].campoFijo.optimo / r.fotos[d].campoFijo.tablero)))],
  ["Partidas enteras: óptimo entre no tocar", ...dCampo.map((d) => fmtRatios(ratio(campoModos.optimo, campoModos.notocar, d)))],
  ["Partidas enteras: óptimo entre normal", ...dCampo.map((d) => fmtRatios(ratio(campoModos.optimo, campoModos.tablero, d)))],
  ["Grano total cosechado: óptimo entre normal", ...dCampo.map((d) => fmtRatios(ratio(campoModos.optimo, campoModos.tablero, d, "historico")))],
  ["Grano total cosechado: óptimo entre no tocar", ...dCampo.map((d) => fmtRatios(ratio(campoModos.optimo, campoModos.notocar, d, "historico")))],
  ["Barata, partidas enteras: óptimo entre no tocar", ...dCampo.map((d) => fmtRatios(ratio(campoBarata.optimo, campoBarata.notocar, d)))],
  ["Renta, partidas enteras: óptimo entre no tocar", ...dCampo.map((d) => fmtRatios(ratio(campoRenta.optimo, campoRenta.notocar, d)))],
]);
out.push("Adelanto en días del jugador que coloca bien el campo:", "");
tabla(["Hito", "no tocar", "todo igual", "tablero sencillo", "óptimo"], [
  ...TERRENOS.map((t) => [t, ...["notocar", "igual", "tablero", "optimo"].map((m) => rango(campoModos[m], (r) => r.hitos[`terreno_${t}`], fmtTiempo))]),
  ["Forma 1", ...["notocar", "igual", "tablero", "optimo"].map((m) => rango(campoModos[m], (r) => r.formas[0], fmtTiempo))],
  ["Acero 1", ...["notocar", "igual", "tablero", "optimo"].map((m) => rango(campoModos[m], (r) => r.aceros[0]?.t, fmtTiempo))],
]);

out.push("## Con fisura (x7 durante 60 s, una cada 5 min de presencia, se cogen el 85 %)", "");
const pf = Object.keys(fisura);
tabla(["Medida", ...pf.flatMap((p) => [`${p} sin`, `${p} con`])], [
  ...[["Edificio O", (r) => r.hitos.O], ["Edificio S", (r) => r.hitos.S], ["Edificio N", (r) => r.hitos.N], ["Forma 1", (r) => r.formas[0]], ["Lua", (r) => r.hitos.terreno_lua], ["Hollvania", (r) => r.hitos.terreno_hollvania], ["Acero 1", (r) => r.aceros[0]?.t], ["Edificio L2", (r) => r.hitos.L2]].map(([t, f]) => [t, ...pf.flatMap((p) => [rango(casos[p], f, fmtTiempo), rango(fisura[p], f, fmtTiempo)])]),
  ["Grano a 30 días", ...pf.flatMap((p) => [fmtNum(med(casos[p], (r) => r.fotos[30].historico)), fmtNum(med(fisura[p], (r) => r.fotos[30].historico))])],
  ["Parte del grano que da la fisura", ...pf.flatMap((p) => ["-", pct(med(fisura[p], (r) => r.origen.fisura / Object.values(r.origen).reduce((a, b) => a + b, 0)))])],
  ["Parte ganada estando fuera", ...pf.flatMap((p) => [casos[p], fisura[p]].map((l) => pct(med(l, (r) => r.origen.ausente / Object.values(r.origen).reduce((a, b) => a + b, 0)))))],
]);

const e3 = ["normal", "barata", "renta"];
const todos = (f) => e3.every((n) => casos[n].every(f));
const vueltas = (r) => r.aceros.map((a, i) => a.t - (i ? r.aceros[i - 1].t : 0));
const entre = (x, a, b) => x !== undefined && x >= a * DIA && x <= b * DIA;
const cadaUna = (f) => e3.map((n) => f(casos[n]));
const r14 = { normal: ratio(campoModos.optimo, campoModos.notocar, 14), barata: ratio(campoBarata.optimo, campoBarata.notocar, 14), renta: ratio(campoRenta.optimo, campoRenta.notocar, 14) };
const r45 = { normal: ratio(campoModos.optimo, campoModos.notocar, 45), barata: ratio(campoBarata.optimo, campoBarata.notocar, 45), renta: ratio(campoRenta.optimo, campoRenta.notocar, 45) };
const vueltas45 = { normal: campoModos, barata: campoBarata, renta: campoRenta };
const mismaVuelta45 = e3.every((n) => SEMILLAS.every((_, i) => vueltas45[n].optimo[i].fotos[45].vueltas === vueltas45[n].notocar[i].fotos[45].vueltas));
const g45 = Object.fromEntries(e3.map((n) => [n, ratio(vueltas45[n].optimo, vueltas45[n].notocar, 45, "historico")]));
const campoTabla = JSON.parse(fs.readFileSync(new URL("campo_v5.json", import.meta.url), "utf8"));
const firmas = new Set(Object.values(campoTabla).map((t) => [...t[9][16].optimo.parcelas].sort().join("")));
const objetivos = [
  ["Corpus en 4 min o menos", ...cadaUna((l) => rango(l, (r) => r.hitos.C, fmtTiempo)), todos((r) => r.hitos.C <= 4 * MIN)],
  ["Infestados en 18 min o menos", ...cadaUna((l) => rango(l, (r) => r.hitos.I, fmtTiempo)), todos((r) => r.hitos.I <= 18 * MIN)],
  ["Primera Forma entre 2 y 5 días", ...cadaUna((l) => rango(l, (r) => r.formas[0], fmtTiempo)), todos((r) => entre(r.formas[0], 2, 5))],
  ...["G", "C", "I"].map((c) => [`Día 14: ${c} produce el 5 % o más`, ...cadaUna((l) => rango(l, (r) => r.fotos[14].reparto[c], pct)), todos((r) => r.fotos[14].reparto[c] >= 0.05)]),
  ["Día 30: 5 compras o más", ...cadaUna((l) => rango(l, (r) => r.porDia[29], String)), todos((r) => r.porDia[29] >= 5)],
  ["Hollvania entre los días 30 y 50", ...cadaUna((l) => rango(l, (r) => r.hitos.terreno_hollvania, fmtTiempo)), todos((r) => entre(r.hitos.terreno_hollvania, 30, 50))],
  ["Primer Camino de Acero entre los días 45 y 70", ...cadaUna((l) => rango(l, (r) => r.aceros[0]?.t, fmtTiempo)), todos((r) => entre(r.aceros[0]?.t, 45, 70))],
  ["Vueltas siguientes más cortas y de 7 días o más", ...cadaUna((l) => vueltas(l[0]).map((x) => (x / DIA).toFixed(0)).join(", ")), todos((r) => vueltas(r).every((x, i, a) => x >= 7 * DIA && (!i || x < a[i - 1])))],
  ["Sin tramos de más de 3 días sin novedad hasta el 120", ...cadaUna((l) => rango(l, (r) => r.huecoNovedad120, fmtTiempo)), todos((r) => r.huecoNovedad120 <= 3 * DIA)],
  ["Campo óptimo entre no tocar, de x1,8 a x3 (día 14)", ...e3.map((n) => fmtRatios(r14[n])), e3.every((n) => r14[n].every((x) => x >= 1.8 && x <= 3))],
  ["Campo óptimo entre no tocar, producción, x3 o menos (día 45)", ...e3.map((n) => fmtRatios(r45[n])), mismaVuelta45 ? e3.every((n) => r45[n].every((x) => x <= 3)) : null],
  ["Campo óptimo entre no tocar, grano total, x3 o menos (día 45)", ...e3.map((n) => fmtRatios(g45[n])), e3.every((n) => g45[n].every((x) => x <= 3))],
  ["Cinco terrenos con mejores campos distintos", ...e3.map(() => `${firmas.size} de 5`), firmas.size === 5],
  ["Sin números rotos", ...cadaUna((l) => fmtNum(Math.max(...l.map((r) => r.maximo)))), todos((r) => !r.malo)],
];
out.push("## Objetivos de la v4, sin cambiar el criterio", "");
tabla(["Objetivo", ...e3, "Resultado"], objetivos.map((o) => [...o.slice(0, 4), o[4] === null ? "No comparable: uno ya reinició" : o[4] ? "Cumple" : "NO cumple"]));

fs.writeFileSync(new URL("resultados_v5.md", import.meta.url), out.join("\n"));
fs.writeFileSync(new URL("resultados_v5.json", import.meta.url), JSON.stringify({ casos, fisura, objetivos }, null, 0));
console.log(out.slice(out.indexOf("## Objetivos de la v4, sin cambiar el criterio")).join("\n"));
