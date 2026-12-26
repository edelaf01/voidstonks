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

const { CONFIG_V4 } = await import(new URL("config_v4.mjs", V4).href);
const { simulaV4 } = await import(new URL("economia_v4.mjs", V4).href);

const clona = () => structuredClone(CONFIG_V4);

const variantes = {
  base: clona(),
  sinDestacas: (() => {
    const c = clona();
    for (const t of Object.values(c.terrenos)) {
      t.destaca = null;
      t.mult = 1;
      if (t.plazaMult) t.plazaMult = 1;
      if (t.bonoMismaVecina) t.bonoMismaVecina = 0;
    }
    return c;
  })(),
  sinEscalaTotal: (() => {
    const c = clona();
    c.escalaTotalEdificios = { G: 0, C: 0, I: 0 };
    return c;
  })(),
  campoDecima: (() => {
    const c = clona();
    for (const f of Object.values(c.facciones)) f.x /= 10;
    return c;
  })(),
};

const DIAS = [14, 30, 45];
const salida = [];

function mideCon(M, e, elige) {
  const copia = M.clona(e);
  for (const tid of M.terrenosActivos(copia)) {
    copia.terrenos[tid].parcelas.forEach((p) => {
      p.c = elige(tid);
      p.viva = true;
    });
  }
  return M.mideProduccion(copia).total;
}

for (const [nombre, config] of Object.entries(variantes)) {
  for (const dias of DIAS) {
    const opt = simulaV4({ config, estrategia: "normal", campoModo: "optimo", dias, semilla: 101 });
    const nt = simulaV4({ config, estrategia: "normal", campoModo: "notocar", dias, semilla: 101 });
    const po = opt.M.mideProduccion(opt.e);
    const pn = nt.M.mideProduccion(nt.e);
    const todoG = mideCon(opt.M, opt.e, () => "G");
    const mejorMono = Math.max(...opt.M.plantables(opt.e).map((c) => mideCon(opt.M, opt.e, () => c)));
    const edif = (e) => Object.values(e.plantas).reduce((a, b) => a + b, 0);
    const fila = {
      variante: nombre,
      dias,
      entrePartidas: po.total / pn.total,
      mismoEstadoContraG: po.total / todoG,
      mismoEstadoContraMono: po.total / mejorMono,
      campoSobreFija: po.campo / po.fija,
      formasOpt: opt.e.formas,
      formasNT: nt.e.formas,
      aceroOpt: opt.e.vueltasAcero,
      aceroNT: nt.e.vueltasAcero,
      edifOpt: edif(opt.e),
      edifNT: edif(nt.e),
      unicasOpt: opt.e.totalUnicasCompradas,
      unicasNT: nt.e.totalUnicasCompradas,
      prodOpt: po.total,
      prodNT: pn.total,
      primeraForma: opt.metricas.formasPrimeraVuelta[0] ?? null,
    };
    salida.push(fila);
    console.log(
      nombre, dias,
      "partidas x" + fila.entrePartidas.toFixed(2),
      "mismoEstado/G x" + fila.mismoEstadoContraG.toFixed(2),
      "/mono x" + fila.mismoEstadoContraMono.toFixed(2),
      "campo/fija " + fila.campoSobreFija.toFixed(2),
      `formas ${fila.formasOpt}/${fila.formasNT}`,
      `acero ${fila.aceroOpt}/${fila.aceroNT}`,
      `edif ${fila.edifOpt}/${fila.edifNT}`,
      `unicas ${fila.unicasOpt}/${fila.unicasNT}`,
      `prod ${po.total.toExponential(2)}/${pn.total.toExponential(2)}`,
    );
  }
}

fs.writeFileSync(new URL("diagnostico_v4.json", AQUI), JSON.stringify(salida, null, 1));
