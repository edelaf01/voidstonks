import { test } from "node:test";
import assert from "node:assert/strict";
import { autocompleta } from "../deploy/js/utils/preguntas/autocompletar.js";

const reliquia = (extra, count = 1) => ({ q: "lfg", nombre: "Radshare", label: `H [Reliquia ${extra}]`, o: { lfg: { activity: "radshare", count, extra } } });
const actividad = (activity, nombre, count = 1) => ({ q: "lfg", nombre, label: `H ${nombre}`, o: { lfg: { activity, count, extra: "" } } });

function encadena(texto, opcion) {
  const pasos = [];
  for (let resto = autocompleta(texto, [opcion]); resto; resto = autocompleta(texto, [opcion])) {
    texto += resto;
    pasos.push(texto);
  }
  return pasos;
}

test("encadena reliquia, refinamiento y escuadra", () => {
  assert.deepEqual(encadena("h ax", reliquia("Axi A24")), ["h axi A24", "h axi A24 rad", "h axi A24 rad 3/4"]);
  assert.deepEqual(encadena("h relic", reliquia("Meso K9")), ["h relic Meso K9", "h relic Meso K9 rad", "h relic Meso K9 rad 3/4"]);
  assert.deepEqual(encadena("h axi a24 fl", reliquia("Axi A24")), ["h axi a24 flawless", "h axi a24 flawless 3/4"]);
  assert.deepEqual(encadena("h axi a24 rad 2", reliquia("Axi A24")), ["h axi a24 rad 2/4"]);
  assert.deepEqual(encadena("lf2m axi a24", reliquia("Axi A24", 2)), ["lf2m axi a24 rad"]);
});

test("completa actividades aunque se empiecen por el medio y sin mirar tildes", () => {
  assert.deepEqual(encadena("h eid", actividad("eidolon", "Caza de Eidolon")), ["h eidolon", "h eidolon 3/4"]);
  assert.deepEqual(encadena("busco grupo arbitracio", actividad("arbi", "Arbitración")), ["busco grupo arbitracion"]);
  assert.equal(autocompleta("h icebind", [actividad("icebind", "Icebind")]), " 5/6");
});

test("completa la primera palabra del pedido aunque aún no haya opciones", () => {
  assert.equal(autocompleta("h a", []), "xi");
  assert.equal(autocompleta("h ei", []), "dolon");
  assert.equal(autocompleta("necesito 2 kuv", []), "a");
  assert.equal(autocompleta("h rel", [reliquia("Meso K9")]), "ic");
  assert.equal(autocompleta("h zzz", []), "");
});

test("completa el inicio de una pregunta y después el objeto", () => {
  assert.equal(autocompleta("donde", [{ label: "¿Dónde sale...?", texto: "¿Dónde sale " }]), " sale ");
  assert.equal(autocompleta("donde sale ax", [{ q: "donde", label: "¿Dónde sale Axi A24?", nombre: "Axi A24" }]), "i A24");
  assert.equal(autocompleta("vale rhi", [{ q: "precio", label: "¿Cuánto vale Rhino Prime?", nombre: "Rhino Prime" }]), "no Prime");
});

test("manda la primera opción que encaja y un nombre completo no se alarga", () => {
  const items = ["Axi A2", "Axi A24"].map((label) => ({ label }));
  assert.equal(autocompleta("axi", items), " A2");
  assert.equal(autocompleta("axi a2", items), "");
  assert.equal(autocompleta("axi a24", items), "");
  assert.equal(autocompleta("xyz", items), "");
  assert.equal(autocompleta("  ", items), "");
});
