import { rawState, get, set, subscribe } from "./store/state.store.js";
import { exposeGlobals } from "./utils/global_registry.js";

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

export function flushAppState() {
  if (!hayCambios) return false;
  clearTimeout(saveTimer);
  escribeGuardado();
  return true;
}

export function saveAppState() {
  hayCambios = true;
  programaGuardado();
}

export function saveOnHide() {
  if (!flushAppState()) programaGuardado();
}

function programaGuardado() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(escribeGuardado, 1000);
}

function escribeGuardado() {
    saveTimer = null;
    if (guardadoIlegible !== null) {
      const clave = apartaGuardado(guardadoIlegible);
      avisaGuardadoIlegible(clave);
      if (!clave) return;
      guardadoIlegible = null;
    }
    const data = {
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
      inventory: state.inventory,
      showAllFarms: state.showAllFarms,
      primeInventory: state.primeInventory,
      autoSyncRewards: state.autoSyncRewards,
      autoAddMissionRewards: state.autoAddMissionRewards,
      autoCopyScanResults: state.autoCopyScanResults,
      scannerModsMode: state.scannerModsMode,
      visionSettings: state.visionSettings,
    };

    try {
      localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(data));
      hayCambios = false;
    } catch (e) {
      console.error("[state] no se pudo guardar en localStorage:", e);
      globalThis.showToast?.(
        state.currentLang === "es"
          ? "No se pudo guardar: almacenamiento lleno"
          : "Save failed: storage full",
      );
    }
}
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
  const saved = localStorage.getItem(CLAVE_GUARDADO);
  const domValues = {};
  if (!saved) {
    state.currentLang = detectLang();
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
    if (data.currentInvView === "parts" || data.currentInvView === "relics") {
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
  } catch (e) {
    console.warn("Error cargando save:", e);
    const clave = apartaGuardado(saved);
    if (!clave) guardadoIlegible = saved;
    avisaGuardadoIlegible(clave);
  }

  return { activeTab: state.activeTab || "relic", domValues };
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
