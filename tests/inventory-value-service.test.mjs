import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const { state } = await import("../deploy/js/state.js");
const {
  calculateGroupSubtotal,
  sumIndividualParts,
  calculatePossibleSets,
  calculateSetPlusLeftovers,
  arbitrajeSet,
  ARBITRAJE,
} = await import("../deploy/js/services/inventory/inventory_value.service.js");

const MANIFEST = [{
  name: "Saryn Prime",
  components: [
    { name: "Blueprint", itemCount: 1 },
    { name: "Chassis", itemCount: 2 },
    { name: "Systems", itemCount: 1 },
  ],
}];

const PIEZAS = ["Saryn Prime", "Saryn Prime Chassis", "Saryn Prime Systems"];

const grupo = (parts, extra = {}) => ({ parts, setPrice: 0, setPriceLoaded: false, ...extra });
const pieza = (qty, price) => ({ qty, price });

function conBase(fn) {
  const antes = { m: state.primeManifest, s: state.setsDatabase, i: state.itemsDatabase };
  state.primeManifest = MANIFEST;
  state.setsDatabase = { "Saryn Prime": PIEZAS };
  state.itemsDatabase = Object.fromEntries(PIEZAS.map((n) => [n, {}]));
  try { fn(); } finally {
    state.primeManifest = antes.m; state.setsDatabase = antes.s; state.itemsDatabase = antes.i;
  }
}

test("sin piezas para un set completo se suman las sueltas", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(1, 20),
    }, { setPrice: 500, setPriceLoaded: true });
    assert.equal(calculateGroupSubtotal("Saryn Prime", g), 30);
  });
});

test("con el set completo manda el precio del set, no el de las piezas", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(2, 20),
      "Saryn Prime Systems": pieza(1, 30),
    }, { setPrice: 500, setPriceLoaded: true });
    assert.equal(calculateGroupSubtotal("Saryn Prime", g), 500, "80 en piezas valen 500 armadas");
  });
});

test("lo que sobra tras armar los sets se cuenta aparte", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(3, 10),
      "Saryn Prime Chassis": pieza(2, 20),
      "Saryn Prime Systems": pieza(1, 30),
    }, { setPrice: 500, setPriceLoaded: true });
    assert.equal(calculateGroupSubtotal("Saryn Prime", g), 520);
  });
});

test("mientras el precio del set no llega se suma por piezas", () => {
  conBase(() => {
    const parts = {
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(2, 20),
      "Saryn Prime Systems": pieza(1, 30),
    };
    assert.equal(calculateGroupSubtotal("Saryn Prime", grupo(parts)), 80);
    assert.equal(
      calculateGroupSubtotal("Saryn Prime", grupo(parts, { setPrice: 500, setPriceLoaded: true })),
      500,
    );
  });
});

test('"Otros" siempre se suma pieza a pieza', () => {
  conBase(() => {
    const g = grupo({ Forma: pieza(3, 5) }, { setPrice: 999, setPriceLoaded: true });
    assert.equal(calculateGroupSubtotal("Otros", g), 15);
  });
});

test("un set que no está en ninguna base se suma pieza a pieza", () => {
  conBase(() => {
    state.setsDatabase = {};
    state.itemsDatabase = {};
    const g = grupo({ "Fantasma Prime Blade": pieza(2, 7) }, { setPrice: 900, setPriceLoaded: true });
    assert.equal(calculateGroupSubtotal("Fantasma Prime", g), 14);
  });
});

test("las cantidades y los precios que falten cuentan como cero", () => {
  assert.equal(sumIndividualParts({ a: {}, b: pieza(2, undefined), c: pieza(undefined, 9) }), 0);
  assert.equal(sumIndividualParts({}), 0);
});

test("los sets posibles los limita la pieza más escasa, contando duplicados", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(5, 0),
      "Saryn Prime Chassis": pieza(4, 0),
      "Saryn Prime Systems": pieza(5, 0),
    });
    assert.equal(calculatePossibleSets("Saryn Prime", g, PIEZAS), 2);
  });
});

test("si falta una pieza entera no hay ningún set", () => {
  conBase(() => {
    const g = grupo({ "Saryn Prime": pieza(9, 0), "Saryn Prime Chassis": pieza(9, 0) });
    assert.equal(calculatePossibleSets("Saryn Prime", g, PIEZAS), 0, "sin Systems no hay set");
  });
});

test("una lista de piezas vacía da cero sets, no el centinela", () => {
  assert.equal(calculatePossibleSets("Saryn Prime", grupo({}), []), 0);
});

test("los restos negativos no restan del total", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(2, 20),
    }, { setPrice: 100 });
    assert.equal(calculateSetPlusLeftovers("Saryn Prime", g, 1), 100, "no sobra nada de nada");
  });
});

test("set mas caro que piezas sueltas recomienda set", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(2, 15),
      "Saryn Prime Systems": pieza(1, 20),
    }, { setPrice: 120, setPriceLoaded: true });
    assert.deepEqual(arbitrajeSet("Saryn Prime", g, PIEZAS), { mejor: "set", diff: 60 });
  });
});

test("piezas sueltas mas caras que el set recomienda piezas", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 40),
      "Saryn Prime Chassis": pieza(2, 40),
      "Saryn Prime Systems": pieza(1, 40),
    }, { setPrice: 50, setPriceLoaded: true });
    assert.deepEqual(arbitrajeSet("Saryn Prime", g, PIEZAS), { mejor: "piezas", diff: 110 });
  });
});

test("diferencia por debajo del umbral devuelve null", () => {
  conBase(() => {
    const bajoPlat = grupo({
      "Saryn Prime": pieza(1, 5),
      "Saryn Prime Chassis": pieza(2, 5),
      "Saryn Prime Systems": pieza(1, 5),
    }, { setPrice: 23, setPriceLoaded: true });
    assert.equal(arbitrajeSet("Saryn Prime", bajoPlat, PIEZAS), null);

    const bajoPct = grupo({
      "Saryn Prime": pieza(1, 50),
      "Saryn Prime Chassis": pieza(2, 50),
      "Saryn Prime Systems": pieza(1, 50),
    }, { setPrice: 206, setPriceLoaded: true });
    assert.equal(arbitrajeSet("Saryn Prime", bajoPct, PIEZAS), null);
  });
});

test("pieza con cantidad y sin precio devuelve null", () => {
  conBase(() => {
    const g = grupo({
      "Saryn Prime": pieza(1, 10),
      "Saryn Prime Chassis": pieza(2, 0),
      "Saryn Prime Systems": pieza(1, 20),
    }, { setPrice: 120, setPriceLoaded: true });
    assert.equal(arbitrajeSet("Saryn Prime", g, PIEZAS), null);
  });
});

test("set sin precio cargado o menor al minimo devuelve null", () => {
  conBase(() => {
    const partes = {
      "Saryn Prime": pieza(1, 2),
      "Saryn Prime Chassis": pieza(2, 2),
      "Saryn Prime Systems": pieza(1, 2),
    };
    const noLoaded = grupo(partes, { setPrice: 100, setPriceLoaded: false });
    assert.equal(arbitrajeSet("Saryn Prime", noLoaded, PIEZAS), null);

    const precioBajo = grupo(partes, { setPrice: 14, setPriceLoaded: true });
    assert.equal(arbitrajeSet("Saryn Prime", precioBajo, PIEZAS), null);
    assert.equal(ARBITRAJE.PRECIO_MIN, 15);
  });
});
