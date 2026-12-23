import { conDepuracion } from "../services/desktop.service.js";
import { state } from "../state.js";
import { TEXTS, APP_VERSION } from "../config.js";
import { showToast } from "../ui.components/ui_components.js";
import { ScannerHUD } from "../ui.components/ui_scanner_hud.js";
import { ScannerService } from "../services/scanner/scanner.service.js";
import { DebugRecorder } from "../services/scanner/debug_recorder.service.js";
import { ClipboardService } from "../services/clipboard.service.js";
import { motorElegido } from "../services/scanner/ocr_engine.service.js";
import { OCRRepository } from "../repositories/ocr.repository.js";
import { exposeGlobals } from "../utils/global_registry.js";

const DUENO = "scanner/scanner_debug.js";
const sh = () => TEXTS[state.currentLang]?.scannerHUD || {};
const st = () => TEXTS[state.currentLang]?.scanner || {};

let DEBUG_MODE = false;

function toggleScannerDebug() {
  if (!conDepuracion()) return;
  DEBUG_MODE = !DEBUG_MODE;
  exposeGlobals({ _scannerDebug: DEBUG_MODE }, DUENO);
  const btn = document.getElementById("btn-debug-toggle");
  if (btn) btn.classList.toggle("active", DEBUG_MODE);
  const dbgPanel = document.getElementById("live-debug-snapshot");
  if (dbgPanel) dbgPanel.style.display = DEBUG_MODE ? "block" : "none";

  showToast(DEBUG_MODE ? (sh().toastDebugOn || "Debug mode ON") : (sh().toastDebugOff || "Debug mode OFF"));
}

function pintaGrabadora() {
  for (const id of ["btn-debug-record", "btn-rec-drawer"]) {
    const rec = document.getElementById(id);
    if (rec) { rec.textContent = DebugRecorder.enabled ? sh().btnRecordOn : sh().btnRecord; rec.classList.toggle("is-recording", DebugRecorder.enabled); }
  }
  const exp = document.getElementById("btn-debug-export");
  const cuenta = DebugRecorder.size + (DebugRecorder.size ? ` · ${Math.round(DebugRecorder.mb)} MB${DebugRecorder.llena ? " · " + sh().recFull : ""}` : "");
  if (exp) exp.textContent = (sh().btnExport || "ZIP ({n})").replace("{n}", cuenta);
}

export function enciendeGrabadora(on) {
  DebugRecorder.enabled = on;
  DebugRecorder.onChange = pintaGrabadora;
  if (on) {
    const v = document.getElementById("live-video");
    DebugRecorder.sesion = { version: APP_VERSION, motor: motorElegido(), frame: v?.videoWidth ? `${v.videoWidth}x${v.videoHeight}` : null, get workers() { return OCRRepository.workers.length; }, navegador: navigator.userAgent };
  }
  pintaGrabadora();
}

function toggleDebugRecorder() {
  enciendeGrabadora(!DebugRecorder.enabled);
  showToast(DebugRecorder.enabled ? sh().toastRecordOn : sh().toastRecordOff);
}

async function exportDebugRecorder() {
  if (!DebugRecorder.size) { showToast(sh().toastRecordEmpty); return; }
  const zip = await DebugRecorder.export();
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `voidstonks-debug-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast((sh().toastRecordExported || "{n}").replace("{n}", DebugRecorder.size));
}

async function copyScannerDebugLog() {
  try {
    let logLines = ["=== VOIDSTONKS SCANNER DEBUG LOG ===", `Timestamp: ${new Date().toISOString()}`];

    const inv = globalThis.ScannerService?.sessionInventory;
    if (inv && inv.size > 0) {
      logLines.push(`\n[Inventory Scan Cache]`);
      for (const [name, qty] of inv) {
        logLines.push(`${name}: x${qty}`);
      }
    } else {
      logLines.push("\n[Inventory Scan Cache]: EMPTY");
    }

    const hist = ScannerService.debugHistory;
    const selected = hist && hist[ScannerHUD.debugSelectedIndex];
    if (selected) {
      logLines.push(`\n[Scan ${selected.time}] ${selected.summary}`, "[RAW OCR Per Cell]", [...selected.log].sort().join("\n"));
    } else {
      const rawOcr = globalThis.ScannerService?.lastRawOcrLog;
      if (rawOcr && rawOcr.length > 0) {
        logLines.push("\n[RAW OCR Per Cell]", rawOcr.sort().join("\n"));
      }
    }

    const logText = logLines.join("\n");
    const via = await ClipboardService.copy(logText);
    if (via === "queued") showToast(TEXTS[state.currentLang].clipboard.queued);
  } catch (e) {
    showToast(st().toastLogCopyError);
    console.error(e);
  }
}

function dumpScanFrame() {
  const video = document.getElementById("live-video");
  if (!video || !video.videoWidth) { showToast(st().toastNotActive); return; }
  const c = document.createElement("canvas");
  c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext("2d").drawImage(video, 0, 0);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png");
  a.download = `scan-frame-${video.videoWidth}x${video.videoHeight}-${Date.now()}.png`;
  a.click();
  console.log(`[DEBUG] Frame volcado: ${video.videoWidth}x${video.videoHeight}`);
}

exposeGlobals({
  toggleScannerDebug, copyScannerDebugLog, dumpScanFrame, toggleDebugRecorder, exportDebugRecorder,
  refreshDebugRecorderLabels: pintaGrabadora,
}, DUENO);
