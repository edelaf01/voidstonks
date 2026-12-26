import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mainUrl = new URL("../deploy/js/main.js", import.meta.url);
const uiSrc = readFileSync(new URL("../deploy/js/ui.js", import.meta.url), "utf8");
const mainSrc = readFileSync(mainUrl, "utf8");
const setsSrc = readFileSync(new URL("../deploy/js/ui.components/inventory/ui_sets.js", import.meta.url), "utf8");
const hudSrc = readFileSync(new URL("../deploy/js/ui.components/ui_scanner_hud.js", import.meta.url), "utf8");

const IMPORT_ESTATICO = /^(?:import\s+(?:[^;(]*?\s+from\s+)?|export\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+)["'](\.[^"']+)["']/gm;

function grafoEstatico(entrada) {
  const visitados = new Set();
  const cola = [entrada.href];
  while (cola.length) {
    const actual = cola.pop();
    if (visitados.has(actual)) continue;
    visitados.add(actual);
    const src = readFileSync(new URL(actual), "utf8");
    for (const m of src.matchAll(IMPORT_ESTATICO)) {
      const siguiente = new URL(m[1].split(/[?#]/)[0], actual).href;
      if (!visitados.has(siguiente)) cola.push(siguiente);
    }
  }
  return visitados;
}

function globalsPublicados(src) {
  const publicados = new Map();
  for (const m of src.matchAll(/exposeGlobals\(\s*\{/g)) {
    let profundidad = 0;
    let i = m.index + m[0].length - 1;
    while (i < src.length) {
      if (src[i] === "{") profundidad++;
      else if (src[i] === "}") {
        profundidad--;
        if (!profundidad) break;
      }
      i++;
    }
    const cuerpoObj = src.slice(m.index + m[0].length, i);
    const dueno = src.slice(i + 1).match(/^\s*,\s*["']([^"']+)["']\s*\)/)?.[1];
    if (!dueno) continue;
    for (const k of cuerpoObj.matchAll(/(?:^|,)\s*([A-Za-z_$][\w$]*)\s*(?=[,:}]|$)/g)) {
      publicados.set(k[1], dueno);
    }
  }
  return publicados;
}

function extraeBloque(src, firma) {
  const ini = src.indexOf(firma);
  assert.notEqual(ini, -1, `no se encuentra ${firma}`);
  let profundidad = 0;
  let i = src.indexOf("{", ini);
  while (i < src.length) {
    if (src[i] === "{") profundidad++;
    else if (src[i] === "}") {
      profundidad--;
      if (!profundidad) return src.slice(ini, i + 1);
    }
    i++;
  }
  assert.fail(`bloque sin cerrar para ${firma}`);
}

function extraeSentencia(src, prefijo) {
  const ini = src.indexOf(prefijo);
  assert.notEqual(ini, -1, `no se encuentra ${prefijo}`);
  let llaves = 0;
  let parentesis = 0;
  for (let i = ini; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") llaves++;
    else if (ch === "}") llaves--;
    else if (ch === "(") parentesis++;
    else if (ch === ")") parentesis--;
    else if (ch === ";" && !llaves && !parentesis) return src.slice(ini, i + 1);
  }
  assert.fail(`sentencia sin punto y coma para ${prefijo}`);
}

test("el grafo estático desde main.js excluye ui_sets.js y ui_scanner_hud.js", () => {
  const rutas = [...grafoEstatico(mainUrl)];

  assert.ok(
    rutas.some((r) => r.endsWith("/ui.components/inventory/ui_set_tracker.js")),
    "el recorrido debe alcanzar ui_set_tracker.js",
  );
  assert.ok(
    !rutas.some((r) => r.endsWith("/ui.components/inventory/ui_sets.js")),
    "ui_sets.js no debe aparecer en el grafo estático",
  );
  assert.ok(
    !rutas.some((r) => r.endsWith("/ui.components/ui_scanner_hud.js")),
    "ui_scanner_hud.js no debe aparecer en el grafo estático",
  );
});

test("ui.js publica las funciones diferidas con el mismo dueño que su módulo real", () => {
  const enUi = globalsPublicados(uiSrc);
  const enSets = globalsPublicados(setsSrc);
  const enHud = globalsPublicados(hudSrc);

  for (const nombre of ["handleSetTyping", "searchSet", "trackSetFromPart", "openSetFromRelicReward", "renderSetTracker"]) {
    assert.ok(enSets.has(nombre), `${nombre} debe existir en ui_sets.js`);
    assert.equal(enUi.get(nombre), enSets.get(nombre), `dueño distinto en ui.js para ${nombre}`);
  }
  assert.ok(enHud.has("setOcrEngine"), "setOcrEngine debe existir en ui_scanner_hud.js");
  assert.equal(enUi.get("setOcrEngine"), enHud.get("setOcrEngine"), "dueño distinto en ui.js para setOcrEngine");
  assert.equal(enUi.get("toggleScanHistoryDropdown"), "ui.js");
  assert.ok(!enHud.has("toggleScanHistoryDropdown"), "toggleScanHistoryDropdown no debe existir en ui_scanner_hud.js");
});

test("cargaUnaVez y trasCargar avisan con errFetch al fallar y reintentan al volver a llamar", async () => {
  const cargaUnaVezSrc = extraeBloque(uiSrc, "function cargaUnaVez(pide)");
  const trasCargarSrc = extraeSentencia(uiSrc, "const trasCargar =");
  const avisos = [];
  const errores = [];
  const { cargaUnaVez, trasCargar } = new Function(
    "TEXTS",
    "state",
    "showToast",
    "console",
    `${cargaUnaVezSrc}\n${trasCargarSrc}\nreturn { cargaUnaVez, trasCargar };`,
  )(
    { es: { errFetch: "Fallo al cargar" } },
    { currentLang: "es" },
    (msg) => avisos.push(msg),
    { error: (err) => errores.push(err) },
  );

  const clave = "__vsTestArranqueDiferido";
  const llamadas = [];
  let intentos = 0;
  const carga = cargaUnaVez(() => {
    intentos++;
    if (intentos === 1) return Promise.reject(new Error("red caída"));
    globalThis[clave] = (...args) => {
      llamadas.push(args);
      return "hecho";
    };
    return Promise.resolve();
  });

  const envoltorio = trasCargar(carga, clave);
  globalThis[clave] = envoltorio;
  try {
    await envoltorio("a", 1);
    assert.equal(intentos, 1);
    assert.equal(errores.length, 1);
    assert.deepEqual(avisos, ["Fallo al cargar"]);
    assert.deepEqual(llamadas, []);

    const resultado = await envoltorio("a", 1);
    assert.equal(intentos, 2);
    assert.equal(resultado, "hecho");
    assert.deepEqual(llamadas, [["a", 1]]);
    assert.equal(avisos.length, 1);

    await envoltorio("b", 2);
    assert.equal(intentos, 2);
    assert.deepEqual(llamadas, [["a", 1], ["b", 2]]);
  } finally {
    delete globalThis[clave];
  }
});

test("main.js precarga sets y hud al cerrar loadAsyncData y hud al abrir el aviso del escáner", () => {
  const loadAsync = extraeBloque(mainSrc, "async function loadAsyncData()");
  const fin = loadAsync.slice(loadAsync.indexOf("finally"));
  assert.match(fin, /cargaSets\(\)\.catch\(console\.error\)/);
  assert.match(fin, /cargaHud\(\)\.catch\(console\.error\)/);

  const drawer = extraeBloque(mainSrc, "function setupScannerDrawer()");
  assert.match(drawer, /noticePanel\.classList\.remove\("hidden"\);[\s\S]*?cargaHud\(\)\.catch\(console\.error\)/);
});
