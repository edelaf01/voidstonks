import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML } from "../ui_components.js";
import { costesCicloHtml, combinarOverlay, combinarCartaHtml, datosDeCiclo, objetivoFusionHtml, NEG_INOFENSIVOS } from "./ui_riven_cycling.js";
import { objetivoFusion, fijaObjetivoFusion } from "../../utils/rivens/riven_objetivo_fusion.js";
import { claveStat, tipoDeArma, esFusionado } from "../../utils/rivens/riven_cycling.js";
import { pesoDeFusionado } from "../../utils/rivens/riven_weights.js";
import { rotuloBanda, rotuloConfianza } from "../../utils/rivens/riven_tooltips.js";
import { nivelesDelArma } from "./ui_riven_appraisal.js";
import { avisa, escucha } from "../../utils/ganchos.js";
import { rivenFingerprint } from "../../utils/rivens/riven_naming.js";
import { encodeRivenHash } from "../../utils/riven_link.js";
import { copiarEnlaceRiven } from "../../utils/deeplinks.js";

const PLAT = '<span class="plat-icon-inline" aria-hidden="true"></span>';
const UMBRAL_CONFIANZA_ENLACE = 0.8;

export const RivenScannerHUD = {
    container: null,
    lastL: null,
    lastR: null,
    lastCapture: null,
    lastTasadoHuella: null,
    lastTasadoEn: 0,
    _tasacionCache: null,
    _ultimaCaptura: null,
    _cierres: 0,

    init() {
        if (this.container) return;

        this.container = document.createElement("div");
        this.container.id = "riven-appraisal-hud";
        this.container.style.cssText = `
            display: none;
            position: fixed;
            top: 60px;
            right: 20px;
            width: 320px;
            z-index: 2147483647;
            font-family: "Segoe UI", system-ui, sans-serif;
            user-select: none;
            color: #e0e0e0;
        `;
        document.body.appendChild(this.container);
        globalThis.RivenScannerHUD = this;

        this._initDragEvents();
        escucha("overlay-riven", (accion) => {
            const [clave, valor] = String(accion).split(":");
            if (clave === "fusion") this.fijaFusion(valor, true).catch(console.warn);
        });
    },

    async fijaFusion(valor, alternar = false) {
        const arma = (this.lastL || this.lastR)?.weaponName;
        if (!arma) return;
        const indice = valor === "" || valor == null ? null : Number(valor);
        fijaObjetivoFusion(arma, alternar && indice === objetivoFusion(arma) ? null : indice);
        if (this.lastL && this.lastR) await this._renderComparison(this.lastL, this.lastR);
        else await this._renderSingle(this.lastL || this.lastR);
    },

    toggleCollapse() {
        if (!this.container) return;
        const body = this.container.querySelector(".riven-hud-body");
        if (body) {
            body.style.display = body.style.display === "none" ? "block" : "none";
            const t = TEXTS[state.currentLang]?.rivenHud || TEXTS.en.rivenHud;
            const label = body.style.display === "none" ? t.expand : t.collapse;
            this.container.querySelectorAll("[data-hud-collapse]").forEach((btn) => {
                btn.setAttribute("aria-label", label);
                btn.title = label;
            });
        }
    },

    _initDragEvents() {
        // drag with translate3d: moving left/top reflows the blurred panel on every move
        let dragging = false;
        let startX = 0, startY = 0;
        let baseLeft = 0, baseTop = 0;
        let curX = 0, curY = 0;
        let rafId = null;

        const onFrame = () => {
            rafId = null;
            if (!dragging) return;
            this.container.style.transform = `translate3d(${curX - startX}px, ${curY - startY}px, 0)`;
        };
        const schedule = () => { if (rafId === null) rafId = requestAnimationFrame(onFrame); };

        const start = (clientX, clientY, target) => {
            const handle = target && target.closest && target.closest(".riven-hud-header");
            if (!handle || (target.classList && target.classList.contains("close-btn"))) return false;
            const rect = this.container.getBoundingClientRect();
            baseLeft = rect.left; baseTop = rect.top;
            startX = curX = clientX; startY = curY = clientY;
            this.container.style.left = baseLeft + "px";
            this.container.style.top = baseTop + "px";
            this.container.style.right = "auto";
            this.container.style.willChange = "transform";
            dragging = true;
            handle.style.cursor = "grabbing";
            return true;
        };
        const move = (clientX, clientY) => {
            if (!dragging) return;
            curX = clientX; curY = clientY;
            schedule();
        };
        const end = () => {
            if (!dragging) return;
            dragging = false;
            this.container.style.left = (baseLeft + (curX - startX)) + "px";
            this.container.style.top = (baseTop + (curY - startY)) + "px";
            this.container.style.transform = "";
            this.container.style.willChange = "";
            const handle = this.container.querySelector(".riven-hud-header");
            if (handle) handle.style.cursor = "grab";
        };

        this.container.addEventListener("mousedown", (e) => { if (start(e.clientX, e.clientY, e.target)) e.preventDefault(); });
        document.addEventListener("mousemove", (e) => move(e.clientX, e.clientY));
        document.addEventListener("mouseup", end);
        this.container.addEventListener("touchstart", (e) => {
            const t = e.touches[0];
            if (t && start(t.clientX, t.clientY, e.target)) e.preventDefault();
        }, { passive: false });
        document.addEventListener("touchmove", (e) => {
            if (!dragging) return;
            const t = e.touches[0];
            if (t) { move(t.clientX, t.clientY); e.preventDefault(); }
        }, { passive: false });
        document.addEventListener("touchend", end);
    },

    estaOculto() {
        return !this.container || this.container.style.display === "none";
    },

    _huella(parsedL, parsedR) {
        if (!parsedL && !parsedR) return null;
        return parsedL && parsedR
            ? `${rivenFingerprint(parsedL)}||${rivenFingerprint(parsedR)}`
            : rivenFingerprint(parsedL || parsedR);
    },

    _puedeReutilizarTasacion(parsedL, parsedR, huella) {
        const c = this._tasacionCache;
        if (!c || !huella || huella !== this.lastTasadoHuella || c.huella !== huella) return false;
        if (Date.now() - this.lastTasadoEn >= 10000) return false;
        const mismoSlot = (a, b) => (!a && !b) || (!!a && !!b
            && (a.rolls === null || b.rolls === null || a.rolls === b.rolls)
            && a.stats.every((x) => b.stats.some((y) => x.name === y.name && x.isPositive === y.isPositive
                && Math.abs(Math.abs(x.value) - Math.abs(y.value)) <= Math.max(0.6, 0.01 * Math.abs(x.value)))));
        if (parsedL && parsedR) return !!c.comparison && mismoSlot(parsedL, c.l) && mismoSlot(parsedR, c.r);
        return c.appraisal !== undefined && mismoSlot(parsedL || parsedR, c.card);
    },

    dismiss() {
        this._cierres++;
        if (this.container) {
            this.container.style.display = "none";
        }
        avisa("riven", null);
        if (this.lastL || this.lastR) {
            this.lastTasadoHuella = this._huella(this.lastL, this.lastR);
            this.lastTasadoEn = Date.now();
        }
        this.lastL = null;
        this.lastR = null;
        this.lastCapture = null;
    },

    cierraManual() {
        this.dismiss();
        this.lastTasadoHuella = null;
        this._tasacionCache = null;
        if (globalThis.ScannerService) {
            globalThis.ScannerService.lastParsedL = null;
            globalThis.ScannerService.lastParsedR = null;
            globalThis.ScannerService.lastHashL = null;
        }
    },

    async repinta(parsedL, parsedR) {
        this.init();
        const cierres = this._cierres;
        this.lastL = parsedL;
        this.lastR = parsedR;
        if (this._tasacionCache) {
            this._tasacionCache.huella = this._huella(parsedL, parsedR);
            this.lastTasadoHuella = this._tasacionCache.huella;
            if (parsedL && parsedR) { this._tasacionCache.l = parsedL; this._tasacionCache.r = parsedR; }
            else this._tasacionCache.card = parsedL || parsedR;
        }
        if (parsedL && parsedR) {
            await this._renderComparison(parsedL, parsedR, this._tasacionCache?.comparison || null);
        } else {
            const activeCard = parsedL || parsedR;
            if (!activeCard) return;
            await this._renderSingle(activeCard, this._tasacionCache?.appraisal !== undefined ? this._tasacionCache : null);
        }
        if (cierres !== this._cierres) return;
        this.container.style.display = "block";
    },

    async show(parsedL, parsedR, captura) {
        this.init();
        const cierres = this._cierres;
        const huella = this._huella(parsedL, parsedR);
        this._ensureHistory((parsedL || parsedR)?.weaponName);
        const reutiliza = this._puedeReutilizarTasacion(parsedL, parsedR, huella);
        this.lastL = parsedL;
        this.lastR = parsedR;
        this.lastCapture = captura || (reutiliza ? this._ultimaCaptura : null);
        if (captura) this._ultimaCaptura = captura;

        let renderInfo = null;
        if (parsedL && parsedR) {
            renderInfo = await this._renderComparison(parsedL, parsedR, reutiliza ? this._tasacionCache.comparison : null);
        } else {
            const activeCard = parsedL || parsedR;
            if (!activeCard) return;
            renderInfo = await this._renderSingle(activeCard, reutiliza ? this._tasacionCache : null);
        }

        if (cierres !== this._cierres || this.lastL !== parsedL || this.lastR !== parsedR) return;
        const estabaOculto = this.estaOculto();
        this.container.style.display = "block";
        const handle = this.container.querySelector(".riven-hud-header");
        if (handle) handle.style.cursor = "grab";
        const arma = (parsedL || parsedR)?.weaponName;
        const histActual = state.hudWeaponHistory;
        const necesitaRepintar = estabaOculto && renderInfo && histActual !== renderInfo.histUsado && !histActual?.loading
            && (renderInfo.histLoading || (histActual?.weaponName === arma && !!histActual?.data?.length));
        if (necesitaRepintar) {
            if (parsedL && parsedR) await this._renderComparison(parsedL, parsedR);
            else await this._renderSingle(parsedL || parsedR);
        }
    },

    async _ensureHistory(weaponName) {
        if (!weaponName) return;
        const actual = state.hudWeaponHistory;
        const mismoArma = actual?.weaponName === weaponName;
        if (mismoArma && !actual.loading && actual.data) return;
        const deLaFicha = state.currentWeaponHistory;
        if (deLaFicha?.weaponName === weaponName && !deLaFicha.loading && deLaFicha.data) {
            state.hudWeaponHistory = deLaFicha;
            this._tasacionCache = null;
            return;
        }
        if (mismoArma && (actual.loading || (actual.falloEn != null && Date.now() - actual.falloEn < 30000))) return;
        const pedido = { weaponName, data: [], loading: true };
        state.hudWeaponHistory = pedido;
        try {
            const { fetchWeaponHistory } = await import("../../repositories/riven.repository.js");
            const data = await fetchWeaponHistory(weaponName);
            if (state.hudWeaponHistory !== pedido) return;
            state.hudWeaponHistory = { weaponName, data: data || [], loading: false };
            if (data?.length && this._tasacionCache) this._tasacionCache = null;
        } catch (e) {
            console.warn("[HUD] no se pudo cargar el historial de " + weaponName, e);
            if (state.hudWeaponHistory !== pedido) return;
            state.hudWeaponHistory = { weaponName, data: null, loading: false, falloEn: Date.now() };
        }
        const stillShown = this.lastL?.weaponName === weaponName || this.lastR?.weaponName === weaponName;
        if (stillShown && this.container && !this.estaOculto()) {
            if (this.lastL && this.lastR) await this._renderComparison(this.lastL, this.lastR);
            else if (this.lastL || this.lastR) await this._renderSingle(this.lastL || this.lastR);
        }
    },

    toggleCapture() {
        if (!this.container) return;
        const cap = this.container.querySelector(".hud-capture");
        if (cap) {
            const img = cap.querySelector("img");
            if (img && !img.getAttribute("src") && this.lastCapture) img.src = this.lastCapture.toDataURL("image/png");
            cap.style.display = cap.style.display === "none" ? "block" : "none";
        }
    },

    downloadCapture() {
        if (!this.lastCapture) return;
        const a = document.createElement("a");
        a.href = this.lastCapture.toDataURL("image/png");
        a.download = `riven_capture_${Date.now()}.png`;
        a.click();
    },

    _statDesirability(meta, name, isPositive) {
        if (!meta) return null;
        const nl = (name || "").toLowerCase();
        const typeIdx = tipoDeArma(meta.t);
        const clave = claveStat(name, typeIdx);
        const match = (m) => {
            // scanner reads "Crit Chance" and the meta says "Critical Chance"
            if (clave) return claveStat(m, typeIdx) === clave;
            const ml = (m || "").toLowerCase();
            if (ml === "damage") return nl === "damage" || nl.includes("base damage") || nl.includes("melee damage");
            return nl.includes(ml) || ml.includes(nl);
        };
        if (!isPositive) {
            const brick = (Array.isArray(meta.pos) && meta.pos.some(match)) || (Array.isArray(meta.midPos) && meta.midPos.some(match));
            if (brick) return { label: "BRICK", color: "#ff4d4d" };
            const harmless = (Array.isArray(meta.neg) && meta.neg.some(match))
                || NEG_INOFENSIVOS.some(match);
            if (harmless) return { label: "NEG OK", color: "#00d18f" };
            return { label: "NEG", color: "#ff8c00" };
        }
        const fusionado = esFusionado(name, typeIdx);
        let w = fusionado ? pesoDeFusionado(name, meta.name, meta.t, meta.dynamic_weights) : null;
        if (fusionado && w === null) w = 0.1;
        if (w === null && meta.dynamic_weights) {
            const k = Object.keys(meta.dynamic_weights).find(match);
            if (k) w = parseFloat(meta.dynamic_weights[k]);
        }
        if (w === null || isNaN(w)) {
            if (Array.isArray(meta.pos) && meta.pos.some(match)) w = 0.9;
            else if (Array.isArray(meta.midPos) && meta.midPos.some(match)) w = 0.5;
            else w = 0.1;
        }
        if (w >= 0.70) return { label: "TOP", color: "#00ff88" };
        if (w >= 0.40) return { label: "GOOD", color: "#00e5ff" };
        if (w >= 0.15) return { label: "MID", color: "#a879ec" };
        return { label: "WEAK", color: "#ff6b6b" };
    },

    _cicloDatos(riven, meta) {
        if (!meta || !riven?.stats?.length) return null;
        const tipo = meta.t || state.weaponMap?.[riven.weaponName]?.t;
        return datosDeCiclo({ ...riven, tipo, arma: nivelesDelArma(meta, riven.weaponName, tipo) });
    },

    _cicloHtml(riven, meta, isEs, rotulo = "") {
        const datos = this._cicloDatos(riven, meta);
        return datos ? costesCicloHtml({ ...datos, isEs, rotulo, breve: true }) : "";
    },

    _combinarOverlay(riven, meta, isEs) {
        if (!riven?.stats?.length) return null;
        const datos = this._cicloDatos(riven, meta)
            || { stats: riven.stats, rolls: riven.rolls, tipo: state.weaponMap?.[riven.weaponName]?.t };
        return combinarOverlay({ ...datos, isEs, objetivo: objetivoFusion(riven.weaponName) });
    },

    async _renderSingle(riven, tasacion = null) {
        const cierres = this._cierres;
        const turno = (this._renderSeq = (this._renderSeq || 0) + 1);
        let histUsado = state.hudWeaponHistory;
        if (this.container) this.container.style.width = "min(330px, calc(100vw - 16px))";
        const isEs = state.currentLang === "es";
        const t = TEXTS[state.currentLang]?.rivenHud || TEXTS.en.rivenHud;
        const F = await import("./ui_riven_hud_filas.js");

        let appraisal = tasacion ? tasacion.appraisal : null;
        if (!tasacion) {
            const { appraiseParsedRiven } = await import("../../services/rivens/riven_appraisal.service.js");
            histUsado = state.hudWeaponHistory;
            appraisal = appraiseParsedRiven(riven.weaponName, riven.stats);
        }
        const meta = appraisal?.meta;
        let heroHtml = "";
        let metricsHtml = "";
        const espejo = { arma: riven.weaponName };
        let _bq = tasacion ? tasacion.mlBand : null;
        let _tr = tasacion ? (tasacion.tasacion || tasacion.appraisal?.prediction?.tasacion || null) : null;
        let _g = tasacion ? tasacion.grade : null;
        let histLoading = false;

        if (appraisal) {
            const tiers = appraisal.tiers;
            const prediction = appraisal.prediction;

            let mlChip = "";
            let gradeHero = "";

            if (!tasacion) {
                try {
                    const ML = await import("../../utils/rivens/riven_ml.js");
                    const itemAttributes = appraisal?.itemAttributes || [];
                    const _w = meta || { name: riven.weaponName };
                    _tr = await ML.tasarRiven(_w, itemAttributes, meta, riven.rolls || 0, appraisal?.prediction?.adjustedScore);
                    _bq = _tr.banda;
                    prediction.mlEstimate = _tr.precio;
                    prediction.mlBand = _bq;
                    prediction.tasacion = _tr;
                    _g = await ML.gradeRiven(riven.weaponName, riven.stats);
                } catch (e) { console.warn("[ML hud] error:", e); }
            }

            const _vp = _tr && _tr.precio > 0
                ? { valor: _tr.precio, min: _tr.horquilla[0], max: _tr.horquilla[1] }
                : { valor: prediction.estimatedValue, min: prediction.suggestedMin, max: prediction.suggestedMax };
            Object.assign(espejo, _vp);

            if (_tr) {
                const [_lo, _hi] = _tr.horquilla;
                const _warn = _tr.confianza === "baja" ? " !" : "";
                const _textoAviso = TEXTS[state.currentLang].rivenAvisoBanda[_bq?.aviso];
                const _aviso = _textoAviso ? ` · ${_textoAviso}` : "";
                const _mlTitle = `${rotuloBanda(_tr.fuente, isEs).largo}: ~${_tr.precio} (${_lo}–${_hi}) · ${rotuloConfianza(_tr.confianza, _tr.n, _tr.fecha, isEs)}${_aviso}`;
                mlChip = `
                    <div class="hud-chip ml" title="${_mlTitle}">
                        <span>${rotuloBanda(_tr.fuente, isEs).corto}${_warn}</span>
                        <strong>~${_tr.precio}${PLAT}</strong>
                        <em>(${_lo}–${_hi})</em>
                    </div>
                `;
            }
            if (_g) {
                Object.assign(espejo, { grado: _g.grade, score: _g.score });
                const _gc = _g.grade === "S" ? "#ffd700" : _g.grade === "A" ? "#ff8c00" : _g.grade === "B" ? "#00e5ff" : _g.grade === "C" ? "#a879ec" : "#ff4d4d";
                gradeHero = `<span class="hud-cab-grado" style="--gc:${_gc};" title="${t.gradeWeaponTitle}"><b>${_g.grade}</b>${_g.score}/100</span>`;
            }

            histLoading = !!(state.hudWeaponHistory?.weaponName === riven.weaponName && state.hudWeaponHistory.loading);
            const histHint = histLoading
                ? `<span title="${t.histUpdating}" style="cursor:help;"> ⏳</span>`
                : "";
            heroHtml = `
                <div class="hud-cab" title="${t.valueTitle}">
                    <span class="lbl">${t.value}${histHint}</span>
                    <strong class="val">${_vp.valor}${PLAT}</strong>
                    <span class="rango">${_vp.min}–${_vp.max}${PLAT}</span>
                    ${gradeHero}
                </div>
            `;

            metricsHtml = `
                <div class="hud-metrics-row">
                    <div class="hud-chip" title="${t.trashTitle}"><span>${t.trash}</span><strong>~${tiers.trash}${PLAT}</strong></div>
                    <div class="hud-chip" title="${t.goodTitle}"><span>${t.good}</span><strong>~${tiers.goodReroll}${PLAT}</strong></div>
                    <div class="hud-chip" title="${t.godrollTitle}"><span>GODROLL</span><strong>~${tiers.godroll}${PLAT}</strong></div>
                    ${mlChip}
                    <div class="hud-chip score" title="${t.rollScoreTitle}"><span>${t.rollScore}</span><strong>${prediction.adjustedScore}/100</strong></div>
                </div>
            `;
        }

        if (cierres !== this._cierres || turno !== this._renderSeq) return null;
        if (!tasacion && state.hudWeaponHistory === histUsado) {
            const huella = this._huella(riven, null);
            this._tasacionCache = { huella, card: riven, appraisal, mlBand: _bq, tasacion: _tr, grade: _g };
            this.lastTasadoHuella = huella;
            this.lastTasadoEn = Date.now();
        }

        const combinar = this._combinarOverlay(riven, meta, isEs);
        const filas = F.filasTasacion(riven, meta, isEs);
        const statsHtml = filas.map(F.filaStatHtml).join("");

        const title = riven.rivenName || (riven.weaponName ? `${riven.weaponName} Riven` : "Unknown Riven");
        const rollsInfo = riven.rolls !== null ? `<span class="rolls-badge">${riven.rolls} ROLLS</span>` : "";

        const actionBtnHtml = `
            <button class="action-btn primary" onclick="globalThis.RivenScannerHUD.openCalculator(0)" style="
                flex: 1;
                width: auto;
                min-width: 0;
                border-color: rgba(255, 215, 0, 0.3);
                color: #ffd700;
                background: rgba(255, 215, 0, 0.05);
            ">
                ${t.openAppraisal}
            </button>
            ${this._copyLinkBtnHtml(riven, 0, t, true)}
        `;

        const capBtnHtml = this.lastCapture
            ? `<button class="hud-cap-btn" title="${t.captured}" onclick="globalThis.RivenScannerHUD.toggleCapture()">IMG</button>`
            : "";
        const cropImgHtml = this.lastCapture ? `
            <div class="hud-capture" style="display: none; position: relative; margin-bottom: 10px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.08); box-shadow: inset 0 0 20px rgba(0,0,0,0.8);">
                <img alt="" style="width: 100%; display: block; filter: contrast(1.15) brightness(1.05);" />
                <div style="position: absolute; top: 8px; left: 8px; background: rgba(0,0,0,0.7); color: #fff; padding: 2px 6px; font-size: 0.65em; border-radius: 3px; border: 1px solid rgba(255,255,255,0.15); font-family: monospace; letter-spacing: 0.5px;">${t.captured}</div>
            </div>
        ` : "";

        this.container.innerHTML = `
            <div class="riven-hud-card">
                <div class="riven-hud-header" ondblclick="globalThis.RivenScannerHUD.toggleCollapse()">
                    <span class="dot"></span>
                    <span class="title">${t.detected}</span>
                    <div style="margin-left: auto; display: flex; gap: 4px;">
                        <button class="close-btn" style="width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.1); border: none; border-radius: 4px; color: white; cursor: pointer;" data-hud-collapse aria-label="${escapeHTML(t.collapse)}" title="${escapeHTML(t.collapse)}" onclick="globalThis.RivenScannerHUD.toggleCollapse()">_</button>
                        <button type="button" class="close-btn" aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" style="width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; background: rgba(255,50,50,0.2); border: none; border-radius: 4px; color: white; cursor: pointer;" onclick="globalThis.RivenScannerHUD.cierraManual()">✕</button>
                    </div>
                </div>
                <div class="riven-hud-body">
                    ${heroHtml}

                    <div class="riven-weapon-row">
                        <span class="weapon-name" title="${escapeHTML(title)}">${escapeHTML(title)}</span>
                        <span style="display:flex; gap:6px; align-items:center;">${rollsInfo}${capBtnHtml}</span>
                    </div>

                    ${cropImgHtml}

                    <div class="riven-hud-stats-list">
                        ${statsHtml}
                    </div>
                    ${combinarCartaHtml(combinar)}

                    ${metricsHtml}

                    ${this._cicloHtml(riven, meta, isEs)}
                    ${objetivoFusionHtml(combinar, isEs)}

                    <div class="riven-hud-actions" style="display: flex; gap: 6px;">
                        ${actionBtnHtml}
                    </div>
                </div>
            </div>
        `;
        avisa("riven", { tipo: "tirada", datos: {
            ...espejo, stats: filas.map(F.statOverlay),
            combinar,
            rotulos: { valor: t.value, grado: t.grade, tirada: TEXTS[state.currentLang].scannerHUD.rivenColRoll },
        } });
        return { histUsado, histLoading };
    },

    async _renderComparison(rollA, rollB, comparisonGuardada = null) {
        const cierres = this._cierres;
        const turno = (this._renderSeq = (this._renderSeq || 0) + 1);
        const histUsado = state.hudWeaponHistory;
        let comparison = comparisonGuardada;
        if (!comparison) {
            const { RivenOCRService } = await import("../../services/rivens/riven_ocr.service.js?v=3");
            comparison = await RivenOCRService.compareRolls(rollA, rollB);
        }

        if (cierres !== this._cierres || turno !== this._renderSeq) return null;
        if (!comparison) {
            return await this._renderSingle(rollA);
        }

        const { getMetaStats } = await import("../../services/rivens/riven_market.service.js?v=1.9");
        const F = await import("./ui_riven_hud_filas.js");
        if (cierres !== this._cierres || turno !== this._renderSeq) return null;

        if (!comparisonGuardada && state.hudWeaponHistory === histUsado) {
            const huella = this._huella(rollA, rollB);
            this._tasacionCache = { huella, l: rollA, r: rollB, comparison };
            this.lastTasadoHuella = huella;
            this.lastTasadoEn = Date.now();
        }

        const meta = getMetaStats(rollA.weaponName) || getMetaStats(rollB.weaponName);
        const isEs = state.currentLang === "es";

        const filasAB = [rollA, rollB].map((r) => F.filasTasacion(r, meta, isEs));
        const formatRollStats = (i) => filasAB[i].map(F.filaStatHtml).join("");

        const combinarAB = [rollA, rollB].map((r) => this._combinarOverlay(r, meta, isEs));
        const t = TEXTS[state.currentLang]?.rivenHud || TEXTS.en.rivenHud;

        if (this.container) this.container.style.width = "min(460px, calc(100vw - 16px))";

        const actionBtnHtml = `
            <div class="riven-hud-action-col">
                <button class="action-btn" onclick="globalThis.RivenScannerHUD.openCalculator(0)" style="border-color: rgba(255, 215, 0, 0.3); color: #ffd700; background: rgba(255, 215, 0, 0.05);">
                    ${t.gradeActual}
                </button>
                ${this._copyLinkBtnHtml(rollA, 0, t)}
            </div>
            <div class="riven-hud-action-col">
                <button class="action-btn primary" onclick="globalThis.RivenScannerHUD.openCalculator(1)" style="border-color: rgba(0, 229, 255, 0.3); color: #00e5ff; background: rgba(0, 229, 255, 0.05);">
                    ${t.gradeNuevo}
                </button>
                ${this._copyLinkBtnHtml(rollB, 1, t)}
            </div>
        `;

        const capBtnHtml = this.lastCapture
            ? `<button class="hud-cap-btn" title="${t.sideCurrent} / ${t.sideNew}" onclick="globalThis.RivenScannerHUD.toggleCapture()">IMG</button>`
            : "";
        const cropImgHtml = this.lastCapture ? `
            <div class="hud-capture" style="display: none; position: relative; margin-bottom: 10px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(0, 229, 255, 0.08); box-shadow: inset 0 0 20px rgba(0,0,0,0.8);">
                <img alt="" style="width: 100%; display: block; filter: contrast(1.15) brightness(1.05);" />
                <div style="position: absolute; top: 8px; left: 8px; background: rgba(0,0,0,0.75); color: #fff; padding: 2px 6px; font-size: 0.65em; border-radius: 3px; border: 1px solid rgba(255,255,255,0.15); font-family: monospace; letter-spacing: 0.5px;">${t.sideCurrent}</div>
                <div style="position: absolute; top: 8px; right: 8px; background: rgba(0, 229, 255, 0.85); color: #000; padding: 2px 6px; font-size: 0.65em; border-radius: 3px; font-weight: bold; font-family: monospace; letter-spacing: 0.5px;">${t.sideNew}</div>
            </div>
        ` : "";

        this.container.innerHTML = `
            <div class="riven-hud-card comparison">
                <div class="riven-hud-header" ondblclick="globalThis.RivenScannerHUD.toggleCollapse()">
                    <span class="dot comp"></span>
                    <span class="title">${t.compareTitle}</span>
                    <div style="margin-left: auto; display: flex; gap: 4px;">
                        <button class="close-btn" style="width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; background: rgba(0, 229, 255, 0.1); border: none; border-radius: 4px; color: #00e5ff; cursor: pointer;" data-hud-collapse aria-label="${escapeHTML(t.collapse)}" title="${escapeHTML(t.collapse)}" onclick="globalThis.RivenScannerHUD.toggleCollapse()">_</button>
                        <button type="button" class="close-btn" aria-label="${escapeHTML((TEXTS[state.currentLang] || TEXTS.en).toastClose)}" style="width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; background: rgba(255,50,50,0.2); border: none; border-radius: 4px; color: white; cursor: pointer;" onclick="globalThis.RivenScannerHUD.cierraManual()">✕</button>
                    </div>
                </div>
                <div class="riven-hud-body">
                    <div class="riven-weapon-row">
                        <span class="weapon-name" title="${escapeHTML(rollA.weaponName)}">${escapeHTML(rollA.weaponName)}</span>
                        ${capBtnHtml}
                    </div>

                    ${cropImgHtml}

                    <div style="display: flex; gap: 10px; margin-top: 6px;">
                        <div class="comp-col" style="flex:1 1 0; min-width:0;">
                            <div class="col-title">${t.current}</div>
                            <div class="col-hero">
                                <span class="col-price-big">~${comparison.priceA}${PLAT}</span>
                                <span class="col-score-sm">${t.score}: <strong>${comparison.scoreA}</strong></span>
                            </div>
                            <div class="col-stats">${formatRollStats(0)}</div>
                            ${combinarCartaHtml(combinarAB[0])}
                        </div>
                        <div class="comp-col" style="flex:1 1 0; min-width:0;">
                            <div class="col-title">${t.new}</div>
                            <div class="col-hero">
                                <span class="col-price-big">~${comparison.priceB}${PLAT}</span>
                                <span class="col-score-sm">${t.score}: <strong>${comparison.scoreB}</strong></span>
                            </div>
                            <div class="col-stats">${formatRollStats(1)}</div>
                            ${combinarCartaHtml(combinarAB[1])}
                        </div>
                    </div>

                    ${this._cicloHtml(rollA, meta, isEs, t.current)}
                    ${this._cicloHtml(rollB, meta, isEs, t.new)}
                    ${objetivoFusionHtml(combinarAB, isEs)}

                    <div class="riven-hud-actions" style="display: flex; gap: 8px;">
                        ${actionBtnHtml}
                    </div>
                </div>
            </div>
        `;
        avisa("riven", { tipo: "comparacion", datos: {
            arma: rollA.weaponName,
            tiradas: [
                { rotulo: t.current, precio: comparison.priceA, score: comparison.scoreA, stats: filasAB[0].map(F.statOverlay), combinar: combinarAB[0] },
                { rotulo: t.new, precio: comparison.priceB, score: comparison.scoreB, stats: filasAB[1].map(F.statOverlay), combinar: combinarAB[1] },
            ],
            rotulos: { tirada: TEXTS[state.currentLang].scannerHUD.rivenColRoll },
        } });
        return { histUsado, histLoading: false };
    },

    _enlaceDeLectura(riven) {
        if (!riven || riven.validation?.valid === false || !riven.weaponName || !riven.stats?.length) {
            return { ok: false, roll: null, bajaConfianza: false };
        }
        const roll = {
            weapon: riven.weaponName,
            rank: 8,
            polarity: riven.polarity || "None",
            rolls: riven.rolls ?? null,
            mr: riven.mr ?? null,
            stats: riven.stats,
        };
        if (!encodeRivenHash(roll)) return { ok: false, roll: null, bajaConfianza: false };
        const conf = riven.validation?.confidence;
        return { ok: true, roll, bajaConfianza: typeof conf === "number" && conf < UMBRAL_CONFIANZA_ENLACE };
    },

    _copyLinkBtnHtml(riven, rollIndex, t, inline = false) {
        const enlace = this._enlaceDeLectura(riven);
        const label = (TEXTS[state.currentLang]?.deeplinks || TEXTS.en.deeplinks).copyRoll;
        const title = !enlace.ok
            ? t.copyLinkDisabledTitle
            : enlace.bajaConfianza ? t.copyLinkLowConfTitle : t.copyLinkTitle;
        const style = inline ? ' style="flex: 0 0 auto; width: auto; white-space: nowrap;"' : "";
        return `<button type="button" class="action-btn" data-hud-copy="${rollIndex}" onclick="globalThis.RivenScannerHUD.copyLink(${rollIndex})" title="${escapeHTML(title)}"${enlace.ok ? "" : " disabled"}${style}>${escapeHTML(label)}</button>`;
    },

    async copyLink(rollIndex) {
        const riven = rollIndex === 1 ? this.lastR : (this.lastL || this.lastR);
        const enlace = this._enlaceDeLectura(riven);
        if (!enlace.ok) return false;
        const t = TEXTS[state.currentLang]?.rivenHud || TEXTS.en.rivenHud;
        return copiarEnlaceRiven(
            enlace.roll,
            enlace.bajaConfianza ? { mensajeOk: t.copyLinkLowConfCopied, tipoOk: "warning", duracionOk: 4500 } : undefined,
        );
    },

    async openCalculator(rollIndex) {
        const copia = (r) => r && { ...r, stats: r.stats?.map((s) => ({ ...s })) };
        globalThis.activeGradingRolls = {
            rollL: copia(this.lastL),
            rollR: copia(this.lastR),
            activeIndex: (rollIndex === 1 ? this.lastR : this.lastL) ? rollIndex : 1 - rollIndex
        };

        const { openGradingModal } = await import("./ui_rivens.js");
        openGradingModal();
    },

};
