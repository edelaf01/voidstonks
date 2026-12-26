import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { ORDEN_CULTIVOS } from "../../deploy/js/utils/arrozal/reglas.js";
import { DIA, fmtNum, fmtRangoDias, fmtRangoTiempo, fmtTiempo, HORA, MIN, resumenLista } from "./comun.mjs";
import { CONFIG_V4 } from "./config_v4.mjs";
import { simulaV4 } from "./economia_v4.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SEMILLAS = [101, 202, 303];
const ESTRATEGIAS = ["normal", "barata", "renta"];
const DIAS = 180;
const DIAS_REPARTO = [14, 30, 60, 120, 180];
const MAX_CONCURRENCIA = 2;

if (!isMainThread) {
  const { estrategia, semilla, campoModo, dias, capturarTimeline } = workerData;
  const t0 = Date.now();
  const r = simulaV4({
    config: CONFIG_V4,
    perfilNombre: "normal",
    estrategia,
    campoModo,
    dias,
    semilla,
    capturarTimeline,
  });
  parentPort.postMessage({
    estrategia,
    semilla,
    campoModo,
    msEjecucion: Date.now() - t0,
    metricas: r.metricas,
  });
  process.exit(0);
}

function ejecutaPool(tareas, maxConc = MAX_CONCURRENCIA) {
  return new Promise((resolve, reject) => {
    const resultados = new Array(tareas.length);
    let idx = 0;
    let activos = 0;
    let terminados = 0;
    let fallo = false;

    const lanza = () => {
      while (!fallo && activos < maxConc && idx < tareas.length) {
        const i = idx++;
        activos++;
        const w = new Worker(__filename, { workerData: tareas[i] });
        w.on("message", (msg) => {
          resultados[i] = msg;
        });
        w.on("error", (err) => {
          if (!fallo) {
            fallo = true;
            reject(err);
          }
        });
        w.on("exit", (code) => {
          activos--;
          if (code !== 0 && !fallo) {
            fallo = true;
            reject(new Error(`Worker salió con código ${code}`));
            return;
          }
          terminados++;
          if (terminados === tareas.length) resolve(resultados);
          else lanza();
        });
      }
    };
    lanza();
  });
}

function fmtRangoEntero(r) {
  if (r.med === null) return "—";
  if (r.min === r.max) return `${r.med}`;
  return `${r.med} (${r.min}–${r.max})`;
}

function fmtRangoPct(r) {
  if (r.med === null) return "—";
  const f = (x) => (x * 100).toFixed(1).replace(".", ",");
  if (f(r.min) === f(r.max)) return `${f(r.med)} %`;
  return `${f(r.med)} % (${f(r.min)}–${f(r.max)})`;
}

function fmtRangoRatio(r) {
  if (r.med === null) return "—";
  const f = (x) => x.toFixed(2).replace(".", ",");
  if (f(r.min) === f(r.max)) return `×${f(r.med)}`;
  return `×${f(r.med)} (×${f(r.min)}–×${f(r.max)})`;
}

function duracionesVueltas(aceroVueltas) {
  const durs = [];
  for (let i = 0; i < aceroVueltas.length; i++) {
    const prev = i === 0 ? 0 : aceroVueltas[i - 1].t;
    durs.push(aceroVueltas[i].t - prev);
  }
  return durs;
}

function cumpleVueltasDecrecientes(durs) {
  if (durs.length < 2) return false;
  for (let i = 0; i < durs.length; i++) {
    if (durs[i] < 7 * DIA) return false;
    if (i > 0 && !(durs[i] < durs[i - 1])) return false;
  }
  return true;
}

function firmaCampo(arr) {
  const c = {};
  for (const x of arr) c[x] = (c[x] ?? 0) + 1;
  return Object.entries(c)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}:${v}`)
    .join(",");
}

function faccionDominante(arr) {
  const c = {};
  for (const x of arr) c[x] = (c[x] ?? 0) + 1;
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "?";
}

function formateaCuadricula(arr) {
  const N = arr.length;
  const g = Array.from({ length: 4 }, () => new Array(4).fill("·"));
  const pos = [
    [0, 0], [1, 0], [0, 1], [1, 1],
    [2, 0], [2, 1], [0, 2], [1, 2], [2, 2],
    [3, 0], [3, 1], [3, 2], [0, 3], [1, 3], [2, 3], [3, 3],
  ];
  for (let i = 0; i < N && i < pos.length; i++) {
    const [x, y] = pos[i];
    g[y][x] = arr[i];
  }
  return g.map((fila) => fila.join(" ")).join(" / ");
}

async function main() {
  const t0 = Date.now();
  const tareas = [];
  for (const est of ESTRATEGIAS) {
    for (const s of SEMILLAS) {
      tareas.push({
        estrategia: est,
        semilla: s,
        campoModo: "optimo",
        dias: DIAS,
        capturarTimeline: est === "normal" && s === SEMILLAS[0],
      });
    }
  }
  for (const est of ESTRATEGIAS) {
    for (const s of SEMILLAS) {
      tareas.push({
        estrategia: est,
        semilla: s,
        campoModo: "notocar",
        dias: 45,
        capturarTimeline: false,
      });
    }
  }

  console.log(`Ejecutando ${tareas.length} simulaciones (máx ${MAX_CONCURRENCIA} a la vez)...`);
  const resTodos = await ejecutaPool(tareas, MAX_CONCURRENCIA);

  const runsOpt = {};
  const runsNT = {};
  for (const est of ESTRATEGIAS) {
    runsOpt[est] = {};
    runsNT[est] = {};
  }
  for (const r of resTodos) {
    if (r.campoModo === "optimo") runsOpt[r.estrategia][r.semilla] = r;
    else runsNT[r.estrategia][r.semilla] = r;
  }

  const porEst = {};
  for (const est of ESTRATEGIAS) {
    const lista = SEMILLAS.map((s) => runsOpt[est][s].metricas);
    const listaNT = SEMILLAS.map((s) => runsNT[est][s].metricas);

    const dC = resumenLista(lista.map((m) => m.desbloqueos.C ?? null));
    const dI = resumenLista(lista.map((m) => m.desbloqueos.I ?? null));
    const f1 = resumenLista(lista.map((m) => m.formasPrimeraVuelta[0] ?? null));
    const d14G = resumenLista(lista.map((m) => m.pctFacciones[14].total.G));
    const d14C = resumenLista(lista.map((m) => m.pctFacciones[14].total.C));
    const d14I = resumenLista(lista.map((m) => m.pctFacciones[14].total.I));
    const c30 = resumenLista(lista.map((m) => m.comprasPorDia[29]));
    const tLua = resumenLista(lista.map((m) => m.terrenosPrimeraVez.lua ?? null));
    const tOrbe = resumenLista(lista.map((m) => m.terrenosPrimeraVez.orbe ?? null));
    const tDeimos = resumenLista(lista.map((m) => m.terrenosPrimeraVez.deimos ?? null));
    const tHoll = resumenLista(lista.map((m) => m.terrenosPrimeraVez.hollvania ?? null));
    const acero1 = resumenLista(lista.map((m) => m.aceroVueltas[0]?.t ?? null));
    const nVueltas = resumenLista(lista.map((m) => m.aceroVueltas.length));
    const dursPorSemilla = lista.map((m) => duracionesVueltas(m.aceroVueltas));
    const minVuelta = resumenLista(dursPorSemilla.flat());
    const vueltasOk = dursPorSemilla.every((d) => cumpleVueltasDecrecientes(d));
    const h120 = resumenLista(lista.map((m) => m.huecoMax120));
    const ratioD14 = resumenLista(lista.map((m, i) => m.snapshots[14].prodTotal / listaNT[i].snapshots[14].prodTotal));
    const ratioD30 = resumenLista(lista.map((m, i) => m.snapshots[30].prodTotal / listaNT[i].snapshots[30].prodTotal));
    const ratioD45 = resumenLista(lista.map((m, i) => m.snapshots[45].prodTotal / listaNT[i].snapshots[45].prodTotal));
    const logrosN = resumenLista(lista.map((m) => Object.keys(m.logrosTiempos).length));
    const hayNaN = lista.some((m) => m.hayNaN);
    const maxNum = Math.max(...lista.map((m) => m.maxNumero));

    const reparto = {};
    for (const d of DIAS_REPARTO) {
      reparto[d] = {};
      for (const c of ORDEN_CULTIVOS) {
        reparto[d][c] = resumenLista(lista.map((m) => m.pctFacciones[d].total[c]));
      }
    }

    const camposEjemplo = lista[0].camposPreAcero ?? lista[0].pctFacciones[30].terrenos;
    const firmasDistintas = new Set(Object.values(camposEjemplo).map(firmaCampo)).size;

    porEst[est] = {
      dC, dI, f1, d14G, d14C, d14I, c30,
      tLua, tOrbe, tDeimos, tHoll,
      acero1, nVueltas, dursPorSemilla, minVuelta, vueltasOk,
      h120, ratioD14, ratioD30, ratioD45, logrosN, hayNaN, maxNum,
      reparto, camposEjemplo, firmasDistintas,
    };
  }

  // Evaluacion de objetivos
  const okEarly = ESTRATEGIAS.every((e) => porEst[e].dC.max <= 4 * MIN && porEst[e].dI.max <= 18 * MIN);
  const okForma1 = ESTRATEGIAS.every((e) => porEst[e].f1.min >= 2 * DIA && porEst[e].f1.max <= 5 * DIA);
  const okD14GCI = ESTRATEGIAS.every(
    (e) => porEst[e].d14G.min >= 0.05 && porEst[e].d14C.min >= 0.05 && porEst[e].d14I.min >= 0.05
  );
  const okC30 = ESTRATEGIAS.every((e) => porEst[e].c30.min >= 5);
  const okHoll = ESTRATEGIAS.every((e) => porEst[e].tHoll.min !== null && porEst[e].tHoll.min >= 30 * DIA && porEst[e].tHoll.max <= 50 * DIA);
  const okAcero1 = ESTRATEGIAS.every((e) => porEst[e].acero1.min !== null && porEst[e].acero1.min >= 45 * DIA && porEst[e].acero1.max <= 70 * DIA);
  const okVueltas = ESTRATEGIAS.every((e) => porEst[e].vueltasOk);
  const okHueco120 = ESTRATEGIAS.every((e) => porEst[e].h120.max <= 3 * DIA);
  const okCampo = ESTRATEGIAS.every((e) => porEst[e].ratioD14.min >= 1.8 && porEst[e].ratioD14.max <= 3.0);
  const okCamposDistintos = ESTRATEGIAS.every((e) => porEst[e].firmasDistintas === 5);
  const okSinNaN = ESTRATEGIAS.every((e) => !porEst[e].hayNaN && Number.isFinite(porEst[e].maxNum));

  const objetivos = [
    {
      nombre: "Primeros minutos: Corpus (~2 min)",
      normal: fmtRangoTiempo(porEst.normal.dC),
      barata: fmtRangoTiempo(porEst.barata.dC),
      renta: fmtRangoTiempo(porEst.renta.dC),
      cumple: ESTRATEGIAS.every((e) => porEst[e].dC.max <= 4 * MIN),
    },
    {
      nombre: "Primeros minutos: Infestados (~13 min)",
      normal: fmtRangoTiempo(porEst.normal.dI),
      barata: fmtRangoTiempo(porEst.barata.dI),
      renta: fmtRangoTiempo(porEst.renta.dI),
      cumple: ESTRATEGIAS.every((e) => porEst[e].dI.max <= 18 * MIN),
    },
    {
      nombre: "Primera Forma entre 2 y 5 días",
      normal: fmtRangoTiempo(porEst.normal.f1),
      barata: fmtRangoTiempo(porEst.barata.f1),
      renta: fmtRangoTiempo(porEst.renta.f1),
      cumple: okForma1,
    },
    {
      nombre: "Día 14: G >= 5 % producción",
      normal: fmtRangoPct(porEst.normal.d14G),
      barata: fmtRangoPct(porEst.barata.d14G),
      renta: fmtRangoPct(porEst.renta.d14G),
      cumple: ESTRATEGIAS.every((e) => porEst[e].d14G.min >= 0.05),
    },
    {
      nombre: "Día 14: C >= 5 % producción",
      normal: fmtRangoPct(porEst.normal.d14C),
      barata: fmtRangoPct(porEst.barata.d14C),
      renta: fmtRangoPct(porEst.renta.d14C),
      cumple: ESTRATEGIAS.every((e) => porEst[e].d14C.min >= 0.05),
    },
    {
      nombre: "Día 14: I >= 5 % producción",
      normal: fmtRangoPct(porEst.normal.d14I),
      barata: fmtRangoPct(porEst.barata.d14I),
      renta: fmtRangoPct(porEst.renta.d14I),
      cumple: ESTRATEGIAS.every((e) => porEst[e].d14I.min >= 0.05),
    },
    {
      nombre: "Día 30: >= 5 compras al día",
      normal: fmtRangoEntero(porEst.normal.c30),
      barata: fmtRangoEntero(porEst.barata.c30),
      renta: fmtRangoEntero(porEst.renta.c30),
      cumple: okC30,
    },
    {
      nombre: "Hollvania entre días 30 y 50",
      normal: fmtRangoDias(porEst.normal.tHoll),
      barata: fmtRangoDias(porEst.barata.tHoll),
      renta: fmtRangoDias(porEst.renta.tHoll),
      cumple: okHoll,
    },
    {
      nombre: "Primer Camino de Acero entre días 45 y 70",
      normal: fmtRangoDias(porEst.normal.acero1),
      barata: fmtRangoDias(porEst.barata.acero1),
      renta: fmtRangoDias(porEst.renta.acero1),
      cumple: okAcero1,
    },
    {
      nombre: "Vueltas siguientes más cortas y >= 7 días",
      normal: `${fmtRangoEntero(porEst.normal.nVueltas)} vueltas, mín ${fmtTiempo(porEst.normal.minVuelta.min)} (${porEst.normal.vueltasOk ? "decrec." : "no decrec."})`,
      barata: `${fmtRangoEntero(porEst.barata.nVueltas)} vueltas, mín ${fmtTiempo(porEst.barata.minVuelta.min)} (${porEst.barata.vueltasOk ? "decrec." : "no decrec."})`,
      renta: `${fmtRangoEntero(porEst.renta.nVueltas)} vueltas, mín ${fmtTiempo(porEst.renta.minVuelta.min)} (${porEst.renta.vueltasOk ? "decrec." : "no decrec."})`,
      cumple: okVueltas,
    },
    {
      nombre: "Ningún tramo > 3 días sin novedades hasta día 120",
      normal: fmtRangoTiempo(porEst.normal.h120),
      barata: fmtRangoTiempo(porEst.barata.h120),
      renta: fmtRangoTiempo(porEst.renta.h120),
      cumple: okHueco120,
    },
    {
      nombre: "Campo óptimo vs no tocar en [×1,8; ×3,0] (día 14)",
      normal: fmtRangoRatio(porEst.normal.ratioD14),
      barata: fmtRangoRatio(porEst.barata.ratioD14),
      renta: fmtRangoRatio(porEst.renta.ratioD14),
      cumple: okCampo,
    },
    {
      nombre: "Cinco terrenos quieren campos distintos",
      normal: `${porEst.normal.firmasDistintas}/5 distintos`,
      barata: `${porEst.barata.firmasDistintas}/5 distintos`,
      renta: `${porEst.renta.firmasDistintas}/5 distintos`,
      cumple: okCamposDistintos,
    },
    {
      nombre: "Sin desbordamientos ni NaN (180 días)",
      normal: `${porEst.normal.hayNaN ? "NaN" : "OK"} (máx ${fmtNum(porEst.normal.maxNum)})`,
      barata: `${porEst.barata.hayNaN ? "NaN" : "OK"} (máx ${fmtNum(porEst.barata.maxNum)})`,
      renta: `${porEst.renta.hayNaN ? "NaN" : "OK"} (máx ${fmtNum(porEst.renta.maxNum)})`,
      cumple: okSinNaN,
    },
  ];

  // Construcción de resultados_v4.md
  const out = [];
  const log = (s = "") => out.push(s);

  log("# Resultados v4 — Economía del Arrozal de Voidy a 180 días");
  log("");
  log(`Simulación real ejecutada con 3 semillas (${SEMILLAS.join(", ")}) y 3 estrategias (\`normal\`, \`barata\`, \`renta\`) durante ${DIAS} días (perfil de juego normal: 3 ratos al día, 93 min/día).`);

  log("\n## Tabla de objetivos");
  log("| Objetivo | Estrategia normal | Estrategia barata | Estrategia renta | Estado |");
  log("|---|---|---|---|---|");
  for (const o of objetivos) {
    log(`| ${o.nombre} | ${o.normal} | ${o.barata} | ${o.renta} | ${o.cumple ? "Cumple" : "No cumple"} |`);
  }

  log("\n### Detalle adicional de campo óptimo frente a no tocar (días 14, 30 y 45)");
  log("| Estrategia | Ratio día 14 | Ratio día 30 | Ratio día 45 |");
  log("|---|---|---|---|");
  for (const est of ESTRATEGIAS) {
    log(`| ${est} | ${fmtRangoRatio(porEst[est].ratioD14)} | ${fmtRangoRatio(porEst[est].ratioD30)} | ${fmtRangoRatio(porEst[est].ratioD45)} |`);
  }

  log("\n## Línea de tiempo de una partida normal (semilla 101)");
  const tl = runsOpt.normal[101].metricas.timeline;
  const tlFiltrada = [];
  for (const ev of tl) {
    if (ev.evento.startsWith("Logro:")) continue;
    tlFiltrada.push(ev);
  }
  log("| Día / momento | Qué se abre o ocurre |");
  log("|---|---|");
  for (const ev of tlFiltrada) {
    log(`| ${fmtTiempo(ev.t)} (día ${ev.dia.toFixed(1).replace(".", ",")}) | ${ev.evento} |`);
  }

  log("\n## Reparto de producción por facción (% fija + campo)");
  for (const est of ESTRATEGIAS) {
    log(`\n### Estrategia \`${est}\` (mediana y mín–máx en 3 semillas)`);
    log("| Facción | Día 14 | Día 30 | Día 60 | Día 120 | Día 180 |");
    log("|---|---|---|---|---|---|");
    for (const c of ORDEN_CULTIVOS) {
      const cols = DIAS_REPARTO.map((d) => fmtRangoPct(porEst[est].reparto[d][c]));
      log(`| ${c} (${CONFIG_V4.facciones[c].id}) | ${cols.join(" | ")} |`);
    }
  }

  log("\n## Regla de cada terreno en una frase y campos resultantes");
  log("| Terreno | Coste | Mult. | Regla en una frase |");
  log("|---|---|---|---|");
  for (const t of Object.values(CONFIG_V4.terrenos)) {
    log(`| ${t.nombre} | ${fmtNum(t.coste)} | ×${String(t.mult).replace(".", ",")} | ${t.regla} |`);
  }

  log("\n### Campos elegidos justo antes del primer Camino de Acero (normal, semilla 101)");
  const campos101 = porEst.normal.camposEjemplo;
  for (const [tid, arr] of Object.entries(campos101)) {
    log(`- **${CONFIG_V4.terrenos[tid].nombre}** (${arr.length} parcelas, domina \`${faccionDominante(arr)}\`, reparto \`${firmaCampo(arr)}\`): \`${formateaCuadricula(arr)}\``);
  }

  log("\n## Lista de logros (40 logros, +2 % producción permanente cada uno)");
  const logrosNormal101 = runsOpt.normal[101].metricas.logrosTiempos;
  log("| # | Logro | Condición | Día en partida normal (s=101) |");
  log("|---|---|---|---|");
  CONFIG_V4.logros.forEach((l, idx) => {
    const t = logrosNormal101[l.id];
    log(`| ${idx + 1} | ${l.nombre} | ${l.desc} | ${t !== undefined ? fmtTiempo(t) : "No alcanzado"} |`);
  });

  log("\n## Camino de Acero: condiciones, mejoras permanentes y duración de vueltas");
  log("\n### Condiciones a elegir en cada vuelta");
  log("| Condición | Regla y recompensa |");
  log("|---|---|");
  for (const c of CONFIG_V4.acero.condiciones) {
    log(`| ${c.nombre} | ${c.desc} |`);
  }

  log("\n### Mejoras permanentes con Esencia de Acero");
  log("| Mejora | Coste base | Subida | Tope | Efecto |");
  log("|---|---|---|---|---|");
  for (const m of Object.values(CONFIG_V4.acero.mejoras)) {
    log(`| ${m.nombre} | ${m.coste} | ×${String(m.sube).replace(".", ",")} | ${m.tope} | ${m.desc} |`);
  }

  log("\n### Duración medida de las vueltas del Camino de Acero (días)");
  log("| Estrategia | Semilla 101 | Semilla 202 | Semilla 303 | Cumple decreciente y >= 7 d |");
  log("|---|---|---|---|---|");
  for (const est of ESTRATEGIAS) {
    const cols = porEst[est].dursPorSemilla.map((durs) =>
      durs.length ? durs.map((d) => `${(d / DIA).toFixed(1).replace(".", ",")} d`).join(" → ") : "—"
    );
    log(`| ${est} | ${cols.join(" | ")} | ${porEst[est].vueltasOk ? "Sí" : "No"} |`);
  }

  log("\n## Puntos flojos");
  const flojos = [];
  for (const o of objetivos) {
    if (!o.cumple) {
      flojos.push(`- **Objetivo incumplido — ${o.nombre}**: normal=${o.normal}, barata=${o.barata}, renta=${o.renta}.`);
    }
  }
  const logsNoAlcanzados = CONFIG_V4.logros.filter((l) => logrosNormal101[l.id] === undefined).map((l) => l.nombre);
  if (logsNoAlcanzados.length) {
    flojos.push(`- **Logros no alcanzados en 180 días (partida normal s=101)**: ${logsNoAlcanzados.join(", ")}.`);
  }
  for (const est of ESTRATEGIAS) {
    if (porEst[est].ratioD30.min < 1.8 || porEst[est].ratioD30.max > 3.0) {
      flojos.push(`- **Ratio de campo en día 30 (${est})**: ${fmtRangoRatio(porEst[est].ratioD30)} (el objetivo principal se mide en día 14 y se monitoriza la deriva en días 30 y 45).`);
    }
  }
  flojos.push("- **Dependencia del reinicio del Camino de Acero**: en días 60, 120 o 180 una estrategia puede caer justo después de reiniciar una vuelta, lo que hace variar qué facciones dominan exactamente en esa foto fija.");
  flojos.push("- **Estrategia `barata` en mejoras infinitas**: tras 100 edificios, `barata` sigue comprando edificios de todas las facciones en paralelo antes de saltar al siguiente terreno caro, lo que separa ligeramente su ritmo respecto a `renta`.");
  for (const f of flojos) log(f);

  log(`\n[Simulación completada en ${((Date.now() - t0) / 1000).toFixed(1)} s]`);

  const mdPath = path.join(__dirname, "resultados_v4.md");
  const jsonPath = path.join(__dirname, "resultados_v4.json");
  fs.writeFileSync(mdPath, out.join("\n") + "\n", "utf8");

  const jsonOut = {
    version: "v4",
    dias: DIAS,
    semillas: SEMILLAS,
    estrategias: ESTRATEGIAS,
    tiempoEjecucionSeg: Number(((Date.now() - t0) / 1000).toFixed(2)),
    objetivos,
    resumenPorEstrategia: porEst,
    vueltasDetalle: Object.fromEntries(
      ESTRATEGIAS.map((est) => [
        est,
        Object.fromEntries(SEMILLAS.map((s) => [s, runsOpt[est][s].metricas.aceroVueltas])),
      ])
    ),
    timelineNormal101: tlFiltrada,
  };
  fs.writeFileSync(jsonPath, JSON.stringify(jsonOut, null, 2) + "\n", "utf8");

  console.log(`\nEscritos:\n- ${mdPath}\n- ${jsonPath}\n`);
  for (const o of objetivos) {
    console.log(`[${o.cumple ? "OK" : "FAIL"}] ${o.nombre} | N: ${o.normal} | B: ${o.barata} | R: ${o.renta}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
