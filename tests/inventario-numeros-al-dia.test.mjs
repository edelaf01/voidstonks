import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";

const PIEZA = "Akstiletto Prime Barrel";
const espera = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const nodos = new Map();

function elemento() {
  const clases = new Set();
  const nodo = {
    html: "", children: [], dataset: {}, style: {}, pintados: 0,
    classList: {
      add: (c) => clases.add(c),
      remove: (c) => clases.delete(c),
      contains: (c) => clases.has(c),
      toggle: (c) => (clases.delete(c) ? false : !!clases.add(c)),
    },
    get innerHTML() { return nodo.html; },
    set innerHTML(v) { nodo.html = v; nodo.children = []; nodo.pintados++; },
    get firstElementChild() { return nodo; },
    replaceChildren: (...hijos) => { nodo.innerHTML = ""; nodo.children = hijos; },
    appendChild: (hijo) => {
      for (const n of hijo.esFragmento ? hijo.children : [hijo]) {
        n.remove = () => { nodo.children = nodo.children.filter((x) => x !== n); };
        nodo.children.push(n);
      }
    },
    querySelector: (sel) => (sel === ".qty-label" ? cantidad(nodo, /(class="qty-label">)([^<]*)/) : null),
    querySelectorAll: () => [],
    append() {}, prepend() {}, remove() {}, setAttribute() {}, removeAttribute() {}, addEventListener() {},
  };
  return nodo;
}

function cantidad(nodo, patron) {
  if (!patron.test(nodo.html)) return null;
  return {
    classList: { add() {}, remove() {} },
    get textContent() { return patron.exec(nodo.html)[2]; },
    set textContent(v) { nodo.html = nodo.html.replace(patron, `$1${v}`); },
  };
}

for (const id of ["inventory-container", "inventory-list", "inventory-list-parts", "inv-tab-relics", "inv-tab-parts"]) nodos.set(id, elemento());
const reliquias = nodos.get("inventory-list");
const piezas = nodos.get("inventory-list-parts");
const numerosDePieza = () => piezas.children.map((g) => cantidad(g, new RegExp(`(class="qty-num" data-part="${PIEZA}">)([^<]*)`))).filter(Boolean);

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
globalThis.CSS = { escape: (s) => s };
globalThis.fetch = async () => { throw new Error("sin red"); };
globalThis.document = {
  body: elemento(),
  getElementById: (id) => nodos.get(id) || null,
  querySelector: (sel) => {
    const nombre = /^\.inv-row\[data-relic="(.*)"\]$/.exec(sel)?.[1];
    return (nombre && reliquias.children.find((f) => f.dataset.relic === nombre)) || null;
  },
  querySelectorAll: (sel) => (sel.includes(".qty-num[") ? numerosDePieza() : []),
  createElement: elemento,
  createDocumentFragment: () => {
    const f = elemento();
    f.esFragmento = true;
    return f;
  },
  addEventListener() {},
};

const { state } = await import("../deploy/js/state.js");
const { modifyInv, addCurrentToInv, switchInvView, toggleInventoryPanel, inventarioCambiado } =
  await import("../deploy/js/ui.components/inventory/ui_inventory.js");
const { modifyPrimePart, toggleInvSet } = await import("../deploy/js/ui.components/inventory/ui_prime_inventory.js");
const { syncRewardFromGame } = await import("../deploy/js/scanner/reward_sync.js");
const { registraSets } = await import("../deploy/js/services/market/wfm_link.service.js");
const { escucha } = await import("../deploy/js/utils/ganchos.js");
const { TEXTS } = await import("../deploy/js/config.js");

const filas = () => reliquias.children.map((f) => `${f.dataset.relic} ${f.querySelector(".qty-label").textContent}`);

async function pintaReliquias(lista) {
  switchInvView("relics");
  state.inventory = lista.map(([name, count]) => ({ name, count }));
  inventarioCambiado();
  await espera();
}

before(() => {
  const grupo = elemento();
  grupo.classList.add("collapsed");
  nodos.set("set-group-AkstilettoPrime", grupo);
  toggleInvSet("AkstilettoPrime");
  toggleInventoryPanel(true);
});

beforeEach(async () => {
  state.invGoal = "recent";
  state.selectedRelic = "Lith B1";
  state.relicsDatabase = { "Lith B1": [] };
  state.setsDatabase = { "Akstiletto Prime": [PIEZA] };
  await espera();
});

test("reliquias: quitar la última unidad y volver a añadirla la enseña otra vez", async () => {
  await pintaReliquias([["Axi A1", 1], ["Lith B1", 1]]);
  const antes = reliquias.pintados;
  modifyInv("Lith B1", -1);
  await espera();
  assert.deepEqual(filas(), ["Axi A1 x1"]);
  assert.equal(reliquias.pintados, antes, "quitar una fila repintó la lista entera");
  addCurrentToInv();
  await espera();
  assert.deepEqual(filas(), ["Lith B1 x1", "Axi A1 x1"]);
});

test("reliquias: quitar una y volver a añadirla deja la cantidad buena", async () => {
  await pintaReliquias([["Axi A1", 1], ["Lith B1", 2]]);
  const antes = reliquias.pintados;
  modifyInv("Lith B1", -1);
  await espera();
  assert.deepEqual(filas(), ["Lith B1 x1", "Axi A1 x1"]);
  assert.equal(reliquias.pintados, antes, "cambiar una cantidad repintó la lista entera");
  addCurrentToInv();
  await espera();
  assert.deepEqual(filas(), ["Lith B1 x2", "Axi A1 x1"]);
});

test("reliquias: tocar una antes de que carguen los datos no impide repintar al cargar", async () => {
  await pintaReliquias([["Axi A1", 1], ["Lith B1", 2]]);
  modifyInv("Lith B1", -1);
  const antes = reliquias.pintados;
  state.relicsDatabase = { "Lith B1": [], "Axi A1": [] };
  await espera();
  assert.ok(reliquias.pintados > antes, "la lista se quedó con los datos de antes de cargar");
});

test("reliquias: al quitar la última fila sale el texto de vacío que toca", async () => {
  const textos = TEXTS[state.currentLang].inventory;
  await pintaReliquias([["Lith B1", 1]]);
  modifyInv("Lith B1", -1);
  await espera();
  assert.ok(reliquias.innerHTML.includes(textos.emptyRelics), "sin reliquias, la lista quedó en blanco");
  for (const [filtro, valor, sinFiltro] of [["invSearchVal", "lith", ""], ["invFilterTier", "LITH", "ALL"]]) {
    state[filtro] = valor;
    await pintaReliquias([["Axi A1", 1], ["Lith B1", 1]]);
    modifyInv("Lith B1", -1);
    await espera();
    assert.ok(reliquias.innerHTML.includes(textos.emptyFilter), `${filtro}: la lista quedó en blanco`);
    modifyInv("Axi A1", -1);
    await espera();
    assert.ok(reliquias.innerHTML.includes(textos.emptyRelics), `${filtro}: sin reliquias seguía el texto del filtro`);
    state[filtro] = sinFiltro;
  }
});

test("piezas: registrar una orden se ve con el panel abierto y avisa una sola vez", async () => {
  switchInvView("parts");
  state.primeInventory = { [PIEZA]: 1 };
  inventarioCambiado();
  await espera();
  let avisos = 0;
  const deja = escucha("inventario-cambiado", () => { avisos++; });
  registraSets("akstiletto_prime_set", 3);
  deja();
  await espera();
  assert.equal(state.primeInventory[PIEZA], 3);
  assert.deepEqual(numerosDePieza().map((n) => n.textContent), ["3"]);
  assert.equal(avisos, 1);
});

test("piezas: quitar una a mano y recuperarla del escáner deja la cantidad buena", async () => {
  switchInvView("parts");
  state.primeInventory = { [PIEZA]: 3 };
  inventarioCambiado();
  await espera();
  const antes = piezas.pintados;
  modifyPrimePart(PIEZA, -1);
  await espera();
  assert.deepEqual(numerosDePieza().map((n) => n.textContent), ["2"]);
  assert.equal(piezas.pintados, antes, "cambiar una cantidad repintó la lista entera");
  syncRewardFromGame(PIEZA, 3);
  await espera();
  assert.deepEqual(numerosDePieza().map((n) => n.textContent), ["3"]);
});
