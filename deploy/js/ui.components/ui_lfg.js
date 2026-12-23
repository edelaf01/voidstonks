import { state, saveAppState } from "../state.js";
import { TEXTS } from "../config.js";
import { showToast, escapeHTML, showCustomConfirm, showCustomPrompt } from "./ui_components.js";
import { ClipboardService } from "../services/clipboard.service.js";
import { copiaPorSeleccion, portapapeles } from "../utils/portapapeles.js";
import { exposeGlobals } from "../utils/global_registry.js";
import { squadTag } from "../utils/chat_link.js";

let lfgRafId = null;

const SQUAD_SIZES = { icebind: 6 };
const squadSizeOf = (act) => SQUAD_SIZES[act] || 4;
const currentActivity = () => document.getElementById("lfgActivity")?.value || "";

export function changeLFGCount(n) {
  state.lfgCount = Math.max(1, Math.min(squadSizeOf(currentActivity()) - 1, state.lfgCount + n));
  const display = document.getElementById("lfgCountDisplay");
  if (display) display.innerText = state.lfgCount;
  generateLFGMessage();
}

function emptyHintHtml(titulo, pista) {
  return `<div class="vs-empty lfg-empty">${escapeHTML(titulo || "")}`
    + (pista ? `<span class="lfg-empty-hint">${escapeHTML(pista)}</span>` : "")
    + `</div>`;
}

export function updateLFGUI() {
  initLFGPresets();
  const act = document.getElementById("lfgActivity").value;
  const container = document.getElementById("lfg-dynamic-options");
  const maxCount = squadSizeOf(act) - 1;
  if (state.lfgCount > maxCount) {
    state.lfgCount = maxCount;
    const display = document.getElementById("lfgCountDisplay");
    if (display) display.innerText = state.lfgCount;
  }
  const t = TEXTS[state.currentLang];
  const roles = t.lfgRoles || {};
  const tips = t.tooltips || {};

  container.innerHTML = "";

  const createInfo = (text) => {
    if (!text) return "";
    return `<div style="margin-bottom:10px; font-size:0.85em; color:#888; border-left:2px solid var(--active-theme-color, var(--wf-blue)); padding-left:8px;">${escapeHTML(text)}</div>`;
  };

  const nombres = TEXTS[state.currentLang].controls;
  const createSelect = (id, nombre, options) => `<div style="margin-bottom:10px;"><select id="${id}" class="wf-input" aria-label="${escapeHTML(nombre)}" onchange="generateLFGMessage()">`
    + options.map(([value, label]) => `<option value="${escapeHTML(value)}">${escapeHTML(label || value)}</option>`).join("")
    + `</select></div>`;

  if (act === "eda") {
    container.innerHTML = `
            ${createInfo(tips.eda)}
            <label class="lfg-checkbox-wrapper" style="margin-bottom:10px;">
                <input type="checkbox" id="lfg-eda-elite" checked onchange="generateLFGMessage()"> 
                <span class="lfg-label">${escapeHTML(roles.elite)}</span>
            </label>`;
  } else if (act === "temporal") {
    container.innerHTML = `
            ${createInfo(tips.temporal)}
            <label class="lfg-checkbox-wrapper" style="margin-bottom:10px;">
                <input type="checkbox" id="lfg-temp-elite" onchange="generateLFGMessage()"> 
                <span class="lfg-label">${escapeHTML(roles.elite)}</span>
            </label>`;
  } else if (act === "netra") {
    container.innerHTML = createInfo(tips.netra);
  } else if (act === "eidolon") {
    container.innerHTML = `
            <div style="margin-bottom:10px;">
                <label style="font-size:0.8em; color:#888; margin-bottom:5px; display:block;">${escapeHTML(t.lblLfgPace || "Pace")} <span tabindex="0" role="button" aria-label="${escapeHTML(nombres.ayuda)}" data-key-click data-tooltip="${escapeHTML(tips.rotation || "Rotation info")
      }">(?)</span></label>
                <select id="lfg-eidolon-runs" class="wf-input" aria-label="${escapeHTML(t.lblLfgPace || "Pace")}" onchange="generateLFGMessage()">
                    <option value="3x3">${escapeHTML(roles.run3x3)}</option>
                    <option value="5x3">${escapeHTML(roles.run5x3)}</option>
                    <option value="6x3">${escapeHTML(roles.run6x3)}</option>
                    <option value="casual">${escapeHTML(roles.casual)}</option>
                </select>
            </div>
            <div class="lfg-grid">
                ${createCheckbox("DPS", roles.dps, tips.dps)}
                ${createCheckbox("VS", "VS", tips.vs)}
                ${createCheckbox("Lures", roles.lure, tips.lure)}
                ${createCheckbox("Volt", roles.volt, tips.volt)}
                ${createCheckbox("Harrow", roles.harrow, tips.harrow)}
                ${createCheckbox("Wisp", roles.wisp, tips.wisp)}
            </div>`;
  } else if (act === "profit") {
    container.innerHTML = `
            ${createInfo(tips.profit)} 
            <div class="lfg-grid">
                ${createCheckbox("Volt", "Volt")}
                ${createCheckbox("Mirage", "Mirage")}
                ${createCheckbox("Wisp", "Wisp")}
                ${createCheckbox("Chroma", "Chroma")}
            </div>`;
  } else if (act === "arbi") {
    container.innerHTML = `
            ${createInfo(tips.arbi)}
            <select id="lfg-arbi-type" class="wf-input" aria-label="${escapeHTML(nombres.estilo)}" onchange="generateLFGMessage()">
                <option value="Meta">${escapeHTML(roles.meta)}</option>
                <option value="Casual">${escapeHTML(roles.casual)}</option>
            </select>`;
  } else if (act === "circuit") {
    container.innerHTML = `
            ${createInfo(tips.circuit)}
            <select id="lfg-circuit-mode" class="wf-input" aria-label="${escapeHTML(nombres.dificultad)}" onchange="generateLFGMessage()">
                <option value="normal">${escapeHTML(roles.normal || "Normal")}</option>
                <option value="SP">${escapeHTML(roles.steelpath || "Steel Path")}</option>
            </select>`;
  } else if (act === "eso" || act === "so") {
    container.innerHTML = `
            ${createInfo(act === "eso" ? tips.eso : tips.so)}
            <div class="lfg-grid">
                ${createCheckbox("Saryn", roles.saryn || "Saryn", tips.saryn)}
                ${createCheckbox("Mirage", roles.mirage || "Mirage", tips.mirage)}
                ${createCheckbox("Volt", "Volt", tips.volt)}
                ${createCheckbox("Support", roles.support || "Support", tips.support)}
                ${createCheckbox("DPS", roles.dps, tips.dps)}
            </div>`;
  } else if (act === "isovault") {
    container.innerHTML = `
            ${createInfo(tips.isovault)}
            <select id="lfg-isovault-tier" class="wf-input" aria-label="${escapeHTML(nombres.nivelCamara)}" onchange="generateLFGMessage()">
                <option value="T1">T1</option>
                <option value="T2">T2</option>
                <option value="T3" selected>T3</option>
            </select>`;
  } else if (act === "kuva") {
    container.innerHTML = `
            ${createInfo(tips.kuva)}
            <select id="lfg-kuva-type" class="wf-input" aria-label="${escapeHTML(nombres.tipoMision)}" onchange="generateLFGMessage()">
                <option value="Survival">${escapeHTML(roles.kuvaSurvival || "Survival")}</option>
                <option value="Flood">${escapeHTML(roles.kuvaFlood || "Flood")}</option>
                <option value="Siphon">${escapeHTML(roles.kuvaSiphon || "Siphon")}</option>
            </select>`;
  } else if (act === "sirius" || act === "orion") {
    container.innerHTML = createInfo(tips.jadeConstellation);
  } else if (act === "follie") {
    container.innerHTML = createInfo(tips.follie);
  } else if (act === "archon") {
    container.innerHTML = createInfo(tips.archon);
  } else if (act === "sortie") {
    container.innerHTML = createInfo(tips.sortie);
  } else if (act === "icebind") {
    container.innerHTML = `
            ${createInfo(tips.icebind)}
            <div class="lfg-grid">
                ${createCheckbox("Support", roles.support, tips.support)}
                ${createCheckbox("Tank", roles.tank)}
                ${createCheckbox("CC", roles.cc)}
                ${createCheckbox("DPS", roles.dps, tips.dps)}
            </div>`;
  } else if (act === "lich") {
    container.innerHTML = `
            ${createInfo(tips.lich)}
            ${createSelect("lfg-lich-type", nombres.tipoAdversario, [["Lich", roles.lich], ["Sister", roles.sister], ["Coda", roles.coda]])}
            ${createSelect("lfg-lich-mode", nombres.modalidad, [["murmur", roles.murmur], ["killconvert", roles.killconvert], ["thrallshare", roles.thrallshare]])}`;
  } else if (act === "cascade") {
    container.innerHTML = `
            ${createInfo(tips.cascade)}
            ${createSelect("lfg-cascade-mode", nombres.dificultad, [["normal", roles.normal], ["SP", roles.steelpath]])}
            ${createSelect("lfg-cascade-pace", t.lblLfgPace || "Pace", [["levelcap", roles.levelcap], ["casual", roles.casual]])}
            <div class="lfg-grid">
                ${createCheckbox("Nuke", roles.nuke)}
                ${createCheckbox("Support", roles.support, tips.support)}
            </div>`;
  } else if (act === "spdisruption") {
    container.innerHTML = `
            ${createInfo(tips.spdisruption)}
            ${createSelect("lfg-disruption-pace", t.lblLfgPace || "Pace", [["rounds20", roles.rounds20], ["rounds40", roles.rounds40], ["levelcap", roles.levelcap]])}
            <div class="lfg-grid">
                ${createCheckbox("Nuke", roles.nuke)}
                ${createCheckbox("Speed", roles.speed)}
            </div>`;
  } else if (act === "isleweaver") {
    container.innerHTML = `
            ${createInfo(tips.isleweaver)}
            ${createSelect("lfg-isleweaver-mode", nombres.dificultad, [["normal", roles.normal], ["SP", roles.steelpath]])}`;
  } else if (act === "perita") {
    container.innerHTML = `
            ${createInfo(tips.perita)}
            ${createSelect("lfg-perita-boss", nombres.jefe, [["any", roles.bossAny], ["Dactolyst"], ["Hunhullus"], ["Prime Vanguard"]])}`;
  } else if (act === "exploiter") {
    container.innerHTML = `
            ${createInfo(tips.exploiter)}
            <div class="lfg-grid">
                ${createCheckbox("Volt", "Volt")}
                ${createCheckbox("Gauss", "Gauss")}
                ${createCheckbox("Wisp", "Wisp")}
                ${createCheckbox("Titania", "Titania")}
            </div>`;
  } else if (act === "railjack") {
    container.innerHTML = `
            ${createInfo(tips.voidstorm)}
            ${createSelect("lfg-railjack-mode", nombres.dificultad, [["normal", roles.normal], ["SP", roles.steelpath]])}
            <div class="lfg-grid">
                ${createCheckbox("Pilot", roles.pilot)}
                ${createCheckbox("Gunner", roles.gunner)}
            </div>`;
  } else if (act === "radshare") {
    container.innerHTML = `
            <div style="padding:10px; background:#1a1c20; border:1px dashed #444; color:#aaa; font-size:0.9em;">
                <strong>${escapeHTML(t.lfgOpts.radshareInfo)}</strong>
                <div>${escapeHTML(tips.radshare || "")}</div>
                <div id="lfg-radshare-falta" role="status" style="margin-top:6px; color:#f1c40f;"></div>
            </div>`;
  }
  generateLFGMessage();
}

function createCheckbox(val, label, tip = "") {
  const tooltip = tip ? `data-tooltip="${escapeHTML(tip)}"` : "";
  return `<label class="lfg-checkbox-wrapper"><input type="checkbox" class="lfg-role" value="${escapeHTML(val)}" onchange="generateLFGMessage()"> <span class="lfg-label" ${tooltip}>${escapeHTML(label)}</span></label>`;
}

export function generateLFGMessage() {
  if (lfgRafId) cancelAnimationFrame(lfgRafId);

  lfgRafId = requestAnimationFrame(() => {
    lfgRafId = null;

    const actEl = document.getElementById("lfgActivity");
    const extraEl = document.getElementById("lfgExtra");

    if (!actEl) return;

    const act = actEl.value;
    const extra = extraEl ? extraEl.value.trim() : "";

    const t = TEXTS[state.currentLang];
    const opts = t.lfgOpts || {};

    const falta = document.getElementById("lfg-radshare-falta");
    if (falta) falta.textContent = extra ? "" : opts.radshareNeedRelic;

    let activityName = opts[act] || act.toUpperCase();
    let msg = `H ${activityName}`;

    const optionsContainer = document.getElementById("lfg-dynamic-options");
    const roleKeys = {
      DPS: "dps",
      Lures: "lure",
      Support: "support",
      Tank: "tank",
      CC: "cc",
      Nuke: "nuke",
      Speed: "speed",
      Pilot: "pilot",
      Gunner: "gunner",
    };
    const roleTexts = t.lfgRoles || {};
    const getRoles = () => {
      if (!optionsContainer) return [];
      return Array.from(
        optionsContainer.querySelectorAll(".lfg-role:checked"),
      ).map((c) => roleTexts[roleKeys[c.value]] || c.value);
    };

    if (act === "eidolon") {
      const runsEl = document.getElementById("lfg-eidolon-runs");
      const runs = runsEl ? runsEl.value : "3x3";

      msg = `H ${activityName} ${runs}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "netra") {
      msg = `H ${activityName}`;
    } else if (act === "temporal") {
      const eliteEl = document.getElementById("lfg-temp-elite");
      const prefix = eliteEl?.checked
        ? state.currentLang === "es"
          ? "Élite "
          : "Elite "
        : "";
      msg = `H ${prefix}${activityName}`;
    } else if (act === "eda") {
      const eliteEl = document.getElementById("lfg-eda-elite");
      const prefix = eliteEl?.checked
        ? state.currentLang === "es"
          ? "Élite "
          : "Elite "
        : "";
      msg = `H ${prefix}${activityName}`;
    } else if (act === "profit") {
      msg = `H ${activityName}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "arbi") {
      const arbiTypeEl = document.getElementById("lfg-arbi-type");
      if (arbiTypeEl) {
        const arbiVal = arbiTypeEl.value;
        const arbiLabel = roleTexts[arbiVal.toLowerCase()] || arbiVal;
        msg = `H ${arbiLabel} ${activityName}`;
      }
    } else if (act === "circuit") {
      const modeEl = document.getElementById("lfg-circuit-mode");
      const prefix = modeEl?.value === "SP" ? "SP " : "";
      msg = `H ${prefix}${activityName}`;
    } else if (act === "eso" || act === "so") {
      msg = `H ${activityName}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "isovault") {
      const tierEl = document.getElementById("lfg-isovault-tier");
      const tier = tierEl ? tierEl.value : "T3";
      msg = `H ${tier} ${activityName}`;
    } else if (act === "kuva") {
      const typeEl = document.getElementById("lfg-kuva-type");
      const type = typeEl ? typeEl.value : "Survival";
      const kuvaMap = { Survival: roleTexts.kuvaSurvival, Flood: roleTexts.kuvaFlood, Siphon: roleTexts.kuvaSiphon };
      msg = `H ${activityName} ${kuvaMap[type] || type}`;
    } else if (act === "icebind" || act === "exploiter") {
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "lich") {
      const r = t.lfgRoles || {};
      const type = document.getElementById("lfg-lich-type")?.value || "Lich";
      const mode = document.getElementById("lfg-lich-mode")?.value || "murmur";
      msg = `H ${r[type.toLowerCase()] || type} ${r[mode] || mode}`;
    } else if (act === "cascade") {
      const r = t.lfgRoles || {};
      const sp = document.getElementById("lfg-cascade-mode")?.value === "SP" ? "SP " : "";
      const pace = document.getElementById("lfg-cascade-pace")?.value || "levelcap";
      msg = `H ${sp}${activityName} ${r[pace] || pace}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "spdisruption") {
      const r = t.lfgRoles || {};
      const pace = document.getElementById("lfg-disruption-pace")?.value || "rounds20";
      msg = `H SP ${r.disruption || "Disruption"} ${r[pace] || pace}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    } else if (act === "isleweaver") {
      const sp = document.getElementById("lfg-isleweaver-mode")?.value === "SP" ? "SP " : "";
      msg = `H ${sp}${activityName}`;
    } else if (act === "perita") {
      const boss = document.getElementById("lfg-perita-boss")?.value || "any";
      msg = boss === "any" ? `H ${activityName}` : `H ${activityName} ${boss}`;
    } else if (act === "railjack") {
      const r = t.lfgRoles || {};
      const sp = document.getElementById("lfg-railjack-mode")?.value === "SP" ? "SP " : "";
      msg = `H ${sp}${r.voidstorm || "Void Storms"}`;
      const roles = getRoles();
      if (roles.length > 0) msg += ` LF ${roles.join("/")}`;
    }

    if (extra) msg += ` ${extra}`;

    msg += ` ${squadTag(state?.lfgCount, squadSizeOf(act))}`;

    const box = document.getElementById("finalMessage");
    if (box && box.innerText !== msg) {
      box.innerText = msg;
    }
  });
}

export function toggleLfgDropdown() {
  const abierto = !document.getElementById("lfgDropdown").classList.toggle("hidden");
  document.getElementById("lfgActivityInput")?.setAttribute("aria-expanded", String(abierto));
}

export function selectLfgOption(value, text) {
  document.getElementById("lfgActivity").value = value;
  state.lfgActivity = value;
  const label = TEXTS[state.currentLang]?.lfgOpts?.[value] || text;
  document.getElementById("lfgSelectedText").innerText = label;
  document.getElementById("lfgDropdown").classList.add("hidden");
  document.getElementById("lfgActivityInput")?.setAttribute("aria-expanded", "false");
  updateLFGUI();
  saveAppState();
}

export function initLFGPresets() {
  const lfgContainer = document.getElementById("mode-lfg");
  if (!lfgContainer || document.getElementById("lfg-presets-area")) return;

  const presetArea = document.createElement("div");
  presetArea.id = "lfg-presets-area";
  presetArea.className = "lfg-presets-container";

  lfgContainer.append(presetArea);

  renderLFGPresets();

  if (!document.getElementById("trade-presets-area")) {
    const tradeArea = document.createElement("div");
    tradeArea.id = "trade-presets-area";
    tradeArea.className = "lfg-presets-container";
    presetArea.after(tradeArea);
    renderTradePresets();
  }
}

export function renderTradePresets() {
  const container = document.getElementById("trade-presets-area");
  if (!container) return;

  const t = TEXTS[state.currentLang].tradePresets || {};
  const delLabel = TEXTS[state.currentLang].deleteItem || "Delete";
  const currentText = document.getElementById("trade-msg-input")?.value || "";

  let html = `<div class="presets-header">
                  <span style="font-size:0.85em; font-weight:bold; color:#888;">${escapeHTML(
    t.title || "Trade Messages",
  )}</span>
                  <button class="mini-action-btn vs-btn" data-action="save-trade-preset">+ ${escapeHTML(
    t.btnSave || "Save",
  )}</button>
                </div>
                <textarea id="trade-msg-input" class="wf-input" aria-label="${escapeHTML(TEXTS[state.currentLang].controls.mensajeComercio)}" rows="2"
                  placeholder="${escapeHTML(t.placeholderText || "WTS [Arcane Energize] 100p")}"
                  style="width:100%; resize:vertical; margin-bottom:8px; font-size:0.85em;">${escapeHTML(currentText)}</textarea>`;

  if (!state.tradePresets || state.tradePresets.length === 0) {
    html += emptyHintHtml(t.empty || "No saved trade messages.", t.emptyHint);
  } else {
    html += `<div class="presets-list">`;
    state.tradePresets.forEach((p, index) => {
      html += `
                <div class="preset-chip vs-chip" data-action="load-trade-preset" data-index="${index}" title="${escapeHTML(p.text)}">
                    <span class="p-name" role="button" tabindex="0" data-key-click>${escapeHTML(p.name)}</span>
                    <button type="button" class="p-del" data-action="delete-trade-preset" data-index="${index}" aria-label="${escapeHTML(delLabel)}" title="${escapeHTML(delLabel)}">×</button>
                </div>
            `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
}

const saveTradePreset = function () {
  const t = TEXTS[state.currentLang].tradePresets || {};
  const initialText = (document.getElementById("trade-msg-input")?.value || "").trim();
  if (!initialText) {
    showToast(t.emptyMsg || "Write a message first");
    return;
  }
  showCustomPrompt(t.placeholderName || "Preset name", (name) => {
    const text = (document.getElementById("trade-msg-input")?.value || "").trim();
    if (!text) return;
    if (!state.tradePresets) state.tradePresets = [];
    state.tradePresets.push({ name, text });
    saveAppState();
    renderTradePresets();
    showToast((TEXTS[state.currentLang].tradePresets || {}).saved || "Preset saved");
  });
};

const loadTradePreset = function (index) {
  const p = state.tradePresets[index];
  if (!p) return;
  const input = document.getElementById("trade-msg-input");
  if (input) input.value = p.text;
  ClipboardService.copy(p.text)
    .then((via) => {
      const t = TEXTS[state.currentLang];
      showToast(via === "queued"
        ? (t.clipboard?.queued || "It will be copied when you come back to the tab")
        : (t.tradePresets?.copied || t.clipboard?.copied || "Copied!"));
    })
    .catch((err) => console.error("Error al copiar: ", err));
};

const deleteTradePreset = function (index) {
  const t = TEXTS[state.currentLang].tradePresets || {};
  showCustomConfirm(t.deleteConfirm || "Delete this preset?", () => {
    const [item] = state.tradePresets.splice(index, 1);
    saveAppState();
    renderTradePresets();
    if (!item) return;
    const u = TEXTS[state.currentLang].undo;
    showToast(u.tradePresetDeleted, {
      tag: "undo-trade-preset",
      action: {
        label: u.label,
        onClick: () => {
          state.tradePresets.splice(index, 0, item);
          saveAppState();
          renderTradePresets();
        },
      },
    });
  });
};

export function renderLFGPresets() {
  const container = document.getElementById("lfg-presets-area");
  if (!container) return;

  const t = TEXTS[state.currentLang].lfgPresets;
  const delLabel = TEXTS[state.currentLang].deleteItem || "Delete";

  let html = `<div class="presets-header">
                  <span style="font-size:0.85em; font-weight:bold; color:#888;">${escapeHTML(
    t.title,
  )}</span>
                  <button class="mini-action-btn vs-btn" data-action="save-lfg-preset">+ ${escapeHTML(
    t.btnSave,
  )}</button>
                </div>`;

  if (!state.lfgPresets || state.lfgPresets.length === 0) {
    html += emptyHintHtml(t.empty, t.emptyHint);
  } else {
    html += `<div class="presets-list">`;
    const opts = TEXTS[state.currentLang]?.lfgOpts || {};
    state.lfgPresets.forEach((p, index) => {
      html += `
                <div class="preset-chip vs-chip" data-action="load-lfg-preset" data-index="${index}">
                    <span class="p-name" role="button" tabindex="0" data-key-click>${escapeHTML(p.name)}</span>
                    <span class="p-act">${escapeHTML(
        opts[p.activity] || p.activity.toUpperCase(),
      )}</span>
                    <button type="button" class="p-del" data-action="delete-lfg-preset" data-index="${index}" aria-label="${escapeHTML(delLabel)}" title="${escapeHTML(delLabel)}">×</button>
                </div>
            `;
    });
    html += `</div>`;
  }

  container.innerHTML = html;
}

const saveLFGPreset = function () {
  const t = TEXTS[state.currentLang].lfgPresets;
  showCustomPrompt(t.placeholder, (name) => {
    const activity = document.getElementById("lfgActivity").value;
    const extra = document.getElementById("lfgExtra").value;
    const count = state.lfgCount;

    const roles = Array.from(document.querySelectorAll(".lfg-role:checked")).map(
      (c) => c.value,
    );

    const specificData = {};
    const runsEl = document.getElementById("lfg-eidolon-runs");
    if (runsEl) specificData.runs = runsEl.value;

    const arbiEl = document.getElementById("lfg-arbi-type");
    if (arbiEl) specificData.arbiType = arbiEl.value;

    const eliteEda = document.getElementById("lfg-eda-elite");
    if (eliteEda) specificData.elite = eliteEda.checked;

    const eliteTemp = document.getElementById("lfg-temp-elite");
    if (eliteTemp) specificData.eliteTemp = eliteTemp.checked;

    const selects = {};
    document.querySelectorAll("#lfg-dynamic-options select").forEach((s) => { selects[s.id] = s.value; });
    specificData.selects = selects;

    const newPreset = { name, activity, extra, count, roles, specificData };

    if (!state.lfgPresets) state.lfgPresets = [];
    state.lfgPresets.push(newPreset);
    saveAppState();
    renderLFGPresets();
    showToast((TEXTS[state.currentLang].lfgPresets || {}).saved || "Preset saved");
  });
};

const loadLFGPreset = function (index) {
  const p = state.lfgPresets[index];
  if (!p) return;

  document.getElementById("lfgActivity").value = p.activity;
  state.lfgActivity = p.activity;

  const t = TEXTS[state.currentLang];
  const actName = t.lfgOpts[p.activity] || p.activity;
  document.getElementById("lfgSelectedText").innerText = actName;

  updateLFGUI();

  document.getElementById("lfgExtra").value = p.extra || "";

  state.lfgCount = Math.max(1, Math.min(squadSizeOf(p.activity) - 1, p.count || 1));
  document.getElementById("lfgCountDisplay").innerText = state.lfgCount;

  if (p.roles && p.roles.length > 0) {
    p.roles.forEach((rVal) => {
      const chk = document.querySelector(`.lfg-role[value="${rVal}"]`);
      if (chk) chk.checked = true;
    });
  }

  if (p.specificData) {
    Object.entries(p.specificData.selects || {}).forEach(([id, value]) => {
      const el = document.getElementById(id);
      if (el) el.value = id === "lfg-arbi-type" && value === "Normal" ? "Casual" : value;
    });
    if (p.specificData.runs) {
      const el = document.getElementById("lfg-eidolon-runs");
      if (el) el.value = p.specificData.runs;
    }
    if (p.specificData.arbiType) {
      const el = document.getElementById("lfg-arbi-type");
      if (el) el.value = p.specificData.arbiType === "Normal" ? "Casual" : p.specificData.arbiType;
    }
    if (p.specificData.elite !== undefined) {
      const el = document.getElementById("lfg-eda-elite");
      if (el) el.checked = p.specificData.elite;
    }
    if (p.specificData.eliteTemp !== undefined) {
      const el = document.getElementById("lfg-temp-elite");
      if (el) el.checked = p.specificData.eliteTemp;
    }
  }

  generateLFGMessage();
  saveAppState();
  showToast((TEXTS[state.currentLang]?.lfgPresets?.loaded || 'Preset "{name}" loaded')
    .replace("{name}", p.name));
};

const deleteLFGPreset = function (index) {
  showCustomConfirm(TEXTS[state.currentLang].lfgPresets.deleteConfirm, () => {
    const [item] = state.lfgPresets.splice(index, 1);
    saveAppState();
    renderLFGPresets();
    if (!item) return;
    const u = TEXTS[state.currentLang].undo;
    showToast(u.lfgPresetDeleted, {
      tag: "undo-lfg-preset",
      action: {
        label: u.label,
        onClick: () => {
          state.lfgPresets.splice(index, 0, item);
          saveAppState();
          renderLFGPresets();
        },
      },
    });
  });
};

ClipboardService.respaldo = copiaPorSeleccion;
portapapeles.copia = (texto) => ClipboardService.copy(texto);

exposeGlobals({
  changeLFGCount,
  generateLFGMessage,
  toggleLfgDropdown,
  selectLfgOption,
  saveLFGPreset,
  loadLFGPreset,
  deleteLFGPreset,
  saveTradePreset,
  loadTradePreset,
  deleteTradePreset,
  copyText,
}, "ui.components/ui_lfg.js");

export function copyText() {
  const textToCopy = document.getElementById("finalMessage").innerText;
  // with the game in front the tab has no focus, so copy queues until focus returns
  ClipboardService.copy(textToCopy).then((via) => {
    const t = TEXTS[state.currentLang]?.clipboard;
    showToast(via === "queued"
      ? (t?.queued || "It will be copied when you come back to the tab")
      : (t?.copied || "Message copied!"));
    const btn = document.getElementById("btn-copy");
    if (btn && !btn.classList.contains("is-copied")) {
      const label = btn.textContent;
      btn.textContent = TEXTS[state.currentLang]?.btnCopied || "Copied";
      btn.classList.add("is-copied");
      setTimeout(() => {
        btn.textContent = label;
        btn.classList.remove("is-copied");
      }, 1500);
    }
  }).catch(console.warn);
}
