import { test } from "node:test";
import assert from "node:assert/strict";

const guardado = new Map();
const vigias = new Set();
const oyentesVivos = new Set();
const porSelector = {};

function cuenta(destino) {
  const original = destino.addEventListener.bind(destino);
  destino.addEventListener = (tipo, fn, opciones) => {
    const señal = opciones?.signal;
    if (señal) {
      const marca = {};
      oyentesVivos.add(marca);
      señal.addEventListener("abort", () => oyentesVivos.delete(marca));
    }
    original(tipo, fn, opciones);
  };
  return destino;
}

class Nodo extends EventTarget {
  constructor(tag = "div", caja = { left: 0, top: 0, width: 0, height: 0 }) {
    super();
    Object.assign(this, { tag, hijos: [], padre: null, textContent: "", hidden: false, offsetWidth: 200, offsetHeight: 80 });
    this.clases = new Set();
    this.caja = caja;
    this.style = { setProperty() {} };
    this.classList = {
      contains: (c) => this.clases.has(c),
      add: (c) => this.clases.add(c),
      remove: (c) => this.clases.delete(c),
      toggle: (c, si) => (si ? this.clases.add(c) : this.clases.delete(c)),
    };
  }
  set className(nombres) { nombres.split(" ").forEach((c) => this.clases.add(c)); }
  setAttribute() {}
  append(...hijos) { hijos.forEach((h) => { h.padre = this; this.hijos.push(h); }); }
  remove() { this.padre.hijos.splice(this.padre.hijos.indexOf(this), 1); }
  contains(otro) { return otro === this || this.hijos.some((h) => h.contains(otro)); }
  matches(selector) { return selector.startsWith(":not") ? !this.clases.has(selector.slice(6, -1)) : this.clases.has(selector.slice(1)); }
  closest(selector) { return porSelector[selector] === this ? this : null; }
  animate() { return { cancel() {} }; }
  scrollIntoView() {}
  getBoundingClientRect() {
    const { left, top, width, height } = this.caja;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }
  busca(clase) { return this.clases.has(clase) ? this : this.hijos.map((h) => h.busca(clase)).find(Boolean); }
}

class Vigia {
  constructor(fn) { this.fn = fn; }
  observe() { vigias.add(this); }
  disconnect() { vigias.delete(this); }
}

const body = new Nodo("body");
Object.assign(globalThis, {
  document: Object.assign(cuenta(new EventTarget()), {
    body,
    documentElement: { clientWidth: 1280 },
    createElement: (tag) => new Nodo(tag),
    getElementById: () => null,
    querySelector: (s) => (s === "body" ? body : porSelector[s] || null),
    querySelectorAll: () => [],
    elementsFromPoint: (x, y) => Object.values(porSelector).filter((n) => {
      const r = n.getBoundingClientRect();
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    }),
  }),
  innerHeight: 800,
  localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)), removeItem: (k) => guardado.delete(k) },
  matchMedia: (q) => ({ matches: q.includes("reduced-motion"), addEventListener() {} }),
  getComputedStyle: () => ({ position: "static", cursor: "auto", getPropertyValue: () => "" }),
  MutationObserver: Vigia,
  ResizeObserver: Vigia,
});
const globales = cuenta(new EventTarget());
globalThis.addEventListener = globales.addEventListener;
globalThis.window = globalThis;

const { creaRecorrido, pideRecorrido, RECORRIDOS } = await import("../deploy/js/utils/recorrido.js");
const { RECORRIDO_TEXTS } = await import("../deploy/js/assets/recorrido_texts.js");
const { state } = await import("../deploy/js/state.js");
const { ensenaPestana } = await import("../deploy/js/ui.components/ui_voidy_guia.js");
const { initTutorial } = await import("../deploy/js/ui.components/ui_tutorial.js");

const respira = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

function montaMotor(pasos, { visibles, cumplidos = [], celebra = async () => {} }) {
  const visto = [];
  const oyendo = new Map();
  const motor = creaRecorrido(pasos, {
    seVe: (senal) => visibles.includes(senal),
    cumple: (hecho) => cumplidos.includes(hecho),
    escucha: (paso, alHacer) => {
      oyendo.set(paso.id, alHacer);
      return () => oyendo.delete(paso.id);
    },
    pinta: (paso) => visto.push(paso.id),
    celebra,
    acaba: () => visto.push("fin"),
  });
  return { motor, visto, oyendo };
}

test("salta lo que no se ve o ya está hecho y avanza al hacer la acción", async () => {
  const pasos = [
    { id: "a", senal: "a", hecho: "ya" },
    { id: "b", senal: "b", hecho: "ya", siHecho: { id: "b2", senal: "b2" } },
    { id: "c", senal: "no-existe" },
    { id: "d", senal: "d" },
  ];
  const { motor, visto, oyendo } = montaMotor(pasos, { visibles: ["a", "b", "b2", "d"], cumplidos: ["ya"] });
  motor.sigue();
  assert.deepEqual(visto, ["b2"]);
  await oyendo.get("b2")();
  assert.deepEqual(visto, ["b2", "d"]);
  motor.sigue();
  assert.deepEqual(visto, ["b2", "d", "fin"]);
  assert.equal(oyendo.size, 0);
});

test("salir o pulsar Siguiente durante la celebración no avanza dos veces", async () => {
  const pasos = ["a", "b", "c"].map((id) => ({ id, senal: id }));
  for (const [corta, esperado] of [["sale", ["a"]], ["sigue", ["a", "b"]]]) {
    let acabaCelebracion;
    const celebra = () => new Promise((r) => { acabaCelebracion = r; });
    const { motor, visto, oyendo } = montaMotor(pasos, { visibles: ["a", "b", "c"], celebra });
    motor.sigue();
    const logro = oyendo.get("a")();
    motor[corta]();
    acabaCelebracion();
    await logro;
    assert.deepEqual(visto, esperado);
  }
});

test("entiende cuándo se pide el recorrido en los dos idiomas", () => {
  for (const si of ["enséñame a usar esto", "Tutorial", "¿cómo funciona esto?", "show me around", RECORRIDO_TEXTS.es.pide, RECORRIDO_TEXTS.en.pide]) {
    assert.ok(pideRecorrido(si), si);
  }
  for (const no of ["lith g1", "cómo consigo a Rhino", "show me rhino prime", ""]) assert.ok(!pideRecorrido(no), no);
});

test("cada paso tiene su frase en los dos idiomas", () => {
  const ids = Object.values(RECORRIDOS).flat().flatMap((p) => [p.id, p.siHecho?.id]).filter(Boolean);
  for (const lengua of ["es", "en"]) for (const id of ids) assert.ok(RECORRIDO_TEXTS[lengua].pasos[id], `${lengua} ${id}`);
  assert.deepEqual(Object.keys(RECORRIDO_TEXTS.es.pasos), Object.keys(RECORRIDO_TEXTS.en.pasos));
});

test("Escape cierra el recorrido y no deja oyentes ni observadores", async () => {
  porSelector["#btn-relic-inv-add"] = new Nodo("button", { left: 600, top: 300, width: 60, height: 30 });
  const antes = oyentesVivos.size;
  ensenaPestana("relic");
  assert.equal(body.busca("voidy-globo-texto").textContent, RECORRIDO_TEXTS[state.currentLang].pasos.suma);
  assert.ok(vigias.size > 0 || oyentesVivos.size > antes);
  const escape = new Event("keydown");
  escape.key = "Escape";
  globales.dispatchEvent(escape);
  await respira();
  assert.equal(body.busca("voidy-guia"), undefined);
  assert.ok(!body.clases.has("voidy-guiando"));
  assert.equal(vigias.size, 0);
  assert.equal(oyentesVivos.size, antes);
});

test("tras elegir la reliquia espera al precio, y al salir o al vencer el plazo deja de esperar", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const nodo = (selector, top) => (porSelector[selector] = new Nodo("div", { left: 600, top, width: 60, height: 30 }));
  const antes = oyentesVivos.size;
  const frase = () => body.busca("voidy-globo-texto").textContent;
  const { bien, pasos } = RECORRIDO_TEXTS[state.currentLang];
  const avisa = () => [...vigias].forEach((v) => v.fn());
  const escape = () => globales.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
  nodo("#relicInput", 100);
  nodo("#mode-relic", 700);
  const precio = nodo("#relic-profit-display", 200);
  const contenido = nodo("#relic-contents", 400);

  async function eligeReliquia() {
    precio.clases.add("loading");
    contenido.clases.add("hidden");
    ensenaPestana("relic");
    assert.equal(frase(), pasos.busca);
    contenido.clases.delete("hidden");
    avisa();
    t.mock.timers.tick(700);
    await respira();
    t.mock.timers.tick(5000);
    assert.equal(frase(), bien);
  }

  await eligeReliquia();
  precio.clases.delete("loading");
  avisa();
  assert.equal(frase(), pasos.precio);
  escape();
  await respira();

  await eligeReliquia();
  t.mock.timers.tick(3000);
  assert.equal(frase(), pasos.precio);
  escape();
  await respira();

  await eligeReliquia();
  escape();
  await respira();
  assert.equal(vigias.size, 0);
  assert.equal(oyentesVivos.size, antes);
  t.mock.timers.tick(20000);
  assert.equal(body.busca("voidy-guia"), undefined);
  for (const s of ["#relicInput", "#mode-relic", "#relic-profit-display", "#relic-contents"]) delete porSelector[s];
});

test("al nuevo se le pregunta una vez y su no se recuerda", async (t) => {
  guardado.clear();
  state.activeTab = "relic";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  initTutorial();
  assert.equal(guardado.get("vs:voidy:bienvenida"), "pendiente");
  t.mock.timers.tick(2500);
  await respira();
  assert.equal(body.busca("voidy-globo-texto").textContent, RECORRIDO_TEXTS[state.currentLang].hola);
  body.busca("voidy-globo-pie").hijos[1].dispatchEvent(new Event("click"));
  assert.equal(guardado.get("vs:voidy:bienvenida"), "vista");
  t.mock.timers.tick(6000);
  await respira();
  assert.equal(body.busca("voidy-guia"), undefined);

  const { initTutorial: otraCarga } = await import("../deploy/js/ui.components/ui_tutorial.js?otra");
  otraCarga();
  t.mock.timers.tick(2500);
  await respira();
  assert.equal(body.busca("voidy-guia"), undefined);
});

test("a quien ya usaba la app no se le da la bienvenida", async () => {
  guardado.clear();
  guardado.set("voidStonks_save", "{}");
  const { initTutorial: carga } = await import("../deploy/js/ui.components/ui_tutorial.js?veterano");
  carga();
  assert.equal(guardado.get("vs:voidy:bienvenida"), "vista");
});
