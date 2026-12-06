import { test } from "node:test";
import assert from "node:assert/strict";

const { setIntervalVisible } = await import("../deploy/js/utils/intervalo_visible.js");

test("con la pestaña oculta no ejecuta y al volver ejecuta si ya tocaba", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  let oyente = null;
  globalThis.document = { hidden: true, addEventListener: (_, f) => { oyente = f; } };
  let n = 0;
  const id = setIntervalVisible(() => n++, 100);
  t.mock.timers.tick(100);
  assert.equal(n, 0);
  globalThis.document.hidden = false;
  oyente();
  assert.equal(n, 1);
  clearInterval(id);
  delete globalThis.document;
});
