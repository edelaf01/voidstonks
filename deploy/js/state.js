import { rawState, set, subscribe } from "./store/state.store.js";
import { exposeGlobals } from "./utils/global_registry.js";
import { avisa } from "./utils/ganchos.js";
import {
  mapaReliquias,
  clonaPiezas,
  validaReliquias,
  validaPiezas,
  mezclaReliquias,
  mezclaPiezas,
  mismasReliquias,
  mismasPiezas,
} from "./utils/inventory/cambios_inventario.js";
import { validaArcanos } from "./utils/inventory/arcanos_inventario.js";
import {
  validateRankedArcanes,
  cloneRankedArcanes,
  sameRankedArcanes,
  mergeRankedArcanesThreeWay,
} from "./utils/inventory/ranked_arcanes.js";

export const TABS = ["relic", "set", "riven", "lfg", "bounties", "vosfor", "ducat", "orders", "tools"];

const INV_TIERS = ["ALL", "LITH", "MESO", "NEO", "AXI", "REQUIEM"];
const INV_GOALS = ["sets", "plat", "ducats", "ratio", "recent"];

export const DEFAULT_VISION_SETTINGS = Object.freeze({
  thresholdC: -15,
  claheClip: 5,
  hsvHueTol: 25,
  bilateralD: 5,
  tesseractPSM: 6,
  dilation: 0,
  erosion: 0,
  autoCalibrate: false,
  blockSize: 31,
  sigmaColor: 75,
  sigmaSpace: 75,
  contrast: 1.0,
  brightness: 0,
  gamma: 1.0,
  ocrLang: "eng",
  gameLang: "auto",
  showROI: true,
  medianBlur: 9,
  sharpen: 1,
  sharpnessMin: 0,
  glareMax: 0.12,
  satMin: 55,
  valMin: 110,
});

Object.assign(rawState, {
  currentLang: "en",
  activeTab: "relic",
  settings: { showEmptyPrime: false },
  // players still missing from the squad, only for the recruit message
  playerCount: 1,
  squadSize: 4,
  lfgCount: 1,
  relicSourcesDatabase: {},
  selectedRelic: "",
  itemsDatabase: {},
  relicsDatabase: {},
  relicStatusDB: {},
  allRelicNames: [],
  allRivenNames: [],
  weaponMap: {},
  activeResurgenceList: new Set(),
  currentActiveSet: null,
  activeSetParts: [],
  completedParts: new Set(),
  lfgPresets: [],
  tradePresets: [],
  inventory: [],
  invFilterTier: "ALL",
  invSearchVal: "",
  invGoal: "sets",
  invOnlyActive: false,
  currentInvView: "relics",
  showAllFarms: false,
  primeInventory: {},
  arcaneInventory: {},
  rankedArcanes: {},
  primeManifest: [],
  autoScanEnabled: false,
  isPrecisionScanActive: false,
  autoSyncRewards: true,
  autoAddMissionRewards: true,
  autoCopyScanResults: false,
  scannerModsMode: false,
  squadRun: null,
  visionSettings: { ...DEFAULT_VISION_SETTINGS }
});

export const state = new Proxy(rawState, {
  get(target, prop) {
    if (prop === "subscribe") return subscribe;
    return target[prop];
  },
  set(target, prop, value) {
    set(prop, value);
    return true;
  }
});
export const CLAVE_GUARDADO ="voidStonks_save";
let saveTimer = null;
let hayCambios = false;
let guardadoIlegible = null;
let guardadoPerdido = false;
let hayBase = false;
let baseInv = new Map();
let basePrime = {};
let baseArcanes = {};
let baseRankedArcanes = {};
let basePrefs = "";

function apartaGuardado(crudo) {
  try {
    for (let n = 1; ; n++) {
      const clave = `${CLAVE_GUARDADO}_copia_${n}`;
      const previa = localStorage.getItem(clave);
      if (previa === crudo) return clave;
      if (previa !== null) continue;
      localStorage.setItem(clave, crudo);
      return localStorage.getItem(clave) === crudo ? clave : null;
    }
  } catch (e) {
    console.error("[state] no se pudo apartar el guardado ilegible:", e);
    return null;
  }
}

function avisaGuardadoIlegible(clave) {
  const es = state.currentLang === "es";
  let texto;
  if (clave) {
    texto = es
      ? `No se pudo leer todo tu guardado. Hay una copia intacta en este navegador (${clave})`
      : `Your save could not be fully read. An intact copy is kept in this browser (${clave})`;
  } else {
    texto = es
      ? "No se pudo leer tu guardado ni copiarlo: almacenamiento lleno. No se guardará nada hasta que liberes espacio"
      : "Your save could not be read or copied: storage full. Nothing will be saved until you free some space";
  }
  globalThis.showToast?.(texto, { type: "warning", tag: "guardado-ilegible", duration: 30000 });
}

function prefsGuardables() {
  return {
    lang: state.currentLang,
    activeTab: state.activeTab,
    invFilterTier: state.invFilterTier,
    invGoal: state.invGoal,
    invOnlyActive: state.invOnlyActive,
    showEmptyPrime: !!state.settings?.showEmptyPrime,
    currentInvView: state.currentInvView,
    relicInput: state.selectedRelic || "",
    refinement: state.refinement || "Rad",
    lfgActivity: state.lfgActivity || "eidolon",
    username: state.username || "",
    mr: state.mr || 0,
    currentActiveSet: state.currentActiveSet,
    squadSize: state.squadSize,
    activeSetParts: state.activeSetParts,
    completedParts: Array.from(state.completedParts),
    lfgPresets: state.lfgPresets,
    tradePresets: state.tradePresets,
    showAllFarms: state.showAllFarms,
    autoSyncRewards: state.autoSyncRewards,
    autoAddMissionRewards: state.autoAddMissionRewards,
    autoCopyScanResults: state.autoCopyScanResults,
    scannerModsMode: state.scannerModsMode,
    visionSettings: state.visionSettings,
  };
}

function fijaBase() {
  baseInv = mapaReliquias(state.inventory);
  basePrime = clonaPiezas(state.primeInventory);
  baseArcanes = clonaPiezas(state.arcaneInventory);
  baseRankedArcanes = cloneRankedArcanes(state.rankedArcanes);
  basePrefs = JSON.stringify(prefsGuardables());
  hayBase = true;
}

function hayDiferenciaLocal() {
  if (!hayBase) return false;
  return JSON.stringify(prefsGuardables()) !== basePrefs
    || !mismasReliquias(state.inventory, baseInv)
    || !mismasPiezas(state.primeInventory, basePrime)
    || !mismasPiezas(state.arcaneInventory, baseArcanes)
    || !sameRankedArcanes(state.rankedArcanes, baseRankedArcanes);
}

function leeRemoto(crudo) {
  if (typeof crudo !== "string" || !crudo) return null;
  let data;
  try {
    data = JSON.parse(crudo);
  } catch (e) {
    console.warn("[state] guardado ajeno ilegible:", e);
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return {
    inv: Object.hasOwn(data, "inventory") ? validaReliquias(data.inventory) : undefined,
    prime: Object.hasOwn(data, "primeInventory") ? validaPiezas(data.primeInventory) : undefined,
    arcanes: Object.hasOwn(data, "arcaneInventory") ? validaArcanos(data.arcaneInventory) : undefined,
    rankedArcanes: Object.hasOwn(data, "rankedArcanes") ? validateRankedArcanes(data.rankedArcanes) : undefined,
  };
}

function leeCrudoGuardado() {
  try {
    return localStorage.getItem(CLAVE_GUARDADO);
  } catch (e) {
    console.warn("[state] no se pudo leer el guardado previo:", e);
    return null;
  }
}

export function flushAppState() {
  if (!hayCambios && !hayDiferenciaLocal()) return false;
  clearTimeout(saveTimer);
  escribeGuardado();
  return true;
}

export function saveAppState() {
  hayCambios = true;
  programaGuardado();
}

export function saveOnHide() {
  return flushAppState();
}

function programaGuardado() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(escribeGuardado, 1000);
}

function escribeGuardado(origen = "local") {
    saveTimer = null;
    if (guardadoIlegible !== null) {
      const clave = apartaGuardado(guardadoIlegible);
      avisaGuardadoIlegible(clave);
      if (!clave) return false;
      guardadoIlegible = null;
    }
    const crudo = leeCrudoGuardado();
    const remoto = leeRemoto(crudo);
    const invFinal = remoto?.inv ? mezclaReliquias(baseInv, state.inventory, remoto.inv) : state.inventory;
    const primeFinal = remoto?.prime ? mezclaPiezas(basePrime, state.primeInventory, remoto.prime) : state.primeInventory;
    const arcanesFinal = remoto?.arcanes ? mezclaPiezas(baseArcanes, state.arcaneInventory, remoto.arcanes) : state.arcaneInventory;
    const rankedFinal = remoto?.rankedArcanes ? mergeRankedArcanesThreeWay(baseRankedArcanes, state.rankedArcanes, remoto.rankedArcanes) : cloneRankedArcanes(state.rankedArcanes);
    const prefs = prefsGuardables();
    const data = {
      ...prefs,
      inventory: invFinal,
      primeInventory: primeFinal,
      arcaneInventory: arcanesFinal,
      rankedArcanes: rankedFinal,
    };

    try {
      const texto = JSON.stringify(data);
      if (crudo !== texto) localStorage.setItem(CLAVE_GUARDADO, texto);
      hayCambios = false;
      const cambioInv = Boolean(remoto?.inv) && !mismasReliquias(state.inventory, invFinal);
      const cambioPrime = Boolean(remoto?.prime) && !mismasPiezas(state.primeInventory, primeFinal);
      const cambioArcanes = Boolean(remoto?.arcanes) && !mismasPiezas(state.arcaneInventory, arcanesFinal);
      const cambioRanked = Boolean(remoto?.rankedArcanes) && !sameRankedArcanes(state.rankedArcanes, rankedFinal);
      if (cambioInv) state.inventory = invFinal;
      if (cambioPrime) state.primeInventory = primeFinal;
      if (cambioArcanes) state.arcaneInventory = arcanesFinal;
      if (cambioRanked) state.rankedArcanes = rankedFinal;
      baseInv = mapaReliquias(invFinal);
      basePrime = clonaPiezas(primeFinal);
      baseArcanes = clonaPiezas(arcanesFinal);
      baseRankedArcanes = cloneRankedArcanes(rankedFinal);
      basePrefs = JSON.stringify(prefs);
      hayBase = true;
      if (origen !== "remoto" && (cambioInv || cambioPrime || cambioArcanes || cambioRanked)) globalThis.inventarioCambiado?.();
      avisa("estado-guardado", { origen: cambioInv || cambioPrime || cambioArcanes || cambioRanked ? "otra-pestana" : origen });
      return true;
    } catch (e) {
      console.error("[state] no se pudo guardar en localStorage:", e);
      globalThis.showToast?.(
        state.currentLang === "es"
          ? "No se pudo guardar: almacenamiento lleno"
          : "Save failed: storage full",
      );
      return false;
    }
}

export function aplicaInventarioRemoto({ inventory, primeInventory, arcaneInventory, rankedArcanes } = {}) {
  const prevInv = state.inventory;
  const prevPrime = state.primeInventory;
  const prevArcanes = state.arcaneInventory;
  const prevRanked = state.rankedArcanes;
  let cambio = false;
  if (inventory !== undefined && !mismasReliquias(state.inventory, inventory)) {
    state.inventory = inventory;
    cambio = true;
  }
  if (primeInventory !== undefined && !mismasPiezas(state.primeInventory, primeInventory)) {
    state.primeInventory = primeInventory;
    cambio = true;
  }
  if (arcaneInventory !== undefined && !mismasPiezas(state.arcaneInventory, arcaneInventory)) {
    state.arcaneInventory = arcaneInventory;
    cambio = true;
  }
  if (rankedArcanes !== undefined && !sameRankedArcanes(state.rankedArcanes, rankedArcanes)) {
    state.rankedArcanes = cloneRankedArcanes(rankedArcanes);
    cambio = true;
  }
  if (!cambio && !hayCambios) return true;
  clearTimeout(saveTimer);
  const ok = escribeGuardado("remoto");
  if (!ok) {
    state.inventory = prevInv;
    state.primeInventory = prevPrime;
    state.arcaneInventory = prevArcanes;
    state.rankedArcanes = prevRanked;
    return false;
  }
  if (cambio) globalThis.inventarioCambiado?.();
  return true;
}

function alCambiarGuardado(ev) {
  if (ev.key !== CLAVE_GUARDADO || typeof ev.newValue !== "string") return;
  refrescaDeOtraPestana();
}

export function refrescaDeOtraPestana() {
  const remoto = leeRemoto(leeCrudoGuardado());
  if (!remoto) return;
  let cambio = false;
  if (remoto.inv) {
    const mezclado = mezclaReliquias(baseInv, state.inventory, remoto.inv);
    if (!mismasReliquias(state.inventory, mezclado)) {
      state.inventory = mezclado;
      cambio = true;
    }
    baseInv = remoto.inv;
  }
  if (remoto.prime) {
    const mezclado = mezclaPiezas(basePrime, state.primeInventory, remoto.prime);
    if (!mismasPiezas(state.primeInventory, mezclado)) {
      state.primeInventory = mezclado;
      cambio = true;
    }
    basePrime = remoto.prime;
  }
  if (remoto.arcanes) {
    const mezclado = mezclaPiezas(baseArcanes, state.arcaneInventory, remoto.arcanes);
    if (!mismasPiezas(state.arcaneInventory, mezclado)) {
      state.arcaneInventory = mezclado;
      cambio = true;
    }
    baseArcanes = remoto.arcanes;
  }
  if (remoto.rankedArcanes) {
    const mezclado = mergeRankedArcanesThreeWay(baseRankedArcanes, state.rankedArcanes, remoto.rankedArcanes);
    if (!sameRankedArcanes(state.rankedArcanes, mezclado)) {
      state.rankedArcanes = mezclado;
      cambio = true;
    }
    baseRankedArcanes = remoto.rankedArcanes;
  }
  if (cambio) {
    globalThis.inventarioCambiado?.();
    avisa("estado-guardado", { origen: "otra-pestana" });
  }
}

globalThis.addEventListener?.("storage", alCambiarGuardado);
function detectLang() {
  const nav = globalThis.navigator;
  const preferidos = nav?.languages?.length ? nav.languages : [nav?.language];
  for (const etiqueta of preferidos) {
    const code = String(etiqueta || "").toLowerCase();
    if (code.startsWith("es")) return "es";
    if (code.startsWith("en")) return "en";
  }
  return "en";
}

export function loadAppState() {
  clearTimeout(saveTimer);
  saveTimer = null;
  hayCambios = false;
  guardadoIlegible = null;
  guardadoPerdido = true;
  const saved = localStorage.getItem(CLAVE_GUARDADO);
  const domValues = {};
  if (!saved) {
    state.currentLang = detectLang();
    fijaBase();
    return { activeTab: "relic", domValues };
  }

  state.currentLang = detectLang();
  try {
    const data = JSON.parse(saved);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new TypeError("guardado sin datos");
    if (data.inventory && !Array.isArray(data.inventory)) throw new TypeError("inventario ilegible");
    if (data.primeInventory && (typeof data.primeInventory !== "object" || Array.isArray(data.primeInventory))) throw new TypeError("piezas ilegibles");

    state.currentLang = data.lang || detectLang();
    if (TABS.includes(data.activeTab)) state.activeTab = data.activeTab;
    if (INV_TIERS.includes(data.invFilterTier)) state.invFilterTier = data.invFilterTier;
    if (INV_GOALS.includes(data.invGoal)) state.invGoal = data.invGoal;
    if (typeof data.invOnlyActive === "boolean") state.invOnlyActive = data.invOnlyActive;
    if (typeof data.showEmptyPrime === "boolean") {
      state.settings = { ...state.settings, showEmptyPrime: data.showEmptyPrime };
    }
    if (data.currentInvView === "parts" || data.currentInvView === "relics" || data.currentInvView === "arcanes") {
      state.currentInvView = data.currentInvView;
    }
    if (data.relicInput) state.selectedRelic = data.relicInput;
    if (data.currentActiveSet && data.currentActiveSet !== "Others") {
      state.currentActiveSet = data.currentActiveSet;
      state.activeSetParts = data.activeSetParts || [];
      state.completedParts = new Set(data.completedParts || []);
    }
    if (typeof data.showAllFarms !== "undefined") state.showAllFarms = data.showAllFarms;
    if (Number.isFinite(data.squadSize)) state.squadSize = Math.min(4, Math.max(1, data.squadSize));
    if (data.lfgPresets) state.lfgPresets = data.lfgPresets;
    if (data.tradePresets) state.tradePresets = data.tradePresets;
    if (data.inventory) state.inventory = data.inventory;
    if (data.primeInventory) state.primeInventory = data.primeInventory;
    if (data.arcaneInventory) state.arcaneInventory = validaArcanos(data.arcaneInventory) || {};
    if (data.rankedArcanes) state.rankedArcanes = validateRankedArcanes(data.rankedArcanes) || {};
    if (data.autoSyncRewards !== undefined) state.autoSyncRewards = data.autoSyncRewards;
    if (data.autoAddMissionRewards !== undefined) state.autoAddMissionRewards = data.autoAddMissionRewards;
    if (data.autoCopyScanResults !== undefined) state.autoCopyScanResults = data.autoCopyScanResults;
    if (data.scannerModsMode !== undefined) state.scannerModsMode = data.scannerModsMode;
    if (data.visionSettings) state.visionSettings = { ...state.visionSettings, ...data.visionSettings };

    domValues.relicInput = data.relicInput || "";
    domValues.refinement = data.refinement || "Rad";
    domValues.username = data.username || "";
    domValues.mr = data.mr || 0;
    domValues.lfgActivity = data.lfgActivity || "eidolon";
    state.lfgActivity = domValues.lfgActivity;
    guardadoPerdido = !data.inventory || !data.primeInventory;
  } catch (e) {
    console.warn("Error cargando save:", e);
    const clave = apartaGuardado(saved);
    if (!clave) guardadoIlegible = saved;
    avisaGuardadoIlegible(clave);
  }

  fijaBase();
  return { activeTab: state.activeTab || "relic", domValues };
}

export function consumeGuardadoPerdido() {
  const perdido = guardadoPerdido;
  guardadoPerdido = false;
  return perdido;
}

export function hydrateDOM(domValues) {
  const set = (id, val) => { const el = document.getElementById(id); if (el && val) el.value = val; };
  set("relicInput", domValues.relicInput);
  set("refinement", domValues.refinement);
  set("usernameInput", domValues.username);
  set("mrInput", domValues.mr);
  set("lfgActivity", domValues.lfgActivity);
  const opcionLfg = [...document.querySelectorAll("#lfgDropdown .dropdown-item[data-lfg]")]
    .find((el) => el.dataset.lfg === domValues.lfgActivity);
  const rotuloLfg = document.getElementById("lfgSelectedText");
  if (opcionLfg && rotuloLfg) rotuloLfg.textContent = opcionLfg.textContent.trim();
}

export function updateInventoryCount(relicName, change) {
  if (state.inventory.length > 0 && typeof state.inventory[0] === "string") {
    const counts = new Map();
    for (const name of state.inventory) counts.set(name, (counts.get(name) || 0) + 1);
    state.inventory = [...counts].map(([name, count]) => ({ name, count }));
  }

  const itemIndex = state.inventory.findIndex((i) => i.name === relicName);

  if (itemIndex >= 0) {
    state.inventory[itemIndex].count += change;
    if (state.inventory[itemIndex].count <= 0) {
      state.inventory.splice(itemIndex, 1);
    }
  } else if (change > 0) {
    state.inventory.push({ name: relicName, count: change });
  }
}

const updateVisionSetting = (key, value) => {
  if (state.visionSettings) {
    state.visionSettings[key] = value;
    saveAppState();
  }
};

const resetVisionSettings = () => {
  state.visionSettings = { ...DEFAULT_VISION_SETTINGS };
  saveAppState();
  globalThis.syncScannerModeUI?.();
  globalThis.showToast?.(
    state.currentLang === "es" ? "Ajustes de visión restaurados" : "Vision settings reset",
  );
};

exposeGlobals({ state, updateVisionSetting, resetVisionSettings }, "state.js");
