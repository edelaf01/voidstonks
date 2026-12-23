import "./utils/debug_log.js";
import { initCanvas } from "./utils/canvas.js";
import { downloadRelics } from "./services/inventory/relics.service.js";
import { renderFarmRoutes } from "./ui.components/farms/ui_farm_routes.js";
import { fetchRivenWeapons } from "./services/rivens/rivens.service.js";
import { fetchPrimeManifest, fetchSetsCatalogo } from "./repositories/api.repository.js";
import { warmupPrices } from "./services/inventory/inventory.service.js";
import { preloadPricesToMemory, ensurePriceSnapshot } from "./repositories/storage.repository.js";
import { exposeGlobals } from "./utils/global_registry.js";
import { state, loadAppState, saveAppState, flushAppState, saveOnHide, hydrateDOM } from "./state.js";
import { openPiP, initPiP } from "./utils/pip_overlay.js";
import {
  switchTab,
  tabFromUrl,
  initTabRouting,
  refreshActiveTab,
  changeLanguage,
  initDisclaimerSystem,
  setupGlobalClickListeners,
  checkUpdates,
  toggleLangDropdown,
  setLanguageManual,
  cargaRivens,
} from "./ui.js?v=2.4";
import { initFissurePanel } from "./ui.components/farms/ui_fissures.js?v=1.1";
import {
  initGlobalTooltipSystem,
  keepPanelInertWhileClosed,
  preloadCriticalAssets,
  updateControlLabels,
} from "./ui.components/ui_components.js";
import {
  toggleInventoryPanel,
  renderInventory,
  clearInventory,
} from "./ui.components/inventory/ui_inventory.js";
import { renderPrimeInventory } from "./ui.components/inventory/ui_prime_inventory.js";
import { manualRelicUpdate, updateProfitLabel } from "./ui.components/inventory/ui_relics.js";
import { renderSetTracker } from "./ui.components/inventory/ui_set_tracker.js";
import { initLFGPresets } from "./ui.components/ui_lfg.js";
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then(function (registrations) {
    for (let registration of registrations) {
      console.log("Service Worker desregistrado para evitar conflictos.");
      registration.unregister();
    }
  });
}
import { initVosforTab } from "./ui.components/ui_vosfor.js?v=3.0";
import "./ui.components/market/ui_orders.js?v=1.5";
import "./ui.components/farms/ui_goals.js";
import "./ui.components/farms/ui_goals_panel.js";
import { initTabFan } from "./ui.components/ui_tab_fan.js?v=1.1";
import { initMobileFooter } from "./ui.components/ui_mobile_footer.js?v=1.0";
import { esEscritorio } from "./utils/shell.js";
import { initKeyboardClicks } from "./utils/tap.js";
import { conDepuracion } from "./services/desktop.service.js";
import { initSwipeNav } from "./utils/swipe_nav.js";
import { initPalette } from "./ui.components/ui_palette.js";
import { initTutorial } from "./ui.components/ui_tutorial.js";
import { vigilaVentanas } from "./ui.components/ui_ventana.js";
import { initDataFreshness } from "./ui.components/ui_data_freshness.js";
import { initHoy } from "./ui.components/ui_hoy.js";
import { aplicarHashInicial } from "./utils/deeplinks.js";
import { initFarmLinks } from "./utils/farm_links.js";

let escanerVivo = null;
const cargaEscaner = () => (escanerVivo ||= import("./scanner/live_scanner.js"));
const startLiveSession = () => cargaEscaner().then((m) => m.startLiveSession());
const stopLiveSession = () => escanerVivo?.then((m) => m.stopLiveSession());
const conRivens = (nombre) => (...args) => cargaRivens().then((m) => m[nombre](...args));

let appLoaded = false;

document.addEventListener("DOMContentLoaded", async () => {
  const urlParams = new URLSearchParams(globalThis.location.search);
  if (urlParams.get("clip")) {
    handleClipboardAction(urlParams.get("clip"));
    return;
  }
  const { domValues } = loadAppState();
  appLoaded = true;
  hydrateDOM(domValues);
  updateProfitLabel();
  checkUpdates();
  if (!esEscritorio()) initCanvas();
  initDisclaimerSystem();
  setupGlobalClickListeners();
  initGlobalTooltipSystem();
  initKeyboardClicks();
  updateControlLabels();
  state.subscribe("currentLang", updateControlLabels);
  for (const id of ["inventory-container", "best-missions-container", "goals-panel-container"]) {
    keepPanelInertWhileClosed(document.getElementById(id));
  }
  preloadCriticalAssets();
  if (conDepuracion()) {
    for (const id of ["btn-debug-toggle", "rewards-dbg-toggle", "live-debug-snapshot"]) {
      document.getElementById(id)?.classList.remove("hidden");
    }
  }
  setupScannerDrawer();
  initPiP();
  initVosforTab().catch(console.error);

  changeLanguage();
  initTabRouting();
  switchTab(tabFromUrl() || state.activeTab || "relic");
  if (state.currentInvView === "parts") globalThis.switchInvView?.("parts");
  if (esEscritorio()) import("./ui.components/ui_desktop_shell.js").then((m) => m.initDesktopShell()).catch(console.error);
  initTabFan();
  initMobileFooter();
  initSwipeNav();
  initPalette();
  initTutorial();
  vigilaVentanas();
  initDataFreshness();
  initHoy();
  initFarmLinks();

  if (state.activeTab === "lfg") initLFGPresets();

  loadAsyncData();
});

function setupScannerDrawer() {
  const toggleBtn = document.getElementById("scanner-toggle");
  const drawer = document.getElementById("scanner-drawer");
  const closeBtn = document.getElementById("close-drawer-btn");

  const noticePanel = document.getElementById("scanner-privacy-notice");
  const acceptBtn = document.getElementById("btn-accept-scan");

  if (!toggleBtn || !drawer) return;

  toggleBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleBtn.click();
    }
  });
  new MutationObserver(() => {
    toggleBtn.setAttribute("aria-expanded", String(toggleBtn.classList.contains("active")));
  }).observe(toggleBtn, { attributes: true, attributeFilter: ["class"] });

  toggleBtn.addEventListener("click", () => {
    const isActive = toggleBtn.classList.contains("active");
    const isNoticeVisible = !noticePanel.classList.contains("hidden");

    if (isActive) {
      closeFullScanner();
    } else if (isNoticeVisible) {
      noticePanel.classList.add("hidden");
      toggleBtn.classList.remove("active");
    } else {
      noticePanel.classList.remove("hidden");
      toggleBtn.classList.add("active");
    }
  });

  if (acceptBtn) {
    acceptBtn.addEventListener("click", () => {
      noticePanel.classList.add("hidden");
      toggleBtn.classList.add("active");

      startLiveSession();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener("click", closeFullScanner);
  }

  function closeFullScanner() {
    drawer.classList.remove("open");
    drawer.classList.add("closed");
    toggleBtn.classList.remove("active");
    if (noticePanel) noticePanel.classList.add("hidden");
    stopLiveSession();
  }
}

function handleClipboardAction(msg) {
  loadAppState();
  globalThis.history.replaceState(
    {},
    document.title,
    globalThis.location.pathname,
  );
  navigator.clipboard
    .writeText(msg)
    .then(() => alert(`${state.currentLang === "es" ? "¡Copiado!" : "Copied!"}\n\n"${msg}"`))
    .catch(() => prompt(state.currentLang === "es" ? "Copia tu mensaje:" : "Copy your message:", msg));
}

async function loadAsyncData() {
  try {
    initFissurePanel().catch(console.error);
    preloadPricesToMemory().catch(console.error);
    ensurePriceSnapshot().catch(console.error);
    const armasDeRiven = fetchRivenWeapons();
    await downloadRelics(Promise.all([fetchPrimeManifest(), fetchSetsCatalogo()]));
    if (state.selectedRelic) {
      const input = document.getElementById("relicInput");
      if (input) input.value = state.selectedRelic;
      manualRelicUpdate();
    }
    renderSetTracker();
    if (state.activeTab !== "inventory" && state.currentInvView === "parts" && document.getElementById("inventory-container")?.classList.contains("open")) renderPrimeInventory();

    await armasDeRiven;
    refreshActiveTab();
    aplicarHashInicial();
    renderFarmRoutes().catch((e) => console.warn("[rutas] tras cargar datos:", e));
    globalThis.renderGoalsPanel?.();

    warmupPrices().catch(console.error);
  } catch (error) {
    console.error("Error crítico cargando datos:", error);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && appLoaded) saveOnHide();
});
globalThis.addEventListener("pagehide", () => {
  if (appLoaded) flushAppState();
});

let activeScannerInstance = null;
let isScannerActive = false;

async function startMobileScanner() {
  const scanBtn = document.getElementById("mobile-scan-btn");

  if (isScannerActive && activeScannerInstance) {
    console.log(" Cerrando escáner anterior...");

    try {
      activeScannerInstance.close();
    } catch (e) {
      console.warn("Error al cerrar escáner:", e);
    }

    activeScannerInstance = null;
    isScannerActive = false;

    if (scanBtn) {
      scanBtn.classList.remove("scanning", "processing");
    }

    return;
  }

  if (scanBtn) {
    if (scanBtn.classList.contains("processing")) {
      console.log("Ya hay un proceso en marcha...");
      return;
    }

    scanBtn.classList.add("processing");
  }

  console.log("Iniciando Mobile Scanner...");

  if (globalThis.stopLiveSession) {
    try {
      globalThis.stopLiveSession();
    } catch (e) {
      console.warn("Error al detener live session:", e);
    }
  }

  try {
    const { MobileScanner } = await import("./scanner/mobile_scanner.js");
    const scanner = new MobileScanner();

    activeScannerInstance = scanner;
    isScannerActive = true;

    if (scanBtn) {
      scanBtn.classList.remove("processing");
      scanBtn.classList.add("scanning");
    }

    const originalClose = scanner.close.bind(scanner);
    scanner.close = function () {
      console.log(" Scanner cerrado");

      originalClose();

      activeScannerInstance = null;
      isScannerActive = false;

      if (scanBtn) {
        scanBtn.classList.remove("scanning", "processing");
      }
    };

    await scanner.start();
  } catch (err) {
    console.error(" Error al iniciar Mobile Scanner:", err);

    activeScannerInstance = null;
    isScannerActive = false;

    if (scanBtn) {
      scanBtn.classList.remove("scanning", "processing");
    }

    if (globalThis.showToast) {
      const errorMsg =
        state.currentLang === "es"
          ? "Error al abrir la cámara"
          : "Error opening camera";
      globalThis.showToast(errorMsg);
    }
  }
};



const wrapperSwitchTab = function (mode) {
  if (activeScannerInstance && mode !== "relic") {
    try {
      activeScannerInstance.close();
    } catch (e) {
      console.warn("Cerrando scanner al cambiar tab:", e);
    }
    activeScannerInstance = null;
    isScannerActive = false;

    const scanBtn = document.getElementById("mobile-scan-btn");
    if (scanBtn) scanBtn.classList.remove("scanning", "processing");
  }

  const scanBtn = document.getElementById("mobile-scan-btn");
  if (scanBtn) {
    if (mode === "relic") {
      scanBtn.classList.remove("hidden");
    } else {
      scanBtn.classList.add("hidden");
    }
  }

  switchTab(mode);
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden && activeScannerInstance) {
    console.log("📱 App en segundo plano, cerrando scanner...");

    try {
      activeScannerInstance.close();
    } catch (e) {
      console.warn("Error al cerrar scanner por visibilitychange:", e);
    }

    activeScannerInstance = null;
    isScannerActive = false;

    const scanBtn = document.getElementById("mobile-scan-btn");
    if (scanBtn) {
      scanBtn.classList.remove("scanning", "processing");
    }
  }
});
globalThis.switchTab = wrapperSwitchTab;

exposeGlobals({
  startMobileScanner,
  switchTab: wrapperSwitchTab,
  changeLanguage,
  handleRivenInput: conRivens("handleRivenInput"),
  openRivenMarket: conRivens("openRivenMarket"),
  openGradingModal: conRivens("openGradingModal"),
  loadRivenRollFromLink: conRivens("loadRivenRollFromLink"),
  selectRivenWeapon: conRivens("selectRivenWeapon"),
  toggleLangDropdown,
  setLanguageManual,
  startLiveSession,
  stopLiveSession,
  checkUpdates,
  updateSelectExclusions: conRivens("updateSelectExclusions"),
  saveAppState,
  togglePiP: openPiP,
}, "main.js");
