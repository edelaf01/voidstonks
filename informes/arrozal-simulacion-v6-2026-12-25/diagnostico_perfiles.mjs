import fs from "node:fs";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const V5 = new URL("../arrozal-simulacion-v5-2026-12-25/", import.meta.url);
const original = fs.readFileSync(new URL("economia_v5.mjs", V5), "utf8").replaceAll('"./', `"${V5.href}`).replace('new URL("campo_v5.json", import.meta.url)', `new URL("${V5.href}campo_v5.json")`);
const { DIA, PERFILES, mediana } = await import(new URL("comun.mjs", V5).href);
const { CONFIG_V5 } = await import(new URL("config_v5.mjs", V5).href);

const cambia = (texto, a, b) => {
  if (texto.split(a).length !== 2) throw new Error(a);
  return texto.replace(a, () => b);
};
const TOPE = 'estrategia === "renta" ? Infinity : o.tipo === "terreno" ? 720 : o.tipo === "edificio" ? 60 : 240';
const RUIDO = 'estrategia === "renta" ? 1 : 0.6 + 0.8 * azar()';
const PAQUETE = `const mide = (o, coste, pon) => {
      const antes = structuredClone(e);
      pon();
      const d = M.produccion(e, modo) - prod;
      Object.assign(e, antes);
      const r = Math.max(1e-6, ritmo());
      if (d > 0) lista.push({ o, espera: Math.max(0, o.coste - e.grano) / r, nota: Math.max(0, coste - e.grano) / r + coste / d });
    };
    for (const o of ops) {
      if (o.tipo === "edificio") {
        const base = config.edificios[o.c].coste;
        for (const meta of config.niveles.pide.filter((x) => x > e.n[o.c]).slice(0, 4)) {
          let coste = 0;
          for (let k = e.n[o.c]; k < meta; k++) coste += base * config.subeEdificio ** k;
          const niveles = config.niveles.pide.filter((x) => x <= meta).length;
          for (let k = e.nivel[o.c]; k < niveles; k++) coste += base * config.niveles.precio[k];
          const cuadrilla = o.c !== "G" && !e.cuadrilla[o.c] && meta >= config.cuadrillas.pide;
          if (cuadrilla) coste += base * config.cuadrillas.precio;
          mide(o, coste, () => {
            e.n[o.c] = meta;
            e.nivel[o.c] = Math.max(e.nivel[o.c], niveles);
            if (cuadrilla) e.cuadrilla[o.c] = 1;
          });
        }
      } else if (o.tipo === "terreno") {
        const t = config.terrenos[o.tid];
        let coste = o.coste;
        for (let hay = 5; hay <= 12; hay++) {
          coste += t.parcela * t.subeParcela ** (hay - 5);
          mide(o, coste, () => (e.terrenos[o.tid] = hay));
        }
      }
    }
    if (!lista.length)`;
const REAL = (texto) => cambia(cambia(texto, "const espera = Math.max(0, o.coste - e.grano) / Math.max(1e-6, ritmo());", "const espera = tarda(o.coste);"), "const elige = () => {", `const visitas = iteraSesiones(PERFILES[perfil], dias);
  const tarda = (coste) => {
    let falta = Math.max(0, coste - e.grano);
    if (!falta) return 0;
    let t = e.t;
    const pasa = (hasta, porMin) => {
      const min = Math.max(0, hasta - t) / MIN;
      if (falta <= min * porMin) return (t + (falta / porMin) * MIN - e.t) / MIN;
      falta -= min * porMin;
      t = Math.max(t, hasta);
      return null;
    };
    let i = visitas.findIndex((v) => v.fin > e.t);
    for (let k = 0; k < 12 && i >= 0 && i + 1 < visitas.length; k++, i++) {
      const ya = pasa(visitas[i].fin, Math.max(1e-6, ritmo()));
      if (ya !== null) return ya;
      const fuera = (visitas[i + 1].ini - t) / MIN;
      falta -= fuera * prod;
      t = visitas[i + 1].ini;
      if (falta <= 0) return (t - e.t) / MIN;
    }
    return (t - e.t) / MIN + falta / Math.max(1e-6, prod);
  };
  const elige = () => {`);
const ENTERO = (texto) => cambia(texto, "lista.push({ o, espera, nota: (espera + o.coste / d) * ruido });", "lista.push({ o, espera, paga: o.coste / d, nota: (o.coste / Math.max(1e-6, prod) + o.coste / d) * ruido });");
const GANGA = (texto) => cambia(texto, "x.espera <= 0 && x.o.coste <= top.o.coste * 0.1", "x.espera <= 0 && x.paga < top.espera");
const variantes = {
  "v5 tal cual": original,
  "sin tope ni ruido": cambia(cambia(original, TOPE, "Infinity"), RUIDO, "1"),
  "ordena por coste entero": ENTERO(cambia(cambia(original, TOPE, "Infinity"), RUIDO, "1")),
  "y no deja grano parado": GANGA(ENTERO(REAL(cambia(cambia(original, TOPE, "Infinity"), RUIDO, "1")))),
  "y con ruido": GANGA(ENTERO(REAL(cambia(original, TOPE, "Infinity")))),
  "y ve el paquete": cambia(GANGA(ENTERO(REAL(cambia(cambia(original, TOPE, "Infinity"), RUIDO, "1")))), "if (!lista.length)", PAQUETE.replace("Math.max(0, o.coste - e.grano) / r", "tarda(o.coste)").replace("Math.max(0, coste - e.grano) / r", "coste / prod").replace("nota:", "paga: Infinity, nota:")),
};

const perfiles = {
  "2 x 10 (casual)": { ratos: [0, 10], minutos: 10, primera: 20 },
  "3 x 10": { ratos: [0, 8, 16], minutos: 10, primera: 20 },
  "3 x 31 (normal)": { ratos: [0, 8, 16], minutos: 31, primera: 45 },
  "3 x 31, primera de 20": { ratos: [0, 8, 16], minutos: 31, primera: 20 },
};
Object.assign(PERFILES, perfiles);

const reglas = {
  "forma de la v5": CONFIG_V5,
  "la Forma no resta": { ...CONFIG_V5, rango: { ...CONFIG_V5.rango, suma: 0.01 }, forma: { ...CONFIG_V5.forma, suma: 0.35 } },
};
const filas = [];
let vez = 0;
for (const [nombre, codigo] of Object.entries(variantes)) {
  const ruta = `${tmpdir()}/economia_v5_${vez++}_${process.pid}.mjs`;
  fs.writeFileSync(ruta, codigo);
  const { simulaV5 } = await import(pathToFileURL(ruta).href);
  fs.unlinkSync(ruta);
  for (const [regla, config] of Object.entries(reglas).slice(0, process.argv[2] ? 1 : 2)) {
    for (const perfil of Object.keys(perfiles)) {
      const l = [101, 202, 303].map((semilla) => simulaV5({ config, perfil, dias: 80, semilla }).r);
      const d = (f) => Number((mediana(l.map(f)) / DIA).toFixed(1));
      filas.push({ regla, variante: nombre, perfil, forma1: d((r) => r.formas[0]), formas30: mediana(l.map((r) => r.fotos[30].formas)), prod30: mediana(l.map((r) => r.fotos[30].prod)).toExponential(1), orbe: d((r) => r.hitos.terreno_orbe), hollvania: d((r) => r.hitos.terreno_hollvania), acero1: d((r) => r.aceros[0]?.t) });
    }
  }
}
console.table(filas);
fs.writeFileSync(new URL("diagnostico_perfiles.json", import.meta.url), JSON.stringify(filas, null, 1));
