import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { MD_BONOS, RIVEN_CC_MIN, RIVEN_CC_MAX, comboMaxArma, claveFijosMD, normalizaConfigMD, totalesBonos, minimoMods } from "../utils/melee_duplicate.js";
import { leeConfigMeleeDuplicate, guardaConfigMeleeDuplicate, cargaArmasMeleeDuplicate, cargaDetallesArmas } from "../services/melee_duplicate.service.js";
import { creaSelectorArma } from "./weapons/ui_weapon_picker.js";
import { getWeaponImagePath, getWeaponDetails, DEFAULT_WEAPON_DATA_URL } from "../utils/rivens/weapon_image.js";
import { escapeHTML } from "../utils/escape_html.js";
import { mkEl, fmtAltLabel, fmtAltVal, buildModRow, buildAltRow, withRankLock, withoutRankLock, restoreRankFocus } from "./ui_tools_ranks.js";

const EPS = 1e-9;
const CHECK_ITEMS = MD_BONOS.filter((b) => !b.opciones && b.tipo !== "combo");
const KULLERVO_ITEM = MD_BONOS.find((b) => b.id === "kullervo");

let mounted = false;
let rootEl = null;
let picker = null;
let pickerTexts = null;
let config = null;
let armas = [];
let armasMap = new Map();
let loadState = "idle";
let loadSeq = 0;
let comboBtnsMax = 0;
let ccEdited = false;
let liveTimer = null;
let lastLiveText = "";

const txt = () => (TEXTS[state.currentLang] || TEXTS.es).tools;
const locale = () => (state.currentLang === "en" ? "en-US" : "es-ES");
const byId = (id) => rootEl?.querySelector(`#${id}`) || null;
const currentWeapon = () => (config.ccManual === null && config.arma ? armasMap.get(config.arma) || null : null);
const currentCC = () => (config.ccManual !== null ? config.ccManual : currentWeapon()?.cc ?? null);
const currentComboMax = () => comboMaxArma(currentWeapon()?.name);
const currentEffectiveMode = () => (currentWeapon()?.noHeavy !== true && config.modo === "heavy" ? "heavy" : "combo");
const currentLocksKey = () => claveFijosMD(currentWeapon()?.name || "", currentEffectiveMode());

function parseClamped(raw, min, max) {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(max, Math.max(min, n));
  return clamped === 0 ? 0 : clamped;
}

function fmtNum(val, digits = 1) {
  const rounded = Number(val.toFixed(digits));
  const clean = Math.abs(rounded) < EPS ? 0 : rounded;
  return clean.toLocaleString(locale(), { maximumFractionDigits: digits });
}

const fmtPct = (val, t, digits = 1) => t.fmtPct.replace("{v}", fmtNum(val, digits));

function ccDisplayNum(val) {
  let n = Number(val.toFixed(1));
  if (val < 100 - EPS && n >= 100) n = 99.9;
  else if (val > 100 + EPS && n <= 100) n = 100.1;
  else if (val < 200 - EPS && n >= 200) n = 199.9;
  return Math.abs(n) < EPS ? 0 : n;
}

function dupDisplayNum(val) {
  let n = Number(val.toFixed(1));
  if (val < 100 - EPS && n >= 100) n = 99.9;
  else if (val > EPS && n <= 0) n = 0.1;
  return Math.abs(n) < EPS ? 0 : n;
}

const fmtCC = (val, t) => fmtPct(ccDisplayNum(val), t, 1);
const fmtDup = (val, t) => fmtPct(dupDisplayNum(val), t, 1);
const fmtRiven = (val, t) => fmtPct(Math.ceil(val * 10 - EPS) / 10, t, 1);

function fmtDelta(ccDisp, withinTol, t) {
  const delta = Number((ccDisp - 100).toFixed(1));
  if (Math.abs(delta) < EPS) return t.deltaExact;
  if (delta > 0) return t.deltaOver.replace("{v}", fmtPct(delta, t, 1));
  const key = withinTol ? "deltaNear" : "deltaShort";
  return t[key].replace("{v}", fmtPct(-delta, t, 1));
}

function fmtBonus(mod, effectiveCombo, t) {
  if (mod.kind === "set") return t.bonusSet;
  if (mod.kind === "reflex") return t.bonusReflex.replace("{c}", String(mod.floorCombo));
  if (mod.kind === "combo") {
    return t.bonusCombo.replace("{v}", fmtPct(mod.pct, t, 1)).replace("{c}", String(effectiveCombo));
  }
  const signed = `${mod.pct > 0 ? "+" : ""}${fmtPct(mod.pct, t, 1)}`;
  return (mod.kind === "heavy" ? t.bonusHeavy : t.bonusCc).replace("{v}", signed);
}

function updateConfig(patch) {
  config = normalizaConfigMD({ ...config, ...patch });
  guardaConfigMeleeDuplicate(config);
}

function activeBuffSummary(ext, t) {
  const b = config.bonos;
  const parts = [];
  if (b.voruna) parts.push("Voruna");
  if (b.kullervo > 0) parts.push(`Kullervo +${fmtPct(b.kullervo, t, 0)}`);
  if (b.harrow) parts.push("Harrow");
  if (b.gyre) parts.push("Gyre");
  if (b.avenger) parts.push("Avenger");
  if (b.naramon) parts.push("Naramon");
  if (b.gladiator > 0) parts.push(`Gladiator ${b.gladiator}`);
  if (ext.reflexActivo) parts.push(`Reflex ${ext.reflexCargas}`);
  return parts.length ? parts.join(", ") : t.buffsNone;
}

function buildStatus(res, t) {
  const dupStr = fmtDup(res.dup, t);
  if (res.noSalta) {
    return { text: res.extYaLlega && res.modsExtra === 0 ? t.statusExtDead : t.statusDead, warn: true };
  }
  if (res.extYaLlega && res.modsExtra === 0) {
    if (res.cc > 100 + EPS) {
      const tpl = res.totalMods === 0 ? t.statusExtOver : t.statusExtOverMods;
      return { text: tpl.replace("{dup}", dupStr), warn: true };
    }
    return { text: t.statusExtExact.replace("{dup}", dupStr), warn: false };
  }
  if (res.cc >= 120 - EPS) return { text: t.statusOverHigh.replace("{dup}", dupStr), warn: true };
  if (res.cc >= 100 - EPS || res.maxDup >= 99 - EPS) return { text: t.statusDup.replace("{dup}", dupStr), warn: false };
  if (res.mods.length > 0) {
    const names = res.mods.map((m) => m.name).join(" + ");
    return { text: t.statusShortWith.replace("{dup}", dupStr).replace("{mods}", names), warn: true };
  }
  return { text: t.statusShortPlain.replace("{dup}", dupStr), warn: true };
}

function scheduleLive(text, { immediate = false } = {}) {
  clearTimeout(liveTimer);
  liveTimer = null;
  const apply = () => {
    const el = byId("md-live");
    if (!el || text === lastLiveText) return;
    lastLiveText = text;
    el.textContent = text;
  };
  if (immediate) apply();
  else liveTimer = setTimeout(apply, 350);
}

function renderBuffsHtml() {
  const rows = [];
  for (const item of MD_BONOS) {
    if (item.tipo === "combo") continue;
    const nameHtml = item.origen
      ? `${escapeHTML(item.origen)} · <strong>${escapeHTML(item.nombre)}</strong>`
      : `<strong>${escapeHTML(item.nombre)}</strong>`;
    if (item.opciones) {
      const optsHtml = item.opciones
        .map((val) => `<button type="button" class="md-seg-btn" data-kull="${val}" aria-pressed="false"></button>`)
        .join("");
      rows.push(`<div class="md-buff-row md-buff-row--ctrl" id="md-row-${item.id}"><span class="md-buff-name">${nameHtml}</span><div class="md-seg" id="md-kull-group" role="group">${optsHtml}</div></div>`);
    } else {
      rows.push(`<label class="md-buff-row" id="md-row-${item.id}"><span class="md-buff-left"><input class="md-check" type="checkbox" id="md-buff-${item.id}" data-buff-check="${item.id}" /><span class="md-buff-name">${nameHtml}</span></span><span class="md-buff-val" data-buff-val="${item.id}"></span></label>`);
    }
  }

  const gladBtns = [0, 1, 2, 3]
    .map((n) => `<button type="button" class="md-seg-btn" data-glad="${n}" aria-pressed="false">${n}</button>`)
    .join("");
  rows.push(`<div class="md-buff-row md-buff-row--ctrl" id="md-row-glad"><span class="md-buff-name"><strong id="md-glad-name"></strong> <span id="md-glad-sub"></span></span><div class="md-buff-right"><span class="md-buff-val" id="md-val-glad"></span><div class="md-seg" id="md-glad-group" role="group">${gladBtns}</div></div></div>`);

  const reflexBtns = [0, 1, 2, 3, 4]
    .map((s) => `<button type="button" class="md-seg-btn" data-reflex="${s}" aria-pressed="false">${s}</button>`)
    .join("");
  rows.push(`<div class="md-buff-row md-buff-row--ctrl" id="md-row-reflex" hidden><span class="md-buff-name"><strong>Galvanized Reflex</strong></span><div class="md-buff-right"><span class="md-buff-val" id="md-val-reflex"></span><div class="md-seg" id="md-reflex-group" role="group">${reflexBtns}</div></div></div>`);

  return rows.join("");
}

const setTextById = (id, text) => {
  const el = byId(id);
  if (el) el.textContent = text;
};

const setHidden = (id, hidden) => {
  const el = byId(id);
  if (el) el.hidden = hidden;
};

const setOptVal = (id, show, text) => {
  const el = byId(id);
  if (!el) return;
  el.hidden = !show;
  el.textContent = show ? text : "";
};

function syncTexts() {
  if (!rootEl) return;
  const t = txt();
  if (pickerTexts) {
    pickerTexts.placeholder = t.searchPh;
    pickerTexts.aria = t.searchAria;
    pickerTexts.listAria = t.listAria;
    pickerTexts.noResults = t.noResults;
  }
  const textPairs = [
    ["md-lbl-weapon", t.weapon],
    ["md-lbl-cc", t.ccLabel],
    ["md-lbl-riven", t.rivenLabel],
    ["md-lbl-mode", t.modeLabel],
    ["md-no-heavy-hint", t.noHeavy],
    ["md-heavy-hint", t.heavyHint],
    ["md-lbl-combo", t.heavyCombo],
    ["md-buffs-title", t.buffsTitle],
    ["md-res-title", t.resultTitle],
    ["md-cc-label", t.ccCaption],
    ["md-tick-0", fmtPct(0, t, 0)],
    ["md-tick-100", fmtPct(100, t, 0)],
    ["md-tick-200", fmtPct(200, t, 0)],
    ["md-glad-name", t.gladName],
    ["md-glad-sub", t.gladSub],
    ["md-lbl-prior-galv", t.priorGalv],
  ];
  for (const [id, val] of textPairs) setTextById(id, val);

  const ariaPairs = [
    ["md-weapon-input", t.searchAria],
    ["md-weapon-list", t.listAria],
    ["md-modes", t.modesAria],
    ["md-combo-grid", t.comboAria],
    ["md-bar", t.barAria],
    ["md-kull-group", t.kullAria],
    ["md-glad-group", t.gladAria],
    ["md-reflex-group", t.reflexAria],
  ];
  for (const [id, val] of ariaPairs) byId(id)?.setAttribute("aria-label", val);

  const heavyBtn = rootEl.querySelector('[data-mode="heavy"]');
  if (heavyBtn) heavyBtn.textContent = t.modeHeavy;

  for (const item of CHECK_ITEMS) {
    const valEl = rootEl.querySelector(`[data-buff-val="${item.id}"]`);
    if (valEl) {
      valEl.textContent = (item.tipo === "fijo" ? t.buffFlat : t.buffMods).replace("{v}", fmtPct(item.pct, t, 0));
    }
  }

  const kullLabels = { 0: t.buffOff, 100: t.buffKullHelminth, 200: t.buffKullFull };
  rootEl.querySelectorAll("[data-kull]").forEach((btn) => {
    const val = Number(btn.dataset.kull);
    btn.textContent = kullLabels[val] ?? (KULLERVO_ITEM?.tipo === "fijo" ? t.buffFlat : t.buffMods).replace("{v}", fmtPct(val, t, 0));
  });

  rootEl.querySelectorAll("[data-glad]").forEach((btn) => {
    const n = Number(btn.dataset.glad);
    const aria = n === 0 ? t.gladOptZero : n === 1 ? t.gladOptOne : t.gladOptMany.replace("{n}", String(n));
    btn.setAttribute("aria-label", aria);
  });

  rootEl.querySelectorAll("[data-reflex]").forEach((btn) => {
    const s = Number(btn.dataset.reflex);
    const aria = s === 0
      ? t.reflexOptZero
      : (s === 1 ? t.reflexOptOne : t.reflexOptMany).replace("{n}", String(s)).replace("{c}", String(s + 1));
    btn.setAttribute("aria-label", aria);
  });
}

function syncComboGrid(maxCombo, effectiveCombo, overridden) {
  const grid = byId("md-combo-grid");
  if (!grid) return;
  if (comboBtnsMax !== maxCombo) {
    comboBtnsMax = maxCombo;
    grid.innerHTML = Array.from(
      { length: maxCombo },
      (_, i) => `<button type="button" class="md-combo-btn" data-combo="${i + 1}">${i + 1}x</button>`
    ).join("");
  }
  const chosen = Math.min(config.comboPesado, maxCombo);
  grid.querySelectorAll("[data-combo]").forEach((btn) => {
    const c = Number(btn.dataset.combo);
    const isChosen = c === chosen;
    const isEffective = c === effectiveCombo;
    const isFloor = overridden && c < effectiveCombo;
    btn.classList.toggle("is-active", isEffective);
    btn.classList.toggle("is-floor", isFloor);
    btn.classList.toggle("is-chosen", overridden && isChosen);
    btn.setAttribute("aria-pressed", String(isEffective));
  });
}

function syncStepBtns(attr, val) {
  rootEl?.querySelectorAll(`[data-${attr}]`).forEach((btn) => {
    const n = Number(btn.dataset[attr]);
    btn.classList.toggle("is-active", n === val);
    btn.classList.toggle("is-filled", n > 0 && n <= val);
    btn.setAttribute("aria-pressed", String(n === val));
  });
}

function syncBuffsUI(ext, t) {
  const b = config.bonos;
  for (const item of CHECK_ITEMS) {
    const ctrl = byId(`md-buff-${item.id}`);
    const row = byId(`md-row-${item.id}`);
    const on = b[item.id] === true;
    if (ctrl) ctrl.checked = on;
    row?.classList.toggle("is-on", on);
  }

  byId("md-row-kullervo")?.classList.toggle("is-on", b.kullervo > 0);
  rootEl?.querySelectorAll("[data-kull]").forEach((btn) => {
    const on = Number(btn.dataset.kull) === b.kullervo;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", String(on));
  });

  byId("md-row-glad")?.classList.toggle("is-on", b.gladiator > 0);
  setOptVal("md-val-glad", b.gladiator > 0, `+${fmtPct(ext.gladiatorPct, t, 0)}`);
  syncStepBtns("glad", b.gladiator);

  const isHeavy = config.modo === "heavy";
  const reflexRow = byId("md-row-reflex");
  if (reflexRow) {
    reflexRow.hidden = !isHeavy;
    reflexRow.classList.toggle("is-on", ext.reflexActivo);
  }
  setOptVal("md-val-reflex", config.reflexCargas > 0, t.reflexVal.replace("{c}", String(config.reflexCargas + 1)));
  syncStepBtns("reflex", config.reflexCargas);

  const activeEl = byId("md-buffs-active");
  if (activeEl) {
    activeEl.textContent = activeBuffSummary(ext, t);
    activeEl.classList.toggle("has-active", ext.activos > 0);
  }
}

function syncWeaponUI({ syncCc = false } = {}) {
  const t = txt();
  const w = currentWeapon();
  const inputEl = byId("md-weapon-input");
  if (inputEl) inputEl.placeholder = config.ccManual !== null ? t.manualPh : t.searchPh;
  const img = byId("md-weapon-img");
  if (img) {
    if (w && loadState === "ready") {
      img.onerror = () => {
        img.onerror = null;
        img.src = DEFAULT_WEAPON_DATA_URL;
      };
      img.src = w.img || getWeaponImagePath(w.name, getWeaponDetails(w.name));
      img.hidden = false;
    } else {
      img.hidden = true;
    }
  }
  if (syncCc) {
    const ccInput = byId("md-cc");
    if (ccInput) {
      const cc = currentCC();
      ccInput.value = cc === null ? "" : String(cc);
    }
  }
}

function syncWeaponStatus() {
  const pickerHost = byId("md-weapon-picker-host");
  const status = byId("md-weapon-status");
  if (!pickerHost || !status) return;
  const t = txt();
  const busy = loadState === "loading";
  const failed = loadState === "error";
  pickerHost.hidden = busy || failed;
  status.hidden = !busy && !failed;
  status.innerHTML = busy
    ? `<div class="vs-loading-block md-loading" role="status" aria-live="polite"><span class="vs-spinner vs-spinner-sm" aria-hidden="true"></span><span class="vs-loading-label">${escapeHTML(t.loading)}</span></div>`
    : failed
      ? `<div class="md-error-banner" role="alert"><span>${escapeHTML(t.loadError)}</span><button type="button" class="tr-retry md-retry-btn" data-md-retry="1">${escapeHTML(t.retry)}</button></div>`
      : "";
}

function renderResults({ deferLive = false } = {}) {
  const t = txt();
  const w = currentWeapon();
  const noHeavy = w?.noHeavy === true;
  const maxCombo = currentComboMax();
  const isHeavy = !noHeavy && config.modo === "heavy";
  const effectiveMode = isHeavy ? "heavy" : "combo";
  const baseCombo = isHeavy ? Math.min(config.comboPesado, maxCombo) : maxCombo;
  const extPreview = totalesBonos(config.bonos, { modo: effectiveMode, combo: baseCombo, reflexCargas: config.reflexCargas });

  rootEl?.querySelectorAll("[data-mode]").forEach((btn) => {
    const mode = btn.dataset.mode;
    if (mode === "combo") btn.textContent = t.modeCombo.replace("{max}", String(maxCombo));
    if (mode === "heavy") {
      btn.disabled = noHeavy;
      if (noHeavy) {
        btn.title = t.noHeavy;
        btn.setAttribute("aria-describedby", "md-no-heavy-hint");
      } else {
        btn.removeAttribute("title");
        btn.removeAttribute("aria-describedby");
      }
    }
    btn.setAttribute("aria-pressed", String(mode === effectiveMode));
  });

  setHidden("md-no-heavy-hint", !noHeavy);
  setHidden("md-riven-x2", !isHeavy);
  setHidden("md-heavy-row", !isHeavy);
  setOptVal("md-eff-chip", extPreview.reflexActivo, t.effCombo.replace("{c}", String(extPreview.comboEfectivo)));
  syncComboGrid(maxCombo, extPreview.comboEfectivo, extPreview.reflexActivo);
  syncBuffsUI(extPreview, t);

  const resultEl = byId("md-result");
  if (!resultEl) return;
  const locksKey = claveFijosMD(w?.name || "", effectiveMode);
  const activeFijos = config.fijos[locksKey] || {};
  const cc = currentCC();
  const res = cc !== null && cc > EPS
    ? minimoMods(cc, effectiveMode, baseCombo, config.bonos, {
        riven: config.riven,
        reflexCargas: config.reflexCargas,
        arma: w?.name || "",
        priorGalv: config.priorGalv,
        fijos: activeFijos,
      })
    : null;
  resultEl.hidden = !res;
  if (!res) {
    scheduleLive("", { immediate: true });
    return;
  }

  const ccDisp = ccDisplayNum(res.cc);
  const ccStr = fmtPct(ccDisp, t, 1);
  const status = buildStatus(res, t);
  const deltaStr = fmtDelta(ccDisp, !status.warn, t);
  const countText = res.totalMods === 1 ? t.countOne : t.countMany.replace("{n}", String(res.totalMods));

  resultEl.classList.toggle("is-warn", status.warn);
  setTextById("md-mod-count", countText);
  setTextById("md-cc-val", ccStr);
  setTextById("md-cc-delta", deltaStr);
  setTextById("md-status", status.text);

  const clamped = Math.max(0, Math.min(200, res.cc));
  const basePct = Math.min(100, clamped) / 2;
  const overPct = Math.max(0, clamped - 100) / 2;
  const bar = byId("md-bar");
  if (bar) {
    bar.setAttribute("aria-valuenow", String(ccDisp));
    bar.setAttribute("aria-valuetext", ccStr);
  }
  const barBase = byId("md-bar-base");
  if (barBase) barBase.style.width = `${basePct.toFixed(2)}%`;
  const barOver = byId("md-bar-over");
  if (barOver) barOver.style.width = `${overPct.toFixed(2)}%`;

  const galvWrap = byId("md-galv-wrap");
  if (galvWrap) {
    galvWrap.hidden = !res.galvPrioCambia;
    galvWrap.classList.toggle("is-on", config.priorGalv);
  }
  const galvCheck = byId("md-prior-galv");
  if (galvCheck) galvCheck.checked = config.priorGalv;

  const modsEl = byId("md-mods");
  if (modsEl) {
    const items = res.mods.map((m) =>
      buildModRow(m, fmtBonus(m, res.comboEfectivo, t), Object.hasOwn(activeFijos, m.id), t)
    );
    if (res.altNMinus1) items.push(buildAltRow(res.altNMinus1, t, fmtCC, fmtDup));
    modsEl.replaceChildren(...items);
    modsEl.hidden = items.length === 0;
  }

  const notesEl = byId("md-notes");
  const noteTexts = [];
  if (res.rivenIdeal !== null) noteTexts.push(t.rivenIdeal.replace("{v}", fmtRiven(res.rivenIdeal, t)));
  if (res.comboDesde !== null) {
    noteTexts.push((res.comboDesde === maxCombo ? t.comboFromMax : t.comboFrom).replace("{c}", String(res.comboDesde)));
  }
  if (notesEl) {
    notesEl.replaceChildren(...noteTexts.map((text) => mkEl("p", "md-note", text)));
    notesEl.hidden = noteTexts.length === 0;
  }

  const modNames = res.mods.map((m) => (m.maxRank > 0 ? `${m.name} r${m.rank}` : m.name)).join(", ");
  const altText = res.altNMinus1 ? `${fmtAltLabel(res.altNMinus1, t)}: ${fmtAltVal(res.altNMinus1, t, fmtCC, fmtDup)}` : "";
  const extras = [altText, ...noteTexts].filter(Boolean).join(". ");
  const liveSummary = t.liveSummary
    .replace("{cc}", ccStr)
    .replace("{delta}", deltaStr)
    .replace("{status}", status.text)
    .replace("{count}", countText)
    .replace("{mods}", modNames ? `: ${modNames}` : "")
    .replace("{extra}", extras ? `. ${extras}` : "");
  scheduleLive(liveSummary, { immediate: !deferLive });
}

function selectWeapon(name) {
  if (!name || !armasMap.has(name)) return;
  ccEdited = false;
  const w = armasMap.get(name);
  updateConfig(w.noHeavy ? { arma: name, ccManual: null, modo: "combo" } : { arma: name, ccManual: null });
  syncWeaponUI({ syncCc: true });
  renderResults();
}

async function cargarArmas() {
  const seq = ++loadSeq;
  loadState = "loading";
  syncWeaponStatus();
  syncWeaponUI();
  let res = { armas: [], error: true };
  try {
    const [loaded] = await Promise.all([
      cargaArmasMeleeDuplicate(),
      cargaDetallesArmas().catch(() => undefined),
    ]);
    if (loaded && Array.isArray(loaded.armas)) res = loaded;
  } catch {
    res = { armas: [], error: true };
  }
  if (seq !== loadSeq) return;
  armas = res.error ? [] : res.armas;
  armasMap = new Map(armas.map((w) => [w.name, w]));
  loadState = !res.error && armas.length ? "ready" : "error";
  if (loadState === "ready" && !ccEdited && config.ccManual === null && (!config.arma || !armasMap.has(config.arma))) {
    const fallback = armasMap.has("Kronen Prime")
      ? "Kronen Prime"
      : armasMap.has("Lesion") ? "Lesion" : armas[0].name;
    config = normalizaConfigMD({ ...config, arma: fallback });
  }
  if (loadState === "ready" && currentWeapon()?.noHeavy && config.modo !== "combo") {
    updateConfig({ modo: "combo" });
  }
  if (mounted && rootEl) {
    picker?.refresca(armas.map((w) => w.name));
    picker?.fija(loadState === "ready" && config.ccManual === null ? config.arma : "");
    syncWeaponStatus();
    syncWeaponUI({ syncCc: !ccEdited && loadState === "ready" });
    renderResults();
  }
}

function wireEvents(root) {
  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-md-retry]")) return cargarArmas();
    const modeBtn = e.target.closest("[data-mode]");
    if (modeBtn) {
      if (modeBtn.disabled || (modeBtn.dataset.mode === "heavy" && currentWeapon()?.noHeavy)) return;
      updateConfig({ modo: modeBtn.dataset.mode });
      return renderResults();
    }
    const comboBtn = e.target.closest("[data-combo]");
    if (comboBtn) {
      updateConfig({ comboPesado: Number(comboBtn.dataset.combo) });
      return renderResults();
    }
    const kullBtn = e.target.closest("[data-kull]");
    if (kullBtn) {
      updateConfig({ bonos: { ...config.bonos, kullervo: Number(kullBtn.dataset.kull) || 0 } });
      return renderResults();
    }
    const gladBtn = e.target.closest("[data-glad]");
    if (gladBtn) {
      updateConfig({ bonos: { ...config.bonos, gladiator: Number(gladBtn.dataset.glad) || 0 } });
      return renderResults();
    }
    const reflexBtn = e.target.closest("[data-reflex]");
    if (reflexBtn) {
      updateConfig({ reflexCargas: Number(reflexBtn.dataset.reflex) || 0 });
      return renderResults();
    }
    const rankBtn = e.target.closest("[data-rank-mod]");
    if (rankBtn) {
      if (rankBtn.disabled) return;
      const modId = rankBtn.dataset.rankMod;
      const nextRank = Number(rankBtn.dataset.rankNext);
      const dir = rankBtn.dataset.rankDir;
      updateConfig({ fijos: withRankLock(config.fijos, currentLocksKey(), modId, nextRank) });
      renderResults();
      if (e.detail === 0) restoreRankFocus(rootEl, modId, dir);
      return;
    }
    const unlockBtn = e.target.closest("[data-rank-unlock]");
    if (unlockBtn) {
      const modId = unlockBtn.dataset.rankUnlock;
      updateConfig({ fijos: withoutRankLock(config.fijos, currentLocksKey(), modId) });
      renderResults();
      if (e.detail === 0) restoreRankFocus(rootEl, modId, "unlock");
      return;
    }
  });

  root.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "md-cc") {
      ccEdited = true;
      const val = parseClamped(el.value, 0, 300);
      updateConfig({ arma: "", ccManual: val });
      picker?.fija("");
      syncWeaponUI();
      return renderResults({ deferLive: true });
    }
    if (el.id === "md-riven") {
      const val = parseClamped(el.value, RIVEN_CC_MIN, RIVEN_CC_MAX);
      updateConfig({ riven: val ?? 0 });
      renderResults({ deferLive: true });
    }
  });

  root.addEventListener("change", (e) => {
    const el = e.target;
    if (el.id === "md-cc") {
      const cc = currentCC();
      el.value = cc === null ? "" : String(cc);
      return renderResults();
    }
    if (el.id === "md-riven") {
      const val = parseClamped(el.value, RIVEN_CC_MIN, RIVEN_CC_MAX);
      updateConfig({ riven: val ?? 0 });
      el.value = config.riven !== 0 ? String(config.riven) : "";
      return renderResults();
    }
    if (el.id === "md-prior-galv") {
      updateConfig({ priorGalv: el.checked });
      return renderResults();
    }
    if (el.dataset?.buffCheck) {
      updateConfig({ bonos: { ...config.bonos, [el.dataset.buffCheck]: el.checked } });
      renderResults();
    }
  });
}

function buildShell(host) {
  const t = txt();
  comboBtnsMax = 0;
  clearTimeout(liveTimer);
  liveTimer = null;
  lastLiveText = "";

  const root = document.createElement("div");
  root.className = "md-root";
  root.innerHTML = `<section class="md-input-card">
    <div class="md-field">
      <label id="md-lbl-weapon" for="md-weapon-input"></label>
      <div class="md-weapon-row">
        <img class="md-weapon-thumb" id="md-weapon-img" alt="" hidden />
        <div class="md-weapon-ctrl">
          <div id="md-weapon-status" hidden></div>
          <div id="md-weapon-picker-host"></div>
        </div>
      </div>
    </div>
    <div class="md-params-row">
      <div class="md-field">
        <label id="md-lbl-cc" for="md-cc"></label>
        <div class="md-num-wrap">
          <input class="wf-input md-num-input" id="md-cc" type="number" min="0" max="300" step="0.1" inputmode="decimal" />
          <span class="md-unit" aria-hidden="true">%</span>
        </div>
      </div>
      <div class="md-field">
        <label class="md-lbl-inline" for="md-riven"><span id="md-lbl-riven"></span><span class="md-x2" id="md-riven-x2" hidden>×2</span></label>
        <div class="md-num-wrap">
          <input class="wf-input md-num-input" id="md-riven" type="number" min="${RIVEN_CC_MIN}" max="${RIVEN_CC_MAX}" step="0.1" inputmode="decimal" placeholder="0" value="${config.riven !== 0 ? escapeHTML(String(config.riven)) : ""}" />
          <span class="md-unit" aria-hidden="true">%</span>
        </div>
      </div>
      <div class="md-field md-field--mode">
        <span class="md-lbl-text md-lbl-inline"><span id="md-lbl-mode"></span><span class="md-mode-note" id="md-no-heavy-hint" hidden></span></span>
        <div class="md-modes" id="md-modes" role="group">
          <button type="button" class="md-mode-btn" data-mode="combo" aria-pressed="false"></button>
          <button type="button" class="md-mode-btn" data-mode="heavy" aria-pressed="false"></button>
        </div>
      </div>
    </div>
    <div class="md-heavy-row" id="md-heavy-row" hidden>
      <p class="md-heavy-hint" id="md-heavy-hint"></p>
      <div class="md-combo-head">
        <span class="md-lbl-text" id="md-lbl-combo"></span>
        <span class="md-eff-chip" id="md-eff-chip" hidden></span>
      </div>
      <div class="md-combo-grid" id="md-combo-grid" role="group"></div>
    </div>
    <details class="md-buffs" id="md-buffs">
      <summary class="md-buffs-summary">
        <span id="md-buffs-title"></span>
        <span class="md-buffs-sep" aria-hidden="true">·</span>
        <span class="md-buffs-active" id="md-buffs-active"></span>
      </summary>
      <div class="md-buffs-list">${renderBuffsHtml()}</div>
    </details>
  </section>
  <p class="md-sr-only" id="md-live" aria-live="polite" aria-atomic="true"></p>
  <section class="tr-card md-result" id="md-result" aria-labelledby="md-res-title" hidden>
    <div class="md-res-head">
      <span class="hoy-title" id="md-res-title"></span>
      <span class="hoy-pill md-count-pill" id="md-mod-count"></span>
    </div>
    <div class="md-cc-readout">
      <span class="md-cc-big" id="md-cc-val"></span>
      <span class="md-cc-cap" id="md-cc-label"></span>
      <span class="md-cc-delta" id="md-cc-delta"></span>
    </div>
    <div class="md-bar-wrap">
      <div class="md-bar" id="md-bar" role="meter" aria-valuemin="0" aria-valuemax="200" aria-valuenow="0">
        <div class="md-bar-fill md-bar-fill--base" id="md-bar-base"></div>
        <div class="md-bar-fill md-bar-fill--over" id="md-bar-over"></div>
        <span class="md-bar-mark" aria-hidden="true"></span>
      </div>
      <div class="md-bar-ticks" aria-hidden="true">
        <span id="md-tick-0"></span>
        <span class="md-bar-tick-mid" id="md-tick-100"></span>
        <span id="md-tick-200"></span>
      </div>
    </div>
    <p class="md-status" id="md-status"></p>
    <label class="md-galv-toggle" id="md-galv-wrap" hidden><input class="md-check" type="checkbox" id="md-prior-galv" /><span id="md-lbl-prior-galv"></span></label>
    <ul class="tr-items md-mods-list" id="md-mods"></ul>
    <div class="md-notes" id="md-notes" hidden></div>
  </section>`;

  host.replaceChildren(root);
  rootEl = root;
  picker?.destruye();
  pickerTexts = { placeholder: t.searchPh, aria: t.searchAria, listAria: t.listAria, noResults: t.noResults };
  picker = creaSelectorArma({
    raiz: root.querySelector("#md-weapon-picker-host"),
    idPrefijo: "md-weapon",
    textos: pickerTexts,
    alElegir: selectWeapon,
    detalle: (n) => {
      const w = armasMap.get(n);
      if (!w) return "";
      const cur = txt();
      const cc = fmtPct(w.cc, cur, 1);
      return w.exalted ? `${cc} · ${cur.exaltedTag}` : cc;
    },
    aliasDe: (n) => {
      const w = armasMap.get(n);
      return w?.exalted && w.warframe ? w.warframe : null;
    },
    imagenDe: (n) => armasMap.get(n)?.img || null,
  });
  picker.refresca(armas.map((w) => w.name));
  picker.fija(loadState === "ready" && config.ccManual === null ? config.arma : "");
  wireEvents(root);
  syncTexts();
  syncWeaponStatus();
  syncWeaponUI({ syncCc: true });
  renderResults();
}

state.subscribe("currentLang", () => {
  if (!mounted || !rootEl) return;
  syncTexts();
  syncWeaponStatus();
  syncWeaponUI();
  renderResults();
});

export function renderToolsTab() {
  const host = document.getElementById("tools-content");
  if (!host) return;
  if (!config) config = leeConfigMeleeDuplicate();
  if (mounted && rootEl && host.contains(rootEl)) {
    if (loadState === "idle") cargarArmas();
    return;
  }
  mounted = true;
  buildShell(host);
  if (loadState === "idle") cargarArmas();
}
