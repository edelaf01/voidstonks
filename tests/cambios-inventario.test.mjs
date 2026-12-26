import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const listeners = new Map();
const store = new Map();
let escrituras = 0;
let fallarEscritura = false;
const toasts = [];
let repintados = 0;

globalThis.addEventListener = (type, fn) => {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
};
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => {
    if (fallarEscritura) throw new Error("QuotaExceededError");
    escrituras++;
    store.set(k, String(v));
  },
  removeItem: (k) => store.delete(k),
};
globalThis.showToast = (msg, opts) => toasts.push({ msg, opts });
globalThis.inventarioCambiado = () => { repintados++; };

const {
  state,
  CLAVE_GUARDADO,
  loadAppState,
  consumeGuardadoPerdido,
  saveAppState,
  flushAppState,
  saveOnHide,
  updateInventoryCount,
} = await import("../deploy/js/state.js");
const { preparaDeshacer } = await import("../deploy/js/utils/inventory/cambios_inventario.js");
const { applyRewardCommit, undoRewardCommit } = await import("../deploy/js/utils/inventory/reward_commit.js");
const { escucha } = await import("../deploy/js/utils/ganchos.js");

const disparaStorage = (newValue, key = CLAVE_GUARDADO) => {
  store.set(key, newValue);
  avisaStorage(newValue, key);
};

const avisaStorage = (newValue, key = CLAVE_GUARDADO) => {
  for (const fn of listeners.get("storage") || []) fn({ key, newValue });
};

const guardaEnDisco = (obj) => {
  store.set(CLAVE_GUARDADO, JSON.stringify(obj));
};

const leeDeDisco = () => JSON.parse(store.get(CLAVE_GUARDADO));

beforeEach(() => {
  store.clear();
  escrituras = 0;
  fallarEscritura = false;
  toasts.length = 0;
  repintados = 0;
  state.currentLang = "es";
  state.activeTab = "relic";
  state.invFilterTier = "ALL";
  state.currentActiveSet = null;
  state.inventory = [];
  state.primeInventory = {};
});

test("pestaña vieja que se oculta sin cambios no escribe ni pisa el inventario ajeno", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  guardaEnDisco({
    lang: "es",
    inventory: [{ name: "Lith A1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 1 },
  });
  loadAppState();

  guardaEnDisco({
    lang: "es",
    inventory: [{ name: "Lith A1", count: 4 }, { name: "Axi B2", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 3 },
  });

  assert.equal(saveOnHide(), false);
  t.mock.timers.tick(2000);
  assert.equal(escrituras, 0);
  assert.deepEqual(leeDeDisco().inventory, [{ name: "Lith A1", count: 4 }, { name: "Axi B2", count: 2 }]);
  assert.deepEqual(leeDeDisco().primeInventory, { "Ash Prime Chassis": 3 });
});

test("preferencia cambiada sin saveAppState se guarda al ocultar sin pisar inventario ajeno", () => {
  guardaEnDisco({
    lang: "es",
    inventory: [{ name: "Lith A1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 1 },
  });
  loadAppState();

  guardaEnDisco({
    lang: "es",
    inventory: [{ name: "Lith A1", count: 5 }],
    primeInventory: { "Ash Prime Chassis": 1, "Volt Prime Systems": 2 },
  });

  state.currentActiveSet = "Volt Prime";
  assert.equal(saveOnHide(), true);
  assert.equal(escrituras, 1);
  assert.equal(leeDeDisco().currentActiveSet, "Volt Prime");
  assert.deepEqual(leeDeDisco().inventory, [{ name: "Lith A1", count: 5 }]);
  assert.deepEqual(leeDeDisco().primeInventory, { "Ash Prime Chassis": 1, "Volt Prime Systems": 2 });
  assert.deepEqual(state.inventory, [{ name: "Lith A1", count: 5 }]);
  assert.equal(repintados, 1);
});

test("evento storage adopta inventario, repinta y no toca idioma ni filtros", () => {
  guardaEnDisco({
    lang: "es",
    activeTab: "relic",
    invFilterTier: "LITH",
    inventory: [{ name: "Lith A1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 1 },
  });
  loadAppState();

  disparaStorage(JSON.stringify({
    lang: "en",
    activeTab: "riven",
    invFilterTier: "AXI",
    inventory: [{ name: "Lith A1", count: 3 }],
    primeInventory: { "Ash Prime Chassis": 1, "Volt Prime Systems": 2 },
  }));

  assert.deepEqual(state.inventory, [{ name: "Lith A1", count: 3 }]);
  assert.deepEqual(state.primeInventory, { "Ash Prime Chassis": 1, "Volt Prime Systems": 2 });
  assert.equal(state.currentLang, "es");
  assert.equal(state.activeTab, "relic");
  assert.equal(state.invFilterTier, "LITH");
  assert.equal(repintados, 1);
});

test("un guardado ausente o ilegible cuenta como perdido una sola vez; uno vacío no", (t) => {
  t.mock.method(console, "warn", () => {});
  loadAppState();
  assert.equal(consumeGuardadoPerdido(), true);
  assert.equal(consumeGuardadoPerdido(), false);

  store.set(CLAVE_GUARDADO, "{roto");
  loadAppState();
  assert.equal(consumeGuardadoPerdido(), true);

  guardaEnDisco({ inventory: [], primeInventory: {} });
  loadAppState();
  assert.equal(consumeGuardadoPerdido(), false);
});

test("un aviso atrasado no repone un inventario ya superado", () => {
  guardaEnDisco({ inventory: [{ name: "Lith A1", count: 1 }] });
  loadAppState();
  const atrasado = JSON.stringify({ inventory: [{ name: "Lith A1", count: 2 }] });
  store.set(CLAVE_GUARDADO, atrasado);
  updateInventoryCount("Axi B1", 3);
  flushAppState();

  avisaStorage(atrasado);

  assert.deepEqual(state.inventory, [{ name: "Lith A1", count: 2 }, { name: "Axi B1", count: 3 }]);
});

test("cambios simultáneos en ambas pestañas se mezclan por objeto en storage y al escribir", () => {
  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 1 },
  });
  loadAppState();

  updateInventoryCount("Meso C1", 1);
  state.primeInventory["Saryn Prime Blueprint"] = 2;
  saveAppState();

  const remoto1 = {
    inventory: [{ name: "Lith A1", count: 2 }, { name: "Axi B1", count: 3 }],
    primeInventory: { "Ash Prime Chassis": 1, "Volt Prime Systems": 4 },
  };
  guardaEnDisco(remoto1);
  disparaStorage(JSON.stringify(remoto1));

  assert.deepEqual(state.inventory, [
    { name: "Lith A1", count: 2 },
    { name: "Meso C1", count: 1 },
    { name: "Axi B1", count: 3 },
  ]);
  assert.deepEqual(state.primeInventory, {
    "Ash Prime Chassis": 1,
    "Saryn Prime Blueprint": 2,
    "Volt Prime Systems": 4,
  });

  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }, { name: "Axi B1", count: 3 }, { name: "Neo N1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 1, "Volt Prime Systems": 4, "Nova Prime Neuroptics": 1 },
  });
  assert.equal(flushAppState(), true);

  assert.deepEqual(leeDeDisco().inventory, [
    { name: "Lith A1", count: 2 },
    { name: "Meso C1", count: 1 },
    { name: "Axi B1", count: 3 },
    { name: "Neo N1", count: 1 },
  ]);
  assert.deepEqual(leeDeDisco().primeInventory, {
    "Ash Prime Chassis": 1,
    "Saryn Prime Blueprint": 2,
    "Volt Prime Systems": 4,
    "Nova Prime Neuroptics": 1,
  });
});

test("borrados y bajadas a cero mandan al escribir y se propagan por storage", () => {
  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }, { name: "Axi B1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 2, "Volt Prime Systems": 3 },
  });
  loadAppState();

  updateInventoryCount("Lith A1", -2);
  state.primeInventory["Ash Prime Chassis"] = 0;
  delete state.primeInventory["Volt Prime Systems"];
  saveAppState();

  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }, { name: "Axi B1", count: 1 }, { name: "Neo N1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 2, "Volt Prime Systems": 3, "Nova Prime Blueprint": 1 },
  });
  flushAppState();

  assert.deepEqual(leeDeDisco().inventory, [{ name: "Axi B1", count: 1 }, { name: "Neo N1", count: 1 }]);
  assert.deepEqual(leeDeDisco().primeInventory, { "Ash Prime Chassis": 0, "Nova Prime Blueprint": 1 });

  disparaStorage(JSON.stringify({
    inventory: [{ name: "Neo N1", count: 1 }],
    primeInventory: { "Ash Prime Chassis": 0 },
  }));
  assert.deepEqual(state.inventory, [{ name: "Neo N1", count: 1 }]);
  assert.deepEqual(state.primeInventory, { "Ash Prime Chassis": 0 });
});

test("vaciar el inventario sigue vaciándolo aunque en disco sigan los datos previos", () => {
  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 2 },
  });
  loadAppState();

  state.inventory = [];
  state.primeInventory = {};
  saveAppState();
  flushAppState();

  assert.deepEqual(leeDeDisco().inventory, []);
  assert.deepEqual(leeDeDisco().primeInventory, {});
});

test("datos ajenos mal formados se ignoran sin romper ni borrar el inventario", (t) => {
  t.mock.method(console, "warn", () => {});
  guardaEnDisco({
    inventory: [{ name: "Lith A1", count: 2 }],
    primeInventory: { "Ash Prime Chassis": 2 },
  });
  loadAppState();

  for (const malo of [
    "{roto",
    "[]",
    "null",
    JSON.stringify({ inventory: "malo", primeInventory: { "Ash Prime Chassis": "dos" } }),
    JSON.stringify({ inventory: [{ name: "Lith A1", count: -1 }], primeInventory: { "Ash Prime Chassis": -2 } }),
    '{"primeInventory":{"__proto__":9}}',
  ]) {
    disparaStorage(malo);
  }

  assert.deepEqual(state.inventory, [{ name: "Lith A1", count: 2 }]);
  assert.deepEqual(state.primeInventory, { "Ash Prime Chassis": 2 });
  assert.equal(repintados, 0);

  store.set(CLAVE_GUARDADO, "{roto");
  updateInventoryCount("Lith A1", 1);
  saveAppState();
  flushAppState();
  assert.deepEqual(leeDeDisco().inventory, [{ name: "Lith A1", count: 3 }]);
  assert.deepEqual(leeDeDisco().primeInventory, { "Ash Prime Chassis": 2 });
});

test("conserva el apartado de guardado ilegible y el aviso de almacenamiento lleno", (t) => {
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  store.set(CLAVE_GUARDADO, "{ilegible");
  fallarEscritura = true;
  loadAppState();
  assert.equal(toasts.at(-1)?.opts?.tag, "guardado-ilegible");
  assert.equal(store.get(CLAVE_GUARDADO), "{ilegible");

  state.inventory = [{ name: "Lith A1", count: 1 }];
  saveAppState();
  flushAppState();
  assert.equal(store.get(CLAVE_GUARDADO), "{ilegible");

  fallarEscritura = false;
  flushAppState();
  assert.equal(store.get(`${CLAVE_GUARDADO}_copia_1`), "{ilegible");
  assert.deepEqual(leeDeDisco().inventory, [{ name: "Lith A1", count: 1 }]);

  fallarEscritura = true;
  updateInventoryCount("Lith A1", 1);
  saveAppState();
  flushAppState();
  assert.match(toasts.at(-1)?.msg || "", /almacenamiento lleno|storage full/i);
});

test("deshacer revierte solo los objetos cambiados sin tocar cambios posteriores en otros", () => {
  const revRel = preparaDeshacer(
    [{ name: "Lith A1", count: 2 }, { name: "Neo N1", count: 1 }],
    [],
  );
  const actualRel = [{ name: "Axi B1", count: 3 }];
  assert.deepEqual(revRel(actualRel), [
    { name: "Axi B1", count: 3 },
    { name: "Lith A1", count: 2 },
    { name: "Neo N1", count: 1 },
  ]);

  const revPiezas = preparaDeshacer(
    { "Ash Prime Chassis": 2, "Garuda Prime Blueprint": 0 },
    { "Ash Prime Chassis": 0, "Garuda Prime Blueprint": 0 },
  );
  assert.deepEqual(
    revPiezas({ "Ash Prime Chassis": 0, "Garuda Prime Blueprint": 0, "Volt Prime Systems": 4 }),
    { "Ash Prime Chassis": 2, "Garuda Prime Blueprint": 0, "Volt Prime Systems": 4 },
  );
});

test("deshacer aplica la diferencia inversa sin bajar de 0 si el mismo objeto cambió después", () => {
  const revRel = preparaDeshacer([{ name: "Lith A1", count: 2 }], [{ name: "Lith A1", count: 5 }]);
  assert.deepEqual(revRel([{ name: "Lith A1", count: 6 }]), [{ name: "Lith A1", count: 3 }]);
  assert.deepEqual(revRel([{ name: "Lith A1", count: 1 }]), []);

  const revGasto = preparaDeshacer([{ name: "Lith A1", count: 3 }], [{ name: "Lith A1", count: 2 }]);
  assert.deepEqual(revGasto([{ name: "Lith A1", count: 4 }]), [{ name: "Lith A1", count: 5 }]);

  const { previo } = applyRewardCommit({ "Ash Prime Systems": 2 }, [{ name: "Ash Prime Systems", qty: 3 }]);
  assert.deepEqual(undoRewardCommit({ "Ash Prime Systems": 7 }, previo), { "Ash Prime Systems": 4 });

  const { previo: previoTope } = applyRewardCommit({ "Ash Prime Systems": 2 }, [{ name: "Ash Prime Systems", qty: 3 }]);
  assert.deepEqual(undoRewardCommit({ "Ash Prime Systems": 1 }, previoTope), { "Ash Prime Systems": 0 });

  const { previo: previoNueva } = applyRewardCommit({}, [{ name: "Nikana Prime Blade", qty: 2 }]);
  assert.deepEqual(undoRewardCommit({ "Nikana Prime Blade": 1 }, previoNueva), {});
});

test("guardar lo mismo que ya está en disco no llama a setItem pero avisa, y escribe si otro cambia la clave", () => {
  loadAppState();
  saveAppState();
  assert.equal(flushAppState(), true);
  assert.equal(escrituras, 1);

  const avisos = [];
  const quita = escucha("estado-guardado", (d) => avisos.push(d));
  try {
    saveAppState();
    assert.equal(flushAppState(), true);
    assert.equal(escrituras, 1);
    assert.deepEqual(avisos, [{ origen: "local" }]);

    const ajeno = JSON.parse(store.get(CLAVE_GUARDADO));
    ajeno.lang = state.currentLang === "es" ? "en" : "es";
    store.set(CLAVE_GUARDADO, JSON.stringify(ajeno));

    saveAppState();
    assert.equal(flushAppState(), true);
    assert.equal(escrituras, 2);
    assert.equal(leeDeDisco().lang, state.currentLang);
    assert.deepEqual(avisos, [{ origen: "local" }, { origen: "local" }]);
  } finally {
    quita();
  }
});
