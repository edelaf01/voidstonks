import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { escapeHTML } from "../utils/escape_html.js";
import { exposeGlobals } from "../utils/global_registry.js";
import { aplicaMotor, esperaMotor, estadoMotor, motorCargando, motorElegido, rejillaConClasico, MOTOR_PRECISO } from "../services/scanner/ocr_engine.service.js";
import { avisaContexto } from "./ui_scanner_coach.js";
import { avisa, escucha } from "../utils/ganchos.js";
import { esContextoArcanos } from "../utils/inventory/arcanos_disolucion.js";
import { panelArcanos, panelColeccionesLoid } from "../utils/overlay_paneles.js";
import { fmtPlat, fmtDuc } from "../utils/precio_icono.js";

export const ScannerHUD = {
    updateContext(contextType) {
        const clave = `${contextType}|${state.squadRun ? 1 : 0}|${state.currentLang}`;
        if (clave === this._ultimoContexto) return;
        this._ultimoContexto = clave;
        const sh = TEXTS[state.currentLang].scannerHUD;
        const hud = document.getElementById("inv-hud");
        const badge = document.getElementById("hud-context-badge");
        this._ultimoTipo = contextType;
        this._muestraBloques();
        avisaContexto(state.squadRun && contextType !== "INVENTORY" ? "SQUAD" : contextType);

        if (contextType === "INVENTORY" || contextType === "DUCAT_KIOSK") {
            if (hud) hud.style.display = "block";
            const etiqueta = contextType === "DUCAT_KIOSK" ? sh.statusKiosk : sh.statusInventory;
            this.setUIBadge(badge, etiqueta, "#f1c40f", "rgba(241,196,15,0.4)", "rgba(241,196,15,0.1)");
            const msgEl = document.getElementById("live-inv-msg");
            if (msgEl) msgEl.innerText = sh.statusIdle;
        } else if (contextType === "TRADE") {
            if (hud) hud.style.display = "block";
            this.setUIBadge(badge, sh.statusTrade, "#00e5ff", "rgba(0,229,255,0.4)", "rgba(0,229,255,0.1)");
        } else if (esContextoArcanos(contextType)) {
            if (hud) hud.style.display = "block";
            const label = contextType === "ARCANES_CONSOLE" ? sh.statusArcanesConsole : contextType === "INVENTORY_ARCANES" ? sh.statusInventoryArcanes : sh.statusArcanes;
            this.setUIBadge(badge, label, "#00e5ff", "rgba(0,229,255,0.3)", "rgba(0,229,255,0.1)");
        } else if (contextType === "LOID_COLLECTIONS") {
            if (hud) hud.style.display = "block";
            this.setUIBadge(badge, sh.statusLoidCollections, "#00e5ff", "rgba(0,229,255,0.3)", "rgba(0,229,255,0.1)");
        } else if (state.squadRun) {
            // in a mission the context is UNKNOWN, so without this branch the HUD hid again
            if (hud) hud.style.display = "block";
            this.setUIBadge(badge, sh.statusSquad, "#00e5ff", "rgba(0,229,255,0.4)", "rgba(0,229,255,0.1)");
        } else {
            if (hud) hud.style.display = "none";
            if (contextType === "INVENTORY_MODS" || contextType === "RIVEN_SPLICING") {
                this.setUIBadge(badge, "MODS", "#d060ff", "rgba(208,96,255,0.4)", "rgba(208,96,255,0.1)");
            } else if (contextType === "RELICS") {
                this.setUIBadge(badge, sh.statusRelics, "#00e5ff", "rgba(0,229,255,0.3)", "rgba(0,229,255,0.1)");
            } else if (contextType === "REWARD") {
                this.setUIBadge(badge, sh.statusReward, "#a0ff80", "rgba(160,255,128,0.3)", "rgba(160,255,128,0.08)");
            } else if (contextType === "LOG_WAIT" || contextType === "GAME_HIDDEN") {
                this.setUIBadge(badge, contextType === "GAME_HIDDEN" ? sh.statusGameHidden : sh.statusLogWait, "#8a93a0", "rgba(138,147,160,0.3)", "rgba(138,147,160,0.08)");
            }
        }
    },

    updateKioskSale(items, rotulo = TEXTS[state.currentLang].scannerHUD.kioskForSale) {
        const panel = document.getElementById("kiosk-sale-panel");
        if (!panel) return;
        const clave = JSON.stringify(items) + rotulo;
        if (clave === this._ultimaVenta) return;
        this._ultimaVenta = clave;
        avisa("kiosko", { items, rotulo });
        panel.replaceChildren();
        panel.style.display = items.length ? "" : "none";
        if (!items.length) return;
        const titulo = document.createElement("div");
        titulo.className = "kiosk-title";
        titulo.textContent = rotulo;
        panel.appendChild(titulo);
        const span = (clase, texto) => Object.assign(document.createElement("span"), { className: clase, textContent: texto });
        const rejilla = document.createElement("div");
        rejilla.className = "kiosk-grid";
        for (const { name, qty, ducats, plat, ratio } of items) {
            const linea = document.createElement("div");
            linea.className = "kiosk-line";
            const nombre = span("kiosk-name", `${qty}× ${name}`);
            nombre.title = nombre.textContent;
            linea.appendChild(nombre);
            linea.appendChild(fmtPlat(plat, "kiosk-plat"));
            linea.appendChild(span("kiosk-ratio", ratio == null ? "" : `${ratio === Infinity ? "∞" : ratio.toFixed(1)} d/pl`));
            linea.appendChild(fmtDuc(ducats, "kiosk-ducats"));
            rejilla.appendChild(linea);
        }
        panel.appendChild(rejilla);
    },

    _panelArcanoModo: null,

    updateArcanos(filas, guardados = 0, contexto = "ARCANE_DISSOLUTION") {
        if (!filas?.length && this._panelArcanoModo === "colecciones") return;
        const panel = document.getElementById("arcane-panel");
        if (!panel) return;
        const clave = `${JSON.stringify(filas)}|${guardados}|${contexto}|${state.currentLang}`;
        if (clave === this._ultimosArcanos) return;
        this._ultimosArcanos = clave;
        this._ultimasColecciones = null;
        this._panelArcanoModo = filas?.length ? "arcanos" : null;
        panel.replaceChildren();
        const modelo = panelArcanos(filas, TEXTS[state.currentLang], guardados, contexto);
        panel.style.display = modelo ? "" : "none";
        if (!modelo) return;
        const nodo = (etiqueta, clase, texto) => Object.assign(document.createElement(etiqueta), { className: clase, textContent: texto ?? "" });
        for (const b of modelo.bloques) {
            if (b.tipo === "titulo") {
                panel.appendChild(nodo("div", "kiosk-title", b.texto));
                continue;
            }
            if (b.tipo === "estado") {
                panel.appendChild(nodo("div", "arcane-saved-bar", b.texto));
                continue;
            }
            const rejilla = nodo("div", "arcane-grid");
            rejilla.style.gridTemplateColumns = `repeat(${b.cols}, minmax(0, 1fr))`;
            for (const c of b.celdas) {
                const celda = nodo("div", c ? `arcane-cell arcane-acento-${c.tono}` : "arcane-cell arcane-empty");
                c?.lineas.forEach(({ texto, tono }, i) =>
                    celda.appendChild(nodo("span", i ? `arcane-line arcane-${tono || "gris"}` : "arcane-name", texto)));
                rejilla.appendChild(celda);
            }
            panel.appendChild(rejilla);
        }
    },

    updateColecciones(colecciones) {
        if (!colecciones?.length && this._panelArcanoModo === "arcanos") return;
        const panel = document.getElementById("arcane-panel");
        if (!panel) return;
        const clave = JSON.stringify(colecciones) + state.currentLang;
        if (clave === this._ultimasColecciones) return;
        this._ultimasColecciones = clave;
        this._ultimosArcanos = null;
        this._panelArcanoModo = colecciones?.length ? "colecciones" : null;
        panel.replaceChildren();
        const modelo = panelColeccionesLoid(colecciones, TEXTS[state.currentLang], state.currentLang);
        panel.style.display = modelo ? "" : "none";
        if (!modelo) return;
        const nodo = (etiqueta, clase, texto) => Object.assign(document.createElement(etiqueta), { className: clase, textContent: texto ?? "" });
        const tips = TEXTS[state.currentLang]?.inventory?.arcanePacks?.tips || {};
        const tipKeys = ["", "ev", "extra", "sales", "vosfor", "target"];
        const iconos = { plat: "assets/relic_contents/platinum.webp", vosfor: "assets/relic_contents/vosfor.webp" };
        for (const b of modelo.bloques) {
            if (b.tipo === "titulo") {
                panel.appendChild(nodo("div", "kiosk-title", b.texto));
                continue;
            }
            if (b.tipo === "chips") {
                const wrap = nodo("div", "loid-col-chips");
                for (const c of b.chips || []) wrap.appendChild(nodo("span", `loid-col-chip loid-col-chip-${c.tipo || "pl"}`, c.texto));
                panel.appendChild(wrap);
                continue;
            }
            if (b.tipo !== "lista") continue;
            if (b.partir) {
                panel.appendChild(nodo("div", "loid-col-legend", b.filas?.[0]?.[0]?.texto || ""));
                continue;
            }
            const cols = Math.max(1, ...b.filas.map((f) => f.length));
            const grid = nodo("div", "loid-col-grid");
            grid.style.gridTemplateColumns = `minmax(0, 1fr) repeat(${cols - 1}, max-content)`;
            for (const fila of b.filas) {
                const esCab = !fila[0]?.texto;
                const rowCls = esCab ? "loid-col-row loid-col-head" : fila[0]?.tono === "verde" ? "loid-col-row loid-col-best" : "loid-col-row";
                const row = nodo("div", rowCls);
                fila.forEach((celda, i) => {
                    const cls = i ? `arcane-line arcane-${celda.tono || "gris"}` : `arcane-name${celda.tono ? ` arcane-${celda.tono}` : ""}`;
                    const span = nodo("span", cls, celda.texto);
                    if (esCab && tipKeys[i] && tips[tipKeys[i]]) span.title = tips[tipKeys[i]];
                    if (celda.texto && iconos[celda.icono]) {
                        const ico = document.createElement("img");
                        ico.className = "loid-col-ico";
                        ico.src = iconos[celda.icono];
                        ico.alt = "";
                        span.appendChild(ico);
                    }
                    row.appendChild(span);
                });
                grid.appendChild(row);
            }
            panel.appendChild(grid);
        }
    },

    updateTrade(mesa) {
        const panel = document.getElementById("trade-panel");
        if (!panel) return;
        const clave = JSON.stringify(mesa) + state.currentLang;
        if (clave === this._ultimoTradeo) return;
        this._ultimoTradeo = clave;
        panel.replaceChildren();
        panel.style.display = mesa ? "" : "none";
        if (!mesa) return;
        const sh = TEXTS[state.currentLang].scannerHUD;
        const nodo = (tag, clase, texto = "") => Object.assign(document.createElement(tag), { className: clase, textContent: texto });
        if (mesa.confirmada) panel.appendChild(nodo("div", "trade-confirmada", sh.tradeConfirmed));
        const totales = {};
        let parcial = false;
        for (const [lado, titulo] of [["doy", sh.tradeGive], ["recibo", sh.tradeReceive]]) {
            panel.appendChild(nodo("div", "trade-title", titulo));
            if (!mesa[lado].length) panel.appendChild(nodo("div", "trade-empty", "-"));
            totales[lado] = 0;
            for (const { tipo, name, qty, plat } of mesa[lado]) {
                const linea = nodo("div", "trade-line");
                linea.appendChild(nodo("span", "trade-name", tipo === "platino" ? `${name} ${qty}` : `${qty > 1 ? `${qty}× ` : ""}${name || sh.tradeUnknown}`));
                const valor = tipo === "platino" ? qty : (plat || 0) * qty;
                totales[lado] += valor;
                if (tipo !== "platino" && plat) linea.appendChild(fmtPlat(valor, "trade-plat"));
                else if (tipo !== "platino") { parcial = true; linea.appendChild(nodo("span", "trade-empty", sh.tradeNoPrice)); }
                panel.appendChild(linea);
            }
            if (mesa[lado].length) {
                const total = nodo("div", "trade-line");
                total.appendChild(nodo("span", "trade-title", sh.tradeTotal));
                total.appendChild(fmtPlat(Math.round(totales[lado]), "trade-plat"));
                panel.appendChild(total);
            }
        }
        const { doy, recibo } = totales;
        if (doy || recibo) {
            const neto = Math.round(recibo - doy);
            const banda = Math.max(doy, recibo) * 0.1;
            const texto = neto > banda ? sh.tradeGood : neto < -banda ? sh.tradeBad : sh.tradeFair;
            panel.appendChild(nodo("div", neto > banda ? "trade-confirmada" : "trade-title", texto.replace("{n}", neto > 0 ? `+${neto}` : String(neto))));
            if (parcial) panel.appendChild(nodo("div", "trade-empty", sh.tradePartial));
        }
    },

    _ultimoTipo: "UNKNOWN",
    _detectados: 0,

    _muestraBloques() {
        if (this._ultimoTipo !== "DUCAT_KIOSK") this.updateKioskSale([]);
        if (this._ultimoTipo !== "TRADE") this.updateTrade(null);
        const inventario = this._ultimoTipo === "INVENTORY";
        const kiosco = this._ultimoTipo === "DUCAT_KIOSK";
        for (const id of ["hud-actions", "hud-subactions"]) {
            const bloque = document.getElementById(id);
            if (bloque) bloque.style.display = inventario ? "" : "none";
        }
        const conLista = inventario || kiosco || this._detectados > 0;
        for (const id of ["lbl-detected-items", "live-inventory-items-list"]) {
            const bloque = document.getElementById(id);
            if (bloque) bloque.style.display = conLista ? "" : "none";
        }
        this._avisaInventario();
    },

    _ultimoInventario: null,

    _avisaInventario() {
        if (this._ultimoTipo !== "INVENTORY") {
            if (this._ultimoInventario !== null) {
                avisa("inventario", null);
                this._ultimoInventario = null;
            }
            return;
        }
        const datos = {
            detectados: this._detectados,
            auto: !!state.autoScanEnabled,
            escaneando: this._estadoScroll === "scanning",
            capturada: this._estadoScroll === "captured"
        };
        const str = JSON.stringify(datos);
        if (this._ultimoInventario !== str) {
            this._ultimoInventario = str;
            avisa("inventario", datos);
        }
    },

    setUIBadge(badgeElement, text, color, borderColor, background) {
        if (!badgeElement) return;
        badgeElement.textContent = text;
        badgeElement.style.color = color;
        badgeElement.style.borderColor = borderColor;
        badgeElement.style.background = background;
    },

    updateFrameCounter(count) {
        const counter = document.getElementById("hud-scan-counter");
        if (!counter) return;
        const lbl = TEXTS[state.currentLang]?.scannerHUD?.lblFrame || "FRAME";
        counter.textContent = count > 0 ? `${lbl} ${count}` : "";
    },

    isDebugOpen() {
        const el = document.getElementById("live-debug-snapshot");
        return Boolean(el && !el.classList.contains("hidden") && el.style.display === "block");
    },

    updateDebugSnapshot(dataUrl) {
        const img = document.getElementById("live-debug-snapshot-img");
        if (img) {
            img.src = dataUrl;
            img.style.display = "block";
        }
    },

    debugSelectedIndex: 0,

    updateDebugHistory(history) {
        this.debugSelectedIndex = 0;
        this._renderDebugHistory(history);
        this.selectDebugEntry(history, 0);
    },

    _renderDebugHistory(history) {
        const strip = document.getElementById("live-debug-history");
        if (!strip) return;
        strip.innerHTML = "";
        history.forEach((entry, i) => {
            if (!entry.img) return;
            const th = document.createElement("img");
            th.src = entry.img;
            th.title = `[${entry.time}] ${entry.summary}`;
            th.style.cssText =
                "width:64px;height:36px;object-fit:cover;border-radius:3px;cursor:pointer;flex-shrink:0;" +
                `border:1px solid ${entry.warning ? "rgba(255,30,80,0.85)" : "rgba(0,229,255,0.35)"};` +
                (i === this.debugSelectedIndex ? "outline:2px solid #f1c40f;" : "");
            th.addEventListener("click", () => {
                this.debugSelectedIndex = i;
                this._renderDebugHistory(history);
                this.selectDebugEntry(history, i);
            });
            strip.appendChild(th);
        });
    },

    selectDebugEntry(history, i) {
        const entry = history[i];
        if (!entry?.img) return;
        this.updateDebugSnapshot(entry.img);
        const sum = document.getElementById("live-debug-summary");
        if (sum) {
            sum.textContent = `[${entry.time}] ${entry.summary}`;
            sum.style.color = entry.warning ? "#ff5252" : "#8ca0b8";
        }
    },

    updateScrollStatus(status, count = 0) {
        this._estadoScroll = status;
        this._avisaInventario();
        const scrollGuide = document.getElementById("live-scroll-guide");
        if (!scrollGuide) return;
        const clave = `${status}|${count}|${state.currentLang}`;
        if (clave === this._ultimoScroll) return;
        this._ultimoScroll = clave;
        const sh = TEXTS[state.currentLang]?.scannerHUD;

        const entrada = {
            detected: ["#f1c40f", sh.autoScanDetected, sh.autoScanDetectedDesc],
            scanning: ["#00e5ff", sh.autoScanScanning, sh.autoScanScanningDesc],
            done: ["#00ff78", sh.autoScanDone, sh.autoScanDoneDesc.replace("{count}", count)],
            captured: ["#00ff78", sh.autoScanCaptured, sh.autoScanCapturedDesc],
        }[status];
        if (entrada) {
            const [color, titulo, desc] = entrada;
            scrollGuide.title = `${titulo} · ${desc}`;
            scrollGuide.innerHTML = `<span style="color:${color};font-weight:800">${escapeHTML(titulo)}</span> · <span>${escapeHTML(desc)}</span>`;
        }
    },

    updateDetectedItems(sessionInventory, sessionRelics = null) {
        const listContainer = document.getElementById("live-inventory-items-list");
        const countEl = document.getElementById("live-inv-count");
        const hud = document.getElementById("inv-hud");
        const sh = TEXTS[state.currentLang]?.scannerHUD;

        const relicCount = sessionRelics ? sessionRelics.size : 0;
        const totalCount = sessionInventory.size + relicCount;

        if (countEl) countEl.innerText = totalCount;
        if (!listContainer) return;

        if (totalCount > 0 && hud && hud.style.display === "none") {
            hud.style.display = "block";
        }

        if (relicCount > sessionInventory.size) {
            const badge = document.getElementById("hud-context-badge");
            this.setUIBadge(badge, sh?.statusRelics || "RELIQUIAS", "#00e5ff", "rgba(0,229,255,0.4)", "rgba(0,229,255,0.1)");
            this._ultimoContexto = null;
        }
        this._detectados = totalCount;
        this._muestraBloques();

        if (totalCount === 0) {
            this._ultimaLista = null;
            listContainer.innerHTML = `<div class="vs-empty hud-empty">${escapeHTML(sh?.lblEmpty || "PRESS SCAN TO START")}</div>`;
            return;
        }

        const fila = (name, qty, clase, corto) => `<div class="hud-item ${clase}" title="${escapeHTML(name)}">
            <span class="hud-item-name">${escapeHTML(corto)}</span>
            <span class="hud-item-qty">×${escapeHTML(qty === null ? "?" : String(qty))}</span>
          </div>`;
        const orden = (mapa) => [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        const seccion = (titulo, entradas, clase, acorta = (n) => n) => entradas.length
            ? `<div class="hud-group"><span>${escapeHTML(titulo)}</span><span class="hud-group-n">${entradas.length}</span></div>`
              + entradas.map(([name, qty]) => fila(name, qty, clase, acorta(name))).join("")
            : "";

        // label "PRIME" is in almost every name and steals width, the full name stays in the title
        const html = seccion(sh?.lblParts || "PRIME", orden(sessionInventory), "is-part",
            (n) => n.replace(/PRIME/gi, "").replace(/\s+/g, " ").trim() || n)
            + seccion(sh?.lblRelicsDetected || "RELICS", relicCount ? orden(sessionRelics) : [], "is-relic");
        if (html !== this._ultimaLista) {
            this._ultimaLista = html;
            listContainer.innerHTML = html;
        }
    }
};

export function toggleScannerHud() {
    const body = document.getElementById("inv-hud-body");
    const btn = document.getElementById("hud-collapse-btn");
    if (!body) return;
    const open = body.style.display === "none";
    body.style.display = open ? "flex" : "none";
    if (btn) {
        btn.textContent = open ? "▾" : "▸";
        btn.setAttribute("aria-expanded", String(open));
    }
}

export function renderOcrEngine() {
    const sh = TEXTS[state.currentLang].scannerHUD;
    const { decidido, elegido, listo } = estadoMotor();
    const preciso = elegido === MOTOR_PRECISO;
    const titulo = document.getElementById("lbl-ocr-engine");
    if (titulo) titulo.innerText = decidido ? sh.lblEngine : sh.engineAsk;
    const clasico = document.getElementById("btn-engine-classic");
    const red = document.getElementById("btn-engine-neural");
    if (clasico) {
        clasico.innerText = decidido ? sh.engineClassic : sh.engineDecline;
        clasico.dataset.active = decidido && !preciso ? "1" : "0";
    }
    if (red) {
        red.innerText = decidido ? sh.engineNeural : sh.engineAccept;
        red.dataset.active = decidido && preciso ? "1" : "0";
    }
    const hint = document.getElementById("lbl-ocr-engine-hint");
    const sinListo = rejillaConClasico() && !motorCargando() ? sh.hintNeuralFailed : sh.hintNeuralLoading;
    if (hint) {
        hint.innerText = decidido
            ? (preciso ? (listo ? sh.hintNeural : sinListo) : sh.hintClassic)
            : sh.hintAsk;
    }
}

export function pintaMotorAlTerminar() {
    if (motorElegido() === MOTOR_PRECISO) esperaMotor().then(renderOcrEngine);
}

function setOcrEngine(motor) {
    aplicaMotor(motor);
    renderOcrEngine();
    pintaMotorAlTerminar();
}

exposeGlobals({ toggleScannerHud, setOcrEngine }, "ui.components/ui_scanner_hud.js");

escucha("escaner-parado", () => { ScannerHUD._ultimoInventario = null; });
escucha("arcanos", (datos) => ScannerHUD.updateArcanos(datos?.filas || [], datos?.guardados || 0, datos?.contexto));
escucha("colecciones-loid", (datos) => ScannerHUD.updateColecciones(datos?.colecciones || []));
