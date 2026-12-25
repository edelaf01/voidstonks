import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { rawState } from "../deploy/js/store/state.store.js";
import { ROPA_PADDY, ROPA_VACIA } from "../deploy/js/utils/voidy_ropa.js";
import { CLAVE_ROPA_VOIDY, cambiaRopaVoidy, leeFiestaVoidy, leeRopaVoidy, limpiaRopaVoidy, ponFiestaVoidy } from "../deploy/js/services/voidy_ropa.service.js";

const datos = new Map();
const olvidaMemoria = () => {
  rawState.voidyRopa = undefined;
  rawState.voidyFiesta = undefined;
};

beforeEach(() => {
  datos.clear();
  olvidaMemoria();
  globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)) };
});

test("sin nada guardado va sin ropa, y con sombrero de paja en el arrozal", () => {
  assert.deepEqual(leeRopaVoidy(), { ...ROPA_VACIA });
  assert.deepEqual(leeRopaVoidy({ arrozal: true }), { ...ROPA_PADDY });
});

test("una ropa guardada que no se puede leer cuenta como vacía", (t) => {
  t.mock.method(console, "warn", () => {});
  datos.set(CLAVE_ROPA_VOIDY, "{roto");
  assert.deepEqual(leeRopaVoidy(), { ...ROPA_VACIA });
});

test("cambiaRopaVoidy toca solo el hueco pedido y lo recuerda", () => {
  cambiaRopaVoidy({ cabeza: "cabeza_lotus" });
  cambiaRopaVoidy({ espalda: "espalda_orokin" });
  olvidaMemoria();
  assert.deepEqual(leeRopaVoidy(), { cabeza: "cabeza_lotus", cara: null, espalda: "espalda_orokin" });
});

test("cambiaRopaVoidy no acepta una pieza de otro hueco", () => {
  assert.equal(cambiaRopaVoidy({ cara: "cabeza_lotus" }).cara, null);
});

test("limpiaRopaVoidy quita lo que no está permitido y conserva lo demás", () => {
  assert.equal(limpiaRopaVoidy(["cabeza_lotus"]), null);
  cambiaRopaVoidy({ cabeza: "cabeza_lotus", espalda: "espalda_orokin" });
  assert.deepEqual(limpiaRopaVoidy(["cabeza_lotus"]), { cabeza: "cabeza_lotus", cara: null, espalda: null });
});

test("la ropa de fiesta viene encendida y se puede apagar", () => {
  assert.equal(leeFiestaVoidy(), true);
  ponFiestaVoidy(false);
  olvidaMemoria();
  assert.equal(leeFiestaVoidy(), false);
});
