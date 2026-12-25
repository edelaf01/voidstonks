import test from "node:test";
import assert from "node:assert/strict";

const { state } = await import("../deploy/js/state.js");
const {
  cargarCombinados,
  combinadosPermitidos,
  datosCombinadosArma,
  esIncarnonDistancia,
  clasificarCombinados,
} = await import("../deploy/js/utils/rivens/riven_combinados.js");

const A = "Corrosive Damage";
const B = "Viral Damage";
const C = "Magnetic Damage";
const MUNICION = "Ammo Efficiency";

test("clasificarCombinados con menos de 5 vendedores o sin datos deja el stat en pocos anuncios", () => {
  const r = clasificarCombinados({ stats: [A, B, C], datosArma: { [A]: [4, 9], [B]: [5, 1.1] } });
  assert.deepEqual(r.pocos, [A, C]);
  assert.deepEqual(r.mid, [B]);
});

test("clasificarCombinados con varios elegibles corta los mejores en 1,25 si la mediana es baja", () => {
  const r = clasificarCombinados({ stats: [A, B, C], datosArma: { [A]: [9, 1.25], [B]: [9, 1], [C]: [9, 0.99] } });
  assert.deepEqual([r.best, r.mid, r.meh], [[A], [B], [C]]);
  assert.deepEqual(r.provisionales, []);
});

test("clasificarCombinados con varios elegibles sube el corte al 85 % de la mediana si es alta", () => {
  const r = clasificarCombinados({ stats: [A, B, C], datosArma: { [A]: [9, 3], [B]: [9, 2], [C]: [9, 1.6] } });
  assert.deepEqual([r.best, r.mid], [[A, B], [C]]);
});

test("clasificarCombinados con un solo elegible pide 1,5 y lo marca provisional", () => {
  const uno = (rel) => clasificarCombinados({ stats: [A, B], datosArma: { [A]: [9, rel] } });
  assert.deepEqual([uno(1.5).best, uno(1.5).provisionales], [[A], [A]]);
  assert.deepEqual([uno(1.49).best, uno(1.49).mid, uno(1.49).provisionales], [[], [A], []]);
  assert.deepEqual(uno(0.99).meh, [A]);
});

test("clasificarCombinados nunca sube la eficiencia de munición en Incarnon a distancia", () => {
  const datos = { stats: [MUNICION, A], datosArma: { [MUNICION]: [30, 4], [A]: [9, 1.5] } };
  const incarnon = clasificarCombinados({ ...datos, esIncarnon: true });
  assert.deepEqual([incarnon.best, incarnon.mid, incarnon.meh], [[A], [], [MUNICION]]);
  assert.ok(clasificarCombinados(datos).best.includes(MUNICION));
});

test("esIncarnonDistancia reconoce variantes y descarta el cuerpo a cuerpo", () => {
  assert.equal(esIncarnonDistancia("Torid", "Rifle"), true);
  assert.equal(esIncarnonDistancia("Boltor Prime", "Rifle"), true);
  assert.equal(esIncarnonDistancia("Rubico", "Rifle"), false);
  assert.equal(esIncarnonDistancia("Torid", "Melee"), false);
});

test("combinadosPermitidos solo da stats que existen en ese tipo de arma", () => {
  assert.ok(combinadosPermitidos(0).includes(MUNICION));
  assert.ok(!combinadosPermitidos(3).includes(MUNICION));
});

test("cargarCombinados reintenta tras un fallo y datosCombinadosArma resuelve mayúsculas y familia", async (t) => {
  t.mock.method(console, "warn", () => {});
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    state.rivenCombinados = null;
  });
  globalThis.fetch = async () => ({ ok: false, status: 500 });
  assert.equal(await cargarCombinados(), null);

  const armas = { Boltor: { [A]: [9, 1.5] } };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ fecha: "2026-12-24", armas }) });
  const modelo = await cargarCombinados();
  assert.equal(state.rivenCombinados, modelo);
  assert.equal(datosCombinadosArma(modelo, "boltor"), armas.Boltor);
  assert.equal(datosCombinadosArma(modelo, "Boltor Prime"), armas.Boltor);
  assert.equal(datosCombinadosArma(modelo, "Rubico"), null);
});
