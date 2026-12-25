import { test } from "node:test";
import assert from "node:assert/strict";

class Nodo {
  constructor(tag) { this.tag = tag; this.hijos = []; this.dataset = {}; this.className = ""; this.oyentes = {}; }
  set textContent(v) { this.hijos = [v]; }
  get textContent() { return this.hijos.map((h) => (h instanceof Nodo ? h.textContent : h)).join(""); }
  append(...h) { for (const x of h) if (x instanceof Nodo) x.padre = this; this.hijos.push(...h); }
  replaceChildren(...h) { this.hijos = []; this.append(...h); }
  remove() { this.padre.hijos = this.padre.hijos.filter((h) => h !== this); }
  setAttribute() {}
  addEventListener(tipo, fn) { this.oyentes[tipo] = fn; }
  querySelector(s) { return /"(route|cards)"/.test(s) ? (this[s] ??= new Nodo("div")) : null; }
  querySelectorAll() { return []; }
  busca(clase) {
    const propios = this.className.split(" ").includes(clase) ? [this] : [];
    return propios.concat(...this.hijos.filter((h) => h instanceof Nodo).map((h) => h.busca(clase)));
  }
}

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis;
globalThis.document = {
  createElement: (tag) => new Nodo(tag),
  querySelectorAll: () => [],
  querySelector: () => null,
  getElementById: () => null,
  addEventListener() {},
  documentElement: new Nodo("html"),
  body: new Nodo("body"),
};

const { state } = await import("../deploy/js/state.js");
const { FARM_ROUTES_TEXTS } = await import("../deploy/js/assets/farm_routes_texts.js");
const { renderRelicPicks } = await import("../deploy/js/ui.components/farms/ui_relic_picks.js");

const SET = "Akarius Prime";
const PIEZA = `${SET} Receiver`;

function pinta({ lang = "es", tengo = {}, itemCount = 1 } = {}) {
  globalThis.MEMORY_CACHE = new Map([["akarius_prime_receiver", "20"], ["akarius_prime_set", "150"], ["forma_blueprint", "5"]]);
  state.currentLang = lang;
  state.squadSize = 1;
  state.primeInventory = tengo;
  state.inventory = [{ name: "Lith A1 Relic", count: 1 }];
  state.setsDatabase = { [SET]: [`${SET} Blueprint`, `${SET} Barrel`, PIEZA] };
  state.primeManifest = [{ name: SET, components: [{ name: "Receiver", itemCount }] }];
  state.relicsDatabase = { "Lith A1": [{ name: PIEZA, chance: 11 }, { name: "Forma Blueprint", chance: 25.33 }] };
  const raiz = new Nodo("div");
  const fisura = { node: "Hepit (Void)", type: "Capture", tier: "Lith", expiry: Date.now() + 3600e3 };
  renderRelicPicks(raiz, [], FARM_ROUTES_TEXTS[lang], [fisura]);
  const filas = raiz.querySelector('[data-fr="cards"]').querySelector('[data-rp="route"]').busca("fr-pieza");
  return (nombre) => filas.find((f) => f.textContent.startsWith(nombre));
}

const etiqueta = (fila) => fila.busca("fr-motivo")[0];

test("la última pieza del set dice que lo cierra", () => {
  const tengo = { [`${SET} Blueprint`]: 1, [`${SET} Barrel`]: 1 };
  assert.equal(etiqueta(pinta({ tengo })(PIEZA)).textContent, "cierra set");
  assert.equal(etiqueta(pinta({ tengo, lang: "en" })(PIEZA)).textContent, "completes set");
});

test("si al set le faltan más piezas la etiqueta dice cuántas", () => {
  const es = etiqueta(pinta()(PIEZA));
  assert.equal(es.textContent, "faltan 3 del set");
  assert.equal(es.className, "fr-motivo");
  assert.equal(etiqueta(pinta({ lang: "en" })(PIEZA)).textContent, "set missing 3");
});

test("la pieza enlaza a su set y la que no tiene set queda en texto", () => {
  const fila = pinta();
  const enlace = fila(PIEZA).busca("fr-pieza-nombre")[0];
  assert.equal(enlace.tag, "button");
  assert.deepEqual(enlace.dataset, { farmKind: "set", farmTarget: SET });
  const forma = fila("Forma Blueprint").busca("fr-pieza-nombre")[0];
  assert.equal(forma.tag, "span");
  assert.deepEqual(forma.dataset, {});
});

test("una miniatura que no carga desaparece y deja el nombre", () => {
  const nombre = pinta()(PIEZA).busca("fr-pieza-nombre")[0];
  const [icono] = nombre.busca("fr-pieza-icono");
  assert.equal(icono.src, "assets/relic_contents/prime_receiver.webp");
  icono.oyentes.error();
  assert.equal(nombre.busca("fr-pieza-icono").length, 0);
  assert.equal(nombre.textContent, PIEZA);
});
