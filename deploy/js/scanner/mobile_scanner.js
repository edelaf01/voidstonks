import { getPriceValue } from "../repositories/storage.repository.js";
import { getSlug } from "../utils/slugs.utils.js";
import { showToast, escapeHTML } from "../ui.components/ui_components.js";
import { showHowToPanel } from "../ui.components/ui_howto_panel.js";
import { oneTimeNoticeSeen, markOneTimeNoticeSeen } from "../repositories/storage.repository.js";
import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { OCRService } from "../services/scanner/ocr.service.js";
import { OCRRepository } from "../repositories/ocr.repository.js";
import { OpenCVEngine } from "../services/scanner/opencv_engine.service.js";
import { PaddleRepository } from "../repositories/paddle.repository.js";
import { getItemIcon } from "../utils/ui_utils.js";
import { applyBestCameraConstraints } from "../services/scanner/vision.service.js";
import { scanRewardPhoto, scanRewardBurst } from "../utils/vision/reward_photo_ocr.js";
import { cargaImagen } from "../utils/vision/carga_imagen.js";
import { syncRewardFromGame, selectRewardToInventory } from "./reward_sync.js";

const HOWTO_KEY_MOBILE = "vs_scanner_howto_seen";

export class MobileScanner {
  stream = null;
  video = null;
  worker1 = null;
  worker2 = null;
  worker3 = null;
  calibratedColor = null;
  debugMode = (() => { try { return localStorage.getItem("vs_scanner_debug") === "1"; } catch { return false; } })();
  isProcessing = false;
  discoveryActive = false;
  discoveryTimer = null;
  photoEl = null;
  photoUrl = null;
  visionCalib = null;
  guide = null;
  _wakeLock = null;
  _cerrado = false;
  _lectorFallo = false;
  _cargandoLector = true;
  _relojLector = null;
  _archivo = null;
  modoImagen = false;
  eligiendoArchivo = false;
  alFallarCamara = null;

  get aguantaOculto() { return this.modoImagen || this.eligiendoArchivo; }

  toggleScannerDebug() {
    this.debugMode = !this.debugMode;
    try { localStorage.setItem("vs_scanner_debug", this.debugMode ? "1" : "0"); } catch {}

    const sideGallery = document.getElementById("scanner-side-gallery");
    const debugLog = document.getElementById("scanner-debug-log");
    const dbgBtn = document.getElementById("btn-debug-hud");

    if (this.debugMode) {
      if (sideGallery) {
        sideGallery.style.display = "flex";
        sideGallery.style.right = "0px";
      }
      if (debugLog) debugLog.style.display = "block";
      if (dbgBtn) {
        dbgBtn.style.color = "#00e5ff";
        dbgBtn.style.borderColor = "#00e5ff";
        dbgBtn.style.background = "rgba(0, 229, 255, 0.1)";
      }
    } else {
      if (sideGallery) {
        sideGallery.style.display = "none";
        sideGallery.style.right = "-200px";
      }
      if (debugLog) debugLog.style.display = "none";
      if (dbgBtn) {
        dbgBtn.style.color = "#506070";
        dbgBtn.style.borderColor = "#2a3040";
        dbgBtn.style.background = "none";
      }
    }
  }

  async start(archivo = null) {
    this.modoImagen = Boolean(archivo);
    globalThis.currentScanner = this;
    OCRService.initMatcherData();
    this.createOverlay();
    this.muestraLector();
    if (archivo) return this.processUploadedPhoto(archivo);

    try {
      const success = await OpenCVEngine.waitReady(30000);
      if (this._cerrado) return;
      if (!success) this.setVisionStatus("ERROR", "#ff4b2b");

      this.cargaLector();
      PaddleRepository.warmUp().catch((e) => console.warn("[Paddle] no disponible:", e));

      if (!navigator.mediaDevices?.getUserMedia) throw new Error("HTTPS Required");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } }
      });
      if (this._cerrado) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.video.srcObject = this.stream;
      await this.video.play();
      if (this._cerrado) return;
      applyBestCameraConstraints(this.stream).catch(() => { });

      this.startDiscoveryLoop();
      this.acquireWakeLock();

      if (!oneTimeNoticeSeen(HOWTO_KEY_MOBILE)) this.showHowTo();
    } catch (err) {
      if (this._cerrado) return;
      const sc = TEXTS[state.currentLang]?.scanner || {};
      let aviso = sc.toastError || "The scanner could not start. Try again.";
      if (!navigator.mediaDevices?.getUserMedia) aviso = this.t.sheetNoCamera;
      else if (err.name === "NotAllowedError") aviso = sc.toastCamDenied || "No camera permission.";
      this.close();
      if (this.alFallarCamara) this.alFallarCamara(aviso);
      else showToast(aviso);
    }
  }

  async acquireWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (this._cerrado) { lock.release().catch(() => {}); return; }
      this._wakeLock = lock;
      if (!this._onVisibility) {
        this._onVisibility = () => {
          if (document.visibilityState === "visible" && this.video) this.acquireWakeLock();
        };
        document.addEventListener("visibilitychange", this._onVisibility);
      }
      //TODO empty try catch, should handle it , is it assuming that the browser will handle it?
    } catch {}
  }

  releaseWakeLock() {
    if (this._onVisibility) {
      document.removeEventListener("visibilitychange", this._onVisibility);
      this._onVisibility = null;
    }
    this._wakeLock?.release?.().catch(() => {});
    this._wakeLock = null;
  }

  buzz(ok) {
    try { navigator.vibrate?.(ok ? 40 : [30, 60, 30]); } catch {}
  }

  get t() {
    return TEXTS[state.currentLang]?.rewardScanner || TEXTS.es.rewardScanner;
  }

  setVisionStatus(text, color) {
    const el = document.getElementById("scanner-vision-status");
    if (el) { el.innerText = text; el.style.color = color; }
  }

  muestraLector(color = "#506070") {
    if (this._cerrado) return;
    const listo = OCRRepository.workers.length > 0;
    clearTimeout(this._relojLector);
    if (listo) this._lectorFallo = false;
    else if (!this._cargandoLector && !this._lectorFallo) {
      if (OCRRepository.initPromise) this._relojLector = setTimeout(() => this.muestraLector(), 1000);
      else this._lectorFallo = true;
    }
    if (listo) this.setVisionStatus(this.t.camReady, color);
    else if (this._lectorFallo) this.setVisionStatus(this.t.camReaderError, "#ff4b2b");
    else this.setVisionStatus(this.t.camPreparing, "#f1c40f");
    const retry = document.getElementById("scanner-reader-retry");
    if (retry) retry.style.display = this._lectorFallo && !this.modoImagen ? "block" : "none";
  }

  async cargaLector() {
    this._lectorFallo = false;
    this._cargandoLector = true;
    this.muestraLector();
    const listo = await OCRRepository.warmUp();
    if (this._cerrado) return;
    this._cargandoLector = false;
    this._lectorFallo = !listo;
    this.muestraLector("#2ecc71");
    if (!listo) OCRRepository.initPromise?.then(() => this.muestraLector("#2ecc71"));
  }

  async esperaLector() {
    this.showScanProgress(this.t.camPreparing, 10);
    PaddleRepository.warmUp().catch((e) => console.warn("[Paddle] no disponible:", e));
    const lector = OCRRepository.workers.length ? null : this.cargaLector();
    await Promise.all([OpenCVEngine.waitReady(8000).catch(() => false), lector]);
    return !this._cerrado && OCRRepository.workers.length > 0;
  }

  eligeArchivo() {
    this.eligiendoArchivo = true;
    const suelta = () => setTimeout(() => { this.eligiendoArchivo = false; }, 1000);
    globalThis.addEventListener("focus", suelta, { once: true });
    this._archivo.click();
  }

  avisaSinLector() {
    showToast(this._lectorFallo ? this.t.camReaderError : this.t.toastEngineWait, { type: "warning" });
  }

  //TODO all how tos maybe should be in a separate file perchance.
  showHowTo() {
    const t = this.t;
    showHowToPanel({
      title: t.camHowTitle, steps: t.camHowSteps || [], gotIt: t.camHowGot,
      onDismiss: () => markOneTimeNoticeSeen(HOWTO_KEY_MOBILE),
    });
  }

  showHint(visible) {
    const hint = document.getElementById("scanner-hint");
    if (!hint) return;
    hint.style.setProperty("opacity", visible ? "1" : "0", "important");
  }

  flashCapture() {
    const flash = document.getElementById("scanner-flash");
    if (!flash) return;
    flash.style.transition = "none";
    flash.style.opacity = "0.85";
    requestAnimationFrame(() => {
      flash.style.transition = "opacity 0.5s ease-out";
      flash.style.opacity = "0";
    });
  }

  showScanProgress(label, pct) {
    const panel = document.getElementById("scanner-progress-panel");
    const bar = document.getElementById("scanner-progress-bar");
    const labelEl = document.getElementById("scanner-progress-label");
    if (!panel) return;
    if (pct === null) { panel.style.display = "none"; return; }
    panel.style.display = "flex";
    if (labelEl) labelEl.innerText = label;
    if (bar) bar.style.width = `${Math.max(5, Math.min(100, pct))}%`;
  }
  //TODO this is unmantainable, html css js should be correctly separated
  createOverlay() {
    const overlay = document.createElement("div"); overlay.id = "mobile-scan-overlay";
    overlay.style.cssText = `position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(8,12,18,${this.modoImagen ? 0.94 : 0.5}); z-index:1000000; overflow:hidden; pointer-events:auto;`;
    this.video = document.createElement("video"); this.video.style.cssText = "width:100%; height:100%; object-fit:cover; pointer-events:none; z-index:100001;";
    overlay.appendChild(this.video);

    const backdrop = document.createElement("div"); backdrop.id = "scanner-backdrop";
    backdrop.style.cssText = "position:absolute; top:0; left:0; width:100%; height:100%; z-index:-1; pointer-events:none;";
    overlay.appendChild(backdrop);

    const headerBar = document.createElement("div"); headerBar.id = "scanner-header-bar";
    headerBar.style.cssText = "position:absolute; top:0; left:0; width:100%; height:120px; pointer-events:none; z-index:100010;";
    overlay.appendChild(headerBar);

    const t = TEXTS[state.currentLang]?.rewardScanner || TEXTS.es.rewardScanner;

    const titleDiv = document.createElement("div");
    titleDiv.style.cssText = "position:absolute; top:20px; left:15px; display:flex; align-items:center; gap:10px; z-index:100006; pointer-events:auto;";
    titleDiv.innerHTML = `
      <div style="background:#00e5ff; width:6px; height:6px; border-radius:50%; box-shadow:0 0 10px #00e5ff;"></div>
      <div style="color:#00e5ff; font-weight:900; font-size:11px; letter-spacing:2px; text-shadow:0 0 10px rgba(0,229,255,0.5);">${escapeHTML(t.camTitle)}</div>
    `;
    headerBar.appendChild(titleDiv);

    const status = document.createElement("div"); status.id = "scanner-vision-status";
    status.style.cssText = "position:absolute; top:44px; left:31px; font-family:monospace; font-size:11px; font-weight:900; z-index:100004; letter-spacing:1px; color:#506070;";
    headerBar.appendChild(status);

    const readerRetry = document.createElement("button"); readerRetry.id = "scanner-reader-retry"; readerRetry.type = "button";
    readerRetry.innerText = t.camRetry;
    readerRetry.style.cssText = "position:absolute; top:64px; left:31px; min-height:44px; padding:8px 16px; border-radius:12px; background:rgba(0,0,0,0.6); border:1px solid #ff4b2b; color:#fff; font-size:11px; font-weight:900; cursor:pointer; z-index:100006; pointer-events:auto; display:none;";
    readerRetry.onclick = () => { OCRRepository.terminateAll(); this.cargaLector(); };
    headerBar.appendChild(readerRetry);

    const dbgToggle = document.createElement("button");
    dbgToggle.innerText = "DEBUG"; dbgToggle.id = "btn-debug-hud";
    dbgToggle.style.cssText = "position:absolute; top:26px; right:72px; width:52px; height:28px; border-radius:14px; background:none; border:1px solid #2a3040; color:#506070; font-weight:900; font-size:9px; cursor:pointer; z-index:100005; pointer-events:auto;";
    dbgToggle.onclick = () => this.toggleScannerDebug();
    dbgToggle.style.display = this.debugMode ? "block" : "none";
    headerBar.appendChild(dbgToggle);

    let holdTimer = null;
    const startHold = () => {
      holdTimer = setTimeout(() => {
        dbgToggle.style.display = "block";
        showToast("DEBUG");
      }, 900);
    };
    const cancelHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    titleDiv.addEventListener("pointerdown", startHold);
    titleDiv.addEventListener("pointerup", cancelHold);
    titleDiv.addEventListener("pointerleave", cancelHold);

    const hint = document.createElement("div"); hint.id = "scanner-hint";
    hint.style.cssText = "position:absolute; bottom:135px; left:50%; transform:translateX(-50%); max-width:80%; text-align:center; color:rgba(255,255,255,0.85); font-size:12px; font-weight:700; letter-spacing:0.5px; text-shadow:0 2px 8px rgba(0,0,0,0.9); z-index:100015; pointer-events:none; transition:opacity 0.3s;";
    hint.innerText = t.camHint;
    overlay.appendChild(hint);

    const howBtn = document.createElement("button"); howBtn.id = "scanner-how-btn";
    howBtn.innerText = `? ${t.camHowBtn}`;
    howBtn.style.cssText = "position:absolute; bottom:112px; left:50%; transform:translateX(-50%); background:rgba(0,0,0,0.45); border:1px solid rgba(0,229,255,0.35); color:#00e5ff; font-size:10px; font-weight:900; padding:5px 12px; border-radius:12px; z-index:100016; cursor:pointer; pointer-events:auto;";
    howBtn.onclick = () => this.showHowTo();
    overlay.appendChild(howBtn);

    const shutterBtn = document.createElement("button"); shutterBtn.id = "scanner-shutter-btn";
    shutterBtn.style.cssText = "position:absolute; bottom:30px; left:50%; transform:translateX(-50%); width:80px; height:80px; border-radius:50%; border:5px solid #fff; background:rgba(255,255,255,0.2); z-index:100020; cursor:pointer; pointer-events:auto; transition:opacity 0.2s, transform 0.15s;";
    shutterBtn.innerHTML = "<div style='width:58px; height:58px; background:#fff; border-radius:50%; margin:4.5px;'></div>";
    shutterBtn.onclick = () => this.captureAndProcess();
    overlay.appendChild(shutterBtn);

    const flash = document.createElement("div"); flash.id = "scanner-flash";
    flash.style.cssText = "position:absolute; top:0; left:0; width:100%; height:100%; background:#fff; opacity:0; pointer-events:none; z-index:100025; transition:opacity 0.5s ease-out;";
    overlay.appendChild(flash);

    const progressPanel = document.createElement("div"); progressPanel.id = "scanner-progress-panel";
    progressPanel.style.cssText = "position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); width:220px; padding:20px; background:rgba(8,12,18,0.92); backdrop-filter:blur(12px); border:1px solid rgba(0,229,255,0.4); border-radius:16px; z-index:100022; display:none; flex-direction:column; align-items:center; gap:12px; pointer-events:none; box-shadow:0 10px 40px rgba(0,0,0,0.6);";
    progressPanel.innerHTML = `
      <div id="scanner-progress-label" style="color:#00e5ff; font-weight:900; font-size:13px; letter-spacing:1px; text-align:center;">${escapeHTML(t.camCapturing)}</div>
      <div style="width:100%; height:6px; background:rgba(255,255,255,0.12); border-radius:3px; overflow:hidden;">
        <div id="scanner-progress-bar" style="width:10%; height:100%; background:#00e5ff; border-radius:3px; transition:width 0.3s ease-out;"></div>
      </div>
    `;
    overlay.appendChild(progressPanel);

    const fileInput = document.createElement("input");
    fileInput.type = "file"; fileInput.accept = "image/*"; fileInput.style.display = "none";
    fileInput.onchange = () => {
      const f = fileInput.files[0];
      fileInput.value = "";
      this.eligiendoArchivo = false;
      if (!f || this._cerrado) return;
      document.getElementById("scanner-no-results-panel")?.remove();
      document.getElementById("scan-results-sheet")?.remove();
      this.processUploadedPhoto(f);
    };
    fileInput.oncancel = () => { this.eligiendoArchivo = false; };
    this._archivo = fileInput;
    overlay.appendChild(fileInput);

    const uploadBtn = document.createElement("button");
    uploadBtn.innerHTML = "📁"; uploadBtn.title = t.camUpload;
    uploadBtn.style.cssText = "position:absolute; bottom:48px; left:calc(50% + 75px); width:52px; height:52px; border-radius:50%; border:1px solid #00ff78; background:rgba(0,255,120,0.15); color:#00ff78; font-size:22px; z-index:100020; cursor:pointer; pointer-events:auto;";
    uploadBtn.onclick = () => this.eligeArchivo();
    overlay.appendChild(uploadBtn);
    if (this.modoImagen) [this.video, hint, howBtn, shutterBtn, uploadBtn].forEach((el) => { el.style.display = "none"; });

    const closeBtn = document.createElement("button"); closeBtn.innerHTML = "✕"; closeBtn.title = t.camClose; closeBtn.style.cssText = "position:absolute; top:20px; right:20px; background:rgba(0,0,0,0.5); color:#fff; width:40px; height:40px; border-radius:50%; border:1px solid #444; z-index:100030; pointer-events:auto;";
    closeBtn.onclick = () => this.close();
    overlay.appendChild(closeBtn);

    const debugLog = document.createElement("div"); debugLog.id = "scanner-debug-log";
    debugLog.style.cssText = "position:absolute; top:130px; left:10px; right:190px; height:150px; background:rgba(10,12,16,0.9); border:1px solid #00e5ff; z-index:3000010; overflow-y:auto; padding:8px; display:none; color:white; font-family:monospace; font-size:9px; border-radius:8px; word-break:break-all; white-space:pre-wrap; pointer-events:auto;";
    overlay.appendChild(debugLog);

    const labelsLayer = document.createElement("div"); labelsLayer.id = "scanner-labels-layer";
    labelsLayer.style.cssText = "position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index:100005;";
    overlay.appendChild(labelsLayer);

    const sideGallery = document.createElement("div"); sideGallery.id = "scanner-side-gallery";
    sideGallery.style.cssText = `
        position:absolute; top:80px; right:-200px; width:180px; bottom:130px;
        background: rgba(10, 15, 20, 0.95); backdrop-filter: blur(15px); -webkit-backdrop-filter: blur(15px);
        border-left: 1px solid #00e5ff; border-radius: 12px 0 0 12px;
        z-index: 3000010; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 10px;
        transition: right 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        box-shadow: -10px 0 30px rgba(0,0,0,0.5); pointer-events: auto;
    `;
    overlay.appendChild(sideGallery);

    if (!document.getElementById("premium-mobile-badges-style")) {
      const style = document.createElement("style");
      style.id = "premium-mobile-badges-style";
      style.textContent = `
        .premium-mobile-badge {
          position: absolute; background: rgba(10, 15, 20, 0.9); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
          border: 1px solid rgba(0, 229, 255, 0.2); border-left: 4px solid #00e5ff; border-radius: 6px; padding: 4px 10px;
          color: #fff; font-family: system-ui, sans-serif; display: flex; flex-direction: column; gap: 1px;
          transform: translate(-50%, -120%); pointer-events: none; box-shadow: 0 4px 15px rgba(0,0,0,0.6);
          animation: badgePop 0.2s cubic-bezier(0.18, 0.89, 0.32, 1.28); z-index: 10001; white-space: nowrap;
        }
        @keyframes badgePop {
          from { opacity: 0; transform: translate(-50%, -100%) scale(0.8); }
          to { opacity: 1; transform: translate(-50%, -120%) scale(1); }
        }
        .pmb-name { font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #00e5ff; letter-spacing: 0.5px; }
        .pmb-data { display: flex; gap: 8px; align-items: center; }
        .pmb-price { color: #f1c40f; font-weight: 900; font-size: 11px; display: flex; align-items: center; gap: 2px; }
        .pmb-owned { color: #888; font-size: 9px; font-weight: 700; border-left: 1px solid rgba(255,255,255,0.1); padding-left: 8px; }
      `;
      document.head.appendChild(style);
    }

    document.body.appendChild(overlay);
  }

  close() {
    this._cerrado = true;
    if (this.photoUrl) { URL.revokeObjectURL(this.photoUrl); this.photoUrl = null; }
    this.photoEl = null;
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }
    const overlay = document.getElementById("mobile-scan-overlay");
    if (overlay) overlay.remove();
    document.getElementById("scanner-no-results-panel")?.remove();
    this.discoveryActive = false;
    this.releaseWakeLock();
    if (this.discoveryTimer) clearTimeout(this.discoveryTimer);
    OCRRepository.terminateAll();
    PaddleRepository.apaga();
    globalThis.mobileScanner = null;
    globalThis.currentScanner = null;
  }

  async startDiscoveryLoop() {
    if (this.discoveryActive) return;
    this.discoveryActive = true;

    const tick = async () => {
      if (!this.discoveryActive) return;
      let delay = 90;
      try {
        const worker = OCRRepository.workers?.[1] || OCRRepository.workers?.[0] || null;
        const video = this.video;
        if (!worker || this.isProcessing || this.photoEl || !video || video.videoWidth < 50) {
          this.discoveryTimer = setTimeout(tick, 250);
          return;
        }

        const vw = video.videoWidth, vh = video.videoHeight;
        const guide = document.getElementById("scanner-box-guide");
        const vRect = video.getBoundingClientRect();
        const gRect = guide ? guide.getBoundingClientRect() : { top: vRect.top + (vRect.height - 180) / 2, height: 180, left: vRect.left, width: vRect.width };

        const videoAspect = vw / vh, screenAspect = vRect.width / vRect.height;
        let scale, offsetX = 0, offsetY = 0;
        if (videoAspect > screenAspect) { scale = vRect.height / vh; offsetX = (vh * videoAspect * scale - vRect.width) / 2; }
        else { scale = vRect.width / vw; offsetY = (vw / videoAspect * scale - vRect.height) / 2; }

        const cX = Math.max(0, Math.floor(((gRect.left - vRect.left) + offsetX) / scale)), cY = Math.max(0, Math.floor(((gRect.top - vRect.top) + offsetY) / scale));
        const cW = Math.min(vw - cX, Math.floor(gRect.width / scale)), cH = Math.min(vh - cY, Math.floor(gRect.height / scale));

        // scaled to ~1100 px wide so the text is legible for OCR whatever the guide size
        const canvasScale = Math.max(0.3, Math.min(2.2, 1100 / cW));
        const tw = Math.floor(cW * canvasScale), th = Math.floor(cH * canvasScale);
        if (tw <= 0 || th <= 0) { this.discoveryTimer = setTimeout(tick, 250); return; }
        const cvs = this._discoveryCvs ||= document.createElement("canvas");
        if (cvs.width !== tw) cvs.width = tw; if (cvs.height !== th) cvs.height = th;
        cvs.getContext("2d").drawImage(video, cX, cY, cW, cH, 0, 0, tw, th);

        const s = state.visionSettings || {};

        const sharp = OpenCVEngine.isReady ? OpenCVEngine.sharpness(cvs) : 999;
        if (sharp < (s.sharpnessMin ?? 45)) {
          this.setVisionStatus(this.t.camFocusHold, "#f1c40f");
          if (guide) { guide.style.borderColor = "rgba(241,196,15,0.7)"; guide.style.boxShadow = "none"; }
          this.discoveryTimer = setTimeout(tick, 80);
          return;
        }

        const glare = OpenCVEngine.isReady ? OpenCVEngine.glareLevel(cvs) : 0;
        const glareHigh = glare > (s.glareMax ?? 0.12);
        this.setVisionStatus(glareHigh ? this.t.camGlare : (this.t.camSearching || "● ({n})").replace("{n}", String(Math.round(sharp))), glareHigh ? "#e67e22" : "#00e5ff");

        const liveColor = this.visionCalib?.color || OpenCVEngine.detectAccentColor(cvs);
        if (liveColor) {
          OpenCVEngine.binarizeNearColor(cvs, liveColor, this.visionCalib?.tolSq || 2500);
        } else if (OpenCVEngine.isReady) {
          OpenCVEngine.isolateAccentText(cvs, state.visionSettings);
        }

        const { data } = await OCRRepository.recognize(worker, cvs);
        // strict ratio against garbage reads ("xata ris")
        const strong = OCRService.parseRewards(data).filter(r => (r.ratio ?? 1) >= 0.8);
        const confirmed = this._voteRewards(strong);

        if (guide) {
          if (confirmed.length > 0) { guide.style.borderColor = "#00e5ff"; guide.style.boxShadow = "0 0 20px rgba(0,229,255,0.5)"; }
          else if (!glareHigh) { guide.style.borderColor = "rgba(255,255,255,0.4)"; guide.style.boxShadow = "none"; }
        }
        this.updateDiscoveryLabels(confirmed, cW, cH, 0, canvasScale);
        if (typeof this.onDiscoveryFrame === "function") this.onDiscoveryFrame(confirmed, cW, cH, 0, cvs);

        delay = confirmed.length > 0 ? 160 : 50;
      } catch (e) { console.warn("Discovery err", e); }
      this.discoveryTimer = setTimeout(tick, delay);
    };

    tick();
  }

  _voteRewards(items) {
    this._liveVotes ||= new Map();
    const now = Date.now();
    const NEED = 3, MAXV = 6, WINDOW = 3000;
    const seen = new Set();
    for (const it of items) {
      const n = it.name.toUpperCase();
      seen.add(n);
      const v = this._liveVotes.get(n) || { hits: 0, shown: false };
      v.hits = Math.min(MAXV, v.hits + 2);
      v.lastSeen = now; v.item = it;
      if (v.hits >= NEED) v.shown = true;
      this._liveVotes.set(n, v);
    }
    const out = [];
    for (const [n, v] of this._liveVotes) {
      if (!seen.has(n)) v.hits -= 1;
      if (v.hits <= 0 || now - v.lastSeen > WINDOW) { this._liveVotes.delete(n); continue; }
      if (v.shown) out.push(v.item);
    }
    return out;
  }

  updateDiscoveryLabels(items, vidW, vidH, cropY, scale) {
    const layer = document.getElementById("scanner-labels-layer"); if (!layer) return;
    const now = Date.now();
    const TTL = 1600;
    this._liveLabels ||= new Map();

    items.forEach(it => {
      const nameU = it.name.toUpperCase();
      const targetX = Math.max(0.06, Math.min(0.94, (it.xPos || (vidW * scale) / 2) / (vidW * scale)));

      let e = this._liveLabels.get(nameU);
      if (!e) {
        const label = document.createElement("div");
        label.className = "premium-mobile-badge";
        const owned = (state.primeInventory && state.primeInventory[it.name]) || 0;
        label.innerHTML = `
          <div class="pmb-name">${escapeHTML(nameU)}</div>
          <div class="pmb-data">
            <div class="pmb-price"><span style="width:8px;height:8px;background:#f1c40f;border-radius:50%;display:inline-block;"></span> <span class="pmb-price-val">-</span></div>
            <div class="pmb-owned">INV: ${owned}</div>
          </div>`;
        getPriceValue(it.name, getSlug(it.name)).then((p) => {
          const valEl = label.querySelector(".pmb-price-val");
          if (valEl && typeof p === "number") valEl.textContent = String(p);
        }).catch(() => {});
        label.style.top = "50%";
        layer.appendChild(label);
        e = { el: label, x: targetX };
        this._liveLabels.set(nameU, e);
      }
      e.lastSeen = now;
      e.x = e.x * 0.6 + targetX * 0.4;
      e.el.style.left = `${e.x * 100}%`;
      e.el.style.opacity = "1";
    });

    for (const [name, e] of this._liveLabels) {
      if (now - e.lastSeen > TTL) {
        e.el.style.opacity = "0";
        setTimeout(() => { if (e.el && e.el.parentNode) e.el.remove(); }, 350);
        this._liveLabels.delete(name);
      }
    }
  }

  async captureAndProcess() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    this.flashCapture();
    this.setVisionStatus(this.t.camReading, "#00e5ff");
    this.showScanProgress(this.t.camReading, 15);
    this.showHint(false);

    const workers = OCRRepository.workers;
    if (!workers || workers.length === 0) {
      this.avisaSinLector();
      this.isProcessing = false;
      this.muestraLector();
      this.showHint(true);
      this.showScanProgress(null, null);
      return;
    }

    try {
      const srcEl = this.photoEl || this.video;
      const vw = srcEl.naturalWidth || srcEl.videoWidth || 0;
      const vh = srcEl.naturalHeight || srcEl.videoHeight || 0;
      if (vw < 50 || vh < 50) {
        showToast(this.t.toastSourceNotReady, { type: "warning" });
        this.isProcessing = false;
        this.muestraLector();
        this.showHint(true);
        this.showScanProgress(null, null);
        return;
      }
      const grab = () => {
        const cvs = document.createElement("canvas");
        cvs.width = vw; cvs.height = vh;
        cvs.getContext("2d").drawImage(srcEl, 0, 0, vw, vh);
        this._lastCaptureCvs = cvs; 
        return cvs;
      };

      await this.processStrips(grab, { burst: !this.photoEl });
    } catch (err) {
      console.error(err);
      if (!this._cerrado) showToast(this.t.toastCaptureError);
      this.showScanProgress(null, null);
    } finally {
      this.isProcessing = false;
      this.muestraLector();
      this.showHint(true);
    }
  }

  async autoCalibrateVision(mainCvs) {
    const workers = OCRRepository.workers;
    if (!workers || !workers.length) return null;

    const calScale = Math.min(1, 900 / Math.max(1, mainCvs.width));
    const calW = Math.max(10, Math.floor(mainCvs.width * calScale));
    const calH = Math.max(10, Math.floor(mainCvs.height * calScale));

    const base = document.createElement("canvas");
    base.width = calW; base.height = calH;
    base.getContext("2d").drawImage(mainCvs, 0, 0, calW, calH);
    const color = OpenCVEngine.detectAccentColor(base);

    const sideGallery = document.getElementById("scanner-side-gallery");
    if (sideGallery && this.debugMode) {
      sideGallery.innerHTML = `<div style='color:#f1c40f; font-size:10px; font-weight:900;'>CALIB · color ${color ? `rgb(${color.join(",")})` : "?"}</div>`;
    }
    if (!color) { this.visionCalib = null; return null; }

    const tolCandidates = [1600, 3600, 7000];
    let best = { score: -1, params: null, matches: 0 };
    for (const tolSq of tolCandidates) {
      const c = document.createElement("canvas");
      c.width = calW; c.height = calH;
      c.getContext("2d").drawImage(mainCvs, 0, 0, calW, calH);
      OpenCVEngine.binarizeNearColor(c, color, tolSq);

      const timeout = new Promise(r => setTimeout(() => r({ data: { text: "", confidence: 0 } }), 8000));
      const { data } = await Promise.race([OCRRepository.recognize(workers[0], c), timeout]);
      data.imageW = 1000;
      const items = OCRService.parseRewards(data);
      const score = items.length * 1000 + (data.confidence || 0);

      if (sideGallery && this.debugMode) {
        const div = document.createElement("div");
        div.style.cssText = "background:rgba(255,255,255,0.05); border-radius:6px; padding:6px; font-size:8px; margin-bottom:6px;";
        div.innerHTML = `<div style="color:#f1c40f; font-weight:900;">tol ${tolSq} · match:${items.length} conf:${Math.round(data.confidence || 0)}</div>
          <img src="${c.toDataURL("image/webp", 0.5)}" style="width:100%; border:1px solid #444; margin-top:3px;" />`;
        sideGallery.appendChild(div);
      }

      if (score > best.score) best = { score, params: { color, tolSq }, matches: items.length };
    }

    this.visionCalib = best.params;
    if (best.params) console.log(`[CALIB] color rgb(${color.join(",")}) tol ${best.params.tolSq} matches ${best.matches}`);
    return best;
  }

  async processStrips(input, opts = {}) {
    // pool starts with 1 worker; photo mode runs parallel preprocessors so the 2nd worker is needed here
    await OCRRepository.ensureSecondWorker().catch(() => {});
    if (this._cerrado) return;
    if (!OCRRepository.workers || OCRRepository.workers.length === 0) {
      this.avisaSinLector();
      this.showScanProgress(null, null);
      return;
    }
    const grabFrame = typeof input === "function" ? input : () => input;

    const debugLog = document.getElementById("scanner-debug-log");
    const sideGallery = document.getElementById("scanner-side-gallery");
    if (debugLog && this.debugMode) debugLog.innerHTML = "<b>DEBUGLOG</b><br>";
    if (sideGallery && this.debugMode) sideGallery.innerHTML = "<div style='color:#00e5ff; font-size:10px; font-weight:900; border-bottom:1px solid #333;'> FEED</div>";

    const deps = { ocrRepository: OCRRepository, ocrService: OCRService, opencvEngine: OpenCVEngine, paddleRepository: PaddleRepository };
    const onProgress = (label, pct) => {
      const shown = label || this.t.camReading;
      this.setVisionStatus(shown, "#00e5ff");
      this.showScanProgress(shown, pct);
    };

    const { items, roi, ms, trace, skew } = opts.burst
      ? await scanRewardBurst(grabFrame, deps, { onProgress })
      : await scanRewardPhoto(grabFrame(), deps, onProgress);
    if (this._cerrado) return;

    console.log(`[SCAN] ${ms}ms · ${trace.join(" · ")}`);
    if (debugLog && this.debugMode) {
      for (const line of trace) {
        const div = document.createElement("div");
        div.innerText = line;
        debugLog.appendChild(div);
      }
      const res = document.createElement("div");
      res.style.cssText = "color:#00e5ff; font-weight:900; margin-top:6px;";
      res.innerText = `${items.length} recompensas · ${ms}ms`;
      debugLog.appendChild(res);
    }

    this.muestraLector();
    this.showHint(true);
    this.showScanProgress(null, null);

    this.buzz(items.length > 0);
    if (items.length > 0) this.showResults(items);
    else this.showNoResultsPanel(this._lastCaptureCvs || grabFrame(), roi, trace, skew);
  }

//TODO Inner html and css in here not a fan
  showNoResultsPanel(mainCvs, roi, trace, skew, fallo = null) {
    const old = document.getElementById("scanner-no-results-panel");
    if (old) old.remove();

    const t = this.t;
    const consejo = (typeof skew === "number" && Math.abs(skew) >= 4)
      ? t.camTipTilted
      : (roi?.auto ? t.camTipQuality : t.camTipFraming);
    const reason = fallo ? fallo.detalle : consejo;
    const pideOtra = this.modoImagen && !fallo?.reintenta;

    const panel = document.createElement("div");
    panel.id = "scanner-no-results-panel";
    panel.style.cssText = "position:fixed; bottom:0; left:0; right:0; background:linear-gradient(180deg, rgba(8,12,18,0.98) 0%, rgba(10,16,26,1) 100%); backdrop-filter:blur(30px); border-top:2px solid rgba(255,140,0,0.4); padding:18px 15px 25px; z-index:3000000; border-radius:24px 24px 0 0; box-shadow:0 -15px 45px rgba(0,0,0,0.9); font-family:'Outfit', sans-serif; max-height:70vh; overflow-y:auto;";
    panel.innerHTML = `
      <div style="width:40px; height:4px; background:rgba(255,255,255,0.2); border-radius:2px; margin:0 auto 15px;"></div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <div style="color:#ff8c00; font-weight:900; font-size:12px; letter-spacing:2px;">⚠ ${escapeHTML(fallo?.titulo || t.camNoResults)}</div>
        <button type="button" data-cierra aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" style="background:none; border:none; color:#fff; font-size:20px; cursor:pointer;">✕</button>
      </div>
      <div style="color:#ccc; font-size:12px; margin-bottom:12px; line-height:1.4;">${escapeHTML(reason)}</div>
      ${mainCvs ? `<img src="${mainCvs.toDataURL("image/jpeg", 0.7)}" alt="" style="width:100%; border-radius:10px; border:1px solid #333; margin-bottom:12px;" />` : ""}
      ${this.debugMode ? `<div style="color:#666; font-size:10px; font-family:monospace; background:rgba(255,255,255,0.05); border-radius:8px; padding:8px; white-space:pre-wrap; word-break:break-word;">${escapeHTML((trace || []).join("\n"))}</div>` : ""}
      <button type="button" data-reintenta style="width:100%; min-height:48px; margin-top:14px; background:rgba(0,229,255,0.12); border:1px solid rgba(0,229,255,0.25); color:#00e5ff; font-size:12px; padding:10px; border-radius:10px; font-weight:900; cursor:pointer;">${escapeHTML(pideOtra ? t.camUploadOther : t.camRetry)}</button>
    `;
    panel.querySelector("[data-cierra]").onclick = () => { panel.remove(); if (this.modoImagen) this.close(); };
    panel.querySelector("[data-reintenta]").onclick = () => {
      if (pideOtra) { this.eligeArchivo(); return; }
      panel.remove();
      fallo?.reintenta?.();
    };
    document.body.appendChild(panel);
  }

  avisaFalloFoto(titulo, detalle, reintenta) {
    if (this._cerrado) return;
    this.showNoResultsPanel(null, null, null, null, { titulo, detalle, reintenta });
  }

  async processUploadedPhoto(file) {
    if (!file) return;
    if (this.isProcessing) { showToast(this.t.toastProcessing); return; }
    this.isProcessing = true;
    this.showHint(false);
    try {
      if (!await this.esperaLector()) {
        this.avisaFalloFoto(this.t.camReaderError, this.t.sheetReaderHelp, () => {
          OCRRepository.terminateAll();
          this.processUploadedPhoto(file);
        });
        return;
      }
      this.setVisionStatus(this.t.camReading, "#f1c40f");
      this.showScanProgress(this.t.camReading, 15);
      const mainCvs = await cargaImagen(file);
      if (this._cerrado) return;
      this._lastCaptureCvs = mainCvs;
      await this.processStrips(mainCvs, { burst: false });
    } catch (e) {
      console.error("[Scanner] processUploadedPhoto:", e);
      this.avisaFalloFoto(e.message === "pequena" ? this.t.toastInvalidImage : this.t.toastPhotoError, this.t.sheetPhotoHelp);
    } finally {
      this.isProcessing = false;
      if (!this._cerrado) {
        this.showScanProgress(null, null);
        this.muestraLector();
        this.showHint(true);
      }
    }
  }

  removePhoto() {
    if (this.photoEl) { this.photoEl.remove(); this.photoEl = null; }
    if (this.photoUrl) { URL.revokeObjectURL(this.photoUrl); this.photoUrl = null; }
    const cb = document.getElementById("scanner-clear-photo");
    if (cb) cb.style.display = "none";
    this.muestraLector();
    this.showHint(true);
  }

  showResults(items) {
    let rc = document.getElementById("scan-results-sheet"); if (rc) rc.remove();
    rc = document.createElement("div"); rc.id = "scan-results-sheet"; document.body.appendChild(rc);

    const t = TEXTS[state.currentLang].rewardScanner;
//TODO y this css in here
    rc.style.cssText = `
        position:fixed; bottom:0; left:0; right:0; 
        background: linear-gradient(180deg, rgba(8, 12, 18, 0.98) 0%, rgba(10, 16, 26, 1) 100%);
        backdrop-filter: blur(30px); -webkit-backdrop-filter: blur(30px);
        border-top: 2px solid rgba(0, 229, 255, 0.35); padding: 18px 15px 25px; 
        z-index: 3000000; border-radius: 24px 24px 0 0; 
        box-shadow: 0 -15px 45px rgba(0,0,0,0.9);
        animation: slideUpMobile 0.45s cubic-bezier(0.16, 1, 0.3, 1);
        font-family: "Outfit", sans-serif;
        max-height: 85vh; overflow-y: auto;
    `;
//TODO y this css in here

    if (!document.getElementById("mobile-results-anim")) {
      const style = document.createElement("style");
      style.id = "mobile-results-anim";
      style.textContent = `
        @keyframes slideUpMobile { from { transform: translateY(100%); } to { transform: translateY(0); } }
        /* Rejilla que reparte el ancho disponible en vez de una fila con scroll lateral:
           en vertical entraban 2 tarjetas y las demás quedaban escondidas tras un scroll
           horizontal que no se veía. Con auto-fit todas caben — 2 columnas en vertical,
           3-4 en horizontal — sin que el usuario tenga que descubrir que hay más. */
        .mobile-card-grid {
           display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
           gap:12px; padding:15px 5px; align-items:stretch;
        }
        .premium-mobile-card {
           background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.1);
           border-radius: 18px; padding: 14px; min-width: 0;
           display: flex; flex-direction: column; gap: 8px; position: relative;
        }
        .mobile-card-header { overflow-wrap:anywhere; }
        .mobile-card-top { display:flex; align-items:center; gap:8px; }
        .mobile-card-icon { width:34px; height:34px; object-fit:contain; flex:0 0 34px; filter:drop-shadow(0 2px 4px rgba(0,0,0,0.6)); }
        /* En apaisado la hoja es muy baja: se le deja más alto útil y scroll propio. */
        @media (orientation: landscape) {
           #scan-results-sheet { max-height: 92vh; overflow-y: auto; }
           .mobile-card-grid { grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap:10px; }
           .premium-mobile-card { padding: 10px; border-radius: 14px; }
        }
        .premium-mobile-card.best { border: 1.5px solid #d4af37; background: rgba(212, 175, 55, 0.05); }
        .mobile-card-header { font-size: 10px; font-weight: 800; color: #fff; text-transform: uppercase; }
        .mobile-currency-row { display: flex; align-items: center; justify-content: space-between; }
        .mobile-price { color: #f1c40f; font-weight: 900; font-size: 19px; display: flex; align-items: center; gap: 5px; }
        .mobile-ducats { color: #00e5ff; font-size: 11px; font-weight: 800; }
        .mobile-inv-badge { background: rgba(0, 255, 120, 0.12); border: 1px solid rgba(0, 255, 120, 0.25); border-radius: 6px; padding: 4px 10px; color: #00ff78; }
        .mobile-action-btn { flex: 1; background: rgba(0,229,255,0.12); border: 1px solid rgba(0,229,255,0.25); color: #00e5ff; font-size: 9px; padding: 7px; border-radius: 8px; font-weight: 900; cursor: pointer; }
      `;
      document.head.appendChild(style);
    }

    rc.innerHTML = `
      <div style="width: 40px; height: 4px; background: rgba(255,255,255,0.2); border-radius: 2px; margin: 0 auto 15px;"></div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div style="color:#00e5ff; font-weight:900; font-size:12px; letter-spacing:2px;">${t.title || "RECOMPENSAS"}</div>
        <button type="button" data-cierra aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" style="background:none; border:none; color:#fff; font-size:20px;">✕</button>
      </div>
    `;
    rc.querySelector("[data-cierra]").onclick = () => { rc.remove(); if (this.modoImagen) this.close(); };

    const hechas = new Set();
    let mejorPrecio = 0;
    const syncable = items.filter((it) => (it.owned || 0) > 0);
    if (syncable.length) {
      const syncAll = document.createElement("button");
      syncAll.innerText = `⟳ ${t.syncAllBtn}`;
      syncAll.style.cssText = "width:100%; margin-bottom:10px; background:rgba(0,255,120,0.12); border:1px solid rgba(0,255,120,0.3); color:#00ff78; font-size:11px; font-weight:900; padding:10px; border-radius:10px; cursor:pointer;";
      syncAll.onclick = () => {
        const n = syncable.filter((it) => syncRewardFromGame(it.name, it.owned) && hechas.add(items.indexOf(it))).length;
        renderCards(mejorPrecio);
        showToast(n
          ? (t.syncAllDone || "{n}").replace("{n}", n)
          : (t.syncAllNone || ""));
        syncAll.disabled = true;
        syncAll.style.opacity = "0.5";
        try { navigator.vibrate?.(30); } catch {}
      };
      rc.appendChild(syncAll);
    }

    const grid = document.createElement("div");
    grid.className = "mobile-card-grid";

    const prices = new Array(items.length).fill(null);
    const renderCards = (maxPl) => {
      mejorPrecio = maxPl;
      grid.innerHTML = "";
      items.forEach((it, idx) => {
        const price = prices[idx];
        const owned = (state.primeInventory && state.primeInventory[it.name]) || 0;
        const isBest = (price === maxPl && price > 0);

        const gameLabel = it.crafted
          ? `<span style="color:#f1c40f;">${escapeHTML(t.lblCrafted)}</span>`
          : (it.owned ? `<span style="color:#00ff78;">${it.owned}</span>`
                      : `<span style="color:#555;">${escapeHTML(t.lblNoBadge)}</span>`);

        const icon = getItemIcon(it.name);
        const hecha = hechas.has(idx);
        const etiqueta = (it.owned > 0
          ? (hecha ? t.cardSetDone : t.cardSet)
          : (hecha ? t.cardAdded : t.cardAdd)).replace("{n}", it.owned);
        const estiloHecha = hecha
          ? ' disabled style="background:rgba(0,255,120,0.15); border-color:rgba(0,255,120,0.4); color:#00ff78;"'
          : "";

        const card = document.createElement("div");
        card.className = `premium-mobile-card ${isBest ? "best" : ""}`;
        if (hecha) card.style.opacity = "0.65";
        card.innerHTML = `
          <div class="mobile-card-top">
            ${icon ? `<img class="mobile-card-icon" src="${icon}" alt="" loading="lazy" onerror="this.style.display='none'">` : ""}
            <div class="mobile-card-header">${escapeHTML(it.name)}</div>
          </div>
          <div class="mobile-currency-row">
            <div class="mobile-price">${typeof price === 'number' ? price : "-"}<img src="assets/relic_contents/platinum.webp" alt="PL" title="Platinum" style="width:16px; height:16px; vertical-align:-2px; margin-left:3px;"></div>
            ${it.ducats ? `<div class="mobile-ducats">${it.ducats} D</div>` : ""}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div style="font-size:8px; color:#888;">${escapeHTML(t.lblGameOwned)}</div>
            <div style="font-size:12px; font-weight:900;">${gameLabel}</div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div style="font-size:8px; color:#888;">INV</div>
            <div class="mobile-inv-badge">${owned}</div>
          </div>
          <div class="mobile-card-actions">
            <button class="mobile-action-btn" data-add="${escapeHTML(it.name)}" data-owned="${it.owned || 0}" data-idx="${idx}"${estiloHecha}>${hecha ? "✓ " : ""}${escapeHTML(etiqueta)}</button>
            <button type="button" class="mobile-action-btn" style="flex:0 0 35px;" data-pick="${idx}" aria-label="${escapeHTML(t.pickerTitle)}">✎</button>
          </div>
        `;
        grid.appendChild(card);
      });
    };

    grid.addEventListener("click", (ev) => {
      const lapiz = ev.target.closest("button[data-pick]");
      if (lapiz) {
        const idx = Number(lapiz.dataset.pick);
        this.showPartPicker(items[idx].name, idx);
        return;
      }
      const btn = ev.target.closest("button[data-add]");
      if (!btn || btn.disabled) return;
      const name = btn.getAttribute("data-add");
      const gameOwned = parseInt(btn.getAttribute("data-owned"), 10) || 0;

      const synced = gameOwned > 0 && syncRewardFromGame(name, gameOwned);
      if (synced) {
        showToast((t.syncedFromGame || "{item}: {n}").replace("{item}", name).replace("{n}", gameOwned));
      } else {
        selectRewardToInventory(name);
      }
      hechas.add(Number(btn.dataset.idx));
      renderCards(mejorPrecio);
      try { navigator.vibrate?.(25); } catch {}
    });

    renderCards(0);
    Promise.all(items.map(it => getPriceValue(it.name, getSlug(it.name))))
      .then(resolved => {
        resolved.forEach((p, i) => { prices[i] = p; });
        renderCards(Math.max(...resolved.filter(p => typeof p === "number"), 0));
      })
      //TODO emopty catch if im not handling it why im catching it maybe put a log here or something
      .catch(() => {});

    rc.appendChild(grid);
    if (this.modoImagen) {
      const otra = document.createElement("button");
      otra.type = "button";
      otra.className = "scan-sheet-option scan-sheet-other";
      otra.innerText = t.camUploadOther;
      otra.onclick = () => this.eligeArchivo();
      rc.appendChild(otra);
    }
    document.body.appendChild(rc);
  }

  showPartPicker(itemName, resultIdx) {
    let picker = document.getElementById("mobile-part-picker");
    if (picker) picker.remove();

    picker = document.createElement("div");
    picker.id = "mobile-part-picker";
    picker.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.9); backdrop-filter:blur(10px); z-index:3000015; display:flex; flex-direction:column; padding:20px;";
    picker.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px;">
           <span style="color:#00e5ff; font-weight:900;">${escapeHTML(this.t.pickerTitle)}</span>
           <button type="button" aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" onclick="this.closest('#mobile-part-picker').remove()" style="background:none; border:none; color:#fff; font-size:24px;">✕</button>
        </div>
        <input type="text" id="picker-search" placeholder="${escapeHTML(this.t.pickerSearch)}" style="width:100%; background:rgba(255,255,255,0.1); border:1px solid #333; border-radius:10px; padding:12px; color:#fff; font-size:16px;">
        <div id="picker-results" style="flex:1; overflow-y:auto; margin-top:15px; display:flex; flex-direction:column; gap:10px;"></div>
    `;
    document.body.appendChild(picker);

    const input = document.getElementById("picker-search");
    const resultsDiv = document.getElementById("picker-results");
    const dbItems = Object.keys(state.itemsDatabase || {});

    const updateResults = (q) => {
      resultsDiv.innerHTML = "";
      if (!q || q.length < 2) return;
      const query = q.toUpperCase();
      dbItems.filter(n => n.toUpperCase().includes(query)).slice(0, 20).forEach(name => {
        const btn = document.createElement("div");
        btn.style.cssText = "background:rgba(255,255,255,0.05); padding:12px; border-radius:8px; color:#ccc;";
        btn.innerText = name;
        btn.onclick = () => {
          selectRewardToInventory(name);
          picker.remove();
          const sheet = document.getElementById("scan-results-sheet");
          if (sheet) sheet.remove();
          if (this.modoImagen) this.close();
        };
        resultsDiv.appendChild(btn);
      });
    };
    input.oninput = (e) => updateResults(e.target.value);
    input.focus();
    updateResults(itemName.split(" ")[0]);
  }
}
