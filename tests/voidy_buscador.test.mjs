import { test } from "node:test";
import assert from "node:assert/strict";

const LADO = 48;
const caja = { left: 100, right: 700, top: 200, bottom: 600 };
let avisaClase = null;
let avisaTamano = null;
let actor = null;

class Nodo extends EventTarget {
  constructor() {
    super();
    this.clases = new Set();
    this.hijos = [];
    this.style = { setProperty() {} };
    this.classList = {
      contains: (c) => this.clases.has(c),
      toggle: (c, si) => (si ? this.clases.add(c) : this.clases.delete(c)),
    };
  }
  set className(nombres) { nombres.split(" ").forEach((c) => this.clases.add(c)); }
  setAttribute() {}
  append(...hijos) { this.hijos.push(...hijos); }
  animate() { return { cancel() {} }; }
  closest(selector) { return selector === ".palette" ? palette : velo; }
  getBoundingClientRect() { return { left: caja.left + 10, top: caja.top + 10 }; }
}

const palette = { getBoundingClientRect: () => caja };
const velo = new Nodo();
velo.append = (nodo) => { actor = nodo; };

Object.assign(globalThis, {
  document: Object.assign(new EventTarget(), { body: new Nodo(), documentElement: { lang: "es" }, hidden: false, createElement: () => new Nodo() }),
  addEventListener() {},
  matchMedia: () => ({ matches: false }),
  MutationObserver: class { constructor(fn) { avisaClase = fn; } observe() {} },
  ResizeObserver: class { constructor(fn) { avisaTamano = fn; } observe() {} },
});

const { ANIMACIONES } = await import("../deploy/js/utils/voidy_festivos.js");
const { creaActor, creaVoidy } = await import("../deploy/js/ui.components/ui_voidy.js");
const altura = () => Number(actor.style.transform.match(/, (-?[\d.]+)px/)[1]);
const fila = () => Math.abs(Number.parseFloat(actor.hijos[0].style.backgroundPosition.split(" ")[1])) / LADO;
const enBorde = () => caja.top - LADO + 2;
const enCabecera = () => caja.top + 10;

async function pasa(t, ms) {
  for (let i = 0; i < ms; i += 50) {
    t.mock.timers.tick(50);
    for (let k = 0; k < 8; k++) await Promise.resolve();
  }
}

function desplaza(lista, hasta) {
  lista.scrollTop = hasta;
  const evento = new Event("scroll");
  Object.defineProperty(evento, "target", { value: lista });
  velo.dispatchEvent(evento);
}

test("el Voidy del buscador sigue el desplazamiento, el cambio de tamaño y acaba los sombreros", async (t) => {
  let ahora = 0;
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2027, 5, 1) });
  t.mock.method(performance, "now", () => (ahora += 1));
  t.mock.method(Math, "random", () => 0.3);
  const voidy = creaVoidy(LADO);
  globalThis.document.body.clases.add("palette-open");
  avisaClase();
  await pasa(t, 3500);
  assert.equal(altura(), enCabecera());

  const lista = { scrollTop: 0 };
  ahora += 5000;
  desplaza(lista, 200);
  desplaza(lista, 100);
  await pasa(t, 900);
  assert.equal(altura(), enBorde());
  desplaza(lista, 300);
  await pasa(t, 900);
  assert.equal(altura(), enCabecera());

  caja.top = 120;
  avisaTamano();
  await pasa(t, 1000);
  assert.equal(altura(), enCabecera());

  voidy.anima("tf2_hats", 3);
  await pasa(t, 500);
  voidy.quieto();
  voidy.anima("curious", 2);
  await pasa(t, 2000);
  assert.equal(fila(), ANIMACIONES.tf2_hats.fila);
  await pasa(t, 800);
  assert.equal(fila(), ANIMACIONES.curious.fila);

  globalThis.document.body.clases.delete("palette-open");
  avisaClase();
});

test("se cambia de ropa al pasar la medianoche y al cambiar de idioma, y con menos movimiento queda fija", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(2026, 11, 30, 23, 59, 59) });
  const voidy = creaActor(LADO);
  actor = voidy.nodo;
  const puesta = (nombre) => assert.equal(fila(), ANIMACIONES[nombre].fila);
  puesta("navidad_idle");
  t.mock.timers.setTime(new Date(2026, 11, 31).getTime());
  voidy.quieto();
  puesta("anonuevo_idle");
  const salto = voidy.salta({ x: 200, y: 0 });
  const vistas = new Set([fila()]);
  for (let ms = 0; ms < 2000; ms += 50) {
    await pasa(t, 50);
    vistas.add(fila());
  }
  assert.equal(await salto, true);
  assert.deepEqual([...vistas], ["jump", "fall", "land", "idle"].map((g) => ANIMACIONES[`anonuevo_${g}`].fila));

  t.mock.timers.setTime(new Date(2027, 5, 1).getTime());
  const azar = t.mock.method(Math, "random", () => 0.01);
  voidy.camina(20);
  puesta("arroz_walk");
  voidy.gesto("wave");
  puesta("arroz_wave");
  azar.mock.restore();

  t.mock.timers.setTime(new Date(2027, 2, 24).getTime());
  t.mock.method(globalThis, "matchMedia", () => ({ matches: true }));
  voidy.quieto();
  puesta("semanasanta");
  voidy.refresca("en");
  puesta("arroz_idle");
  voidy.refresca("es");
  puesta("semanasanta");
});
