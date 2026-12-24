import test from "node:test";
import assert from "node:assert/strict";

const elements = new Map();
function makeElement(id = "") {
  return {
    id,
    dataset: {},
    style: {},
    innerHTML: "",
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    getAttribute: () => null,
    setAttribute() {},
    removeAttribute() {},
  };
}

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.document = {
  getElementById: (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => makeElement(),
  addEventListener() {},
  body: { appendChild() {} },
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });

const { gradeWeaponStats } = await import("../deploy/js/utils/rivens/riven_logic.js");
const { state } = await import("../deploy/js/state.js");
const { renderMetaStats } = await import("../deploy/js/ui.components/rivens/ui_riven_meta_stats.js");
const { updateSelectExclusions, removeGradingRow } = await import("../deploy/js/ui.components/rivens/ui_rivens.js");

test("sin datos recientes los combinados toman el peso neutro de la tabla", () => {
  const table = {
    "Critical Chance": 1,
    "Multishot": 0.9,
    "Toxin Damage": 0.6,
    "Cold Damage": 0.5,
    "Viral": 0.01,
  };
  const g = gradeWeaponStats({ dynamic_weights: table });
  assert.ok(g);
  assert.equal(g.pesos["Viral"], 0.75);
  assert.equal(g.pesos["Weak Point Critical Chance"], 0.75);
  assert.equal(g.pesos["Critical Chance"], 1);
  assert.ok(g.best.includes("Viral"));
});

test("renderMetaStats pone los combinados en la guia filtrados por tipo", () => {
  state.currentLang = "en";
  state.rivenStatWeights = null;
  state.rivenStatPrior = null;
  state.rivenIndexData = {
    Synthrifle: {
      name: "Synthrifle",
      t: "Rifle",
      official_median: 100,
      liquidity_score: 10,
      pos: ["Critical Chance", "Multishot"],
      midPos: ["Toxin Damage", "Cold Damage"],
      neg: ["Zoom"],
      pos_tier: {
        top: ["Critical Chance", "Multishot"],
        mid: ["Toxin Damage", "Cold Damage"],
        trash: ["Viral", "Weak Point Damage", "Recoil", "Ammo Maximum"],
      },
      neg_tier: {
        buff: ["Zoom"],
        curse: ["Critical Chance", "Multishot"],
      },
      dynamic_weights: {
        "Critical Chance": 1,
        "Multishot": 0.9,
        "Toxin Damage": 0.6,
        "Cold Damage": 0.5,
        "Viral": 0.01,
        "Heat Damage": 0.35,
        "Electric Damage": 0.35,
        "Impact Damage": 0.2,
        "Puncture Damage": 0.2,
        "Slash Damage": 0.2,
        "Ammo Maximum": 0.1,
        "Magazine Capacity": 0.1,
        "Reload Speed": 0.1,
        "Zoom": 0.05,
        "Recoil": 0.05,
      },
    },
    Synthblade: {
      name: "Synthblade",
      t: "Melee",
      official_median: 100,
      liquidity_score: 10,
      pos: ["Fire Rate / Attack Speed", "Range"],
      midPos: [],
      neg: ["Finisher Damage"],
      pos_tier: {
        top: ["Fire Rate / Attack Speed", "Range"],
        mid: [],
        trash: ["Weak Point Damage", "Heavy Attack Efficiency"],
      },
      neg_tier: {
        buff: ["Finisher Damage"],
        curse: ["Fire Rate / Attack Speed"],
      },
      dynamic_weights: {
        "Fire Rate / Attack Speed": 0.8,
        "Range": 0.6,
        "Critical Chance": 0.35,
        "Critical Damage": 0.35,
        "Base Damage / Melee Damage": 0.3,
        "Status Chance": 0.2,
        "Initial Combo": 0.1,
        "Combo Duration": 0.1,
        "Heavy Attack Efficiency": 0.1,
        "Finisher Damage": 0.1,
        "Toxin Damage": 0.1,
        "Cold Damage": 0.1,
      },
    },
  };

  renderMetaStats("Synthrifle", "Rifle");
  const rifleHtml = globalThis.document.getElementById("meta-stats-container").innerHTML;
  const [positivesPart] = rifleHtml.split("<!-- Negatives Section -->");
  const cuenta = (html, k) => (html.match(new RegExp(k, "g")) || []).length;
  assert.equal(cuenta(positivesPart, "Weak Point Critical Chance"), 1);
  assert.equal(cuenta(positivesPart, "Viral"), 1);
  assert.equal(cuenta(positivesPart, "Parry Angle"), 0);
  assert.equal(cuenta(positivesPart, "Heavy Attack Damage"), 0);

  renderMetaStats("Synthblade", "Melee", "other-container");
  const bladeHtml = globalThis.document.getElementById("other-container").innerHTML;
  assert.equal(cuenta(bladeHtml, "Parry Angle"), 1);
  assert.equal(cuenta(bladeHtml, "Weak Point"), 0);
});

test("la ficha enseña los precios de cada variante y conserva abierto lo que estaba abierto", () => {
  state.currentLang = "es";
  state.rivenIndexData = {
    Quanta: { name: "Quanta", official_median: 113 },
    "Mutalist Quanta": { name: "Mutalist Quanta", official_median: 1482 },
  };
  const ficha = makeElement("ficha-variantes");
  const resumenes = ["Uno", "Dos"].map((textContent) => ({ textContent, parentElement: { open: false } }));
  ficha.querySelectorAll = (sel) => (sel.includes("[open]") ? [resumenes[1]] : resumenes);
  elements.set("ficha-variantes", ficha);

  renderMetaStats("Quanta", "Rifle", "ficha-variantes");
  assert.match(ficha.innerHTML, />113 pl</);
  assert.equal(resumenes[1].parentElement.open, false);

  renderMetaStats("Mutalist Quanta", "Rifle", "ficha-variantes");
  assert.match(ficha.innerHTML, />1482 pl</);
  assert.doesNotMatch(ficha.innerHTML, />113 pl</);
  assert.deepEqual(resumenes.map((r) => r.parentElement.open), [false, true]);

  renderMetaStats("Quanta", "Rifle", "ficha-variantes");
  assert.match(ficha.innerHTML, />113 pl</);
});

function montarTasador(t, valores) {
  const selects = [];
  const liveSelects = [];
  for (let i = 1; i <= 3; i++) {
    const sel = {
      value: valores[i - 1],
      options: ["", "Gas", "Corrosive", "Critical Chance", "Multishot"].map((v) => ({
        value: v,
        hidden: false,
        style: {},
      })),
      parentElement: { querySelector: () => ({ querySelector: () => null }) },
    };
    selects.push(sel);
    liveSelects.push(sel);
    const fila = {
      remove() {
        const idx = liveSelects.indexOf(sel);
        if (idx !== -1) liveSelects.splice(idx, 1);
      },
    };
    elements.set(`row-stat${i}`, fila);
    elements.set(`g-stat${i}`, sel);
  }
  elements.set("row-statNeg", { remove() {} });
  globalThis.document.getElementById("rivenWeaponInput").value = "";
  const originalQSA = globalThis.document.querySelectorAll;
  globalThis.document.querySelectorAll = (selector) => (selector === ".riven-stat-select" ? liveSelects : []);
  t.after(() => {
    globalThis.document.querySelectorAll = originalQSA;
    for (let i = 1; i <= 3; i++) {
      elements.delete(`row-stat${i}`);
      elements.delete(`g-stat${i}`);
    }
    elements.delete("row-statNeg");
    globalThis.activeGradingRolls = null;
  });
  return selects;
}

const visibles = (sel) => sel.options.filter((o) => o.value && !o.hidden).map((o) => o.value);

test("con un fusionado elegido las demás filas no pueden elegir otro pero la suya sí", (t) => {
  const selects = montarTasador(t, ["", "", ""]);
  selects[0].value = "Gas";
  updateSelectExclusions();
  assert.deepEqual(visibles(selects[1]), ["Critical Chance", "Multishot"]);
  assert.deepEqual(visibles(selects[2]), ["Critical Chance", "Multishot"]);
  assert.ok(visibles(selects[0]).includes("Corrosive"));
});

test("al cargar una tirada con un fusionado las demás filas dejan de ofrecerlos", (t) => {
  const selects = montarTasador(t, ["", "", ""]);
  globalThis.activeGradingRolls = {
    activeIndex: 0,
    rollL: { stats: [] },
    rollR: {
      stats: [
        { name: "Gas", value: 90, isPositive: true },
        { name: "Critical Chance", value: 80, isPositive: true },
      ],
    },
  };
  globalThis.switchGradingRoll(1);
  assert.deepEqual(visibles(selects[1]), ["Critical Chance", "Multishot"]);
});

test("quitar la fila del fusionado devuelve los fusionados a las demás", (t) => {
  const selects = montarTasador(t, ["", "", ""]);
  selects[2].value = "Gas";
  updateSelectExclusions();
  removeGradingRow("row-stat3");
  assert.deepEqual(visibles(selects[0]), ["Gas", "Corrosive", "Critical Chance", "Multishot"]);
  assert.deepEqual(visibles(selects[1]), ["Gas", "Corrosive", "Critical Chance", "Multishot"]);
});
