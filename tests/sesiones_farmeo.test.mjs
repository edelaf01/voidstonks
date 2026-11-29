import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ESTADO_SESION_INICIAL,
  siguienteSesion,
} from "../deploy/js/utils/inventory/sesiones_farmeo.js";

test("estado inicial contiene valores nulos", () => {
  assert.deepEqual(ESTADO_SESION_INICIAL, {
    actual: null,
    mision: null,
    reliquia: null,
    cambio: null,
  });
});

test("evento mision actualiza el nombre de la mision", () => {
  const estado = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "mision", nombre: "Mot" });
  assert.equal(estado.mision, "Mot");
});

test("evento reliquia guarda la reliquia pendiente", () => {
  const estado = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "reliquia", nombre: "Axi A1" });
  assert.equal(estado.reliquia, "Axi A1");
});

test("evento inicio arranca una sesion con la mision previa", () => {
  const conMision = { ...ESTADO_SESION_INICIAL, mision: "Mot" };
  const estado = siguienteSesion(conMision, { tipo: "inicio", ahora: 1000, t: 10 });
  assert.equal(estado.actual?.mision, "Mot");
  assert.equal(estado.actual?.inicio, 1000);
  assert.equal(estado.actual?.inicioT, 10);
  assert.equal(estado.actual?.cerrada, false);
});

test("evento recompensas incrementa rondas y calcula duracion", () => {
  const sesion = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const estado = siguienteSesion(sesion, { tipo: "recompensas", ahora: 120000, t: 120 });
  assert.equal(estado.actual.rondas, 1);
  assert.equal(estado.actual.minutos, 2);
});

test("evento confirmadas suma items, plat y emite cambio", () => {
  const sesion = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const items = [{ name: "Braton Prime", qty: 2, plat: 15 }];
  const estado = siguienteSesion(sesion, { tipo: "confirmadas", items, ahora: 60000 });
  assert.equal(estado.actual.plat, 30);
  assert.equal(estado.actual.items.length, 1);
  assert.equal(estado.cambio?.plat, 30);
});

test("evento cierre marca la sesion como cerrada y emite cambio", () => {
  const sesion = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const estado = siguienteSesion(sesion, { tipo: "cierre", ahora: 180000, t: 180 });
  assert.equal(estado.actual.cerrada, true);
  assert.equal(estado.actual.minutos, 3);
  assert.equal(estado.cambio?.cerrada, true);
});

test("evento sin sesion activa no modifica el estado", () => {
  const estado = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "cierre" });
  assert.equal(estado.actual, null);
});

test("el refinamiento queda en la sesion", () => {
  const inicio = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const conReliquia = siguienteSesion(inicio, { tipo: "reliquia", nombre: "Lith B4", refinamiento: "FLAWLESS" });
  assert.equal(conReliquia.actual?.refinamiento, "flawless");

  const conConfirmadas = siguienteSesion(conReliquia, {
    tipo: "confirmadas",
    items: [{ name: "Forma", qty: 1, plat: 0 }],
    ahora: 1000,
  });
  assert.equal(conConfirmadas.actual?.refinamiento, "flawless");

  const conCierre = siguienteSesion(conConfirmadas, { tipo: "cierre", ahora: 2000, t: 2 });
  assert.equal(conCierre.actual?.refinamiento, "flawless");
  assert.equal(conCierre.cambio?.refinamiento, "flawless");

  const inicioInvalido = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const conInvalido = siguienteSesion(inicioInvalido, { tipo: "reliquia", nombre: "Lith B4", refinamiento: "?" });
  assert.equal(conInvalido.actual?.refinamiento ?? null, null);
});

test("confirmadas acumula el esperado de la sesion", () => {
  const inicio = siguienteSesion(ESTADO_SESION_INICIAL, { tipo: "inicio", ahora: 0, t: 0 });
  const paso1 = siguienteSesion(inicio, {
    tipo: "confirmadas",
    items: [{ name: "Braton Prime", qty: 1, plat: 10 }],
    esperado: 40,
    ahora: 1000,
  });
  assert.equal(paso1.actual?.esperado, 40);

  const paso2 = siguienteSesion(paso1, {
    tipo: "confirmadas",
    items: [{ name: "Lex Prime", qty: 1, plat: 15 }],
    esperado: 10,
    ahora: 2000,
  });
  assert.equal(paso2.actual?.esperado, 50);
});
