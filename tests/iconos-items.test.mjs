import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { ICONOS_ITEMS, iconoItem, iconoMoneda, rutaIconoContenido } from "../deploy/js/utils/iconos_items.js";

const KUVA = "/Lotus/Types/Items/MiscItems/Kuva";

test("la ruta de un contenido sale del nombre sin signos ni mayúsculas", () => {
  assert.equal(rutaIconoContenido(" Saya's  Visions "), "assets/relic_contents/sayas_visions.webp");
});

test("todos los iconos de la tabla existen", () => {
  const faltan = Object.values(ICONOS_ITEMS).filter((ruta) => !existsSync(new URL(`../deploy/${ruta}`, import.meta.url)));
  assert.deepEqual(faltan, []);
});

test("el icono de un objeto prefiere su imagen, luego la tabla y luego el riven", () => {
  assert.equal(iconoItem({ img: "propia.webp", uniqueName: KUVA, riven: true }), "propia.webp");
  assert.equal(iconoItem({ uniqueName: KUVA, riven: true }), ICONOS_ITEMS[KUVA]);
  assert.equal(iconoItem({ riven: true }), "assets/mods/veiled_riven.webp");
});

test("un objeto sin imagen ni ruta se busca por nombre, suelto o por idioma", () => {
  const ruta = "assets/items/archgun_arcane_adapter.svg";
  assert.equal(iconoItem({ nombre: "Archgun Arcane Adapter" }), ruta);
  assert.equal(iconoItem({ nombre: { en: "Archgun Arcane Adapter" } }), ruta);
});

test("sin icono conocido se devuelve vacío", () => {
  assert.equal(iconoItem(null), "");
  assert.equal(iconoItem({ nombre: "Desconocido" }), "");
  assert.equal(iconoMoneda(null), "");
  assert.equal(iconoMoneda({ uniqueName: "/Desconocida" }), "");
});

test("el icono de una moneda prefiere su imagen y luego la tabla", () => {
  assert.equal(iconoMoneda({ img: "propia.webp", uniqueName: KUVA }), "propia.webp");
  assert.equal(iconoMoneda({ uniqueName: KUVA }), ICONOS_ITEMS[KUVA]);
});
