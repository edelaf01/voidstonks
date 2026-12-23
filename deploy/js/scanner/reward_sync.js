import { state, saveAppState } from "../state.js";
import { TEXTS } from "../config.js";
import { showToast } from "../ui.components/ui_components.js";
import { pickManualReward } from "../utils/inventory/reward_commit.js";
import { esPiezaGuardable } from "../utils/inventory/pieza_guardable.js";
import { esPantallaRecordada, huellaPantalla, memoriaPantalla } from "../utils/inventory/reward_ledger.js";
import { exposeGlobals } from "../utils/global_registry.js";

export const pendingManualAdds = [];
export const ultimaEleccion = memoriaPantalla(() => localStorage, "vs_reward_ultima_eleccion");

export function syncRewardFromGame(itemName, owned) {
  if (!esPiezaGuardable(itemName) || typeof owned !== "number" || owned <= 0) return false;
  if (state.primeInventory[itemName] === owned) return true;
  state.primeInventory[itemName] = owned;
  saveAppState();
  globalThis.inventarioCambiado?.();
  return true;
}

export function selectRewardToInventory(itemName, modalArg) {
  const modal = modalArg ?? globalThis._ScannerModal;
  const modalEl = document.getElementById("scan-success-modal");
  const activeModal = modal && modalEl && !modalEl.classList.contains("hidden") ? modal : null;
  const willSyncInClose = Boolean(state.autoSyncRewards && activeModal?.currentResults && !activeModal.isHistoric);

  const recordada = activeModal?.selectedItem == null && esPantallaRecordada(activeModal?.currentResults, ultimaEleccion.lee())
    ? ultimaEleccion.lee().item : null;
  const { inventario, pendientes, cambio } = pickManualReward(
    state.primeInventory, pendingManualAdds, activeModal?.selectedItem ?? recordada, itemName, !willSyncInClose);
  if (!cambio) return;
  state.primeInventory = inventario;
  pendingManualAdds.length = 0;
  pendingManualAdds.push(...pendientes);
  if (activeModal?.currentResults?.length) {
    ultimaEleccion.guarda({ huella: huellaPantalla(activeModal.currentResults), item: itemName, t: Date.now() });
  }

  if (activeModal) activeModal.selectedItem = itemName;

  const t = TEXTS[state.currentLang].rewardScanner;
  const msg = t.rewardSelectedConfirmation
    ? t.rewardSelectedConfirmation.replace("{item}", itemName)
    : `Seleccionado: ${itemName}`;
  showToast(msg);

  if (!willSyncInClose) {
    saveAppState();
    globalThis.inventarioCambiado?.();
  }
}

exposeGlobals({ syncRewardFromGame, selectRewardToInventory }, "scanner/reward_sync.js");
