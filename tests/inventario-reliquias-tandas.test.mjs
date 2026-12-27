import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";

const espera = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const nodos = new Map();
const colaRaf = [];
const busquedasPrecio = [];

let reloj = 0;
const nowOriginal = globalThis.performance.now.bind(globalThis.performance);
globalThis.performance.now = () => {
  reloj += 3;
  return reloj;
};

function cantidad(nodo, patron) {
  if (!patron.test(nodo.html)) return null;
  return {
    classList: { add() {}, remove() {} },
    get textContent() { return patron.exec(nodo.html)[2]; },
    set textContent(v) { nodo.html = nodo.html.replace(patron, `$1${v}`); },
  };
}

function elemento() {
  const clases = new Set();
  let scroll = 0;
  const nodo = {
    html: "",
    children: [],
    dataset: {},
    style: {},
    parentNode: null,
    classList: {
      add: (c) => clases.add(c),
      remove: (c) => clases.delete(c),
      contains: (c) => clases.has(c),
      toggle: (c, force) => (force === undefined
        ? (clases.delete(c) ? false : !!clases.add(c))
        : (force ? (clases.add(c), true) : (clases.delete(c), false))),
    },
    get scrollTop() { return scroll; },
    set scrollTop(v) {
      scroll = Math.max(0, Math.min(Number(v) || 0, nodo.children.length * 80));
    },
    get innerHTML() { return nodo.html; },
    set innerHTML(v) {
      for (const hijo of nodo.children) hijo.parentNode = null;
      nodo.html = v;
      nodo.children = [];
    },
    get firstElementChild() { return nodo.children[0] || nodo; },
    replaceChildren: (...hijos) => {
      nodo.innerHTML = "";
      for (const h of hijos) nodo.appendChild(h);
    },
    appendChild: (hijo) => {
      const lista = hijo.esFragmento ? hijo.children.splice(0) : [hijo];
      for (const n of lista) {
        n.parentNode = nodo;
        n.remove = () => {
          nodo.children = nodo.children.filter((x) => x !== n);
          n.parentNode = null;
        };
        nodo.children.push(n);
      }
      return hijo;
    },
    querySelector: (sel) => (sel === ".qty-label" ? cantidad(nodo, /(class="qty-label">)([^<]*)/) : null),
    querySelectorAll: () => [],
    append() {},
    prepend() {},
    remove() { nodo.parentNode = null; },
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
  };
  return nodo;
}

for (const id of ["inventory-container", "inventory-list", "inventory-list-parts", "inv-tab-relics", "inv-tab-parts"]) {
  nodos.set(id, elemento());
}
const reliquias = nodos.get("inventory-list");

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.requestAnimationFrame = (fn) => {
  colaRaf.push(fn);
  return colaRaf.length;
};
globalThis.CSS = { escape: (s) => s };
globalThis.fetch = async () => { throw new Error("sin red"); };
globalThis.document = {
  body: elemento(),
  getElementById: (id) => {
    if (typeof id === "string" && id.startsWith("price-")) {
      busquedasPrecio.push({ id, filasEnLista: reliquias.children.length });
    }
    return nodos.get(id) || null;
  },
  querySelector: (sel) => {
    const nombre = /^\.inv-row\[data-relic="(.*)"\]$/.exec(sel)?.[1];
    return (nombre && reliquias.children.find((f) => f.dataset.relic === nombre)) || null;
  },
  querySelectorAll: () => [],
  createElement: elemento,
  createDocumentFragment: () => {
    const f = elemento();
    f.esFragmento = true;
    return f;
  },
  addEventListener() {},
};

const { state } = await import("../deploy/js/state.js");
const { TEXTS } = await import("../deploy/js/config.js");
const { renderInventory, modifyInv, switchInvView, toggleInventoryPanel } =
  await import("../deploy/js/ui.components/inventory/ui_inventory.js");

const loteReliquias = (n) => Array.from({ length: n }, (_, i) => ({ name: `Lith A${i + 1}`, count: 1 }));
const nombresPintados = () => reliquias.children.map((f) => f.dataset.relic);

async function unFotograma() {
  const fn = colaRaf.shift();
  if (!fn) return false;
  fn();
  await new Promise((r) => setImmediate(r));
  return true;
}

async function agotaFotogramas(max = 200) {
  let n = 0;
  while (colaRaf.length > 0 && n < max) {
    await unFotograma();
    n++;
  }
  return n;
}

before(() => {
  switchInvView("relics");
  toggleInventoryPanel(true);
});

beforeEach(async () => {
  state.inventory = [];
  state.invGoal = "recent";
  state.invSearchVal = "";
  state.invFilterTier = "ALL";
  state.invOnlyActive = false;
  state.relicsDatabase = {};
  state.setsDatabase = {};
  state.relicStatusDB = {};
  reliquias.scrollTop = 0;
  await espera();
  colaRaf.length = 0;
  busquedasPrecio.length = 0;
});

after(() => {
  globalThis.performance.now = nowOriginal;
});

test("reliquias: la primera tanda no las pinta todas y al agotar fotogramas están todas en orden", async () => {
  const lista = loteReliquias(10);
  state.inventory = lista;
  renderInventory();
  await espera();

  assert.ok(reliquias.children.length > 0);
  assert.ok(reliquias.children.length < lista.length);
  assert.ok(colaRaf.length > 0);

  await agotaFotogramas();
  assert.deepEqual(nombresPintados(), lista.map((r) => r.name).reverse());
});

test("reliquias: cambiar la búsqueda a mitad cancela la tanda vieja", async () => {
  state.inventory = [...loteReliquias(8), { name: "Axi Z1", count: 1 }, { name: "Axi Z2", count: 1 }];
  renderInventory();
  await espera();

  assert.ok(reliquias.children.length > 0 && reliquias.children.length < 10);
  assert.ok(colaRaf.length > 0);

  state.invSearchVal = "axi";
  renderInventory();
  await espera();
  await agotaFotogramas();

  assert.deepEqual(nombresPintados(), ["Axi Z2", "Axi Z1"]);
});

test("reliquias: borrar con modifyInv una reliquia aún no pintada no la deja aparecer", async () => {
  const lista = loteReliquias(10);
  state.inventory = lista;
  renderInventory();
  await espera();

  assert.ok(!nombresPintados().includes("Lith A1"));
  assert.ok(colaRaf.length > 0);

  modifyInv("Lith A1", -1);
  await espera();
  await agotaFotogramas();

  assert.ok(!nombresPintados().includes("Lith A1"));
  assert.deepEqual(nombresPintados(), loteReliquias(10).slice(1).map((r) => r.name).reverse());
});

test("reliquias: vaciar el inventario a mitad deja solo el texto de vacío", async () => {
  state.inventory = loteReliquias(10);
  renderInventory();
  await espera();

  assert.ok(reliquias.children.length > 0 && reliquias.children.length < 10);
  assert.ok(colaRaf.length > 0);

  state.inventory = [];
  renderInventory();
  await agotaFotogramas();

  assert.equal(reliquias.children.length, 0);
  assert.ok(reliquias.innerHTML.includes(TEXTS[state.currentLang].inventory.emptyRelics));
});

test("reliquias: no se buscan elementos price- por id hasta insertar la última fila", async () => {
  state.inventory = loteReliquias(10);
  renderInventory();
  await espera();

  assert.ok(reliquias.children.length < 10);
  assert.equal(busquedasPrecio.length, 0);

  await unFotograma();
  assert.ok(reliquias.children.length < 10);
  assert.equal(busquedasPrecio.length, 0);

  await agotaFotogramas();
  assert.equal(reliquias.children.length, 10);
  assert.equal(busquedasPrecio.length, 10);
  assert.ok(busquedasPrecio.every((b) => b.filasEnLista === 10));
});

test("reliquias: buscar y borrar búsqueda reaprovecha filas y modifyInv actualiza la cantidad", async () => {
  state.inventory = [
    { name: "Lith A1", count: 1 },
    { name: "Meso B2", count: 2 },
    { name: "Axi C3", count: 1 },
    { name: "Neo D4", count: 4 },
  ];
  renderInventory();
  await espera();
  await agotaFotogramas();

  const nodosIniciales = new Map(reliquias.children.map((f) => [f.dataset.relic, f]));
  assert.equal(nodosIniciales.size, 4);

  state.invSearchVal = "lith";
  renderInventory();
  await espera();
  await agotaFotogramas();
  assert.deepEqual(nombresPintados(), ["Lith A1"]);
  assert.equal(reliquias.children[0], nodosIniciales.get("Lith A1"));

  state.invSearchVal = "";
  renderInventory();
  await espera();
  await agotaFotogramas();
  assert.equal(reliquias.children.length, 4);
  for (const fila of reliquias.children) {
    assert.equal(fila, nodosIniciales.get(fila.dataset.relic));
  }

  modifyInv("Lith A1", 2);
  const filaLith = reliquias.children.find((f) => f.dataset.relic === "Lith A1");
  assert.equal(filaLith.querySelector(".qty-label").textContent, "x3");

  state.invSearchVal = "lith";
  renderInventory();
  await espera();
  await agotaFotogramas();
  assert.equal(reliquias.children[0].querySelector(".qty-label").textContent, "x3");
  assert.notEqual(reliquias.children[0], nodosIniciales.get("Lith A1"));
});

test("reliquias: repintar la misma vista conserva scrollTop y cambiar la búsqueda lo deja en 0", async () => {
  state.inventory = loteReliquias(10);
  renderInventory();
  await espera();
  await agotaFotogramas();

  reliquias.scrollTop = 500;
  assert.equal(reliquias.scrollTop, 500);

  state.inventory = loteReliquias(11);
  renderInventory();
  reliquias.scrollTop = 500;
  assert.equal(reliquias.scrollTop, 500);
  await espera();
  assert.ok(reliquias.children.length > 0 && reliquias.children.length < 11);
  assert.ok(reliquias.scrollTop < 500);
  await agotaFotogramas();
  assert.equal(reliquias.scrollTop, 500);

  state.invSearchVal = "lith";
  renderInventory();
  await espera();
  await agotaFotogramas();
  assert.equal(reliquias.scrollTop, 0);
});

test("reliquias: cambiar a piezas a mitad de un repintado cancela la tanda oculta y conserva scrollTop al volver", async () => {
  state.inventory = loteReliquias(10);
  renderInventory();
  await espera();
  await agotaFotogramas();

  reliquias.scrollTop = 500;
  assert.equal(reliquias.scrollTop, 500);

  state.inventory = loteReliquias(11);
  renderInventory();
  await espera();
  assert.ok(reliquias.children.length > 0 && reliquias.children.length < 11);

  switchInvView("parts");
  assert.equal(reliquias.style.display, "none");
  const filasAlSalir = reliquias.children.length;
  await agotaFotogramas();
  assert.equal(reliquias.children.length, filasAlSalir);

  switchInvView("relics");
  await espera();
  await agotaFotogramas();
  assert.equal(reliquias.children.length, 11);
  assert.equal(reliquias.scrollTop, 500);
});

test("reliquias: cerrar el panel a mitad de un repintado cancela la tanda oculta y conserva scrollTop al reabrir", async () => {
  state.inventory = loteReliquias(10);
  renderInventory();
  await espera();
  await agotaFotogramas();

  reliquias.scrollTop = 500;
  assert.equal(reliquias.scrollTop, 500);

  state.inventory = loteReliquias(11);
  renderInventory();
  await espera();
  assert.ok(reliquias.children.length > 0 && reliquias.children.length < 11);

  toggleInventoryPanel(false);
  const filasAlCerrar = reliquias.children.length;
  await agotaFotogramas();
  assert.equal(reliquias.children.length, filasAlCerrar);

  toggleInventoryPanel(true);
  await espera();
  await agotaFotogramas();
  assert.equal(reliquias.children.length, 11);
  assert.equal(reliquias.scrollTop, 500);
});
