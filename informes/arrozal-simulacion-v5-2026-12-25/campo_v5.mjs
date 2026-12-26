import fs from "node:fs";
import { registerHooks } from "node:module";

const AQUI = new URL("./", import.meta.url);
const V4 = new URL("../arrozal-simulacion-v4-2026-12-25/", import.meta.url);

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "./comun.mjs") return { url: new URL("comun.mjs", AQUI).href, shortCircuit: true };
    return next(spec, ctx);
  },
});

const { CONFIG_V4, ORDEN_CULTIVOS } = await import(new URL("config_v4.mjs", V4).href);
const { creaMotorV4 } = await import(new URL("economia_v4.mjs", V4).href);

const cfg = structuredClone(CONFIG_V4);
for (const f of Object.values(cfg.facciones)) {
  f.gpm = 1;
  f.min = 5;
  f.x = 1;
}
cfg.bonoPorLogro = 0;
cfg.escalaTotalEdificios = {};
for (const t of Object.values(cfg.terrenos)) t.mult = 1;
cfg.terrenos.lua.destaca = { S: 1.5 };
cfg.terrenos.orbe.destaca = { C: 1.35 };
cfg.terrenos.deimos.destaca = { I: 1.25 };
cfg.terrenos.deimos.bonoMismaVecina = 0.12;
cfg.terrenos.hollvania.destaca = { R: 1.25, L: 1.25 };
cfg.terrenos.hollvania.plazaMult = 1.5;
cfg.terrenos.hollvania.bordeAyudaMult = 1.5;

const M = creaMotorV4(cfg);
const TAMANOS = [4, 6, 8, 10, 12, 14, 16];
const LINDES = 2;

function mide(tid, n, hay, modo) {
  const e = M.partidaNueva(0);
  for (const c of hay) e.plantas[c] = 1;
  e.mejoras.resiembra = 1;
  e.mejoras.voidy = 10;
  e.mejoras.lindes = LINDES;
  const parcelas = Array.from({ length: n }, () => ({ c: "G", viva: true, ini: 0, lista: 0, gota: 0, polo: false }));
  e.terrenos = { [tid]: { libre: 0, parcelas } };
  if (modo === "optimo") for (const [i, c] of M.optimizaTerreno(e, tid, "optimo")) parcelas[i].c = c;
  if (modo === "tablero") {
    const favorita = Object.keys(cfg.terrenos[tid].destaca ?? {}).find((c) => hay.includes(c)) ?? hay[hay.length - 1];
    parcelas.forEach((p, i) => (p.c = i % 2 ? "G" : favorita));
  }
  if (modo === "igual") parcelas.forEach((p) => (p.c = Object.keys(cfg.terrenos[tid].destaca ?? {}).find((c) => hay.includes(c)) ?? hay[hay.length - 1]));
  const v = (M.mideProduccion(e).campo * 5) / n;
  return { v, parcelas: parcelas.map((p) => p.c).join("") };
}

const tabla = {};
for (const tid of Object.keys(cfg.terrenos)) {
  tabla[tid] = {};
  for (let k = 1; k <= ORDEN_CULTIVOS.length; k++) {
    const hay = ORDEN_CULTIVOS.slice(0, k);
    tabla[tid][k] = {};
    for (const n of TAMANOS) {
      tabla[tid][k][n] = Object.fromEntries(["notocar", "igual", "tablero", "optimo"].map((m) => [m, mide(tid, n, hay, m)]));
    }
  }
  const x = tabla[tid];
  for (const k of [2, 5, 9]) console.log(tid, k, "cultivos", [4, 8, 16].map((n) => `${n}: ` + Object.entries(x[k][n]).map(([m, r]) => `${m} ${r.v.toFixed(2)}`).join(" ")).join(" | "));
  console.log("  ", x[9][16].optimo.parcelas);
}
fs.writeFileSync(new URL("campo_v5.json", AQUI), JSON.stringify(tabla, null, 1));
