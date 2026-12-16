import { test } from "node:test";
import assert from "node:assert/strict";
import { DISMISS_PREFIX, recorta, limpiaDescartesAntiguos } from "../deploy/js/utils/hoy_lineas.js";

test("recorta ordena las líneas por prioridad descendente", () => {
  const lineas = [
    { id: "baja", prioridad: 20 },
    { id: "alta", prioridad: 90 },
    { id: "media", prioridad: 50 },
  ];
  assert.deepEqual(recorta(lineas).map((l) => l.id), ["alta", "media", "baja"]);
});

test("recorta deja como mucho tres líneas", () => {
  const lineas = [
    { id: "a", prioridad: 10 },
    { id: "b", prioridad: 40 },
    { id: "c", prioridad: 30 },
    { id: "d", prioridad: 20 },
  ];
  assert.deepEqual(recorta(lineas).map((l) => l.id), ["b", "c", "d"]);
});

test("recorta quita los descartados y deja entrar la siguiente línea", () => {
  const lineas = [
    { id: "a", prioridad: 90 },
    { id: "b", prioridad: 80 },
    { id: "c", prioridad: 70 },
    { id: "d", prioridad: 60 },
  ];
  const ocultos = new Set(["b"]);
  assert.deepEqual(recorta(lineas, ocultos).map((l) => l.id), ["a", "c", "d"]);
});

test("limpiaDescartesAntiguos borra claves de días anteriores y conserva la de hoy y las ajenas", () => {
  const datos = {
    [`${DISMISS_PREFIX}2026-04-10`]: '["a"]',
    [`${DISMISS_PREFIX}2026-04-11`]: '["b"]',
    [`${DISMISS_PREFIX}2026-04-12`]: '["c"]',
    otra_clave: "1",
  };
  const storage = {
    get length() { return Object.keys(datos).length; },
    key: (i) => Object.keys(datos)[i] ?? null,
    removeItem: (k) => { delete datos[k]; },
  };

  const borradas = limpiaDescartesAntiguos(storage, `${DISMISS_PREFIX}2026-04-12`);
  assert.equal(borradas, 2);
  assert.deepEqual(Object.keys(datos).sort(), ["otra_clave", `${DISMISS_PREFIX}2026-04-12`]);
});
