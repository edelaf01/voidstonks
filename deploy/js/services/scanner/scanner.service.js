import { VisionService } from "./vision.service.js";
import { freezeFrame, releaseFrame, shareFrame, stopSharingFrame, sharedFrame } from "../../utils/vision/frame_freeze.js";
import { nextLatchedContext, INITIAL_LATCH, enrutaGraciaRiven, CONTEXTOS_RIVEN, tipoRiven, intervaloCabecera, INTERVALO_FIN_MISION_MS, CADUCIDAD_CABECERA_MS, FRANJA_TITULO_VIDEO, tituloHaCambiado } from "../../utils/vision/context_latch.js";
import { sensorDelEscaner, CADA_MS } from "../../utils/vision/wake_sensor.js";
import { recorteSplice, zonasDeFirma } from "../../utils/vision/riven_splice.js";
import { wordsToCards } from "../../utils/vision/riven_card_words.js";
import { isImplausibleFallbackGrid } from "../../utils/vision/plausibility.js";
import { corrige56 } from "../../utils/vision/relic_digit_56.js";
import { filasEnFase, filasPorArriba } from "../../utils/vision/grid_alignment.js";
import { localizaBandaRecompensas, candidatosDeRecorte, recorteDelRotulo } from "../../utils/vision/reward_band.js";
import { leeRecompensas, leeRotulosMissionComplete, leeCasillaMissionComplete } from "./reward_read.service.js";
import { leeCantidadBadge, relojBadges } from "./badge_read.service.js";
import { motorActivo, MOTOR_PRECISO, rejillaConClasico } from "./ocr_engine.service.js";
import { OCRService } from "./ocr.service.js";
import { SquadService } from "./squad.service.js";
import { RelicScreenService } from "./relic_screen.service.js";
import { OCRRepository } from "../../repositories/ocr.repository.js";
import { PaddleRepository } from "../../repositories/paddle.repository.js";
import { ScannerHUD } from "../../ui.components/ui_scanner_hud.js";
import { ScannerModal } from "../../ui.components/ui_scanner_modal.js";
import { initializeOCRDatabase } from "../../repositories/api.repository.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { fmtFecha } from "../../utils/formato.js";
import { electPageNameColor, cellNameMask, hasInk, readCellWithOwnColor, readCellCuttingArt } from "./name_color.service.js";
import { createCellOverlay, pintaRejilla } from "../../utils/vision/scan_overlay.js";
import { revisaRejillaCacheada } from "../../utils/vision/grid_cache.js";
import { detectRewardCells, esRecursoPorBadge } from "../../utils/vision/mission_complete_grid.js";
import { INITIAL_LEDGER, nextLedger, esPantallaRecordada, recuerdaPantalla, memoriaPantalla, sigueALaVista } from "../../utils/inventory/reward_ledger.js";
const memoriaMC = memoriaPantalla(() => localStorage, "vs_mc_ultima_pantalla");
const DESPIERTA_MC = 24;
const ESPERA_TARJETAS_MS = 1500;
const CENTRO_DIALOGO_ARCANOS = Object.freeze({ x: 0.30, y: 0.28, w: 0.40, h: 0.44 });
const ESPERA_DIALOGO_ARCANOS_MS = 120_000;
import { createFrameQueue } from "../../utils/vision/frame_queue.js";
import { videoRegionHash, canvasRegionHash, compareHashes, regionLumaRapida, firmaTexto, mismoTexto, muestraMaxCanal } from "../../utils/vision/frame_hash.js";
import { createReadCache } from "../../utils/vision/read_cache.js";
import { DebugRecorder } from "./debug_recorder.service.js";
import { FirmasTitulo } from "./title_signatures.service.js";
import { leeCabeceraOCR, RESCATE_CABECERA_MS, leeCategoriaInventario } from "./header_read.service.js";
import { esContextoArcanos, isRankedArcanesContext, CONSOLE_ARCANES_GRID_WIDTH, BANDA_NOMBRE_ARCANO, emparejaArcano, paginaArcanosBasura } from "../../utils/inventory/arcanos_disolucion.js";
import { readArcaneRank } from "../../utils/vision/arcane_rank.js";
import { firmaDePagina, mismaPagina } from "../../utils/vision/firma_pagina.js";
import { TradeService } from "./trade.service.js";
import { ANCHO_REJILLA_TRADEO, BRILLO_CON_DIALOGO } from "../../utils/vision/trade_post.js";
import { DucatKioskService } from "./ducat_kiosk.service.js";
import { BusquedaInventarioService } from "./busqueda_inventario.service.js";
import { ESTADO_INICIAL as ESTADO_SIN_RESULTADO, saltaPorSinResultado, siguienteEstadoSinResultado } from "../../utils/vision/no_result_skip.js";
import { cronometro } from "../../utils/perf.js";

import { rivenFingerprint } from "../../utils/rivens/riven_naming.js";
import { creaVotoRolls } from "../../utils/rivens/riven_rolls_voto.js";
import { hudBottom } from "../../utils/vision/hud_cover.js";
import { badgePlausible } from "../../utils/vision/badge_digit_ocr.js";
import { isGarbledCellText } from "../../utils/vision/cell_text_guard.js";
import { celdaVaciaPorBorde, creaCacheCeldas, huellaBandaNombre, paddleConfiable } from "../../utils/vision/celda_rapida.js";
import { olvidaColorTexto } from "../../utils/vision/reward_preprocess.js";
import { cedeHilo } from "../../utils/yield.js";
import { avisa, pistasDelLog } from "../../utils/ganchos.js";

export const ScannerService = {
    ESPERA_FOTO_MS: 350,
    isScanning: false,
    scanInterval: null,
    _gen: 0,
    _sesion: 0,
    _aperturaInv: 0,
    _arcanoT: 0,
    currentRate: 1200,
    RIVEN_RATE_ACTIVE: 400,
    RIVEN_RATE_IDLE: 1000,
    RIVEN_RATE_CONFIRM: 150,
    RIVEN_SIN_CARTA_MS: 2000,
    sessionInventory: new Map(),
    sessionRelics: new Map(),
    _autoCalibCache: null,
    _temaCache: null,
    _nameColorCache: null,
    _frameZoneCache: null,
    _celdaCache: creaCacheCeldas(),
    _invQueue: null,
    _sampleRect: null,
    onPaginaKiosco: null,
    detectionLocked: false,
    pausado: false,
    _recompensaLeida: false,
    _recompensasEnMision: false,
    scanCounter: 0,
    inventoryHasScanned: false,
    qtyVotes: new Map(),
    relicQtyVotes: new Map(),
    lastStableHash: null,
    virtualCanvas: null,
    lastHashL: null,
    lastNoResult: ESTADO_SIN_RESULTADO,
    lastRewardNoResult: ESTADO_SIN_RESULTADO,
    lastHeaderHash: null,
    lastHeaderText: null,
    lastHeaderOcrTime: 0,
    lastRivenContextType: null,
    lastTwoCardHash: null,
    oneCardStreak: 0,
    weaponSwitchCandidate: null,
    weaponSwitchStreak: 0,
    rivenConsensusBuffer: [],
    _votoRolls: creaVotoRolls(),

    async start() {
        if (this.isScanning) return true;
        this.isScanning = true;
        const sesion = ++this._sesion;
        this.latchedContext = "UNKNOWN";
        this.ctxLatch = INITIAL_LATCH;
        this._cabeceraConContexto = null;
        this.detectionLocked = false;
        this._recompensaLeida = false;
        this._recompensasEnMision = false;
        this.mcLedger = INITIAL_LEDGER;
        this._mcCache.clear();
        this._celdaCache.limpia();
        this._arcanoT = 0;
        this._firmaTope = null;
        this._pendienteTope = null;
        this._celdasSinLeer = null;
        this._pendienteFaltan = null;
        this._mcDormido = null;
        this.lastHashL = null;
        this._zonasCartas = null;
        this.lastNoResult = ESTADO_SIN_RESULTADO;
        this.lastRewardNoResult = ESTADO_SIN_RESULTADO;
        this.lastHeaderHash = null;
        this.lastHeaderText = null;
        this.lastHeaderOcrTime = 0;
        this.lastRivenContextType = null;
        this._cancelarGraciaStreak = 0;
        this.lastTwoCardHash = null;
        this.oneCardStreak = 0;
        this.weaponSwitchCandidate = null;
        this.weaponSwitchStreak = 0;
        this.rivenConsensusBuffer = [];
        this._votoRolls = creaVotoRolls();
        this.qtyVotes = new Map();
        this.sessionInventory = new Map();
        this.inventoryHasScanned = false;
        this.sessionRelics = new Map();
        this.relicQtyVotes = new Map();
        globalThis.ScannerService = this;
        if (!this.virtualCanvas) {
            this.virtualCanvas = document.createElement("canvas");
            this.virtualCanvas.id = "scanner-virtual-canvas";
        }
        initializeOCRDatabase().catch(err => console.warn("Error fetching OCR reference database from backend:", err));
        import("../rivens/rivens.service.js").then(m => m.fetchRivenWeapons()).catch(err => console.warn("Error fetching Riven weapons:", err));

        const listo = await OCRRepository.warmUp();
        if (sesion !== this._sesion) return false;
        if (!listo) {
            this.stop();
            return false;
        }
        OCRService.initMatcherData();
        this.loop();
        return true;
    },

    stop() {
        this.isScanning = false;
        this._gen++;
        this._sesion++;
        if (this.autoScrollStableTimer) clearTimeout(this.autoScrollStableTimer);
        this.autoScrollStableTimer = null;
        if (this.scanInterval) clearTimeout(this.scanInterval);
        this.scanInterval = null;
        this._sensor?.para();
        this._arcanoT = 0;
        OCRRepository.terminateAll();
        PaddleRepository.apaga();
        this._invQueue?.clear();
        this.releaseFrames();
        stopSharingFrame({ release: true });
    },

    releaseFrames() {
        if (this.autoScrollStableTimer) clearTimeout(this.autoScrollStableTimer);
        this.autoScrollStableTimer = null;
        this._invQueue?.release();
        this._invSnapshot = releaseFrame(this._invSnapshot);
        this._mcFrameCvs = releaseFrame(this._mcFrameCvs);
        this._mcCellCvs = releaseFrame(this._mcCellCvs);
        this._mcGrid = null;
        this._recompensaParcial = null;
        this._arcanoT = 0;
        this._firmaTope = null;
        this._pendienteTope = null;
        this._celdasSinLeer = null;
        this._pendienteFaltan = null;
        this._frameZoneCache = this._zonaDeLista = this._autoCalibCache = this._categoriaHash = this._categoriaTexto = null;
        TradeService.reset();
        DucatKioskService.reset();
        BusquedaInventarioService.reset();
        SquadService.reset();
    },

    async loop() {
        const gen = ++this._gen;
        clearTimeout(this.scanInterval);
        this._sensor?.para();
        this._cartaVigilada = null;
        if (!this.isScanning) return;
        const espera = pistasDelLog.duerme(this); if (espera) return ScannerHUD.updateContext(espera);
        const video = document.getElementById("live-video");
        if (!video || video.paused || video.ended || !video.videoWidth || !video.videoHeight) { this.scanInterval = setTimeout(() => this.loop(), 1000); return; }
        try {
            shareFrame(video);
            await this.processFrame(video, this.virtualCanvas);
        } catch (e) {
            console.warn("Scanner loop error:", e);
        } finally {
            stopSharingFrame();
            if (this.isScanning && gen === this._gen) {
                this.scanInterval = setTimeout(() => this.loop(), this.currentRate);
                if (this.currentRate > 2 * CADA_MS) (this._sensor ||= sensorDelEscaner(this, video, { acepta: () => this.latchedContext !== "UNKNOWN" || !!FirmasTitulo.reconoce(video) })).arma();
            }
        }
    },

    latchedContext: "UNKNOWN",
    ctxLatch: INITIAL_LATCH,
    lastRivenContextTime: 0,
    _cartaRivenVista: 0,
    _cancelarGraciaStreak: 0,

    async processFrame(video, virtualCanvas) {
        if (this.pausado) return;
        if (this.detectionLocked && !this._recompensaLeida && !this._invQueue?.isBusy) return;
        if (!this.isScanning) return;
        this.scanCounter++;
        const reloj = cronometro("frame", 120);

        const dims = { width: video.videoWidth, height: video.videoHeight, scale: 1080 / video.videoHeight };
        const worker1 = OCRRepository.workers[0];
        if (!worker1) return;

        const headerHash = await regionLumaRapida(video, FRANJA_TITULO_VIDEO);
        const caducidad = this.latchedContext === "UNKNOWN" ? RESCATE_CABECERA_MS : CADUCIDAD_CABECERA_MS;
        const headerCacheFresh = this.lastHeaderOcrTime && (Date.now() - this.lastHeaderOcrTime < caducidad) && (this.latchedContext === "REWARD" || !pistasDelLog.recompensasAbiertas());
        const franjaQuieta = !!this._franjaTickAnterior && !tituloHaCambiado(headerHash, this._franjaTickAnterior);
        this._franjaTickAnterior = headerHash;
        const intervalo = intervaloCabecera(this._headerEstable, this.latchedContext);
        const enPausa = Date.now() - (this.lastHeaderOcrTime || 0) < intervalo;
        let headerText, pasadas = 0, forzada = false, firma = null;
        const cambiado = tituloHaCambiado(headerHash, this.lastHeaderHash);
        const pantallaNueva = franjaQuieta && cambiado && intervalo < INTERVALO_FIN_MISION_MS;
        const cambioLog = pistasDelLog.cambioPantalla();
        const releePorLog = cambioLog !== this._cambioLogVisto;
        if (releePorLog && this.latchedContext === "INVENTORY") {
            if (this.autoScrollStableTimer) {
                clearTimeout(this.autoScrollStableTimer);
                this.autoScrollStableTimer = null;
            }
        }
        const latchPendiente = !!this.ctxLatch?.pending || (this.ctxLatch?.latched !== "UNKNOWN" && this.ctxLatch?.unknownCount > 0);
        this._cabeceraVigente = !(enPausa && cambiado);
        const dialogoArcanos = this._conDialogoArcanos(video);
        if ((firma = pistasDelLog.firma())) {
            headerText = firma.texto;
            Object.assign(this, { _cabeceraVigente: true, lastHeaderText: headerText, lastHeaderHash: headerHash, lastHeaderOcrTime: Date.now(), _cambioLogVisto: cambioLog });
        } else if (this.latchedContext === "TRADE" && TradeService.conDialogo(video)) {
            headerText = this.lastHeaderText || "TRADING POST";
        } else if (dialogoArcanos) {
            headerText = this.lastHeaderText || "";
        } else if (!latchPendiente && this.lastHeaderText !== null && headerCacheFresh && !pantallaNueva && !releePorLog && (enPausa || !cambiado)) {
            headerText = this.lastHeaderText;
        } else if ((firma = FirmasTitulo.reconoce(video))) {
            headerText = firma.texto;
            Object.assign(this, { _cabeceraVigente: true, lastHeaderText: headerText, lastHeaderHash: headerHash, lastHeaderOcrTime: Date.now(), _cambioLogVisto: cambioLog });
        } else {
            this._cabeceraVigente = true;
            ({ headerText, pasadas, forzada } = await leeCabeceraOCR(this, video, virtualCanvas, worker1, franjaQuieta));
            this.lastHeaderText = OCRService.anotaIdioma(headerText);
            this.lastHeaderHash = headerHash;
            this.lastHeaderOcrTime = Date.now();
            this._cambioLogVisto = cambioLog;
        }

        reloj.fase("cabecera");
        let rawContext = VisionService.determineContext(headerText);
        if (dialogoArcanos) rawContext = this.latchedContext;
        else if (rawContext === "INVENTORY" && /ARCAN/.test(await leeCategoriaInventario(this, video, worker1))) rawContext = "INVENTORY_ARCANES";
        else if (rawContext === "ARCANE_DISSOLUTION" && /\b(?:A[L1I][L1IT]|TOD[O0])/.test(await leeCategoriaInventario(this, video, worker1))) rawContext = "LOID_COLLECTIONS";
        if (!dialogoArcanos && esContextoArcanos(rawContext)) this._arcanoT = Date.now();
        if (rawContext !== "UNKNOWN") this._cabeceraConContexto = headerText;
        this._headerEstable = rawContext === this._headerCtxPrevio ? (this._headerEstable || 0) + 1 : 0;
        this._headerCtxPrevio = rawContext;
        const now = Date.now();

        const textUpper = headerText.toUpperCase();
        const containsAnchor = ["MODS", "MODIFICADORES", "CYCLE", "CICLO", "CICLAR", "KUVA", "KUYVA",
            "ATRIBUTOS", "ELEGIR", "CONFIRMAR", "AGRIETADO"].some((a) => textUpper.includes(a));

        if (CONTEXTOS_RIVEN.has(rawContext) || containsAnchor) {
            this.lastRivenContextTime = now;
            this.lastRivenContextType = tipoRiven(rawContext);
        }

        const gracia = this.lastRivenContextTime && (now - this.lastRivenContextTime < 8000);
        const { contexto: routedContext, cancelar } = enrutaGraciaRiven(
            rawContext, gracia, this.lastRivenContextType);
        if (cancelar) {
            if (++this._cancelarGraciaStreak >= 2) {
                this.lastRivenContextTime = 0;
                this._cancelarGraciaStreak = 0;
            }
        } else {
            this._cancelarGraciaStreak = 0;
        }

        this.ctxLatch = firma ? { ...INITIAL_LATCH, latched: routedContext } : nextLatchedContext(this.ctxLatch, routedContext === "UNKNOWN" && DucatKioskService.conDialogo ? "INVENTORY" : routedContext);
        if (this.ctxLatch.latched !== this.latchedContext) olvidaColorTexto();
        if (this.latchedContext === "MISSION_COMPLETE" && this.ctxLatch.latched !== "MISSION_COMPLETE") { this.mcLedger = INITIAL_LEDGER; this._mcCache.clear(); this._mcDormido = null; this._recompensasEnMision = false; }
        if (this.latchedContext === "REWARD" && this.ctxLatch.latched !== "REWARD") this.rescataRecompensaParcial();
        if (this.ctxLatch.latched !== this.latchedContext) { this.releaseFrames(); avisa("contexto", this.ctxLatch.latched); }
        if (this.ctxLatch.latched === "INVENTORY" && this.latchedContext !== "INVENTORY") this._aperturaInv++;
        this.latchedContext = this.ctxLatch.latched;
        if (this.latchedContext !== "REWARD") {
            this._rewardFrameCvs = releaseFrame(this._rewardFrameCvs);
            this._rewardDetectCvs = releaseFrame(this._rewardDetectCvs);
            VisionService.releaseRewardCanvases?.();
        }
        console.log(`[SCAN] Context Raw: ${rawContext} | Latched: ${this.latchedContext} | Header: "${headerText.trim().slice(0, 60)}"`);
        if (this.latchedContext !== this._ctxGrabado) { this._ctxGrabado = this.latchedContext; DebugRecorder.record({ kind: "cabecera", image: virtualCanvas, meta: { resumen: `${rawContext} → ${this.latchedContext}`, texto: headerText.trim() } }); }
        DebugRecorder.miniatura(video, { contexto: rawContext, fijado: this.latchedContext, cabecera: headerText.trim().slice(0, 80), pasadas });
        DebugRecorder.rendimientoTick({ contexto: this.latchedContext, enOCR: this.detectionLocked, cola: this._invQueue?.size ?? 0 });
        DebugRecorder.latenciaContexto({ fijado: this.latchedContext, cambiado, pendiente: !!this.ctxLatch.pending, via: firma ? "firma" : "ocr" });
        if (this._recompensaLeida) {
            if (this.latchedContext === "REWARD") return;
            this._recompensaLeida = false;
            this.detectionLocked = false;
        }
        await this.routeFrameAction(this.latchedContext, video, dims);
        if (pasadas && !forzada && franjaQuieta && rawContext === this.latchedContext && !SquadService.lastVerdict) FirmasTitulo.aprende(video, headerText, rawContext);
        if (this.ctxLatch.pending) this.currentRate = Math.min(this.currentRate, 300);
        reloj.fin(this.latchedContext);

        ScannerHUD.updateFrameCounter(this.scanCounter);
    },

    get _canCapturePage() { return this._invQueue ? !this._invQueue.isFull : !this.detectionLocked; },

    enqueueInventoryPage(snapshot, dims, busqueda = null) {
        const key = `${dims.width}x${dims.height}`;
        const gridWidth = this.anchoRejilla(dims.width);
        if (this._frameZoneCache?.key !== key || (this._frameZoneCache?.ancho && this._frameZoneCache.ancho !== gridWidth)) {
            const calib = VisionService.detectGridAutoCalib(snapshot, dims.width, dims.height, gridWidth, this.latchedContext);
            let zone = calib?.gridZone || null;
            if (zone) {
                const cellH = Math.round(calib.cellH || 0);
                const y = Math.floor(dims.height * 0.17);
                const hudY = Math.max(y, zone.y - Math.round(cellH * 0.25));
                const ctx = snapshot.getContext("2d", { willReadFrequently: true });
                const borde = zone.y > hudY ? hudBottom(ctx.getImageData(zone.x, hudY, zone.w, zone.y - hudY)) : null;
                zone = { ...zone, ...(calib.colorAnchored && { x: 0, w: gridWidth }), y, h: dims.height - y, hud: borde == null ? null : borde + (hudY - y) };
            }
            this._frameZoneCache = calib?.colorAnchored ? { key: null, zone, ancho: gridWidth } : zone ? (this._zonaDeLista = { key, zone, ancho: gridWidth, sesion: this._sesion }) : busqueda?.texto && this._zonaDeLista?.key === key && (!this._zonaDeLista.ancho || this._zonaDeLista.ancho === gridWidth) && this._zonaDeLista.sesion === this._sesion ? this._zonaDeLista : { key, zone, ancho: gridWidth };
        }
        const zone = this._frameZoneCache.zone;
        if (!zone) {
            if (this.detectionLocked) return false;
            this.processInventoryGrid(snapshot, dims.width, dims.height, dims.scale, gridWidth, this.latchedContext, busqueda)
                .catch(e => console.error("[INV] fallo procesando la página en directo:", e));
            return true;
        }
        if (!this._invQueue) {
            this._invQueue = createFrameQueue({
                max: 3,
                process: (job) => this.processInventoryGrid(job.cvs, job.cvs.width, job.cvs.height, job.meta.escala, job.cvs.width, job.meta.contexto, job.meta.busqueda, job.meta.marco),
            });
        }
        return this._invQueue.enqueue(snapshot, zone.x, zone.y, zone.w, zone.h, { escala: dims.scale, contexto: this.latchedContext, busqueda, marco: { x: zone.x, y: zone.y, w: dims.width, h: dims.height } });
    },

    recordQtyVote(itemName, qtyResult, votesMap = this.qtyVotes, targetMap = this.sessionInventory) {
        let votes = votesMap.get(itemName);
        if (!votes) { votes = new Map(); votesMap.set(itemName, votes); }

        if (badgePlausible(qtyResult.raw)) {
            votes.set(qtyResult.qty, (votes.get(qtyResult.qty) || 0) + 1);
        }

        targetMap.set(itemName, this.modeQty(votes));
    },

    modeQty(votes) {
        let bestQty = null, bestCount = -1;
        for (const [qty, count] of votes) {
            if (count > bestCount || (count === bestCount && qty > bestQty)) {
                bestCount = count; bestQty = qty;
            }
        }
        return bestQty;
    },

    autoScrollMuestra: null,
    autoScrollStableTimer: null,
    lastRowLums: null,
    sawScrollSinceScan: false, fotosSinScroll: 0,
    _firmaTope: null, _pendienteTope: null,
    _celdasSinLeer: null, _pendienteFaltan: null,
    debugHistory: [],

    async routeFrameAction(rawContextType, video, dims) {
        const contextType = globalThis.state.scannerModsMode && rawContextType === "INVENTORY" ? "INVENTORY_MODS" : rawContextType;
        const kiosco = DucatKioskService.enContexto(this.isScanning && contextType === "INVENTORY" && DucatKioskService.esKiosco(this._cabeceraConContexto ?? this.lastHeaderText));
        ScannerHUD.updateContext(kiosco ? "DUCAT_KIOSK" : contextType);

        if (pistasDelLog.enMision() === false) SquadService.reset();
        else if (await SquadService.probe(video, { aCiegas: contextType === "UNKNOWN" || contextType === "RELICS" })) {
            this.lastRivenContextTime = 0;
            return;
        }

        if (contextType === "INVENTORY" || esContextoArcanos(contextType)) {
            if (!this.detectionLocked && contextType === "INVENTORY") await DucatKioskService.process(video, this.lastHeaderText, kiosco);
            if (!globalThis.state.autoScanEnabled && !esContextoArcanos(contextType) && !kiosco) {
                this.currentRate = 3000;
                this.autoScrollMuestra = null;
                this.sawScrollSinceScan = false; this.fotosSinScroll = 0;
                this._firmaTope = null; this._pendienteTope = null;
                this._celdasSinLeer = null; this._pendienteFaltan = null;
                if (this.autoScrollStableTimer) {
                    clearTimeout(this.autoScrollStableTimer);
                    this.autoScrollStableTimer = null;
                }
                return;
            }

            this.currentRate = 300;
            if (esContextoArcanos(contextType) && this._conDialogoArcanos(video)) {
                if (this.autoScrollStableTimer) {
                    clearTimeout(this.autoScrollStableTimer);
                    this.autoScrollStableTimer = null;
                }
                return;
            }
            if (rejillaConClasico()) OCRRepository.ensureWorkers(OCRRepository.MAX_WORKERS).catch(() => {});

            // 108 sample rows, not 27: the tail of the game's smooth scroll moves a few px per frame
            const FILAS = 108;
            const sampleCvs = this._sampleCvs ||= document.createElement("canvas");
            sampleCvs.width = 48; sampleCvs.height = FILAS;
            const sCtx = sampleCvs.getContext("2d", { willReadFrequently: true });
            const zona = this._frameZoneCache?.key === `${dims.width}x${dims.height}` && (!this._frameZoneCache.ancho || this._frameZoneCache.ancho === this.anchoRejilla(dims.width)) && this._frameZoneCache.zone;
            const r = zona || { x: 0, y: Math.floor(dims.height * 0.25), w: dims.width, h: Math.floor(dims.height * 0.5) };
            const rectKey = `${r.x},${r.y},${r.w},${r.h}`;
            if (this._sampleRect !== rectKey) { this._sampleRect = rectKey; this.lastRowLums = null; this.autoScrollMuestra = null; this._firmaTope = null; this._pendienteTope = null; this._celdasSinLeer = null; this._pendienteFaltan = null; }
            sCtx.drawImage(sharedFrame(video), r.x, r.y, r.w, r.h, 0, 0, 48, FILAS);

            const rowLums = [];
            const px = sCtx.getImageData(0, 0, 48, FILAS).data;
            const muestra = new Uint8Array(48 * FILAS);
            for (let r = 0; r < FILAS; r++) {
                let sum = 0;
                const rowStart = r * 48 * 4;
                for (let c = 0; c < 48; c++) {
                    const idx = rowStart + c * 4;
                    muestra[r * 48 + c] = px[idx] * 0.299 + px[idx+1] * 0.587 + px[idx+2] * 0.114;
                    sum += muestra[r * 48 + c];
                }
                rowLums.push(sum / 48);
            }
            if (!this.lastRowLums) { this.lastRowLums = rowLums; return; }

            let bestDy = 0;
            let mseZero = 0;
            let minError = Infinity;
            if (this.lastRowLums) {
                for (let dy = -24; dy <= 24; dy++) {
                    let errorSum = 0;
                    let count = 0;
                    for (let r = 0; r < FILAS; r++) {
                        const prevR = r + dy;
                        if (prevR >= 0 && prevR < FILAS) {
                            const diff = rowLums[r] - this.lastRowLums[prevR];
                            errorSum += diff * diff;
                            count++;
                        }
                    }
                    const mse = count > 0 ? (errorSum / count) : Infinity;
                    if (dy === 0) mseZero = mse;
                    if (mse < minError) {
                        minError = mse;
                        bestDy = dy;
                    }
                }
            }
            this.lastRowLums = rowLums;

            const isScrolling = (bestDy !== 0 && minError < mseZero - 5) || mseZero > 80;

            if (isScrolling) {
                this.sawScrollSinceScan = true; this.fotosSinScroll = 0;
                this._firmaTope = null; this._pendienteTope = null;
                this._celdasSinLeer = null; this._pendienteFaltan = null;
                if (this.autoScrollStableTimer) {
                    clearTimeout(this.autoScrollStableTimer);
                    this.autoScrollStableTimer = null;
                }
                ScannerHUD.updateScrollStatus("detected");
                return;
            }

            const muestraPagina = firmaDePagina(video, muestra, esContextoArcanos(contextType) && this._autoCalibCache?.calib, zona, dims.width, dims.height);
            if (this._celdasSinLeer && esContextoArcanos(contextType)) {
                const ahoraFaltan = firmaTexto(video, this._celdasSinLeer.tiras);
                if (mismoTexto(this._celdasSinLeer.firma, ahoraFaltan)) {
                    this._pendienteFaltan = null;
                } else if (mismoTexto(this._pendienteFaltan, ahoraFaltan)) {
                    this._pendienteFaltan = null;
                    this._celdasSinLeer = null;
                    this.autoScrollMuestra = null;
                    this.fotosSinScroll = Math.min(this.fotosSinScroll, 2);
                } else {
                    this._pendienteFaltan = ahoraFaltan;
                }
            }
            const vista = mismaPagina(this.autoScrollMuestra, muestraPagina, video, muestra, zona, dims.width, dims.height);
            if (vista && muestraPagina.rejilla !== this.autoScrollMuestra.rejilla) this.autoScrollMuestra = muestraPagina;
            if (this.fotosSinScroll >= 3) {
                if (vista || mismaPagina(this._firmaTope, muestraPagina, video, muestra, zona, dims.width, dims.height)) {
                    this._pendienteTope = null;
                } else if (mismaPagina(this._pendienteTope, muestraPagina, video, muestra, zona, dims.width, dims.height)) {
                    this._pendienteTope = null;
                    this._firmaTope = null;
                    this.fotosSinScroll = 2;
                } else {
                    this._pendienteTope = muestraPagina;
                }
            }
            const hasPageChanged = this.sawScrollSinceScan || (!vista && this.fotosSinScroll < 3);

            // the grid is periodic and a fast scroll down aliases to a negative dy
            if (hasPageChanged && !this.autoScrollStableTimer && this._canCapturePage && pistasDelLog.rejillaLista() !== false) {
                ScannerHUD.updateScrollStatus("detected");

                const sesionTimer = this._sesion;
                this.autoScrollStableTimer = setTimeout(async () => {
                    if (sesionTimer !== this._sesion) return;
                    this.sawScrollSinceScan = false;
                    if ((!globalThis.state.autoScanEnabled && !esContextoArcanos(contextType) && !DucatKioskService.enKiosco) || !this._canCapturePage) {
                        this.autoScrollStableTimer = null;
                        return;
                    }
                    if (pistasDelLog.rejillaLista() === false) {
                        this.autoScrollStableTimer = null;
                        return;
                    }

                    const v = document.getElementById("live-video");
                    if (!v?.videoWidth || !v.videoHeight) { this.autoScrollStableTimer = null; return; }
                    // reused canvas: one per scan (14 MB at 1440p) piled up faster than GC
                    if (!this._invSnapshot) this._invSnapshot = document.createElement("canvas");
                    const snapshot = this._invSnapshot;
                    if (snapshot.width !== v.videoWidth || snapshot.height !== v.videoHeight) {
                        snapshot.width = v.videoWidth; snapshot.height = v.videoHeight;
                    }
                    snapshot.getContext("2d", { willReadFrequently: true }).drawImage(v, 0, 0);
                    const sesion = this._sesion, timer = this.autoScrollStableTimer;
                    let busqueda = null;
                    try {
                        if (contextType === "INVENTORY") busqueda = await BusquedaInventarioService.lee(this, snapshot);
                    } catch (e) {
                        console.warn("[INV] lee", e);
                        if (timer === this.autoScrollStableTimer) this.autoScrollStableTimer = null;
                        return;
                    }
                    if (timer !== this.autoScrollStableTimer) return;
                    if (sesion !== this._sesion) { this.autoScrollStableTimer = null; return; }

                    if (this.enqueueInventoryPage(snapshot, dims, busqueda && { ...busqueda, aspecto: snapshot.width / snapshot.height })) {
                        this.fotosSinScroll++; this.autoScrollMuestra = firmaDePagina(snapshot, muestra, muestraPagina.rejilla, zona, dims.width, dims.height);
                        this._firmaTope = muestraPagina; this._pendienteTope = null;
                        ScannerHUD.updateScrollStatus("captured");
                    }
                    this.autoScrollStableTimer = null;

                }, this.ESPERA_FOTO_MS);
            } else if (!this.autoScrollStableTimer) {
                if (this.detectionLocked) ScannerHUD.updateScrollStatus(!hasPageChanged ? "captured" : "scanning");
                else ScannerHUD.updateScrollStatus("done", this.sessionInventory.size + this.sessionRelics.size);
            }

        } else if (CONTEXTOS_RIVEN.has(contextType)) {
            this.currentRate = this.RIVEN_RATE_ACTIVE;
            if (this.detectionLocked) return;
            await this.processRivenCard(video, dims, contextType);
        } else if (contextType === "RELICS") {
            this._cierraSinCarta();
            if (this.detectionLocked) return;
            this.currentRate = 600;
            await RelicScreenService.process(video, dims, { menu: /REFI|NEME/.test((this.lastHeaderText || "").toUpperCase()) });
        } else if (contextType === "MISSION_COMPLETE") {
            this._cierraSinCarta();
            if (globalThis.state?.squadRun) SquadService.clear();
            this.currentRate = 400;
            await this.processMissionComplete(video, dims);
        } else if (contextType === "TRADE") {
            this.currentRate = 600;
            await TradeService.process(video);
        } else if (contextType === "REWARD") {
            this._cierraSinCarta();
            if (this.detectionLocked) return;
            this.currentRate = this.RIVEN_RATE_ACTIVE;
            await this.processRewards(video, dims);
        } else {
            if (contextType === "UNKNOWN" && VisionService.hasRivenTextHint(video)) {
                this.currentRate = this.RIVEN_RATE_ACTIVE;
                if (this.detectionLocked) return;
                await this.processRivenCard(video, dims, "ITEM_DETAILS");
                return;
            }
            this._cierraSinCarta();
            this.currentRate = 1000;
        }
    },

    lastParsedL: null,
    lastParsedR: null,

    _conDialogoArcanos(video) {
        if (!esContextoArcanos(this.latchedContext) || !video?.videoWidth || Date.now() - this._arcanoT >= ESPERA_DIALOGO_ARCANOS_MS) return false;
        if (muestraMaxCanal(video, FRANJA_TITULO_VIDEO, 128, 8).some((v) => v >= BRILLO_CON_DIALOGO)) return false;
        return muestraMaxCanal(video, CENTRO_DIALOGO_ARCANOS, 32, 16).some((v) => v >= BRILLO_CON_DIALOGO);
    },

    _cierraSinCarta() {
        const hud = globalThis.RivenScannerHUD;
        if (hud && hud.container?.style.display !== "none" && (this.lastParsedL || this.lastParsedR) && Date.now() - this._cartaRivenVista > this.RIVEN_SIN_CARTA_MS) hud.dismiss();
    },

    _isSameRiven(a, b) {
        if (!a && !b) return true;
        if (!a || !b) return false;
        if (a.weaponName !== b.weaponName) return false;
        if (a.rolls !== b.rolls) return false;
        if (a.stats.length !== b.stats.length) return false;
        for (let i = 0; i < a.stats.length; i++) {
            if (a.stats[i].name !== b.stats[i].name) return false;
            if (a.stats[i].isPositive !== b.stats[i].isPositive) return false;
        }
        return true;
    },

    _isSameRivenIdentity(a, b) {
        if (!a && !b) return true;
        if (!a || !b) return false;
        if (a.weaponName !== b.weaponName) return false;
        if (a.rolls !== null && b.rolls !== null && a.rolls !== b.rolls) return false;
        const igual = (x, y) => x.name === y.name
            && (x.isPositive ?? true) === (y.isPositive ?? true)
            && Math.abs(Math.abs(x.value) - Math.abs(y.value)) <= Math.max(0.6, 0.01 * Math.abs(x.value));
        const overlap = a.stats.filter((x) => b.stats.some((y) => igual(x, y))).length;
        return overlap >= Math.max(1, Math.min(a.stats.length, b.stats.length) - 1);
    },

    _isBetterOrEqualRead(newRiven, oldRiven) {
        if (!oldRiven) return true;
        if (!newRiven) return false;

        if (oldRiven.weaponName && !newRiven.weaponName) return false;

        if (oldRiven.rolls !== null && newRiven.rolls === null) return false;

        if (newRiven.weaponName !== oldRiven.weaponName || newRiven.rolls !== oldRiven.rolls) {
            return true;
        }

        const newMatchedCount = newRiven.stats.filter(s => s.matched).length;
        const oldMatchedCount = oldRiven.stats.filter(s => s.matched).length;

        if (newMatchedCount > oldMatchedCount) return true;
        if (newMatchedCount < oldMatchedCount) return false;

        if (newRiven.stats.length !== oldRiven.stats.length) return newRiven.stats.length > oldRiven.stats.length;

        const newConf = newRiven.validation?.confidence ?? 0;
        const oldConf = oldRiven.validation?.confidence ?? 0;
        if (newConf > oldConf) return true;

        return false;
    },

    async processRivenCard(video, dims, contextType = null) {
        const { scale } = dims;

        const cardCrop = contextType === "RIVEN_SPLICING" ? recorteSplice(video) : (contextType === "ITEM_DETAILS" || contextType === "RIVEN_DETAILS") ? VisionService.RIVEN_ITEM_DETAILS_CROP : VisionService.RIVEN_CARD_CROP;

        const zonas = zonasDeFirma(this._zonasCartas, cardCrop, contextType), hash = firmaTexto(video, zonas);

        if ((this.lastParsedL || this.lastParsedR) && mismoTexto(hash, this.lastHashL)) {
            this.lastRivenContextTime = Date.now();
            this._cartaRivenVista = this.lastRivenContextTime;
            this.lastRivenContextType = tipoRiven(contextType);
            this.currentRate = this.RIVEN_RATE_IDLE;
            this._cartaVigilada = zonas;
            if (globalThis.RivenScannerHUD?.estaOculto?.()) globalThis.RivenScannerHUD.show(this.lastParsedL, this.lastParsedR, null);
            return;
        }

        if (saltaPorSinResultado(hash, this.lastNoResult, Date.now(), 3000, mismoTexto)) {
            this._cierraSinCarta();
            return;
        }

        const canvases = VisionService.prepareRivenCardCanvases(video, scale, cardCrop);

        if (globalThis.dumpRivenCrops) {
            canvases.forEach((c, i) => console.log(`[RIVEN CROP ${canvases.length > 1 ? `C${i + 1}` : "C"}] ${c.toDataURL("image/png")}`));
            globalThis.dumpRivenCrops = false;
        }

        const { RivenOCRService } = await import("../rivens/riven_ocr.service.js?v=3");

        if (canvases.length > 1) await OCRRepository.ensureSecondWorker().catch(() => {});
        const pool = OCRRepository.workers.filter(Boolean);
        const reads = await Promise.all(canvases.map((c, i) =>
            OCRRepository.recognizeWithChars(pool[i % pool.length] || pool[0], c, OCRRepository.RIVEN_CHARS, { blocks: true })));
        const entries = [];
        reads.forEach((res, ci) => {
            const cardTexts = wordsToCards(res.data, canvases[ci].width) || [res.data.text || ""];
            let cardEntries = cardTexts.map(text => ({
                res, text, parsed: RivenOCRService.parseRivenCard(text), canvas: canvases[ci],
            }));

            if (cardEntries.length >= 2) {
                const validCount = cardEntries.filter(e => e.parsed && e.parsed.weaponName).length;
                if (validCount < 2) {
                    const fullText = res.data.text || "";
                    const fullParsed = RivenOCRService.parseRivenCard(fullText);
                    const wName = cardEntries.find(e => e.parsed?.weaponName)?.parsed.weaponName || fullParsed?.weaponName || "";
                    const wKey = (wName.split(" ")[0] || "").toUpperCase();
                    const colsWithWeapon = wKey.length >= 4
                        ? cardEntries.filter(e => e.text.toUpperCase().includes(wKey)).length
                        : cardEntries.length;
                    if (fullParsed && fullParsed.weaponName && colsWithWeapon <= 1) {
                        console.log(`[OCR DIAG] split fantasma revertido: ${cardEntries.length} columnas -> 1 carta (texto completo)`);
                        cardEntries = [{ res, text: fullText, parsed: fullParsed, canvas: canvases[ci] }];
                    }
                }
            }

            cardEntries.forEach((e) => {
                this._logRivenRead(`C${entries.length + 1}`, e.text, e.parsed, e.canvas);
                entries.push(e);
            });
        });
        const armaLog = pistasDelLog.armaRiven();
        if (armaLog) for (const e of entries) if (e.parsed && e.parsed.weaponName !== armaLog) Object.assign(e.parsed, { weaponName: armaLog, validation: RivenOCRService.validateRiven({ ...e.parsed, weaponName: armaLog }) });

        const anyText = entries.map(e => e.text.toUpperCase()).join(" ");
        const hasCardAnchor = /CYCLE|KUVA|KUYVA|CONFIRM|\bMR\s*\d/.test(anyText);

        const MIN_CONF = 0.5;
        const valids = entries.filter(e => e.parsed && (e.parsed.validation?.confidence ?? 0) >= MIN_CONF);

        if (valids.length || hasCardAnchor) {
            this.lastRivenContextTime = Date.now();
            this.lastRivenContextType = tipoRiven(contextType);
            this._cartaRivenVista = this.lastRivenContextTime;
        }

        this.lastNoResult = siguienteEstadoSinResultado(valids.length > 0, hash, Date.now());
        if (!valids.length) {
            console.log(`[RIVEN OCR] sin parse válido en este frame (${contextType || "reroll"}) — se cachea el hash y no se reintenta hasta que la pantalla cambie`);
            return this._cierraSinCarta();
        }

        const currentFP = valids.map(e => rivenFingerprint(e.parsed)).join("||") || "none";
        this.rivenConsensusBuffer.push(currentFP);
        if (this.rivenConsensusBuffer.length > 2) this.rivenConsensusBuffer.shift();
        const hasConsensus = this.rivenConsensusBuffer.length === 2 && this.rivenConsensusBuffer[0] === currentFP;

        let [rawL, rawR] = this._votoRolls([valids[0]?.parsed || null, valids[1]?.parsed || null]);
        const shownCards = [this.lastParsedL, this.lastParsedR].filter(Boolean);
        const shownCount = shownCards.length;

        if (shownCount === 2 && rawL && !rawR) {
            const matchesL = this._isSameRivenIdentity(rawL, this.lastParsedL);
            const matchesR = this._isSameRivenIdentity(rawL, this.lastParsedR);
            if (matchesR && !matchesL) { rawR = rawL; rawL = null; }
        }

        const newWeapons = [...new Set(valids.map(e => e.parsed.weaponName).filter(Boolean))].sort().join("|");
        const shownWeapons = [...new Set(shownCards.map(p => p.weaponName).filter(Boolean))].sort().join("|");
        let weaponChanged = newWeapons !== "" && newWeapons !== shownWeapons;

        // matcher anti-flip: a riven like "Croniignido" alternates between "Gotva Prime" and "Ignis"
        let weaponSwitchPending = false;
        if (weaponChanged && shownCards.length) {
            if (this.weaponSwitchCandidate === newWeapons) {
                this.weaponSwitchStreak++;
            } else {
                this.weaponSwitchCandidate = newWeapons;
                this.weaponSwitchStreak = 1;
            }
            if (this.weaponSwitchStreak < 2) {
                weaponChanged = false;
                weaponSwitchPending = true;
            }
        } else {
            this.weaponSwitchCandidate = null;
            this.weaponSwitchStreak = 0;
        }

        let dropExtra = false;
        const distinta = valids.length < shownCount && !!this.lastTwoCardHash && !mismoTexto(hash, this.lastTwoCardHash);
        const trasElegir = distinta && !!this._hashUnaCarta && mismoTexto(hash, this._hashUnaCarta);
        this._hashUnaCarta = distinta ? hash : null;
        if (valids.length < shownCount) {
            this.oneCardStreak++;
            const DOWNGRADE_STREAK = trasElegir ? 2 : 4;
            if (this.oneCardStreak >= DOWNGRADE_STREAK || weaponChanged) {
                dropExtra = true;
                this.oneCardStreak = 0;
            }
        } else {
            this.oneCardStreak = 0;
        }

        const mergeSlot = (raw, shown) => {
            if (!raw) return shown;
            if (shown && this._isSameRivenIdentity(raw, shown)) {
                return this._isBetterOrEqualRead(raw, shown) ? raw : shown;
            }
            if (shown && weaponSwitchPending && raw.weaponName !== shown.weaponName) return shown;
            return raw;
        };

        let finalL = mergeSlot(rawL, this.lastParsedL);
        let finalR = mergeSlot(rawR, this.lastParsedR);
        if (dropExtra) {
            if (!rawL) finalL = null;
            if (!rawR) finalR = null;
        }

        if (!hasConsensus) {
            console.log("[RIVEN OCR] esperando a que la siguiente lectura confirme esta");
            if (globalThis._scannerDebug) this._renderRivenDebug(entries, false);
            this.currentRate = this.RIVEN_RATE_CONFIRM;
            return;
        }

        const changed = !this._isSameRivenIdentity(finalL, this.lastParsedL) || !this._isSameRivenIdentity(finalR, this.lastParsedR);

        if (globalThis._scannerDebug) this._renderRivenDebug(entries, changed);

        if (!weaponSwitchPending && !(trasElegir && !dropExtra)) {
            this._zonasCartas = canvases.map((c) => c.zonaVideo).filter(Boolean);
            this.lastHashL = firmaTexto(video, zonasDeFirma(this._zonasCartas, cardCrop, contextType));
            this.lastTwoCardHash = finalL && finalR ? this.lastHashL : null;
        } else this.currentRate = this.RIVEN_RATE_CONFIRM;

        if (!changed) {
            const mismoNum = (a, b) => a === b || (!!a && !!b && a.rolls === b.rolls && a.stats.length === b.stats.length
                && a.stats.every((s, i) => s.name === b.stats[i].name && s.isPositive === b.stats[i].isPositive && s.value === b.stats[i].value));
            const oculto = !!globalThis.RivenScannerHUD?.estaOculto?.();
            if (!oculto && mismoNum(finalL, this.lastParsedL) && mismoNum(finalR, this.lastParsedR)) return;
            this.lastParsedL = finalL;
            this.lastParsedR = finalR;
            if (oculto) globalThis.RivenScannerHUD.show(this.lastParsedL, this.lastParsedR, null);
            else if (this.lastParsedL || this.lastParsedR) globalThis.RivenScannerHUD?.repinta?.(this.lastParsedL, this.lastParsedR);
            return;
        }

        this.lastParsedL = finalL;
        this.lastParsedR = finalR;

        let captura = null;
        try {
            const C = cardCrop;
            const colorCvs = document.createElement("canvas");
            const cropX = Math.floor(video.videoWidth * C.x);
            const cropW = Math.floor(video.videoWidth * C.w);
            const cropY = Math.floor(video.videoHeight * C.y);
            const cropH = Math.floor(video.videoHeight * C.h);
            colorCvs.width = cropW;
            colorCvs.height = cropH;
            colorCvs.getContext("2d").drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
            captura = colorCvs;
        } catch (e) {
            console.warn("Screenshot capture failed:", e);
        }

        if (this.lastParsedL || this.lastParsedR) globalThis.showRivenAppraisal?.(this.lastParsedL, this.lastParsedR, captura);
    },

    _logRivenRead(side, rawText, parsed, canvas) {
        const raw = (rawText || "").trim().replace(/\n/g, " | ");
        const v = parsed?.validation;
        const tag = parsed
            ? `${parsed.weaponName || "?"} | ${parsed.stats.length} stats | conf ${v ? v.confidence : "?"}${v && !v.valid ? " ⚠" : " ✓"}`
            : "no parse";
        console.log(`[RIVEN OCR ${side}] ${tag} | crop ${canvas?.width}x${canvas?.height} | raw: "${raw}"`);
        if (parsed) {
            const stats = parsed.stats.map(s => `${s.isPositive ? "+" : "-"}${s.value}% ${s.name}${s.suspicious ? "⚠" : ""}`).join("  ");
            console.log(`  → riven: ${parsed.rivenName || "—"} | rolls ${parsed.rolls ?? "—"} | mr ${parsed.mr ?? "—"} | ${stats}`);
            if (v?.issues?.length) console.log(`  → issues: ${v.issues.join("; ")}`);
        }
    },

    _renderRivenDebug(entries, accepted) {
        if (!entries || entries.length === 0) return;

        const gap = 12;
        const panelH = Math.max(...entries.map(e => e.canvas.height));
        const totalW = entries.reduce((w, e) => w + e.canvas.width, 0) + gap * (entries.length - 1);

        const debugCvs = document.createElement("canvas");
        debugCvs.width = Math.max(totalW, 200);
        debugCvs.height = panelH + 22;
        const dCtx = debugCvs.getContext("2d");
        dCtx.fillStyle = "#000";
        dCtx.fillRect(0, 0, debugCvs.width, debugCvs.height);

        let xOff = 0;
        entries.forEach((e, idx) => {
            dCtx.drawImage(e.canvas, xOff, 18);

            if (e.res?.data?.lines) {
                e.res.data.lines.forEach(line => {
                    const t = line.text ? line.text.trim() : "";
                    if (!t || !line.bbox) return;
                    const b = line.bbox;
                    const isStat = t.includes("%") || t.includes("+") || t.includes("-");
                    dCtx.strokeStyle = "rgba(0, 229, 255, 0.6)";
                    dCtx.lineWidth = 1;
                    dCtx.strokeRect(xOff + b.x0, 18 + b.y0, b.x1 - b.x0, b.y1 - b.y0);
                    dCtx.fillStyle = isStat ? "#00ff78" : "#aaa";
                    dCtx.font = "9px monospace";
                    dCtx.fillText(t, xOff + b.x0, 18 + b.y0 - 1);
                });
            }

            const conf = e.parsed?.validation ? ` c${e.parsed.validation.confidence}` : "";
            dCtx.fillStyle = "rgba(172, 131, 213, 0.95)";
            dCtx.font = "bold 10px monospace";
            dCtx.fillText(`#${idx + 1} ${e.parsed ? (e.parsed.weaponName || "?") : "—"}${conf}`, xOff + 2, 12);

            xOff += e.canvas.width + gap;
        });

        const consensusCount = this.rivenConsensusBuffer.filter(fp => fp === this.rivenConsensusBuffer[this.rivenConsensusBuffer.length - 1]).length;
        dCtx.fillStyle = accepted ? "#00ff78" : "#ff6644";
        dCtx.font = "bold 10px monospace";
        dCtx.fillText(`${accepted ? "✓" : "⏳"} ${consensusCount}/3`, debugCvs.width - 48, 12);

        ScannerHUD.updateDebugSnapshot(debugCvs.toDataURL("image/webp"));
    },

    mcLedger: INITIAL_LEDGER,
    _mcFrameCvs: null,
    _mcCellCvs: null,
    _mcStableHash: null,
    _mcGrid: null,
    _mcCache: createReadCache(),

    async processMissionComplete(video, dims) {
        const { width, height } = dims;
        const vista = this.mcLedger.committed && sigueALaVista(memoriaMC.lee());
        if (vista) memoriaMC.guarda(vista);
        const fuente = sharedFrame(video);

        const hash = canvasRegionHash(fuente, { x: Math.floor(width * 0.45), y: Math.floor(height * 0.18), w: Math.floor(width * 0.53), h: Math.floor(height * 0.74) });
        if (this._mcDormido) {
            if (compareHashes(hash, this._mcDormido, DESPIERTA_MC)) return;
            console.log("[MC] el panel cambió de verdad: se relee"); this._mcDormido = null;
        }
        if (!compareHashes(hash, this._mcStableHash, 6)) {
            this._mcStableHash = hash;
            return;
        }
        const frame = this._mcFrameCvs = freezeFrame(fuente, width, height, this._mcFrameCvs);

        if (!this._mcGrid || !compareHashes(hash, this._mcGrid.hash, 6)) {
            const trace = {};
            const grid = detectRewardCells(frame.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, width, height), { trace });
            this._mcGrid = { hash, grid };
            if (!grid) { console.log(`[MC] Sin rejilla: ${trace.fail}`); return; }
            console.log(`[MC] ${trace.cells} casillas · ${trace.cols}×${trace.rows} · paso ${trace.pitch}${grid.occluded ? " · TAPADA" : ""}${grid.cut ? " · DESPLAZADA" : ""}`);
            console.log(`[MC] sin rótulo (mods): ${grid.cells.filter((c) => !c.named).map((c) => `r${c.row}c${c.col}`).join(" ") || "ninguna"} · recursos por cantidad: ${grid.cells.filter((c) => esRecursoPorBadge(c.badge)).map((c) => `r${c.row}c${c.col}(${c.badge})`).join(" ") || "ninguno"}`);
        }
        const { grid } = this._mcGrid;
        // the "N OWNED" tooltip covers up to two cells: wait for the mouse to move
        if (!grid || grid.occluded) return;

        const worker = OCRRepository.workers[0];
        if (!worker) return;

        if (!this._mcCellCvs) this._mcCellCvs = document.createElement("canvas");
        const pendientes = [];
        const items = [];
        for (const cell of grid.cells) {
            if (!cell.named || esRecursoPorBadge(cell.badge)) continue;
            const clave = `r${cell.row}c${cell.col}`, sello = canvasRegionHash(frame, cell);
            const previa = this._mcCache.get(clave, sello);
            if (previa) { if (previa.name) items.push({ name: previa.name, qty: cell.qty, cell, reliquia: previa.reliquia, arcano: previa.arcano, slug: previa.slug }); continue; }
            pendientes.push({ cell, clave, sello });
        }
        const rotulos = pendientes.length ? await leeRotulosMissionComplete(frame, pendientes.map((p) => p.cell)) : null;
        const lecturas = [];
        for (const { cell, clave, sello } of pendientes) {
            const lectura = await leeCasillaMissionComplete(worker, frame, cell, grid.accent, this._mcCellCvs, rotulos?.get(clave), this.tablaArcanos);
            this._mcCache.set(clave, sello, lectura);
            lecturas.push({ celda: clave, x: cell.x, y: cell.y, w: cell.w, h: cell.h, qty: cell.qty, ...lectura });
            if (lectura.name) items.push({ name: lectura.name, qty: cell.qty, cell, reliquia: lectura.reliquia, arcano: lectura.arcano, slug: lectura.slug });
        }
        if (pendientes.length) DebugRecorder.record({ kind: "fin-mision", image: frame, meta: { resumen: `${lecturas.length} casillas leídas · ${items.length} con nombre`, rejilla: { casillas: grid.cells.length, paso: grid.pitch, accent: grid.accent, cut: grid.cut, sinRotulo: grid.cells.filter((c) => !c.named).map((c) => `r${c.row}c${c.col}`) }, lecturas } });

        if (!this.mcLedger.committed && esPantallaRecordada(items, memoriaMC.lee())) this.mcLedger = { ...this.mcLedger, committed: memoriaMC.lee().committed };
        const { ledger, commit } = nextLedger(this.mcLedger, items);
        this.mcLedger = ledger;
        if (!pendientes.length) { this._mcDormido = hash; console.log("[MC] pantalla leída; en espera de otro fin de misión"); }
        if (commit?.length) memoriaMC.guarda(recuerdaPantalla(items, ledger));
        const gastada = RelicScreenService.tomaReliquiaElegida(!this._recompensasEnMision && (commit || []).some((i) => !i.reliquia && !i.arcano));
        if ((commit?.length || gastada) && typeof globalThis.commitMissionCompleteRewards === "function") {
            globalThis.commitMissionCompleteRewards(commit || [], gastada);
        }
    },

    async processRewards(video, dims) {
        const { width, height, scale } = dims;

        const bandHash = videoRegionHash(video, { x: 0, y: 0.185, w: 1, h: 0.255 });
        if (saltaPorSinResultado(bandHash, this.lastRewardNoResult, Date.now(), 3000)) return;
        if (VisionService.determineContext(this.lastHeaderText || "") !== "REWARD") return;
        if (this._cabeceraVigente === false) return;

        const frame = this._rewardFrameCvs = freezeFrame(video, width, height, this._rewardFrameCvs);

        const { cropRect, columnas, cardCount: enImagen, bandSource, cvs } = localizaBandaRecompensas(frame, width, height, this._rewardDetectCvs);
        const cardCount = Math.max(pistasDelLog.tarjetas() || enImagen || 0, this._recompensaParcial?.cardCount || 0);
        this._rewardDetectCvs = cvs;
        console.log(cropRect
            ? `[REWARD] Banda detectada (${bandSource}): ${cardCount} cards en x=${Math.round(cropRect.x)} y=${Math.round(cropRect.y)} ${Math.round(cropRect.w)}x${Math.round(cropRect.h)}`
            : "[REWARD] Banda no detectada, usando recorte fijo de respaldo");

        const candidatos = candidatosDeRecorte({ cropRect, columnas, cardCount },
            recorteDelRotulo(frame, width, height, null));
        let result = null, usado = null;
        const esMejor = (r, prev) => r.foundItems.length > prev.foundItems.length
            || (r.foundItems.length === prev.foundItems.length && prev.tocaBorde && !r.tocaBorde);

        for (const cand of candidatos) {
            const r = await leeRecompensas(frame, width, height, scale, "STANDARD", cand.cropRect, cand.columnas, "preciso");
            if (!result || esMejor(r, result)) { result = r; usado = { ...cand, preset: "STANDARD" }; }
            if (result.foundItems.length >= cand.minimo && !result.tocaBorde) break;
        }
        this._redVacia = !result.foundItems.length && !this._recompensaParcial && !this._redVacia && motorActivo() === MOTOR_PRECISO && PaddleRepository.listo();
        if (this._redVacia) return;

        if (!result?.foundItems.length) for (const cand of candidatos) {
            const r = await leeRecompensas(frame, width, height, scale, "STANDARD", cand.cropRect, cand.columnas, "clasico");
            if (!result?.ocrCanvas || esMejor(r, result)) { result = r; usado = { ...cand, preset: "STANDARD" }; }
            if (result.foundItems.length >= cand.minimo && !result.tocaBorde) break;
        }
        const parcial = this._recompensaParcial;
        if (parcial && parcial.result.foundItems.length > result.foundItems.length) ({ result, usado } = parcial);
        const desde = parcial?.desde ?? Date.now();
        if (result.foundItems.length && result.foundItems.length < (cardCount || 0) && Date.now() - desde < ESPERA_TARJETAS_MS) {
            console.log(`[REWARD] ${result.foundItems.length} de ${cardCount} tarjetas: se relee`);
            this._recompensaParcial = { result, usado, desde, dims, bandHash, cardCount, primerRecorte: candidatos[0].nombre, cabecera: this.lastHeaderText };
            return;
        }
        this._recompensaParcial = null;
        this.abreRecompensas(frame, dims, { result, usado, bandHash, primerRecorte: candidatos[0].nombre, cabecera: this.lastHeaderText });
    },

    abreRecompensas(frame, dims, lectura) {
        const { width, height, scale } = dims;
        const { result, usado } = lectura;
        const { rawOcr, namesRaw, foundItems, ocrCanvas, namesCanvas } = result;
        const contextText = `${rawOcr} ${namesRaw} ${lectura.cabecera || ""}`.toUpperCase();
        const NON_REWARD_TOKENS = [
            "MISSION COMPLETE", "MISION COMPLETADA", "MISIÓN COMPLETADA",
            "IMPORTANCE", "IMPORTANCIA", "SEARCH", "BUSCAR",
        ];
        const badToken = NON_REWARD_TOKENS.find(t => contextText.includes(t));
        if (badToken && foundItems.length > 0) {
            console.log(`[REWARD] Ignorado: pantalla fuera de contexto (token "${badToken}")`);
            addRewardDebugLog("CTX", `Skipped: end-of-mission screen detected ("${badToken}")`, "warn");
            return;
        }
        if (usado && (usado.preset !== "STANDARD" || usado.nombre !== lectura.primerRecorte)) {
            console.log(`[REWARD] Leído con recorte "${usado.nombre}" y preset ${usado.preset}`);
        }
        DebugRecorder.record({ kind: "recompensas", image: frame, overlay: ocrCanvas, meta: { resumen: `${foundItems.length} ítems`, recorte: usado, rawOcr, namesRaw, items: foundItems.map((i) => ({ name: i.name, owned: i.owned, crafted: i.crafted })) } });

        this.lastRewardNoResult = siguienteEstadoSinResultado(foundItems.length > 0, lectura.bandHash, Date.now());
        if (foundItems.length) RelicScreenService.marcaRecompensaPrime();

        const dbgPanel = document.getElementById("live-debug-snapshot");
        if (dbgPanel && !dbgPanel.classList.contains("hidden") && dbgPanel.style.display === "block" && ocrCanvas) {
            const debugImg = document.getElementById("live-debug-snapshot-img");
            if (debugImg) debugImg.src = ocrCanvas.toDataURL("image/jpeg", 0.85);
        }
        const cropUsado = usado?.cropRect || null;

        const rMarginX = cropUsado ? Math.floor(cropUsado.w * 0.06) : Math.floor(width * 0.08);
        const rCropXBase = cropUsado ? Math.floor(cropUsado.x) : 0;
        const rCropW = (cropUsado ? cropUsado.w : width) - rMarginX * 2;
        const rOcrW = ocrCanvas?.width || 1;
        foundItems.forEach(item => {
            if (typeof item.xPos === "number") {
                item.xPos = (rCropXBase + rMarginX + (item.xPos / rOcrW) * rCropW) * scale;
            }
        });

        clearRewardDebugLogs();
        const cleanOcrText = rawOcr.replaceAll(/\n+/g, ' ').trim();
        addRewardDebugLog("OCR", `Read: ${cleanOcrText}`, "info");
        addRewardDebugLog("OCR2", namesCanvas ? `Names: ${namesRaw.replaceAll(/\n+/g, " ").trim()}` : "Names: (skipped - noisy mask)", "info");
        addRewardDebugLog("SCAN", `Items found: ${foundItems.length}`, foundItems.length > 0 ? "match" : "warn");

        if (foundItems.length > 0 && !this.detectionLocked) {
            foundItems.forEach(item => {
                const status = item.crafted ? "CRAFTED" : `${item.owned} OWNED`;
                addRewardDebugLog("ITEM", `${item.name} -> ${status}`, "match");
            });

            this.detectionLocked = true;
            this._recompensaLeida = true;
            this._recompensasEnMision = true;
            const gastada = RelicScreenService.tomaReliquiaElegida(true);
            if (gastada) globalThis.gastaReliquiaAbierta?.(gastada);
            ScannerModal.open(frame.toDataURL("image/jpeg", 0.85), foundItems, width, height, scale, rawOcr);
        }
    },

    rescataRecompensaParcial() {
        if (!this._recompensaParcial || !this._rewardFrameCvs) return;
        const p = this._recompensaParcial;
        this._recompensaParcial = null;
        this.abreRecompensas(this._rewardFrameCvs, p.dims, p);
    },

    anchoRejilla(width) {
        if (this.latchedContext === "ARCANES_CONSOLE") return Math.round(width * CONSOLE_ARCANES_GRID_WIDTH);
        return (/TRADE/.test(this.lastHeaderText || "") || esContextoArcanos(this.latchedContext))
            ? Math.round(width * ANCHO_REJILLA_TRADEO) : width;
    },

    async processInventoryGrid(snapshot, width, height, scale, anchoMax = width, contexto = this.latchedContext, busqueda = null, marco = null) {
        const reloj = cronometro("inventario");
        relojBadges.ms = 0; relojBadges.n = 0;
        if (this.detectionLocked) return;
        this.detectionLocked = true;

        try {
            const calibKey = `${width}x${height}`;
            let calibData = VisionService.detectGridAutoCalib(snapshot, width, height, anchoMax, contexto, !!busqueda?.texto && !!this._frameZoneCache?.zone);
            const reciennacida = !!calibData, cachePrevio = this._autoCalibCache;
            if (reciennacida) {
                this._autoCalibCache = { key: calibKey, calib: calibData };
            } else if (!calibData && this._autoCalibCache?.key === calibKey) {
                calibData = this._autoCalibCache.calib;
                console.log("[INV] Auto-grid sin señal en esta página — uso la rejilla de la anterior.");
            }

            if (!calibData) {
                const saved = globalThis.LiveCalibration?.getGrid() || null;
                if (saved && isImplausibleFallbackGrid(saved, width, height)) {
                    console.warn(`[INV] Calibración manual guardada implausible (zona ${saved.gridZone?.w}x${saved.gridZone?.h}, celda ${saved.cellW}x${saved.cellH} sobre frame ${width}x${height}) — descartada; se reintentará auto-grid.`);
                } else if (saved) {
                    calibData = saved;
                    console.log("[INV] Auto-grid sin señal este frame — usando calibración manual guardada.");
                }
            }

            const rejilla = calibData?.gridZone && { gridY: calibData.gridY ?? calibData.gridZone.y, cellH: calibData.cellH, rows: calibData.rows };
            if (!rejilla || (!reciennacida && !filasEnFase(VisionService.ultimasBandas, busqueda?.texto ? { ...rejilla, rows: 1 } : rejilla))) {
                console.warn(`[INV] Página saltada: ${rejilla ? "la rejilla no cae sobre los nombres" : "sin rejilla"} — se re-detecta.`);
                this._autoCalibCache = null;
                if (!busqueda?.texto || !this._frameZoneCache?.zone) this._frameZoneCache = null;
                this.detectionLocked = false;
                return;
            }

            const { gridZone } = calibData;

            let theme = this._temaCache?.key === calibKey ? this._temaCache.theme : null;
            if (!theme) {
                theme = VisionService.detectThemeFromSnapshot(
                    snapshot,
                    gridZone.x, gridZone.y, gridZone.w, gridZone.h
                );
                if (theme) this._temaCache = { key: calibKey, theme };
            }
            if (!theme) {
                theme = { name: "Neutral", r: 240, g: 240, b: 240, actualR: 240, actualG: 240, actualB: 240 };
                console.warn("[INV] Theme inconclusive — using neutral pseudo-theme (relics tab / tinted UI).");
            }
            console.log(`[INV] Theme detected: ${theme.name} (r:${theme.r} g:${theme.g} b:${theme.b})`);

            await cedeHilo(); reloj.fase("rejilla+tema");
            const ancla = VisionService.anclaPorChecks(snapshot, gridZone, { ...calibData, heredada: !reciennacida });
            const dx = ancla ? ancla.gridX - (calibData.gridX ?? gridZone.x) : 0, dy = ancla ? ancla.gridY - (calibData.gridY ?? gridZone.y) : 0;
            if (ancla && (Math.abs(dx) > calibData.cellW * 0.04 || Math.abs(dy) > calibData.cellH * 0.04)) {
                console.log(`[INV] fase por ✓ (${ancla.n} marcas): dx ${Math.round(dx)} dy ${Math.round(dy)}`);
                calibData = Object.assign(reciennacida ? calibData : { ...calibData }, { gridX: ancla.gridX }, filasPorArriba(VisionService.ultimasBandas, { gridY: ancla.gridY, cellH: calibData.cellH, rows: calibData.rows }));
            }
            const autoGrid = VisionService.buildAutoGrid(snapshot, gridZone, theme, calibData);
            if (!autoGrid || autoGrid.cellRects.length === 0) {
                console.warn("[INV] Auto-grid detection failed — inventory may not be visible or zone needs recalibration.");
                ScannerHUD.updateScrollStatus("done", 0);
                this.detectionLocked = false;
                return;
            }

            const { cellRects, cellW, cellH } = autoGrid;
            console.log(`[INV] Auto-grid: ${autoGrid.rows}r × ${autoGrid.cols}c, ${cellRects.length} cells`);

            ScannerHUD.updateScrollStatus("scanning");

            const debugCanvas = this._debugCvs ||= document.createElement("canvas");
            if (debugCanvas.width !== gridZone.w) debugCanvas.width = gridZone.w;
            if (debugCanvas.height !== gridZone.h) debugCanvas.height = gridZone.h;
            const dCtx = debugCanvas.getContext("2d", { willReadFrequently: true });
            dCtx.drawImage(snapshot, gridZone.x, gridZone.y, gridZone.w, gridZone.h, 0, 0, gridZone.w, gridZone.h);
            const zonaImg = gridZone.w > 0 && gridZone.h > 0 && dCtx.getImageData ? dCtx.getImageData(0, 0, gridZone.w, gridZone.h) : null;

            pintaRejilla(dCtx, gridZone, cellRects, cellW, cellH, autoGrid.rows);

            const agInfo = `AG ${calibData.auto ? "auto" : "manual"} ${autoGrid.rows}r×${autoGrid.cols}c cell ${cellW}×${cellH} zone ${gridZone.x},${gridZone.y} dy ${autoGrid.phaseShift || 0}${calibData.traceSummary?.halfPitchFixed ? " HPfix" : ""}`;
            this.lastRawOcrLog = [];
            this.lastRawOcrLog.push(`[AUTO-GRID] ${agInfo} · rowBands ${JSON.stringify(calibData.traceSummary?.rowBands || [])} · chain ${JSON.stringify(calibData.traceSummary?.chain || null)}`);
            const hud = this._frameZoneCache?.zone?.hud ?? -1;
            const badgesPagina = new Map();
            const badgeDe = (c, k = `r${c.r}c${c.c}`) =>
                badgesPagina.get(k) || badgesPagina.set(k, leeCantidadBadge(snapshot, c, cellW, cellH, theme)).get(k);
            const badges = async (r) => {
                let n = 0;
                for (const c of cellRects.filter((x) => x.r === r)) { await cedeHilo(); if (badgePlausible((await badgeDe(c)).raw)) n++; }
                return n;
            };
            const filaTapada = !isRankedArcanesContext(contexto) && !(calibData.deBusqueda && busqueda?.texto) && cellRects.some((c) => c.r === 1) && (await badges(0)) === 0
                && ((hud >= 0 && cellRects[0].sy + cellH * 0.04 < hud) || (await badges(1)) >= Math.ceil(autoGrid.cols / 2));
            const activeCells = cellRects.filter((cell) => !(filaTapada && cell.r === 0)).map(cell => ({ cell }));
            if (filaTapada) this.lastRawOcrLog.push(`[r0] SKIPPED (sin badges bajo el HUD, ${cellRects.length - activeCells.length} celdas)`);
            const scanStats = { cells: activeCells.length, matched: 0, relics: 0, empty: 0, unmatched: 0, none: 0, ownColor: 0 };
            const textSrcY = Math.round(cellH * 0.50);
            const textSrcH = Math.round(cellH * 0.48);

            console.log(`[INV] Preparadas ${activeCells.length} celdas activas; arrancando worker OCR...`);
            if (rejillaConClasico()) await OCRRepository.ensureWorkers(activeCells.length);
            const workers = OCRRepository.workers.filter(Boolean);
            console.log(`[INV] Workers OCR listos: ${workers.length}`);

            let pageNameColor = this._nameColorCache?.key === calibKey ? this._nameColorCache.color : null;
            if (pageNameColor) this.lastRawOcrLog.push(`[NAME-COLOR] rgb(${pageNameColor.join(",")})`);

            const pendingItems = [];
            const pendingArcanes = [];
            const arcanosSinLeer = [];

            const { drawResolved: drawResolvedCell, drawFailed: drawFailedCell } =
                createCellOverlay(dCtx, gridZone, cellW, cellH);

            const modoArcanos = esContextoArcanos(contexto);
            const [bandaY, bandaH] = (modoArcanos ? [BANDA_NOMBRE_ARCANO.y, BANDA_NOMBRE_ARCANO.h] : [0.56, 0.40]).map((f) => Math.round(cellH * f));
            const clave = (cell) => `r${cell.r}c${cell.c}`;
            const vacias = new Set(), reliquiasEn = new Map();
            const vaciasPrevias = new Set(), cacheHits = new Map(), huellasPorCelda = new Map();
            const ambitoCache = `${contexto}|${calibKey}|${theme.name}`;
            let lotePreciso = null;
            if (motorActivo() === MOTOR_PRECISO) {
                const tiras = [];
                for (const { cell } of activeCells) {
                    const k = clave(cell);
                    if (zonaImg && celdaVaciaPorBorde(zonaImg, cell.sx - gridZone.x, cell.sy - gridZone.y, cellW, cellH)) {
                        vaciasPrevias.add(k);
                        continue;
                    }
                    const huella = zonaImg ? huellaBandaNombre(zonaImg, cell.sx - gridZone.x, cell.sy - gridZone.y, cellW, cellH) : null;
                    if (huella) {
                        huellasPorCelda.set(k, huella);
                        const hit = this._celdaCache.busca(ambitoCache, huella);
                        if (hit) { cacheHits.set(k, hit); continue; }
                    }
                    tiras.push({ clave: k, sx: cell.sx, sy: cell.sy + bandaY, sw: cellW, sh: bandaH });
                }
                await cedeHilo();
                lotePreciso = tiras.length
                    ? await PaddleRepository.recognizeStripWords(snapshot, tiras, { columnas: tiras.length >= 6 ? 3 : tiras.length >= 2 ? 2 : 1 }).catch((e) => { console.warn("[Paddle] lote falló, voy celda a celda:", e); return null; })
                    : new Map();
            }

            const reconoceArcano = (ws) => emparejaArcano(ws.join(" "), this.tablaArcanos, (a, b) => OCRService.similarityOCR(a, b), globalThis.state?.visionSettings?.ocrLang);

            if (!this._arcanosDescartada && paginaArcanosBasura({ modoArcanos, reciennacida, calib: calibData, lote: lotePreciso, reconoce: reconoceArcano })) {
                console.warn("[ARC] Página descartada: rejilla anclada por color y casi nada casa con un arcano.");
                Object.assign(this, { _autoCalibCache: cachePrevio, _arcanosDescartada: true, autoScrollMuestra: null, fotosSinScroll: Math.min(this.fotosSinScroll, 2) });
                return;
            }
            this._arcanosDescartada = false;

            let eleccion = pageNameColor && Promise.resolve();
            const colorDeNombre = () => eleccion ||= (async () => {
                await cedeHilo();
                pageNameColor = await electPageNameColor(workers[0], snapshot, activeCells, cellW, textSrcY, textSrcH, theme, modoArcanos ? reconoceArcano : undefined)
                    || calibData?.nameColor || null;
                if (pageNameColor) this._nameColorCache = { key: calibKey, color: pageNameColor };
                this.lastRawOcrLog.push(`[NAME-COLOR] ${pageNameColor ? `rgb(${pageNameColor.join(",")})` : "ninguno — cada celda mide el suyo"}`);
            })();
            if (!lotePreciso) await colorDeNombre();

            const hdr = `${agInfo} · name ${pageNameColor ? `rgb(${pageNameColor.join(",")})` : "por celda"}`;
            dCtx.fillStyle = "rgba(0,0,0,0.72)";
            dCtx.fillRect(0, 0, dCtx.measureText(hdr).width + 160, 20);
            dCtx.fillStyle = pageNameColor ? `rgb(${pageNameColor.join(",")})` : "#ff5252";
            dCtx.font = "bold 13px monospace";
            dCtx.fillText(hdr, 6, 14);

            let cellIndex = 0;
            const runWorker = async (worker) => {
                while (cellIndex < activeCells.length) {
                    const task = activeCells[cellIndex++];
                    if (!task) break;
                    await cedeHilo();

                    console.log(`[INV] celda ${cellIndex}/${activeCells.length} (r${task.cell.r}c${task.cell.c})...`);

                    const { cell } = task;
                    let textCvs = null, ownColorUsed = false;
                    let ink = null;
                    const mascaraNombre = () => {
                        if (textCvs) return textCvs;
                        const m = cellNameMask(snapshot, cell, cellW, textSrcY, textSrcH, theme, pageNameColor);
                        textCvs = m.cvs; ink = m.ink; ownColorUsed = m.ownColor;
                        if (ownColorUsed) scanStats.ownColor++;
                        return textCvs;
                    };
                    const kCelda = clave(cell);
                    if (vaciasPrevias.has(kCelda)) {
                        scanStats.empty++;
                        this.lastRawOcrLog.push(`[r${cell.r}c${cell.c}] SKIPPED (empty)`);
                        vacias.add(kCelda);
                        dCtx.strokeStyle = "rgba(255, 255, 255, 0.04)";
                        dCtx.lineWidth = 1;
                        dCtx.strokeRect(cell.sx - gridZone.x + 2, cell.sy - gridZone.y + 2, cellW - 4, cellH - 4);
                        continue;
                    }
                    const cached = cacheHits.get(kCelda) || null;
                    const textoDelLote = cached ? cached.words : lotePreciso?.get(kCelda);
                    const loteManda = !!cached || (modoArcanos && !!lotePreciso?.has(kCelda));
                    if (!textoDelLote) {
                        if (!loteManda) mascaraNombre();
                        if (loteManda || !hasInk(ink)) {
                            scanStats.empty++;
                            this.lastRawOcrLog.push(`[r${cell.r}c${cell.c}] SKIPPED (empty)`);
                            vacias.add(clave(cell));
                            dCtx.strokeStyle = "rgba(255, 255, 255, 0.04)";
                            dCtx.lineWidth = 1;
                            dCtx.strokeRect(cell.sx - gridZone.x + 2, cell.sy - gridZone.y + 2, cellW - 4, cellH - 4);
                            continue;
                        }
                    }
                    let combinedText;
                    if (motorActivo() === MOTOR_PRECISO) {
                        if (textoDelLote) {
                            combinedText = textoDelLote;
                        } else {
                            const colorCvs = VisionService.cropColor(snapshot, cell.sx, cell.sy + bandaY, cellW, bandaH, 2);
                            try {
                                combinedText = await PaddleRepository.recognizeWords(colorCvs);
                            } catch (e) {
                                console.warn("[Paddle] fallo, cae a Tesseract:", e);
                                combinedText = await OCRService.extractCellText(worker, mascaraNombre());
                            }
                        }
                    } else {
                        combinedText = await OCRService.extractCellText(worker, mascaraNombre());
                    }

                    if (!combinedText) {
                        scanStats.none++;
                        this.lastRawOcrLog.push(`[r${cell.r}c${cell.c}] NONE`);
                        continue;
                    }

                    let logStr = `[r${cell.r}c${cell.c}] OCR: ${combinedText.join(" ")}`;

                    if (this._isRivenCellText(combinedText)) {
                        this.lastRawOcrLog.push(logStr + " || RIVEN (ignored in inventory grid)");
                        continue;
                    }

                    let relicText = combinedText, itemText = combinedText;
                    const readable = !this._isGarbledCellText(combinedText);
                    let arcaneMatch = (readable && modoArcanos) ? reconoceArcano(combinedText) : null;
                    let relicMatch = cached ? cached.relicMatch : ((readable && !modoArcanos) ? OCRService.getRelicMatch(combinedText) : null);
                    if (!cached && relicMatch && textoDelLote) {
                        const r = corrige56(relicMatch, PaddleRepository.palabrasDelLote(kCelda), PaddleRepository.recorteDelLote(kCelda), (n) => !!globalThis.state?.allRelicNames?.includes(n));
                        if (r.cambiado) { logStr += ` || 5/6 por glifo: ${r.nombre}`; relicMatch = r.nombre; }
                    }
                    let bestItem = (readable && !relicMatch && !modoArcanos) ? OCRService.getValidItemMatch(combinedText) : null;
                    let fallbackText = null;
                    const loteSeguro = loteManda || (!!textoDelLote && paddleConfiable(PaddleRepository.lineasDelLote?.(kCelda), combinedText));

                    if (!loteSeguro && !bestItem && !relicMatch && !arcaneMatch) {
                        await colorDeNombre();
                        const fallbackY = Math.floor(cellH * 0.73);
                        const fallbackH = Math.floor(cellH * 0.26);
                        const fullCellCvs = VisionService.cropThemeBinarized(snapshot, cell.sx, cell.sy + fallbackY, cellW, fallbackH, theme, pageNameColor);
                        fallbackText = await OCRService.extractCellText(worker, fullCellCvs);
                        if (fallbackText && fallbackText.length) {
                            logStr = `[r${cell.r}c${cell.c}] OCR (fallback): ${fallbackText.join(" ")}`;
                            if (this._isGarbledCellText(fallbackText)) fallbackText = null;
                        }
                        if (fallbackText && fallbackText.length) {
                            if (modoArcanos) {
                                arcaneMatch = reconoceArcano(fallbackText);
                                if (arcaneMatch) itemText = fallbackText;
                            } else {
                                relicMatch = OCRService.getRelicMatch(fallbackText);
                                if (relicMatch) {
                                    relicText = fallbackText;
                                } else {
                                    bestItem = OCRService.getValidItemMatch(fallbackText);
                                    if (bestItem) itemText = fallbackText;
                                }
                            }
                        }
                    }

                    if (!loteSeguro && !bestItem && !relicMatch && !arcaneMatch && pageNameColor && !ownColorUsed) {
                        const ownText = await readCellWithOwnColor(worker, snapshot, cell, cellW, textSrcY, textSrcH, theme);
                        if (ownText?.length && !this._isGarbledCellText(ownText)) {
                            if (modoArcanos) {
                                arcaneMatch = reconoceArcano(ownText);
                                if (arcaneMatch) itemText = ownText;
                            } else {
                                relicMatch = OCRService.getRelicMatch(ownText);
                                if (relicMatch) {
                                    relicText = ownText;
                                } else {
                                    bestItem = OCRService.getValidItemMatch(ownText);
                                    if (bestItem) itemText = ownText;
                                }
                            }
                            if (relicMatch || bestItem || arcaneMatch) {
                                scanStats.ownColor++;
                                logStr = `[r${cell.r}c${cell.c}] OCR (color propio): ${ownText.join(" ")}`;
                            }
                        }
                    }

                    if (!loteSeguro && !bestItem && !relicMatch && !arcaneMatch) {
                        const r = await readCellCuttingArt(worker, snapshot, cell, cellW, textSrcY, textSrcH, theme, pageNameColor, (ws) => !this._isGarbledCellText(ws), modoArcanos ? reconoceArcano : undefined);
                        if (r) {
                            if (modoArcanos) {
                                arcaneMatch = reconoceArcano(r.words);
                                if (arcaneMatch) itemText = r.words;
                            } else {
                                relicMatch = r.relicMatch; bestItem = r.bestItem; if (relicMatch) relicText = r.words; else itemText = r.words;
                            }
                            logStr = `[r${cell.r}c${cell.c}] OCR (sin arte, corte ${r.corte}): ${r.words.join(" ")}`;
                        }
                    }

                    if (!bestItem && !relicMatch && !arcaneMatch && motorActivo() !== MOTOR_PRECISO && globalThis.OCR_PADDLE_FALLBACK) {
                        const ty = Math.round(cellH * 0.50), th = Math.round(cellH * 0.48);
                        const colorCvs = VisionService.cropColor(snapshot, cell.sx, cell.sy + ty, cellW, th, 2);
                        try {
                            const pWords = await PaddleRepository.recognizeWords(colorCvs);
                            if (pWords) {
                                if (modoArcanos) {
                                    arcaneMatch = reconoceArcano(pWords);
                                    const huellaCelda = huellasPorCelda.get(kCelda);
                    if (!cached && textoDelLote && huellaCelda && (arcaneMatch || bestItem || relicMatch || loteSeguro)) {
                        this._celdaCache.guarda(ambitoCache, huellaCelda, { words: combinedText, relicMatch: relicMatch || null });
                    }

                    if (arcaneMatch) { combinedText = pWords; itemText = pWords; logStr += " [paddle]"; }
                                } else {
                                    relicMatch = OCRService.getRelicMatch(pWords);
                                    if (relicMatch) {
                                        relicText = pWords;
                                    } else {
                                        const pMatch = OCRService.getValidItemMatch(pWords);
                                        if (pMatch) { bestItem = pMatch; combinedText = pWords; itemText = pWords; logStr += " [paddle]"; }
                                    }
                                }
                            }
                        } catch (e) { console.warn("[Paddle fallback] error:", e); }
                    }

                    const huellaCelda = huellasPorCelda.get(kCelda);
                    if (!cached && textoDelLote && huellaCelda && (arcaneMatch || bestItem || relicMatch || loteSeguro)) {
                        this._celdaCache.guarda(ambitoCache, huellaCelda, { words: combinedText, relicMatch: relicMatch || null });
                    }

                    if (arcaneMatch) {
                        const qtyResult = await badgeDe(cell);
                        logStr += ` || ARCANE: ${arcaneMatch.name} || BDG: ${qtyResult.raw}`;
                        pendingArcanes.push({ cell, arcaneMatch, qtyResult, itemText, logStr });
                    } else if (bestItem) {
                        const qtyResult = await badgeDe(cell);

                        logStr += ` || BDG: ${qtyResult.raw}`;
                        pendingItems.push({ cell, bestItem, qtyResult, itemText, logStr });
                    } else if (relicMatch) {
                        scanStats.relics++;
                        const qtyResult = await badgeDe(cell);

                        const relicSrc = relicText === combinedText ? "1st-pass" : "fallback";
                        logStr += ` || RELIC (${relicSrc}): ${relicMatch} || BDG: ${qtyResult.raw}`;
                        this.lastRawOcrLog.push(logStr);

                        this.recordQtyVote(relicMatch, qtyResult, this.relicQtyVotes, this.sessionRelics);
                        reliquiasEn.set(clave(cell), relicMatch);

                        drawResolvedCell({
                            cell, name: relicMatch, qtyResult, text: relicText, accent: "#00e5ff",
                            qty: this.sessionRelics.get(relicMatch) ?? "?",
                        });
                    } else {
                        if (this._isRivenCellText(fallbackText)) {
                            this.lastRawOcrLog.push(logStr + " || RIVEN (ignored in inventory grid)");
                        } else {
                            if (modoArcanos) arcanosSinLeer.push(`r${cell.r}c${cell.c} "${combinedText ? combinedText.join(" ") : ""}"`);
                            scanStats.unmatched++;
                            this.lastRawOcrLog.push(logStr);
                            const relX = cell.sx - gridZone.x;
                            const relY = cell.sy - gridZone.y;
                            drawFailedCell({
                                cell, line2: `BDG: "Ø"`,
                                text: combinedText ? combinedText.join(" ") : "EMPTY",
                                status: readable ? "UNMATCHED CELL" : "GARBLED (UNREADABLE)",
                            });

                            const bandH = Math.round((cellH - 54) * 0.6);
                            dCtx.fillStyle = "#fff";
                            dCtx.fillRect(relX + 4, relY + 4, cellW - 8, bandH);
                            dCtx.drawImage(mascaraNombre(), relX + 4, relY + 4, cellW - 8, bandH);
                        }
                    }
                }
            };

            try {
                const workerPromises = [];
                const maxWorkers = lotePreciso ? 1 : workers.length;
                const activeWorkerCount = Math.min(maxWorkers, activeCells.length);
                for (let w = 0; w < activeWorkerCount; w++) {
                    workerPromises.push(runWorker(workers[w]));
                }
                await Promise.all(workerPromises);
                reloj.fase("celdas");
                const motorReal = lotePreciso ? "paddle" : `tesseract x${workers.length}`;
                reloj.fin(`${motorReal} · ${relojBadges.n} badges ${relojBadges.ms.toFixed(0)} ms`);

                if (esContextoArcanos(contexto)) {
                    const isRankedArcanes = isRankedArcanesContext(contexto);
                    const snapshotImg = isRankedArcanes
                        ? (snapshot.getContext("2d", { willReadFrequently: true })?.getImageData?.(0, 0, width, height) || null)
                        : null;
                    const arcanosList = [];
                    for (const pending of pendingArcanes) {
                        scanStats.matched++;
                        this.lastRawOcrLog.push(pending.logStr);
                        let rank = null;
                        if (isRankedArcanes) {
                            const maxRank = this.tablaArcanos?.[pending.arcaneMatch.slug]?.[2] ?? 5;
                            rank = snapshotImg ? readArcaneRank(snapshotImg, pending.cell, cellW, cellH, maxRank) : null;
                        }
                        arcanosList.push({
                            slug: pending.arcaneMatch.slug,
                            name: pending.arcaneMatch.name,
                            qty: pending.qtyResult.qty,
                            r: pending.cell.r,
                            c: pending.cell.c,
                            ...(isRankedArcanes ? { rank } : {}),
                        });
                        drawResolvedCell({
                            cell: pending.cell, qtyResult: pending.qtyResult, text: pending.itemText,
                            accent: "#ff00ff", name: pending.arcaneMatch.name, qty: pending.qtyResult.qty
                        });
                    }
                    console.log(`[ARC] ${arcanosList.length}/${activeCells.length} arcanos${arcanosSinLeer.length ? ` | sin leer: ${arcanosSinLeer.join(" · ")}` : ""}`);
                    const leidas = new Set(pendingArcanes.map((p) => clave(p.cell)));
                    const faltantes = activeCells.filter(({ cell }) => !leidas.has(clave(cell)));
                    if (arcanosList.length && faltantes.length) {
                        const m = marco || { x: 0, y: 0, w: width, h: height };
                        const enRango = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1;
                        const pares = faltantes.map(({ cell }) => ({
                            snap: { x: cell.sx / width, y: (cell.sy + bandaY) / height, w: cellW / width, h: bandaH / height },
                            vid: { x: (m.x + cell.sx) / m.w, y: (m.y + cell.sy + bandaY) / m.h, w: cellW / m.w, h: bandaH / m.h },
                        })).filter((p) => enRango(p.snap) && enRango(p.vid));
                        this._celdasSinLeer = pares.length
                            ? { tiras: pares.map((p) => p.vid), firma: firmaTexto(snapshot, pares.map((p) => p.snap)) }
                            : null;
                    } else {
                        this._celdasSinLeer = null;
                    }
                    this._pendienteFaltan = null;
                    if (arcanosList.length) this.onPaginaArcanos?.(arcanosList, contexto);
                } else {
                    const relicPage = scanStats.relics >= 3 && scanStats.relics >= 2 * pendingItems.length;
                    for (const pending of pendingItems) {
                        if (relicPage) {
                            scanStats.unmatched++;
                            this.lastRawOcrLog.push(`${pending.logStr} || DESCARTADO (página de reliquias): ${pending.bestItem.originalName}`);
                            drawFailedCell({
                                cell: pending.cell, text: pending.itemText.join(" "),
                                line2: `≠ ${pending.bestItem.originalName}`, status: "DISCARDED (RELIC PAGE)",
                            });
                            continue;
                        }
                        scanStats.matched++;
                        this.lastRawOcrLog.push(pending.logStr);
                        if (!DucatKioskService.noVota(pending.bestItem.originalName)) this.recordQtyVote(pending.bestItem.originalName, pending.qtyResult);
                        drawResolvedCell({
                            cell: pending.cell, qtyResult: pending.qtyResult, text: pending.itemText,
                            accent: "#00ff78",
                            name: pending.bestItem.originalName.replace(/Prime/gi, "").trim(),
                            qty: this.sessionInventory.get(pending.bestItem.originalName) ?? "?",
                        });
                    }

                    ScannerHUD.updateScrollStatus("done", this.sessionInventory.size + this.sessionRelics.size);
                    ScannerHUD.updateDetectedItems(this.sessionInventory, this.sessionRelics);
                    if (DucatKioskService.enKiosco) this.onPaginaKiosco?.();
                    BusquedaInventarioService.revisa(this, {
                        busqueda, contexto, filaTapada: filaTapada || Math.min(...cellRects.map((c) => c.sy)) > cellH * 0.1, filaParcial: !!calibData.deMemoria || !reciennacida, filas: autoGrid.rows, cols: autoGrid.cols, celdas: cellRects,
                        items: new Map(relicPage ? [] : pendingItems.map((p) => [clave(p.cell), p.bestItem.originalName])),
                        reliquias: reliquiasEn, vacias, lienzo: snapshot, cellW, cellH,
                    });
                }
                const expected = autoGrid.rows * autoGrid.cols;
                const fails = scanStats.unmatched + scanStats.none;
                const hasWarning = fails > 0 || scanStats.cells < expected;
                const summary = `cells ${scanStats.cells}/${expected} · match ${scanStats.matched}`
                    + ` · relic ${scanStats.relics} · empty ${scanStats.empty} · fail ${fails}`
                    + (scanStats.ownColor ? ` · own-color ${scanStats.ownColor}` : "")
                    + (autoGrid.phaseShift ? ` · dy ${autoGrid.phaseShift > 0 ? "+" : ""}${autoGrid.phaseShift}px` : "");
                this.lastRawOcrLog.push(`[SUMMARY] ${summary}`);
                DebugRecorder.record({ kind: "inventario", image: snapshot, overlay: debugCanvas, log: this.lastRawOcrLog, meta: { resumen: summary, rejilla: { rows: autoGrid.rows, cols: autoGrid.cols, cellW, cellH, zone: gridZone, dy: autoGrid.phaseShift || 0, auto: !!calibData.auto }, tema: theme?.name ?? theme ?? null, colorNombre: pageNameColor, hud, filaTapada, celdas: cellRects.map((c) => ({ r: c.r, c: c.c, sx: c.sx, sy: c.sy })) } });

                if (pageNameColor && scanStats.ownColor * 2 > scanStats.cells) {
                    console.warn(`[INV] El color de página rgb(${pageNameColor.join(",")}) falló en ${scanStats.ownColor}/${scanStats.cells} celdas — se descarta y se reelige.`);
                    this._nameColorCache = null;
                }

                const aciertos = scanStats.matched + scanStats.relics;
                const revision = busqueda?.texto ? { reDetectar: false, yaReintentado: this._gridReintentado } : revisaRejillaCacheada(aciertos, activeCells.length, this._gridReintentado);
                this._gridReintentado = revision.yaReintentado;
                if (revision.reDetectar) {
                    console.warn(`[INV] Solo ${aciertos}/${activeCells.length} celdas casaron — invalidando auto-grid, zona de recorte, color de nombre y tema.`);
                    this._autoCalibCache = null;
                    this._nameColorCache = null;
                    this._zonaDeLista = this._frameZoneCache = null;
                    this._temaCache = null;
                    this._celdaCache.limpia();
                }

                this.debugHistory.unshift({
                    time: horaDeRegistro(),
                    img: ScannerHUD.isDebugOpen() ? debugCanvas.toDataURL("image/jpeg", 0.6) : null,
                    log: [...this.lastRawOcrLog],
                    summary,
                    warning: hasWarning
                });
                if (this.debugHistory.length > 10) this.debugHistory.length = 10;
                if (ScannerHUD.isDebugOpen() && ScannerHUD.updateDebugHistory) {
                    ScannerHUD.updateDebugHistory(this.debugHistory);
                    this.lastDebugUpdate = Date.now() + 5000;
                }
            } catch (e) {
                console.error("[INV] Grid processing failed:", e);
                ScannerHUD.updateScrollStatus("done", this.sessionInventory.size + this.sessionRelics.size);
            } finally {
                this.detectionLocked = false;
            }

        } finally {
            this.detectionLocked = false;
        }
    },

    _isGarbledCellText(words) { return isGarbledCellText(words); },

    _isRivenCellText(words) {
        if (!words || !words.length) return false;
        const t = words.join(" ").toUpperCase();
        if (t.includes("RIVEN")) return true;
        return t.includes("MOD") && /RIFLE|PISTOL|SHOTGUN|SNIPER|MELEE|ARCHGUN|KITGUN/.test(t);
    },

};

function horaDeRegistro() {
    return fmtFecha(Date.now(), { hour: "numeric", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function clearRewardDebugLogs() {
    const container = document.getElementById("rewards-raw-ocr-content");
    if (container) container.innerHTML = "";
}

function addRewardDebugLog(tag, msg, type = "info") {
    const parent = document.getElementById("rewards-dbg-text");
    const container = document.getElementById("rewards-raw-ocr-content");
    if (!parent || !container || parent.classList.contains("hidden")) return;

    const entry = document.createElement("div");
    const colors = { info: "#ff9800", match: "#00ff78", warn: "#f1c40f" };

    entry.innerHTML = `
        <span style="color:#555;">[${horaDeRegistro()}]</span>
        <span style="color:${colors[type]}; font-weight:bold;">${escapeHTML(tag).toUpperCase()}</span>
        <span style="color:#eee;">${escapeHTML(msg)}</span>
    `;

    container.appendChild(entry);
    parent.scrollTop = parent.scrollHeight;
}