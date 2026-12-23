import { state, saveAppState } from "../state.js";
import { pickBestForSets } from "../utils/inventory/reward_set_pick.js";
import { esPiezaGuardable } from "../utils/inventory/pieza_guardable.js";
import { mejoresPorMoneda, pickBestReward, rankRewards } from "../utils/inventory/reward_value.js";
import { getSetName, getRequiredCount, getItemIcon, isPartVaulted } from "../utils/ui_utils.js";
import { TEXTS } from "../config.js";
import { getPriceValue } from "../services/market/prices.service.js";
import { tendenciaDeSlug as getTendenciaCached } from "../services/inventory/inventory.service.js";
import { getSlug } from "../utils/slugs.utils.js";
import { showToast, escapeHTML } from "./ui_components.js";
import { renderItemsInPiP } from "../utils/pip_overlay.js";
import { panelesDeRecompensas, veredictoRecompensa, textoVeredictoRecompensa } from "../utils/inventory/reward_labels.js";
import { ClipboardService } from "../services/clipboard.service.js";
import { SquadService } from "../services/scanner/squad.service.js";
import { conDepuracion } from "../services/desktop.service.js";
import { chatLine } from "../utils/chat_link.js";
import { fmtFecha } from "../utils/formato.js";

ClipboardService.onPendingCopied = () => {
  const t = TEXTS[state.currentLang]?.rewardScanner;
  showToast(t?.toastCopied || "Copiado al portapapeles");
};

export const ScannerModal = {
    currentResults: [],
    selectedItem: null,
    setPrices: null,
    bestValue: null,
    autoCloseTimer: null,
    AUTO_CLOSE_DELAY_MS: 20000,
    isHistoric: false,

    async open(imageUrl, items, width, height, scale, rawOcr = "", isHistoric = false) {
        const modal = document.getElementById("scan-success-modal");
        const imgEl = document.getElementById("scan-snapshot");
        const badgesContainer = document.getElementById("scan-badges-container");

        if (!modal || !imgEl || !badgesContainer) return;

        this.isHistoric = isHistoric;

        this.currentResults = items;
        this.selectedItem = null;

        // without clearing, the RUN panel keeps showing the previous fissure relics
        if (!isHistoric) SquadService.clear();

        const syncToggle = document.getElementById("sync-rewards-toggle");
        if (syncToggle) {
            syncToggle.checked = !!state.autoSyncRewards;
            syncToggle.onchange = (e) => { state.autoSyncRewards = e.target.checked; saveAppState(); };
        }

        const copyToggle = document.getElementById("auto-copy-toggle");
        if (copyToggle) {
            copyToggle.checked = !!state.autoCopyScanResults;
            copyToggle.onchange = (e) => { state.autoCopyScanResults = e.target.checked; saveAppState(); };
        }

        this.localizeLabels(modal);

        if (this.autoCloseTimer) clearTimeout(this.autoCloseTimer);
        badgesContainer.innerHTML = "";
        imgEl.src = imageUrl;
        modal.classList.remove("hidden");

        this.autoCloseTimer = setTimeout(() => (this.selectedItem ? globalThis.closeScanModal() : this.close()), this.AUTO_CLOSE_DELAY_MS);

        const itemsWithDetails = await this.enrichItemDetails(items, width, height, scale);
        const vigente = this.currentResults === items;
        if (vigente) this.currentResults = itemsWithDetails;

        if (!state.scanHistory) state.scanHistory = [];
        const isDuplicate = state.scanHistory.length > 0 &&
            state.scanHistory[0].items.length === itemsWithDetails.length &&
            state.scanHistory[0].items.every((it, idx) => it.name === itemsWithDetails[idx].name);
        
        if (!isDuplicate && !isHistoric) {
            state.scanHistory.unshift({
                id: Date.now(),
                timestamp: fmtFecha(Date.now(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
                items: itemsWithDetails,
                imageUrl: imageUrl,
                width,
                height,
                scale,
                rawOcr
            });
            if (state.scanHistory.length > 10) {
                state.scanHistory.pop();
            }
        }

        if (!vigente) return;
        if (!isHistoric) this.handleAutoActions(itemsWithDetails);

        const precios = await this.fetchSetPrices(itemsWithDetails, 1500, () => {
            if (this.currentResults === itemsWithDetails && !modal.classList.contains("hidden")) this.pintaValoracion(itemsWithDetails, imgEl, width, height, scale);
        });
        if (this.currentResults !== itemsWithDetails) return;
        this.setPrices = precios;
        this.pintaValoracion(itemsWithDetails, imgEl, width, height, scale);
    },

    pintaValoracion(itemsWithDetails, imgEl, width, height, scale) {
        this.bestValue = pickBestReward(itemsWithDetails, this.valuationDeps());
        this.renderBadges(itemsWithDetails, imgEl, width, height, scale);

        const cierra = pickBestForSets(itemsWithDetails, { setsDatabase: state.setsDatabase, primeInventory: state.primeInventory, getSetName, getRequiredCount });
        const valores = new Map(rankRewards(itemsWithDetails, this.valuationDeps()).map((r) => [r.name, r.value]));
        const tReward = TEXTS[state.currentLang].rewardScanner;
        const tendenciaDe = (name) => getTendenciaCached(getSlug(name));
        this.onPaneles?.(panelesDeRecompensas(itemsWithDetails, {
            anchoReferencia: width * scale, mejor: this.bestValue, mejores: mejoresPorMoneda(itemsWithDetails), cerca: cierra,
            precioSet: cierra ? Math.round(this.setPrices?.get(`${cierra.set} Set`) || 0) : 0,
            valores, inventario: state.primeInventory, t: tReward, iconoDe: getItemIcon,
            sets: { setsDatabase: state.setsDatabase, getSetName, getRequiredCount, precioSetDe: (set) => this.setPrices?.get(`${set} Set`) || 0 },
            esVaulted: (name) => isPartVaulted(name),
            tendenciaDe,
        }));
        renderItemsInPiP(itemsWithDetails.map((item) => {
            const veredicto = veredictoRecompensa(item, tendenciaDe(item.name));
            return {
                ...item,
                isBestValue: this.bestValue?.name === item.name,
                gainPl: this.bestValue?.name === item.name ? this.bestValue.value.plat : 0,
                isCompletingSet: !!cierra && cierra.name === item.name && cierra.left === 0,
                setPrice: cierra && cierra.name === item.name ? Math.round(this.setPrices?.get(`${cierra.set} Set`) || 0) : 0,
                verdictText: textoVeredictoRecompensa(veredicto, tReward),
                verdictSell: veredicto?.accion === "vender",
            };
        }));
    },

    handleAutoActions(items) {
        if (state.autoCopyScanResults && items.length > 0) {
            const filtered = items.filter(i => !i.name.toUpperCase().includes("FORMA"));
            if (filtered.length > 0) {
                const text = filtered.map((i) => chatLine(i.name, i.price || 0))
                    .join(", ") + " - voidstonks";
                ClipboardService.copy(text).then((via) => {
                    const t = TEXTS[state.currentLang].rewardScanner;
                    showToast(via === "queued"
                        ? (t.toastCopyQueued || "Se copiará al volver a la pestaña")
                        : (t.toastCopied || "Copiado al portapapeles"));
                }).catch(console.warn);
            }
        }

        if (state.autoSyncRewards && items.length > 0) {
            if (globalThis.executeSyncSend) {
                console.log("[ScannerModal] Auto-sync triggered");
            }
        }
    },

    close() {
        const modal = document.getElementById("scan-success-modal");
        if (modal) modal.classList.add("hidden");
        if (this.autoCloseTimer) clearTimeout(this.autoCloseTimer);
        if (globalThis.ScannerService) globalThis.ScannerService.detectionLocked = false;
    },

    localizeLabels(modal) {
        if (TEXTS?.[state.currentLang]?.rewardScanner) {
            const tScan = TEXTS[state.currentLang].rewardScanner;
            const syncLabel = modal.querySelector(".sync-toggle-label");
            if (syncLabel) syncLabel.innerText = tScan.autoSyncLabel;
            const copyLabel = modal.querySelector(".copy-toggle-label");
            if (copyLabel) copyLabel.innerText = tScan.autoCopyLabel;
            const helpIcon = modal.querySelector(".help-icon");
            if (helpIcon) helpIcon.dataset.tooltip = tScan.autoSyncTooltip + " | " + tScan.autoCopyTooltip;
        }
    },

    async enrichItemDetails(items, width, height, scale) {
        return Promise.all(items.map(async (item) => {
            let price = 0;
            try {
                const slug = getSlug(item.name);
                price = await getPriceValue(item.name, slug);
            } catch (e) { console.warn(e); }

            let ducats = 0;
            if (state.ducatsDatabase) {
                const base = String(item.name || "").toUpperCase();
                const sinPrime = base.replace(/ PRIME\b/, "");
                const candidatos = [...new Set([base, sinPrime, sinPrime.replace(/ BLUEPRINT$/, ""), base.replace(/ BLUEPRINT$/, "")])];
                const valores = Object.values(state.ducatsDatabase);
                for (const c of candidatos) {
                    const itemVal = valores.find((d) => String(d.name || "").toUpperCase() === c);
                    if (itemVal?.ducats > 0) { ducats = itemVal.ducats; break; }
                }
            }
            return { ...item, price, ducats, xPos: item.xPos || 0 };
        }));
    },

    valuationDeps() {
        return {
            setsDatabase: state.setsDatabase,
            primeInventory: state.primeInventory,
            getSetName,
            getRequiredCount,
            getPrice: (name) => this.setPrices?.get(name) || 0,
        };
    },

    async fetchSetPrices(items, timeoutMs = 1500, alCompletar = null) {
        const names = new Set();
        for (const item of items) {
            const setName = getSetName(item.name);
            if (!setName || setName === "Otros" || setName === "Others") continue;
            names.add(`${setName} Set`);
            for (const part of state.setsDatabase?.[setName] || []) names.add(part);
        }
        const prices = new Map();
        const lookups = [...names].map(async (name) => {
            try { prices.set(name, (await getPriceValue(name, getSlug(name))) || 0); }
            catch (e) { console.warn("[ScannerModal] sin precio para", name, e); }
        });
        let completo = false;
        const todas = Promise.all(lookups).then(() => { completo = true; });
        await Promise.race([todas, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
        if (!completo && alCompletar) todas.then(() => alCompletar(prices));
        return prices;
    },

    renderBadges(items, imgEl, width, height, scale) {
        const badgesContainer = document.getElementById("scan-badges-container");
        const wrapper = document.getElementById("scan-badges-wrapper");
        if (!badgesContainer || !wrapper) return;

        if (imgEl.clientWidth > 0) {
            const imgRatio = imgEl.naturalWidth / imgEl.naturalHeight;
            const elRatio = imgEl.clientWidth / imgEl.clientHeight;
            let visualW = imgEl.clientWidth;
            let visualH = imgEl.clientHeight;

            if (imgRatio > elRatio) visualH = visualW / imgRatio;
            else visualW = visualH * imgRatio;

            wrapper.style.width = `${Math.floor(visualW)}px`;
            wrapper.style.height = `${Math.floor(visualH)}px`;
        }

        const mejores = mejoresPorMoneda(items);

        let positionedItems = items.map(item => {
            const referenceW = width * scale;
            let rawPct = (typeof item.xPos === 'number' && referenceW > 0 && item.xPos > 0)
                ? (item.xPos / referenceW) * 100
                : -1;
            return { ...item, leftPct: rawPct };
        }).sort((a, b) => a.leftPct - b.leftPct);

        const itemsWithoutPos = positionedItems.filter(i => i.leftPct < 0);
        if (itemsWithoutPos.length > 0) {
            positionedItems = positionedItems.map((item, idx) => {
                if (item.leftPct < 0) return { ...item, leftPct: (idx + 0.5) * (100 / positionedItems.length), isGrid: true };
                return item;
            });
        }

        const BADGE_W_PX = 200;
        const BADGE_MARGIN_PX = 8;
        const n = positionedItems.length;
        const wrapperW = parseFloat(wrapper.style.width) || wrapper.clientWidth || imgEl.clientWidth || 0;
        const badgeScale = wrapperW > 0
            ? Math.max(0.4, Math.min(1, (wrapperW / n - BADGE_MARGIN_PX) / BADGE_W_PX))
            : 1;
        const gapPct = wrapperW > 0
            ? ((BADGE_W_PX * badgeScale + BADGE_MARGIN_PX) / wrapperW) * 100
            : 100 / n;
        const halfPct = gapPct / 2;

        if (n > 0) {
            const centroidBefore = positionedItems.reduce((s, it) => s + it.leftPct, 0) / n;

            for (let i = 1; i < n; i++) {
                const prev = positionedItems[i - 1];
                const curr = positionedItems[i];
                if (curr.leftPct - prev.leftPct < gapPct) {
                    curr.leftPct = prev.leftPct + gapPct;
                }
            }

            const centroidAfter = positionedItems.reduce((s, it) => s + it.leftPct, 0) / n;
            const shift = centroidBefore - centroidAfter;
            if (shift !== 0) positionedItems.forEach(it => { it.leftPct += shift; });

            const maxLeft = 100 - halfPct;
            if (positionedItems[n - 1].leftPct > maxLeft) positionedItems[n - 1].leftPct = maxLeft;
            for (let i = n - 2; i >= 0; i--) {
                if (positionedItems[i].leftPct > positionedItems[i + 1].leftPct - gapPct) {
                    positionedItems[i].leftPct = positionedItems[i + 1].leftPct - gapPct;
                }
            }
            if (positionedItems[0].leftPct < halfPct) {
                positionedItems[0].leftPct = halfPct;
                for (let i = 1; i < n; i++) {
                    if (positionedItems[i].leftPct < positionedItems[i - 1].leftPct + gapPct) {
                        positionedItems[i].leftPct = positionedItems[i - 1].leftPct + gapPct;
                    }
                }
            }
        }

        const bestSet = pickBestForSets(positionedItems, {
            setsDatabase: state.setsDatabase,
            primeInventory: state.primeInventory,
            getSetName,
            getRequiredCount,
        });

        const fragment = document.createDocumentFragment();
        positionedItems.forEach((item) => {
            const isBestPl = mejores.plat.has(item.name);
            const isBestEff = mejores.ducats.has(item.name);

            this.createBadge(item, fragment, isBestPl, isBestEff, badgeScale,
                bestSet && bestSet.name === item.name ? bestSet : null,
                this.bestValue?.name === item.name ? this.bestValue : null);
        });

        badgesContainer.innerHTML = "";
        badgesContainer.appendChild(fragment);
    },

    valueTagHtml(best, t) {
        const plat = best.value.plat;
        if (plat < 1) return "";
        const num = plat < 10 ? plat.toFixed(1) : String(Math.round(plat));
        const why = {
            set: (t.valWhySet || "").replace("{set}", best.value.set || "")
                .replace("{premium}", String(Math.round(best.value.premium))),
            ducats: t.valWhyDuc || "",
            sell: (t.valWhySell || "").replace("{plat}", num),
        }[best.value.route] || "";
        const tip = `${why}${best.clear ? "" : ` ${t.valWhyTight || ""}`}`.trim();
        return `<div class="best-badge value${best.clear ? "" : " tight"}" data-tooltip="${escapeHTML(tip)}">`
            + `${escapeHTML((t.tagBestValue || "").replace("{plat}", num))}</div>`;
    },

    createBadge(item, container, isBestPl, isBestEff, badgeScale = 1, bestSet = null, best = null) {
        const badge = document.createElement("div");
        badge.className = `modal-badge ${isBestPl ? "best-pl" : ""} ${isBestEff ? "best-duc" : ""} ${bestSet ? "best-set-finisher" : ""} ${best ? "best-value" : ""}`;
        badge.style.left = `${item.leftPct}%`;
        if (badgeScale < 1) badge.style.setProperty("--badge-scale", badgeScale);

        const t = TEXTS[state.currentLang].rewardScanner;
        const appOwned = state.primeInventory?.[item.name] || 0;
        const vaulted = isPartVaulted(item.name);
        const veredicto = veredictoRecompensa(item, getTendenciaCached(getSlug(item.name)));
        const veredictoTxt = textoVeredictoRecompensa(veredicto, t);

        const sinLectura = !item.crafted && !item.ownedRead && !item.ownedInferred;
        const statusColor = item.crafted ? "#888" : (sinLectura ? "#e0932f" : "#00ff78");
        const statusText = item.crafted
            ? (t.lblCrafted || "CRAFTED")
            : (item.sinCifra ? (t.lblOwnedUnknown || "?") : sinLectura ? (t.lblUnread || "?") : `${item.owned} ${t.lblSeen.toUpperCase()}`);
        const statusTitle = item.crafted
            ? (t.lblSeenTitle || "")
            : (item.sinCifra ? (t.lblOwnedUnknownTitle || "") : sinLectura ? (t.lblUnreadTitle || "") : (t.lblSeenTitle || ""));

        const why = [];
        if (bestSet) {
            const setPrice = bestSet.left === 0 ? Math.round(this.setPrices?.get(`${bestSet.set} Set`) || 0) : 0;
            why.push(`<span class="best-badge set-finisher${bestSet.left === 0 ? "" : " near"}" data-tooltip="${escapeHTML(
                (bestSet.left === 0
                    ? (t.tagBestSetTitleDone || "")
                    : (t.tagBestSetTitle || "").replace("{left}", String(bestSet.left)))
                    .replace("{set}", bestSet.set))}">${
                escapeHTML(bestSet.left === 0 ? (t.tagBestSet || "") : (t.tagBestSetNear || ""))}${setPrice > 0 ? ` · ${setPrice} pl` : ""}</span>`);
        }
        if (isBestPl) why.push(`<span class="best-badge pl">${escapeHTML(t.tagBestPl)}</span>`);
        if (isBestEff) why.push(`<span class="best-badge duc">${escapeHTML(t.tagBestDuc)}</span>`);

        badge.innerHTML = `
        <div class="modal-badge-link">
            <div class="modal-badge-labels">
                ${best ? this.valueTagHtml(best, t) : ""}
                ${why.length ? `<div class="modal-badge-why">${why.join("")}</div>` : ""}
            </div>
            <div class="modal-badge-content-wrapper">
                <div class="metadata-row">
                    <div class="inventory-app-count" data-tooltip="${escapeHTML(statusTitle)}"
                         style="border-color:${statusColor}; color:${statusColor}; font-weight:bold; border:1px solid; padding:2px 6px; border-radius:4px;">
                        ${statusText}
                    </div>
                    <div class="app-owned-info" data-tooltip="${escapeHTML(t.lblInvTitle || "")}">${t.lblInv.toUpperCase()}: ${appOwned}${vaulted ? ` · <span class="relic-status-tag vaulted">${escapeHTML(t.tagVaulted || "VAULTED")}</span>` : ""}</div>
                </div>
                <div class="modal-badge-name">${escapeHTML(item.name.toUpperCase())}</div>
                <div class="modal-badge-row">
                    <div class="modal-badge-price"><img src="assets/relic_contents/platinum.webp" class="currency-icon" alt="">${item.price || (item.ducats ? "?" : "—")}</div>
                    <div class="modal-badge-ducats"><img src="assets/Ducats.webp" class="currency-icon" alt="">${item.ducats || (item.price ? 0 : "—")}</div>
                </div>
                ${veredictoTxt ? `<div class="modal-badge-verdict ${veredicto.accion === "vender" ? "is-sell" : "is-keep"}">${escapeHTML(veredictoTxt)}</div>` : ""}
            </div>
            <div class="badge-add-inventory-hint">${t.addBtn}</div>
        </div>
    `;
        badge.onclick = () => {
            if (typeof globalThis.selectRewardToInventory === "function") {
                globalThis.selectRewardToInventory(item.name, this);
                badge.classList.add("selected-reward");
                if (typeof globalThis.closeScanModal === "function") {
                    globalThis.closeScanModal();
                }
            }
        };
        container.appendChild(badge);
    }
};

globalThis.closeScanModal = () => {
    if (state.autoSyncRewards && ScannerModal.currentResults && !ScannerModal.isHistoric) {
        ScannerModal.currentResults.forEach(item => {
            if (!esPiezaGuardable(item.name)) return;
            const currentAppQty = state.primeInventory[item.name] || 0;
            const isSelected = (ScannerModal.selectedItem === item.name);
            // the game hides the Owned count when Crafted, so it is not overwritten
            if (item.crafted) {
                if (isSelected) state.primeInventory[item.name] = currentAppQty + 1;
                return;
            }
            // a failed read returned 0 and erased parts; the game shows no label when you have none
            if (!item.ownedRead || item.sinCifra || item.ownedInferred) {
                if (isSelected) state.primeInventory[item.name] = currentAppQty + 1;
                return;
            }
            state.primeInventory[item.name] = item.owned + (isSelected ? 1 : 0);
        });
        saveAppState();
        globalThis.inventarioCambiado?.();
    }
    ScannerModal.selectedItem = null;
    ScannerModal.close();
    if (globalThis.ScannerService) globalThis.ScannerService.detectionLocked = false;
};

globalThis.toggleRewardsAutoSync = (val) => {
    state.autoSyncRewards = val;
    saveAppState();
};

globalThis.toggleRewardsDebug = () => {
    if (!conDepuracion()) return;
    document.getElementById("rewards-dbg-text")?.classList.toggle("hidden");
};

globalThis.toggleAutoCopyScanResults = (val) => {
    state.autoCopyScanResults = val;
    saveAppState();
};

globalThis.copyScanResultsToClipboard = () => {
    if (ScannerModal.currentResults.length === 0) return;
    const filtered = ScannerModal.currentResults.filter(i => !i.name.toUpperCase().includes("FORMA"));
    if (filtered.length > 0) {
        const text = filtered.map((i) => chatLine(i.name, i.price || 0))
            .join(", ") + " - voidstonks";
        ClipboardService.copy(text).then((via) => {
            const t = TEXTS[state.currentLang].rewardScanner;
            showToast(via === "queued"
                ? (t.toastCopyQueued || "Copied to clipboard")
                : (t.toastCopied || "Copied to clipboard"));
        }).catch(console.warn);
    } else {
        showToast(state.currentLang === "es" ? "No hay ítems comerciables para copiar" : "No tradeable items to copy");
    }
};

globalThis.toggleScanHistoryDropdown = (event) => {
    if (event) event.stopPropagation();
    const dropdown = document.getElementById("scan-history-dropdown");
    if (!dropdown) return;
    
    const isHidden = dropdown.classList.contains("hidden");
    if (isHidden) {
        dropdown.classList.remove("hidden");
        renderScanHistory();
    } else {
        dropdown.classList.add("hidden");
    }
};

globalThis.clearScanHistory = (event) => {
    if (event) event.stopPropagation();
    const t = TEXTS[state.currentLang].history || {};
    globalThis.showCustomConfirm(t.confirmClear || "Clear history?", () => {
        state.scanHistory = [];
        renderScanHistory();
        showToast(t.toastCleared || "History cleared");
    });
};

document.addEventListener("click", (e) => {
    const dropdown = document.getElementById("scan-history-dropdown");
    const button = document.getElementById("btn-scan-history");
    if (dropdown && !dropdown.classList.contains("hidden")) {
        if (!dropdown.contains(e.target) && (!button || !button.contains(e.target))) {
            dropdown.classList.add("hidden");
        }
    }
});

function renderScanHistory() {
    const container = document.getElementById("scan-history-dropdown-list");
    if (!container) return;
    
    const history = state.scanHistory || [];
    const t = TEXTS[state.currentLang].history || {};
    
    if (history.length === 0) {
        container.innerHTML = `<div class="vs-empty scan-history-empty">
            ${t.empty || "No rewards detected yet."}
        </div>`;
        return;
    }
    
    const fragment = document.createDocumentFragment();
    
    history.forEach((detection) => {
        const itemCard = document.createElement("div");
        itemCard.className = "scan-history-card";
        
        const headerRow = document.createElement("div");
        headerRow.className = "scan-card-header";
        
        const timeSpan = document.createElement("span");
        timeSpan.className = "scan-card-time";
        timeSpan.innerHTML = `
            <svg class="icon-clock-mini" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            ${detection.timestamp}
        `;
        
        const viewBtn = document.createElement("button");
        viewBtn.className = "scan-card-view-btn";
        viewBtn.innerHTML = `
            <svg class="icon-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            ${t.btnView || "VIEW CAPTURE"}
        `;
        viewBtn.onclick = (e) => {
            e.stopPropagation();
            const dropdown = document.getElementById("scan-history-dropdown");
            if (dropdown) dropdown.classList.add("hidden");
            ScannerModal.open(detection.imageUrl, detection.items, detection.width, detection.height, detection.scale, detection.rawOcr, true);
        };
        
        headerRow.appendChild(timeSpan);
        headerRow.appendChild(viewBtn);
        itemCard.appendChild(headerRow);
        
        const itemsList = document.createElement("div");
        itemsList.className = "scan-card-items";
        
        detection.items.forEach((item) => {
            const itemRow = document.createElement("div");
            itemRow.className = "scan-card-item-row";
            
            const itemLeft = document.createElement("div");
            itemLeft.className = "scan-card-item-left";
            
            const imgPath = getItemIcon(item.name);
            if (imgPath) {
                const imgEl = document.createElement("img");
                imgEl.src = imgPath;
                imgEl.className = "scan-card-item-image";
                imgEl.alt = item.name;
                imgEl.loading = "lazy";
                imgEl.onerror = () => { imgEl.style.display = "none"; };
                itemLeft.appendChild(imgEl);
            }
            
            const nameCol = document.createElement("div");
            nameCol.className = "scan-card-item-info";
            
            const nameSpan = document.createElement("span");
            nameSpan.className = "scan-card-item-name";
            nameSpan.innerText = item.name.toUpperCase();
            
            const statsSpan = document.createElement("span");
            statsSpan.className = "scan-card-item-stats";
            statsSpan.innerHTML = `
                <span><img src="assets/relic_contents/platinum.webp" class="scan-card-plat-icon" alt=""> ${item.price || 0} pl</span>
                <span style="color: var(--wf-gold-text);"><img src="assets/Ducats.webp" class="scan-card-ducat-icon" alt=""> ${item.ducats || 0}</span>
            `;
            
            nameCol.appendChild(nameSpan);
            nameCol.appendChild(statsSpan);
            itemLeft.appendChild(nameCol);
            itemRow.appendChild(itemLeft);
            
            const selectBtn = document.createElement("button");
            selectBtn.className = "scan-card-choose-btn";
            selectBtn.innerHTML = `
                <svg class="icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                <span>${t.btnChoose || "CHOOSE"}</span>
            `;
            
            selectBtn.onclick = (e) => {
                e.stopPropagation();
                if (typeof globalThis.selectRewardToInventory === "function") {
                    globalThis.selectRewardToInventory(item.name);
                    if (!esPiezaGuardable(item.name)) return;
                    selectBtn.innerHTML = `
                        <svg class="icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        <span>${t.btnAdded || "ADDED"}</span>
                    `;
                    selectBtn.disabled = true;
                    setTimeout(() => {
                        const dropdown = document.getElementById("scan-history-dropdown");
                        if (dropdown) dropdown.classList.add("hidden");
                    }, 500);
                }
            };
            
            itemRow.appendChild(selectBtn);
            itemsList.appendChild(itemRow);
        });
        
        itemCard.appendChild(itemsList);
        fragment.appendChild(itemCard);
    });
    
    container.replaceChildren(fragment);
}
