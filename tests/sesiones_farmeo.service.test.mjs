import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { dbHelper, MEMORY_CACHE } = await import("../deploy/js/repositories/storage.repository.js");
dbHelper.get = async () => [
  { id: "1", reliquia: "Lith B4 (Radiant)", minutos: 5 },
  { id: "2", reliquia: "Lith B4", minutos: 7 },
];
dbHelper.set = async () => {};

const { EELogLive } = await import("../deploy/js/services/scanner/eelog_live.service.js");
let logCallback;
const escucharOriginal = EELogLive.escuchar;
EELogLive.escuchar = (fn) => {
  logCallback = fn;
  return escucharOriginal.call(EELogLive, fn);
};

const { state } = await import("../deploy/js/state.js");
const { avisa } = await import("../deploy/js/utils/ganchos.js");

const {
  normalizaReliquia,
  initSesionesFarmeo,
  leeSesiones,
  sesionesCargadas,
  minutosDeReliquia,
} = await import("../deploy/js/services/farms/sesiones_farmeo.service.js");

test("normalizaReliquia elimina sufijos de reliquia y refinamiento", () => {
  assert.equal(normalizaReliquia("  Neo V8 Relic (Radiant)  "), "neo v8");
  assert.equal(normalizaReliquia("Meso A1 (Intact)"), "meso a1");
});

test("normalizaReliquia devuelve cadena vacia si no recibe nombre", () => {
  assert.equal(normalizaReliquia(null), "");
  assert.equal(normalizaReliquia(""), "");
});

test("sesionesCargadas reporta falso antes de la inicializacion", () => {
  assert.equal(sesionesCargadas(), false);
});

test("minutosDeReliquia devuelve null antes de cargar sesiones", () => {
  assert.equal(minutosDeReliquia("Neo V8"), null);
  assert.equal(minutosDeReliquia(""), null);
});

test("initSesionesFarmeo carga las sesiones y marca el estado como cargado", async () => {
  await initSesionesFarmeo();
  assert.equal(sesionesCargadas(), true);
});

test("leeSesiones devuelve la lista de sesiones cargadas", () => {
  const lista = leeSesiones();
  assert.equal(lista.length, 2);
  assert.equal(lista[0].id, "1");
});

test("minutosDeReliquia calcula la duracion media de la reliquia", () => {
  assert.equal(minutosDeReliquia("Lith B4 (Intact)"), 6);
  assert.equal(minutosDeReliquia("Axi A1"), null);
});

test("esperado se guarda al confirmar", async () => {
  const cb = logCallback || [...EELogLive._oyentes][0];
  state.relicsDatabase = {
    ...state.relicsDatabase,
    "Lith B4": [
      { name: "Braton Prime Receiver", chance: 0.2533, rarity: "common", ducats: 15 },
    ],
  };
  MEMORY_CACHE.set("braton_prime_receiver", 20);
  globalThis.MEMORY_CACHE = MEMORY_CACHE;

  const logMock = { eventos: [{ tipo: "dummy" }] };
  cb(logMock);
  logMock.eventos.push(
    { tipo: "mision", fase: "empieza", nombre: "Tuvul Commons" },
    { tipo: "reliquia", nombre: "Lith B4", refinamiento: "radiant" },
    { tipo: "nivel", empieza: true, t: 10 },
    { tipo: "reliquia", nombre: "Lith B4", refinamiento: "radiant" },
  );
  cb(logMock);

  avisa("recompensas-confirmadas", {
    items: [{ name: "Braton Prime Receiver", qty: 1 }],
    gastada: "Lith B4",
  });

  await new Promise((resolve) => setTimeout(resolve, 50));

  const sesiones = leeSesiones();
  const guardada = sesiones[sesiones.length - 1];
  assert.ok(guardada?.esperado > 0);
});
