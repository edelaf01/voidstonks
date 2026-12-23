import { test } from "node:test";
import assert from "node:assert/strict";

let escrituraFalla = false;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { clipboard: { writeText: async () => { if (escrituraFalla) throw new Error("sin permiso"); } } },
});

const { copiaPorSeleccion, portapapeles } = await import("../deploy/js/utils/portapapeles.js");

function documentoFalso({ foco = true, copia = true } = {}) {
  const area = { style: {}, setAttribute() {}, select() {}, remove() { this.quitada = true; } };
  globalThis.document = {
    body: { appendChild() {} },
    hasFocus: () => foco,
    createElement: () => area,
    execCommand: () => copia,
  };
  return area;
}

test("si writeText falla, copia por selección y limpia el textarea", async () => {
  const area = documentoFalso();
  escrituraFalla = true;
  assert.equal(await portapapeles.copia("hola"), "clipboard");
  assert.equal(area.value, "hola");
  assert.ok(area.quitada);
});

test("sin foco no se intenta la selección", () => {
  documentoFalso({ foco: false });
  assert.equal(copiaPorSeleccion("hola"), false);
});

test("si fallan las dos vías lo dice", async () => {
  documentoFalso({ copia: false });
  escrituraFalla = true;
  assert.equal(await portapapeles.copia("hola"), "failed");
});
