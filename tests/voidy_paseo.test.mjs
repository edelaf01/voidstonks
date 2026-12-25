import { test } from "node:test";
import assert from "node:assert/strict";
import { VOIDY_ENTRADA_TEXTS } from "../deploy/js/assets/voidy_entrada_texts.js";
import { INTENTOS, LADO, LIMITES, TIEMPOS, bloquesAProbar, eligeActo, enUso, estaPisando, lejania, mueveBloque, planTravesura, puntoEn, seQuedaAtras, selectorRespuesta, sePuedeMover, sePuedeTocar, sitioDelBocadillo, trayecto } from "../deploy/js/utils/voidy_paseo.js";

const rect = { left: 100, right: 500, top: 200, bottom: 300, width: 400, height: 100 };
const quieto = { position: "static", animationName: "none", transform: "none", translate: "none", rotate: "none", scale: "none" };

function bloqueFalso({ campo = null, propias = [] } = {}) {
  const vivas = new Set(propias);
  return {
    style: {},
    vivas,
    querySelector: () => campo,
    getAnimations: () => [...vivas],
    getBoundingClientRect: () => rect,
    contains: (el) => el === "dentro",
    animate() {
      const anim = {
        playState: "running",
        pause() { anim.playState = "paused"; },
        cancel() { anim.playState = "idle"; vivas.delete(anim); },
      };
      vivas.add(anim);
      return anim;
    },
  };
}

test("el bloque queda como estaba al volver y al soltarlo a mitad", () => {
  globalThis.getComputedStyle = () => ({ transform: "matrix(1, 0, 0, 1, 20, 0)" });
  const plan = { tipo: "empuja", dx: 20, grados: 0 };

  const vuelve = bloqueFalso();
  let acabada = false;
  const mov = mueveBloque(vuelve, plan, 4, 1000);
  mov.congela();
  mov.vuelve(160, () => { acabada = true; });
  assert.equal(vuelve.vivas.size, 1);
  [...vuelve.vivas][0].onfinish();
  assert.equal(acabada, true);
  assert.equal(vuelve.vivas.size, 0);
  assert.deepEqual(vuelve.style, {});

  const cortado = bloqueFalso();
  mueveBloque(cortado, plan, 4, 1000).suelta();
  assert.equal(cortado.vivas.size, 0);
  assert.deepEqual(cortado.style, {});
});

test("un bloque en uso no se toca", () => {
  const libre = { bloque: bloqueFalso(), rect, puntero: { x: 900, y: 900 }, foco: null, ultimaActividad: 0, ahora: TIEMPOS.calma + 1 };
  assert.equal(enUso(libre), false);
  assert.equal(enUso({ ...libre, puntero: { x: 300, y: 250 } }), true);
  assert.equal(enUso({ ...libre, puntero: { x: 300, y: 300 + LIMITES.cerca - 1 } }), true);
  assert.equal(enUso({ ...libre, foco: "dentro" }), true);
  assert.equal(enUso({ ...libre, ultimaActividad: libre.ahora - 100 }), true);
});

test("no se mueve un bloque con campos, transform o animación propia", () => {
  assert.equal(sePuedeMover(bloqueFalso(), quieto, 800), true);
  assert.equal(sePuedeMover(bloqueFalso({ campo: {} }), quieto, 800), false);
  assert.equal(sePuedeMover(bloqueFalso({ propias: [{}] }), quieto, 800), false);
  assert.equal(sePuedeMover(bloqueFalso(), { ...quieto, transform: "matrix(1, 0, 0, 1, 0, 0)" }, 800), false);
  assert.equal(sePuedeMover(bloqueFalso(), { ...quieto, position: "sticky" }, 800), false);
});

test("la travesura no se pasa de los topes ni se sale del hueco", () => {
  for (const azar of [0, 0.4, 0.99]) {
    const plan = planTravesura(rect, { left: 90, right: 1000 }, () => azar);
    assert.ok(Math.abs(plan.dx) <= LIMITES.px && Math.abs(plan.grados) <= LIMITES.grados);
  }
  assert.equal(planTravesura(rect, { left: 88, right: 500 }, () => 0).dx, -12);
  assert.equal(planTravesura(rect, { left: 100, right: 500 }), null);
});

test("solo se puede pulsar a Voidy cuando no tiene un control debajo", () => {
  const nodo = (pulsable) => ({ closest: () => (pulsable ? {} : null), childNodes: [], matches: () => false });
  const boton = { left: 140, right: 200, top: 230, bottom: 260 };
  const debajo = (x, y) => nodo(x >= boton.left && x <= boton.right && y >= boton.top && y <= boton.bottom);
  assert.equal(sePuedeTocar({ x: 40, y: 200 }, debajo), true);
  assert.equal(sePuedeTocar({ x: 100, y: 200 }, debajo), false);
  assert.equal(sePuedeTocar({ x: 40, y: 200 }, () => undefined), false);
});

test("el salto va seguido de un sitio a otro y pasa por encima de los dos", () => {
  const desde = { x: 100, y: 400 };
  const hasta = { x: 300, y: 250 };
  const { ms, sube, puntos } = trayecto(desde, hasta);
  assert.deepEqual(puntoEn(puntos, 0), desde);
  assert.deepEqual(puntoEn(puntos, 1), hasta);
  assert.ok(Math.min(...puntos.map((p) => p.y)) < hasta.y);
  assert.ok(sube > 0 && sube < ms);

  const caida = trayecto(desde, { x: 100, y: 700 }, true).puntos;
  assert.ok(caida.every((p, i) => !i || p.y >= caida[i - 1].y));
});

test("al desplazar la página elige un bloque alto subiendo y uno bajo bajando", () => {
  const pantalla = { techo: 100, suelo: 850 };
  const bloques = [150, 480, 800].map((top) => ({ left: 100, right: 500, top }));
  const elige = (rumbo) => bloques.toSorted((a, b) => lejania(a, { x: 120, y: 700 }, { ...pantalla, rumbo }) - lejania(b, { x: 120, y: 700 }, { ...pantalla, rumbo }))[0].top;
  assert.equal(elige(-1), 150);
  assert.equal(elige(1), 480);
  assert.equal(elige(0), 800);
  assert.equal(seQuedaAtras(bloques[2], -300, pantalla), true);
  assert.equal(seQuedaAtras(bloques[2], 300, pantalla), false);
  assert.equal(seQuedaAtras(bloques[2], -50, pantalla), false);
  assert.equal(seQuedaAtras({ top: 110 }, 300, pantalla), true);
});

test("un salto a un bloque mucho más alto llega hasta arriba", () => {
  const hasta = { x: 130, y: 60 };
  const { puntos } = trayecto({ x: 100, y: 850 }, hasta);
  assert.deepEqual(puntos.at(-1), hasta);
  assert.ok(Math.min(...puntos.map((p) => p.y)) < hasta.y);
});

test("no se posa en un bloque recortado por su contenedor", () => {
  const fila = { contains: (el) => el === "fila" };
  const debajo = (_, y) => (y >= 300 ? "fila" : "cabecera");
  assert.equal(estaPisando(fila, { x: 100, y: 400 - LADO }, debajo), true);
  assert.equal(estaPisando(fila, { x: 100, y: 200 - LADO }, debajo), false);
});

test("el bocadillo cabe en pantalla y el saludo no tapa controles", () => {
  const limites = { left: 8, right: 367, top: 74, bottom: 659 };
  const voidy = { left: 279, right: 327, top: 400, bottom: 448, width: 48 };
  const base = { voidy, ancho: 180, alto: 56, limites };
  assert.deepEqual(sitioDelBocadillo(base), { x: 187, y: 344 });
  assert.deepEqual(sitioDelBocadillo({ ...base, libre: ({ y }) => y >= 390 }), { x: 95, y: 392 });
  assert.equal(sitioDelBocadillo({ ...base, libre: () => false }), null);
  assert.deepEqual(sitioDelBocadillo({ ...base, ancho: 320, alto: 500 }), { x: 47, y: 74 });
});

test("los textos de Voidy en la entrada tienen lo mismo en los dos idiomas", () => {
  const { es, en } = VOIDY_ENTRADA_TEXTS;
  const forma = (v) => (Array.isArray(v) ? v.map(forma) : typeof v === "object" ? Object.entries(v).map(([k, x]) => [k, k === "href" ? x : forma(x)]) : Boolean(v));
  assert.deepEqual(forma(es), forma(en));
});

test("no repite gesto seguido y se duerme si nadie hace nada", () => {
  const actos = ["pasea", "sienta", "mira"];
  for (const azar of [0, 0.5, 0.99]) assert.notEqual(eligeActo({ actos, anterior: "sienta", inactivo: 0, sueno: 1000 }, () => azar), "sienta");
  assert.equal(eligeActo({ actos, anterior: "", inactivo: 1000, sueno: 1000 }), "duerme");
});

test("selectorRespuesta apunta al vendedor preguntado", () => {
  assert.match(selectorRespuesta({ tab: "bounties", ctx: "weekly", vendedor: "teshin" }), /data-vendor-id="teshin"/);
  assert.equal(selectorRespuesta({ tab: "orders" }), null);
});

test("tras cambiar de pestaña espera y prueba pocos bloques, también de los de arriba", () => {
  assert.ok(TIEMPOS.trasCambio >= 600 && TIEMPOS.trasCambio <= 800);
  const lista = Array.from({ length: 12 }, (_, i) => ({ bloque: {}, rect: { top: 100 + i * 50 } }));
  const lejos = ({ rect }) => 700 - rect.top;
  const probados = new WeakSet();
  const primera = bloquesAProbar(lista, lejos, probados);
  assert.deepEqual(primera.map((b) => lista.indexOf(b)), [11, 10, 0, 1]);
  primera.forEach((b) => probados.add(b.bloque));
  const segunda = bloquesAProbar(lista, lejos, probados);
  assert.equal(segunda.length, INTENTOS);
  assert.ok(segunda.every((b) => !primera.includes(b)));
});
