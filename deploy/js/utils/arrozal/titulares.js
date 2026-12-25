import { cumple } from "./logros.js";
import { produccion, resumenVacio, suma } from "./motor.js";
import { TITULAR } from "./reglas.js";

export const premioTitular = (e) => produccion(e) * TITULAR.minutos;

export function sorteaTitular(e, titulares, anterior, azar = Math.random) {
  const valen = titulares.filter((fila) => fila !== anterior && cumple(e, fila.pide));
  return { fila: valen[Math.floor(azar() * valen.length)], premiado: azar() < TITULAR.premiado };
}

export function cobraTitular(e) {
  const res = resumenVacio();
  suma(e, premioTitular(e), res);
  return res;
}
