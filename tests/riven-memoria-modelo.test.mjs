import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.localStorage = { getItem: () => null, setItem: () => {} };

globalThis.fetch = async (url) => {
  const base = String(url).split("/").pop().split("?")[0];
  const buf = fs.readFileSync(new URL(`../deploy/assets/ml/${base}`, import.meta.url));
  return { ok: true, json: async () => JSON.parse(buf.toString()) };
};

const N = await import("../deploy/js/utils/rivens/riven_nivel.js");
const ML = await import("../deploy/js/utils/rivens/riven_ml.js");

function recorrerReferencia(base, arboles, x) {
  let suma = Math.fround(base);
  for (const t of arboles) {
    let n = 0;
    while (t.L[n] !== -1) {
      const v = x[t.si[n]];
      n = Number.isNaN(v) ? (t.dl[n] ? t.L[n] : t.R[n]) : (Math.fround(v) < Math.fround(t.sc[n]) ? t.L[n] : t.R[n]);
    }
    suma = Math.fround(suma + Math.fround(t.sc[n]));
  }
  return suma;
}

function residuosReferencia(crudo, modelo, arma, positivos, negativo) {
  const nombre = N.nombreArma(modelo, arma);
  const x = N.caracteristicas(modelo, nombre, positivos, negativo);
  return crudo.modelo.arboles.map((arboles, q) => recorrerReferencia(crudo.modelo.base[q], arboles, x)).sort((a, b) => a - b);
}

function expandirComparablesReferencia(d) {
  const stats = d.s;
  const multIdx = new Set();
  for (let i = 0; i < stats.length; i++) {
    if (N.atributosAWfm([{ name: stats[i], value: 0, isPositive: true }], 0).positivos[0]?.[1] === 1) {
      multIdx.add(i);
    }
  }
  const ns = stats.length;
  const mc = new Int32Array(2 * ns);
  const armas = {};
  let row = 0;
  let rpos = 0;
  let ei = 0;
  let eVal = 0;
  let eLeft = 0;
  for (let wi = 0; wi < d.w.length; wi++) {
    const ref = {};
    const rEnd = rpos + d.rk[wi];
    for (; rpos < rEnd; rpos++) {
      ref[String(d.ri[rpos])] = d.rv[rpos];
    }
    const count = d.k[wi];
    const filas = new Array(count);
    for (let j = 0; j < count; j++, row++) {
      if (eLeft === 0) {
        eVal = d.e[ei++];
        eLeft = d.e[ei++];
      }
      eLeft--;
      const pos = d.c[d.g[row]];
      const neg = d.n[row];
      const attrs = new Array((pos.length + (neg ? 1 : 0)) * 2);
      let ai = 0;
      for (let pi = 0; pi < pos.length; pi++) {
        const idx = pos[pi];
        const raw = d.m[idx][mc[idx]++];
        attrs[ai++] = idx;
        attrs[ai++] = raw == null ? null : (multIdx.has(idx) ? raw : raw / 10);
      }
      if (neg) {
        const idx = neg - 1;
        const bucket = ns + idx;
        const raw = d.m[bucket][mc[bucket]++];
        attrs[ai++] = -neg;
        attrs[ai++] = raw == null ? null : (multIdx.has(idx) ? raw : raw / 10);
      }
      filas[j] = [d.p[row], d.t[row], eVal, attrs];
    }
    armas[d.w[wi]] = { ref, filas };
  }
  return armas;
}

const crudoNivel = JSON.parse(fs.readFileSync(new URL("../deploy/assets/ml/nivel_y_tirada.json", import.meta.url), "utf8"));

test("residuosTirada del modelo preparado es identico bit a bit al recorrido de referencia", () => {
  const fixtures = JSON.parse(fs.readFileSync(new URL("./fixtures/nivel_y_tirada_paridad.json", import.meta.url), "utf8"));
  const modelo = N.prepararNivelTirada(crudoNivel);
  const primera = fixtures[0];
  const sinMagnitudes = {
    arma: primera.arma,
    positivos: primera.positivos.map(([stat]) => [stat, NaN]),
    negativo: primera.negativo ? [primera.negativo[0], NaN] : null,
  };
  const xSinMag = N.caracteristicas(modelo, N.nombreArma(modelo, sinMagnitudes.arma), sinMagnitudes.positivos, sinMagnitudes.negativo);
  assert.ok(xSinMag.some(Number.isNaN));
  for (const fila of [...fixtures, sinMagnitudes]) {
    const esperado = residuosReferencia(crudoNivel, modelo, fila.arma, fila.positivos, fila.negativo);
    const obtenido = N.residuosTirada(modelo, fila.arma, fila.positivos, fila.negativo);
    assert.deepEqual(obtenido, esperado);
  }
});

test("prepararNivelTirada no muta la entrada y es idempotente conservando referencias", () => {
  const modeloAntes = crudoNivel.modelo;
  const arbolesAntes = crudoNivel.modelo.arboles;
  const q0Antes = crudoNivel.modelo.arboles[0];
  const clavesAntes = Object.keys(crudoNivel);

  const preparado = N.prepararNivelTirada(crudoNivel);

  assert.equal(crudoNivel.modelo, modeloAntes);
  assert.equal(crudoNivel.modelo.arboles, arbolesAntes);
  assert.equal(crudoNivel.modelo.arboles[0], q0Antes);
  assert.ok(Array.isArray(crudoNivel.modelo.arboles[0]));
  assert.deepEqual(Object.keys(crudoNivel), clavesAntes);
  assert.equal(Object.hasOwn(crudoNivel, "indice"), false);
  assert.equal(Object.hasOwn(crudoNivel, "familias"), false);

  assert.notEqual(preparado.modelo, crudoNivel.modelo);
  assert.notEqual(preparado.modelo.arboles, crudoNivel.modelo.arboles);
  for (const q of preparado.modelo.arboles) {
    assert.equal(Array.isArray(q), false);
    assert.ok(q.raices instanceof Int32Array);
    assert.ok(q.L instanceof Int16Array || q.L instanceof Int32Array);
    assert.ok(q.R instanceof Int16Array || q.R instanceof Int32Array);
    assert.ok(q.si instanceof Int16Array);
    assert.ok(q.dl instanceof Uint8Array);
    assert.ok(q.sc instanceof Float32Array);
  }

  const repreparado = N.prepararNivelTirada({ ...preparado, armas: { ...preparado.armas } });
  assert.equal(repreparado.modelo.arboles.length, preparado.modelo.arboles.length);
  for (let i = 0; i < preparado.modelo.arboles.length; i++) {
    assert.equal(repreparado.modelo.arboles[i], preparado.modelo.arboles[i]);
  }

  const sinArboles = N.prepararNivelTirada({ armas: { Torid: { nivel: 5 } }, modelo: {}, efectos: {} });
  assert.deepEqual(sinArboles.modelo, {});
});

test("las filas de comparables coinciden con la expansion de referencia y son repetibles", async () => {
  const crudoComp = JSON.parse(fs.readFileSync(new URL("../deploy/assets/ml/comparables.json", import.meta.url), "utf8"));
  assert.equal(crudoComp.version, 2);
  const esperado = expandirComparablesReferencia(crudoComp);
  const comp = await ML.loadComparables();
  assert.ok(comp);
  const nombres = Object.keys(esperado);
  assert.deepEqual(Object.keys(comp.armas), nombres);
  for (const nombre of nombres) {
    assert.deepEqual(comp.armas[nombre].ref, esperado[nombre].ref);
    const filas1 = comp.armas[nombre].filas;
    const filas2 = comp.armas[nombre].filas;
    assert.ok(Array.isArray(filas1));
    assert.notEqual(filas1, filas2);
    assert.deepEqual(filas1, esperado[nombre].filas);
    assert.deepEqual(filas2, filas1);
  }
});
