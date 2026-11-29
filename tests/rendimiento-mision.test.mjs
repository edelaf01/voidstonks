import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agrupaPorMision,
  rondasOptimas,
} from "../deploy/js/utils/inventory/rendimiento_mision.js";

test("agrupa por mision normalizada descartando sesiones no validas", () => {
  const sesiones = [
    { mision: "Tuvul Commons", cerrada: true, minutos: 10, rondas: 1 },
    { mision: " TUVUL  COMMONS ", cerrada: true, minutos: 10, rondas: 1 },
    { mision: "tuvul commons", cerrada: true, minutos: 10, rondas: 1 },
    { mision: "Tuvul Commons", cerrada: false, minutos: 10, rondas: 1 },
    { mision: "Tuvul Commons", cerrada: true, minutos: 0, rondas: 1 },
    { mision: "Tuvul Commons", cerrada: true, minutos: null, rondas: 1 },
    { mision: "Tuvul Commons", cerrada: true, minutos: 10, rondas: 0 },
    { mision: "Tuvul Commons", cerrada: true, minutos: 10, rondas: -1 },
  ];
  const grupos = agrupaPorMision(sesiones);
  assert.equal(grupos.length, 1);
  assert.equal(grupos[0].mision, "TUVUL COMMONS");
  assert.equal(grupos[0].sesiones.length, 3);
});

test("rondasOptimas elige tramo con mejor plat/h con al menos 3 sesiones y margen mayor a 5%", () => {
  const grupo = [
    { rondas: 1, minutos: 60, plat: 100 },
    { rondas: 1, minutos: 60, plat: 100 },
    { rondas: 1, minutos: 60, plat: 100 },
    { rondas: 2, minutos: 60, plat: 104 },
    { rondas: 2, minutos: 60, plat: 104 },
    { rondas: 2, minutos: 60, plat: 104 },
    { rondas: 3, minutos: 60, plat: 120 },
    { rondas: 3, minutos: 60, plat: 120 },
    { rondas: 3, minutos: 60, plat: 120 },
    { rondas: 4, minutos: 60, plat: 200 },
    { rondas: 4, minutos: 60, plat: 200 },
  ];
  const { recomendada, tabla } = rondasOptimas(grupo);
  assert.equal(recomendada, 3);
  assert.equal(tabla.length, 4);
  assert.equal(tabla[0].platH, 100);
  assert.equal(tabla[1].platH, 104);
  assert.equal(tabla[2].platH, 120);
  assert.equal(tabla[3].platH, 200);
});

test("pocas muestras devuelve recomendada null", () => {
  const grupo = [
    { rondas: 1, minutos: 60, plat: 100 },
    { rondas: 1, minutos: 60, plat: 100 },
    { rondas: 2, minutos: 60, plat: 200 },
    { rondas: 2, minutos: 60, plat: 200 },
  ];
  const { recomendada } = rondasOptimas(grupo);
  assert.equal(recomendada, null);
});
