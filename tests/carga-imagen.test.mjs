import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { cargaImagen, tamanoSeguro } from "../deploy/js/utils/vision/carga_imagen.js";

const originales = { Image: globalThis.Image, document: globalThis.document, crear: URL.createObjectURL, soltar: URL.revokeObjectURL };
let tam;
let sueltas;

beforeEach(() => {
  sueltas = [];
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = (url) => sueltas.push(url);
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) };
  globalThis.Image = class {
    set src(_url) {
      if (tam) [this.naturalWidth, this.naturalHeight] = tam;
      queueMicrotask(() => (tam ? this.onload() : this.onerror()));
    }
  };
});

afterEach(() => {
  globalThis.Image = originales.Image;
  globalThis.document = originales.document;
  URL.createObjectURL = originales.crear;
  URL.revokeObjectURL = originales.soltar;
});

test("una imagen dentro de los límites conserva su tamaño", () => {
  assert.deepEqual(tamanoSeguro(1920, 1080), [1920, 1080]);
});

test("una imagen grande se reduce por lado o por píxeles sin deformarse", () => {
  assert.deepEqual(tamanoSeguro(8192, 1024), [4096, 512]);
  assert.deepEqual(tamanoSeguro(200, 200, 10000), [100, 100]);
});

test("carga la imagen en un canvas y suelta la URL", async () => {
  tam = [8192, 1024];
  const canvas = await cargaImagen({});
  assert.deepEqual([canvas.width, canvas.height], [4096, 512]);
  assert.deepEqual(sueltas, ["blob:x"]);
});

test("una imagen ilegible o diminuta falla con su motivo y suelta la URL", async () => {
  tam = null;
  await assert.rejects(cargaImagen({}), /^Error: img$/);
  tam = [9, 200];
  await assert.rejects(cargaImagen({}), /^Error: pequena$/);
  assert.equal(sueltas.length, 2);
});
