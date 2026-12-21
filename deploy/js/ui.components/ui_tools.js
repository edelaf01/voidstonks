import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { createHelpButton } from "./ui_hints.js";
import { BR_MODS, BR_ARCANOS, BR_INCARNON, normalizaConfigBR, comboArmaBR, baseIncarnonBR, condIncarnonBR, calculaBR, comparaSinBloodRush, bisBloodRush } from "../utils/blood_rush.js";
import { leeConfigBloodRush, guardaConfigBloodRush, cargaArmasBloodRush, cargaDetallesArmas } from "../services/blood_rush.service.js";
import { creaSelectorArma } from "./weapons/ui_weapon_picker.js";
import { renderModGroup } from "./weapons/ui_mod_cards.js";
import { escapeHTML } from "../utils/escape_html.js";

let mounted = false;
let rootEl = null;
let picker = null;
let config = null;
let armas = [];
let armasMap = new Map();
let loadState = "idle";
let loadSeq = 0;

const txt = () => (TEXTS[state.currentLang] || TEXTS.es).tools;
const locale = () => (state.currentLang === "en" ? "en-US" : "es-ES");
const byId = (id) => rootEl?.querySelector(`#${id}`) || null;
const fmtNum = (n, d) => Number(n).toLocaleString(locale(), { maximumFractionDigits: d });
const fmtPct = (n, t) => t.fmtPct.replace("{v}", fmtNum(n, 1));
const fmtMult = (n, t) => t.fmtMult.replace("{v}", fmtNum(n, 2));

function updateConfig(patch) {
  config = normalizaConfigBR({ ...config, ...patch });
  guardaConfigBloodRush(config);
}

const canUseAmalgamRipkas = () => config.arma === "Ripkas" && !config.manual;

function steelModsGroup() {
  if (canUseAmalgamRipkas()) return BR_MODS.steel;
  return Object.fromEntries(Object.entries(BR_MODS.steel).filter(([k]) => k !== "amalgam_ripkas"));
}

function ensureSteelAvailable() {
  if (config.steel === "amalgam_ripkas" && !canUseAmalgamRipkas()) {
    updateConfig({ steel: "true_steel", steelRango: 5 });
  }
}

function tierLabel(nivel, t) {
  const base = t.tiers[Math.min(6, Math.max(0, nivel))] || "";
  return nivel > 6 ? t.tierOver.replace("{tier}", base).replace("{n}", String(nivel)) : base;
}

function numField(key, label, min, max, step) {
  const id = `br-num-${key}`;
  return `<div class="br-field"><label class="br-label" for="${id}">${escapeHTML(label)}</label><input type="number" id="${id}" class="wf-input br-input" data-num="${key}" min="${min}" max="${max}" step="${step}" inputmode="decimal" value="${escapeHTML(String(config[key]))}" /></div>`;
}

function selectWeapon(name) {
  if (!name) return;
  updateConfig({ arma: name, manual: false });
  const manual = byId("br-manual");
  if (manual) manual.checked = false;
  byId("br-manual-box")?.classList.add("hidden");
  picker?.habilita(true);
  syncWeaponBase();
  syncIncarnonUI();
  syncModCards();
  renderResults();
}

function syncIncarnonUI() {
  const el = byId("br-incarnon");
  if (!el) return;
  const entry = !config.manual && config.arma && Object.hasOwn(BR_INCARNON, config.arma)
    ? BR_INCARNON[config.arma]
    : null;
  if (!entry) {
    el.classList.add("hidden");
    el.innerHTML = "";
    return;
  }
  const t = txt();
  const partes = [
    `<h4 class="br-group-title">${escapeHTML(t.incTitle)}</h4>`,
    `<label class="br-check" for="br-inc-forma"><input type="checkbox" id="br-inc-forma" class="br-check-input"${config.incarnonForma ? " checked" : ""} /><span>${escapeHTML(t.incForma)}</span></label>`,
    `<p class="br-note">${escapeHTML(t.incFormaNotas[entry.forma.nota])}</p>`,
  ];
  if (entry.ataques?.length) {
    const atqSel = entry.ataques.find((a) => a.id === config.incarnonAtaque) || null;
    const opts = [
      `<option value=""${config.incarnonAtaque === "" ? " selected" : ""}>${escapeHTML(t.incAtaqueNormal)}</option>`,
      ...entry.ataques.map((a) => {
        const label = t.incAtaqueOpt
          .replace("{name}", a.name)
          .replace("{cc}", fmtPct(a.cc, t))
          .replace("{cd}", fmtMult(a.cd, t));
        return `<option value="${escapeHTML(a.id)}"${a.id === config.incarnonAtaque ? " selected" : ""}>${escapeHTML(label)}</option>`;
      }),
    ].join("");
    const nota = atqSel ? `<p class="br-note">${escapeHTML(t.incAtaqueNotas[atqSel.nota])}</p>` : "";
    partes.push(`<div class="br-field"><label class="br-label" for="br-inc-ataque">${escapeHTML(t.incAtaque)}</label><select id="br-inc-ataque" class="wf-input br-select"${config.incarnonForma ? "" : " disabled"}>${opts}</select>${nota}</div>`);
  }
  const tiersEvo = new Set(entry.evo.map((e) => e.tier));
  const condSel = entry.cond.filter((c) => tiersEvo.has(c.tier));
  const condFijas = entry.cond.filter((c) => !tiersEvo.has(c.tier));
  if (entry.evo.length) {
    const opts = [`<option value=""${config.incarnonEvo === "" ? " selected" : ""}>${escapeHTML(t.none)}</option>`];
    for (const e of entry.evo) {
      const ef = [];
      if (e.cc) ef.push(t.incEfCC.replace("{v}", fmtPct(e.cc, t)));
      if (e.cd) {
        const cdTxt = t.incEfCD.replace("{v}", fmtNum(e.cd, 2));
        ef.push(entry.forma.cdEvoDoble === e.id ? `${cdTxt} ${t.incEfDoble}` : cdTxt);
      }
      const label = t.incEvoOpt
        .replace("{tier}", e.tier)
        .replace("{name}", e.name)
        .replace("{efecto}", ef.join(", "));
      opts.push(`<option value="${escapeHTML(e.id)}"${e.id === config.incarnonEvo ? " selected" : ""}>${escapeHTML(label)}</option>`);
    }
    if (condSel.length) {
      const condOpts = condSel.map((c) => {
        const label = t.incCondOpt.replace("{tier}", c.tier).replace("{name}", c.name);
        return `<option value="${escapeHTML(c.id)}"${c.id === config.incarnonEvo ? " selected" : ""}>${escapeHTML(label)}</option>`;
      }).join("");
      opts.push(`<optgroup label="${escapeHTML(t.incCondGroup)}">${condOpts}</optgroup>`);
    }
    partes.push(`<div class="br-field"><label class="br-label" for="br-inc-evo">${escapeHTML(t.incEvo)}</label><select id="br-inc-evo" class="wf-input br-select">${opts.join("")}</select></div>`);
  } else {
    partes.push(`<p class="br-note">${escapeHTML(t.incSinRamas)}</p>`);
  }
  for (const c of condFijas) {
    const texto = t.incCondFija
      .replace("{tier}", c.tier)
      .replace("{name}", c.name)
      .replace("{motivo}", t.incMotivos[c.motivo]);
    partes.push(`<p class="br-note br-note-cond">${escapeHTML(texto)}</p>`);
  }
  if (entry.adept) {
    const adeptTxt = t.incAdept.replace("{v}", String(entry.adept));
    partes.push(`<label class="br-check" for="br-inc-adept"><input type="checkbox" id="br-inc-adept" class="br-check-input"${config.incarnonAdept ? " checked" : ""} /><span>${escapeHTML(adeptTxt)}</span></label>`);
  }
  const cond = condIncarnonBR(config.arma, config);
  if (cond) {
    const aviso = `${t.incCondAviso.replace("{name}", cond.name)} ${t.incMotivos[cond.motivo]}`;
    partes.push(`<p class="br-aviso" role="note">${escapeHTML(aviso)}</p>`);
  }
  const w = armasMap.get(config.arma);
  if (w) {
    const adjusted = baseIncarnonBR(config.arma, { cc: w.cc, cd: w.cd }, config);
    if (adjusted.cc !== w.cc || adjusted.cd !== w.cd) {
      const incBaseStr = t.incBase
        .replace("{cc}", fmtPct(adjusted.cc, t))
        .replace("{cd}", fmtMult(adjusted.cd, t));
      partes.push(`<p class="br-base-summary">${escapeHTML(incBaseStr)}</p>`);
    }
  }
  el.innerHTML = partes.join("");
  el.classList.remove("hidden");
}

function syncWeaponBase() {
  const el = byId("br-weapon-base");
  if (!el) return;
  const t = txt();
  const w = !config.manual && config.arma ? armasMap.get(config.arma) : null;
  if (!w) {
    el.textContent = "";
    el.classList.add("hidden");
    return;
  }
  const combo = comboArmaBR(w.name);
  const baseStr = t.baseSummary.replace("{cc}", fmtPct(w.cc, t)).replace("{cd}", fmtMult(w.cd, t));
  const extra = combo.max !== 12
    ? t.baseComboMax.replace("{max}", String(combo.max)).replace("{hits}", fmtNum(combo.golpes, 0))
    : "";
  el.textContent = extra ? `${baseStr} · ${extra}` : baseStr;
  el.classList.remove("hidden");
}

function syncWeaponStatus() {
  const combo = byId("br-weapon-combo");
  const status = byId("br-weapon-status");
  if (!combo || !status) return;
  const t = txt();
  const busy = loadState === "loading";
  const empty = loadState === "empty";
  combo.classList.toggle("hidden", busy || empty);
  status.classList.toggle("hidden", !busy && !empty);
  status.innerHTML = busy
    ? `<div class="vs-loading-block br-loading" role="status" aria-live="polite"><span class="vs-spinner vs-spinner-sm" aria-hidden="true"></span><span class="vs-loading-label">${escapeHTML(t.loading)}</span></div>`
    : empty
      ? `<div class="br-empty-banner" role="alert"><span>${escapeHTML(t.noWeapons)}</span><button type="button" class="br-btn" data-br-retry="1">${escapeHTML(t.retry)}</button></div>`
      : "";
  syncWeaponBase();
}

function currentBase() {
  const chosen = config.arma ? armasMap.get(config.arma) : null;
  const combo = comboArmaBR(config.manual ? "" : config.arma);
  return config.manual
    ? { cc: config.ccManual, cd: config.cdManual, comboMax: combo.max, golpesNivel: combo.golpes }
    : chosen ? baseIncarnonBR(config.arma, { cc: chosen.cc, cd: chosen.cd, comboMax: combo.max, golpesNivel: combo.golpes }, config) : null;
}

function rankAria(tpl, name) {
  return tpl.replace("{mod}", name);
}

function syncBisBadge(show) {
  const btn = rootEl?.querySelector('.br-mod-card-btn[data-br-mod="bloodRush"]');
  if (!btn) return;
  const badge = btn.querySelector(".br-mod-badge");
  if (show && !badge) {
    const el = document.createElement("span");
    el.className = "br-mod-badge is-accent";
    el.textContent = txt().bisBadge;
    btn.appendChild(el);
  } else if (!show && badge) {
    badge.remove();
  }
}

function restoreFocus(selector, fallbackSelector) {
  const target = rootEl?.querySelector(selector);
  if (target && !target.disabled) {
    target.focus();
    return;
  }
  const fallback = fallbackSelector ? rootEl?.querySelector(fallbackSelector) : null;
  if (fallback && !fallback.disabled) fallback.focus();
}

function syncModCards() {
  const modsEl = byId("br-mod-cards");
  const arcEl = byId("br-arc-cards");
  if (!modsEl || !arcEl) return;
  ensureSteelAvailable();
  const t = txt();
  const base = currentBase();
  const bis = base ? bisBloodRush(base, config) : null;
  const isBis = Boolean(bis && !bis.sinDuplicate && config.bloodRush === bis.rango);

  const brMod = BR_MODS.bloodRush;
  const brSection = renderModGroup({
    single: true,
    cards: [{
      name: brMod.name,
      img: brMod.img,
      active: true,
      locked: true,
      cardData: { "br-mod": "bloodRush" },
      rankKey: "bloodRush",
      rankMod: "bloodRush",
      rank: config.bloodRush,
      maxRank: brMod.valores.length - 1,
      rankText: t.rankPerCombo.replace("{r}", String(config.bloodRush)).replace("{v}", fmtNum(brMod.valores[config.bloodRush], 1)),
      downAria: rankAria(t.rankDown, brMod.name),
      upAria: rankAria(t.rankUp, brMod.name),
      badge: isBis ? t.bisBadge : "",
      badgeAccent: true,
    }],
  });

  const steelGroup = steelModsGroup();
  const steelCards = Object.entries(steelGroup).map(([key, mod]) => {
    const active = config.steel === key;
    const r = active ? config.steelRango : mod.valores.length - 1;
    const rankText = t.rankPct
      .replace("{r}", String(r))
      .replace("{v}", fmtNum(key === "sacrificial_steel" && active && config.setSacrificial ? mod.valores[r] * 1.25 : mod.valores[r], 1));
    return {
      name: mod.name,
      img: mod.img,
      active,
      cardData: { "br-slot": "steel", "br-mod": key },
      rankKey: "steelRango",
      rankMod: key,
      rank: r,
      maxRank: mod.valores.length - 1,
      rankText,
      downAria: rankAria(t.rankDown, mod.name),
      upAria: rankAria(t.rankUp, mod.name),
    };
  });
  const steelExtra = config.steel === "sacrificial_steel"
    ? `<div id="br-sacrificial-wrap" class="br-sub-ctl"><label class="br-check" for="br-sacrificial"><input type="checkbox" id="br-sacrificial" class="br-check-input"${config.setSacrificial ? " checked" : ""} /><span>${escapeHTML(t.sacrificialSet)}</span></label><p class="br-note">${escapeHTML(t.sacrificialHelp)}</p></div>`
    : config.steel === "galvanized_steel"
      ? `<div id="br-galv-wrap" class="br-sub-ctl">${numField("cargas", t.galvStacks.replace("{cd}", fmtNum(BR_MODS.steel.galvanized_steel.cdPorCarga[config.steelRango], 1)), 0, 4, 1)}</div>`
      : "";
  const steelSection = renderModGroup({
    label: t.steelMod,
    ariaLabel: t.cardsCCAria,
    cards: steelCards,
    extraHtml: steelExtra,
  });

  const organCards = Object.entries(BR_MODS.organ).map(([key, mod]) => {
    const active = config.organ === key;
    const r = active ? config.organRango : mod.valores.length - 1;
    return {
      name: mod.name,
      img: mod.img,
      active,
      cardData: { "br-slot": "organ", "br-mod": key },
      rankKey: "organRango",
      rankMod: key,
      rank: r,
      maxRank: mod.valores.length - 1,
      rankText: t.rankPct.replace("{r}", String(r)).replace("{v}", fmtNum(mod.valores[r], 1)),
      downAria: rankAria(t.rankDown, mod.name),
      upAria: rankAria(t.rankUp, mod.name),
    };
  });
  const organSection = renderModGroup({
    label: t.organMod,
    ariaLabel: t.cardsCDAria,
    cards: organCards,
  });

  const mightMod = BR_MODS.gladiatorMight;
  const mightSection = renderModGroup({
    single: true,
    cards: [{
      name: mightMod.name,
      img: mightMod.img,
      active: config.might,
      cardData: { "br-toggle": "might" },
      rankKey: "mightRango",
      rankMod: "might",
      rank: config.mightRango,
      maxRank: mightMod.valores.length - 1,
      rankText: t.rankPct.replace("{r}", String(config.mightRango)).replace("{v}", fmtNum(mightMod.valores[config.mightRango], 1)),
      downAria: rankAria(t.rankDown, mightMod.name),
      upAria: rankAria(t.rankUp, mightMod.name),
    }],
    extraHtml: `${numField("piezas", t.gladiatorPieces, 0, 6, 1)}<p class="br-note">${escapeHTML(t.gladiatorHint)}</p>`,
  });

  const maimingMod = BR_MODS.maimingStrike;
  const maimingSection = renderModGroup({
    single: true,
    cards: [{
      name: maimingMod.name,
      img: maimingMod.img,
      active: config.maiming,
      cardData: { "br-toggle": "maiming" },
      rankKey: "maimingRango",
      rankMod: "maiming",
      rank: config.maimingRango,
      maxRank: maimingMod.valores.length - 1,
      rankText: t.rankPct.replace("{r}", String(config.maimingRango)).replace("{v}", fmtNum(maimingMod.valores[config.maimingRango], 1)),
      downAria: rankAria(t.rankDown, maimingMod.name),
      upAria: rankAria(t.rankUp, maimingMod.name),
      badge: t.slideOnly,
    }],
    extraHtml: `<p class="br-note">${escapeHTML(t.maimingNote)}</p>`,
  });

  const dupMod = BR_ARCANOS.duplicate;
  const dupSection = renderModGroup({
    single: true,
    cards: [{
      name: dupMod.name,
      img: dupMod.img,
      active: config.duplicate,
      cardData: { "br-toggle": "duplicate" },
      rankKey: "duplicateRango",
      rankMod: "duplicate",
      rank: config.duplicateRango,
      maxRank: dupMod.valores.length - 1,
      rankText: t.rankChance.replace("{r}", String(config.duplicateRango)).replace("{v}", fmtNum(dupMod.valores[config.duplicateRango], 1)),
      downAria: rankAria(t.rankDown, dupMod.name),
      upAria: rankAria(t.rankUp, dupMod.name),
    }],
    extraHtml: `<p class="br-note">${escapeHTML(t.duplicateNote)}</p>`,
  });

  modsEl.innerHTML = `${brSection}${steelSection}${organSection}${mightSection}${maimingSection}`;
  arcEl.innerHTML = dupSection;
}

function syncAllControls() {
  if (!rootEl) return;
  picker?.fija(config.arma);
  picker?.habilita(!config.manual);
  byId("br-manual").checked = config.manual;
  byId("br-manual-box").classList.toggle("hidden", !config.manual);
  syncModCards();
  rootEl.querySelectorAll("[data-num]").forEach((el) => { el.value = String(config[el.dataset.num]); });
  syncWeaponBase();
  syncIncarnonUI();
}

function renderResults() {
  const body = byId("br-results-body");
  if (!body) return;
  ensureSteelAvailable();
  const t = txt();
  const base = currentBase();
  if (!base) {
    const msg = loadState === "ready" && config.arma
      ? t.weaponGone.replace("{arma}", () => config.arma)
      : t.pickWeapon;
    body.innerHTML = `<div class="vs-empty br-empty-pick">${escapeHTML(msg)}</div>`;
    syncBisBadge(false);
    return;
  }

  const { filas, hitos, cd, duplicate } = calculaBR(base, config);
  const comp = comparaSinBloodRush(base, config);
  const dupOn = Boolean(duplicate);
  const bis = bisBloodRush(base, config);
  let bisHtml;
  if (bis.sinDuplicate) {
    bisHtml = `<div class="br-bis" role="note"><p class="br-bis-line">${escapeHTML(t.bisNoDup)}</p></div>`;
  } else {
    const applied = config.bloodRush === bis.rango;
    const bisLine = t.bisLine
      .replace("{r}", String(bis.rango))
      .replace("{combo}", String(bis.combo))
      .replace("{cc}", fmtPct(bis.cc, t))
      .replace("{opt}", fmtPct(bis.optimo, t))
      .replace("{dmg}", fmtMult(bis.medioDup, t));
    const overHtml = bis.sobraCC
      ? `<p class="br-bis-note">${escapeHTML(t.bisOverCC)}</p>`
      : "";
    const altHtml = bis.alternativa
      ? `<p class="br-bis-note">${escapeHTML(
          t.bisAlt
            .replace("{r}", String(bis.alternativa.rango))
            .replace("{dmg}", fmtMult(bis.alternativa.medioDup, t))
            .replace("{dmgBis}", fmtMult(bis.medioDup, t))
        )}</p>`
      : "";
    bisHtml = `<div class="br-bis"><div class="br-bis-head"><span class="br-bis-title">${escapeHTML(t.bisTitle)}</span><button type="button" class="br-btn br-bis-apply" data-br-bis="${bis.rango}"${applied ? " disabled" : ""}>${escapeHTML(applied ? t.bisApplied : t.bisApply)}</button></div><p class="br-bis-line">${escapeHTML(bisLine)}</p>${overHtml}${altHtml}</div>`;
  }

  const fichas = [
    `<div class="br-ficha"><dt>${escapeHTML(t.sumCD)}</dt><dd>${escapeHTML(fmtMult(cd, t))}</dd></div>`,
  ];
  if (duplicate) {
    const filaCercana = duplicate.sinTope ? null : filas.find((f) => f.combo === duplicate.comboCercano);
    const filaMax = filas.find((f) => f.combo === duplicate.comboMaxDano);
    const optVal = duplicate.sinTope
      ? `<dd class="br-ficha-nota">${escapeHTML(t.sumNoCap)}</dd>`
      : `<dd>${escapeHTML(fmtPct(duplicate.optimo, t))}</dd>`;
    fichas.push(`<div class="br-ficha"><dt>${escapeHTML(t.sumOptCC)}</dt>${optVal}</div>`);
    if (filaCercana) {
      const valCercano = t.sumComboVal
        .replace("{combo}", String(filaCercana.combo))
        .replace("{v}", fmtPct(filaCercana.cc, t));
      fichas.push(`<div class="br-ficha"><dt>${escapeHTML(t.sumNearCombo)}</dt><dd>${escapeHTML(valCercano)}</dd></div>`);
    }
    if (filaMax) {
      const valMax = t.sumComboVal
        .replace("{combo}", String(filaMax.combo))
        .replace("{v}", fmtMult(filaMax.medioDup, t));
      fichas.push(`<div class="br-ficha"><dt>${escapeHTML(t.sumMaxDmg)}</dt><dd>${escapeHTML(valMax)}</dd></div>`);
    }
  }
  const resumenHtml = `<dl class="br-resumen">${fichas.join("")}</dl>`;

  let dupAvisoHtml = "";
  if (comp) {
    const diff = comp.con.medioDup - comp.sin.medioDup;
    const verdictTpl = Math.abs(diff) < 0.005
      ? t.dupCmpSame
      : diff < 0
        ? t.dupCmpWithout
        : t.dupCmpWith;
    const verdict = verdictTpl
      .replace("{combo}", String(comp.combo))
      .replace("{medioCon}", fmtMult(comp.con.medioDup, t))
      .replace("{medioSin}", fmtMult(comp.sin.medioDup, t));
    const ccLine = t.dupCmpCC
      .replace("{ccCon}", fmtPct(comp.con.cc, t))
      .replace("{ccSin}", fmtPct(comp.sin.cc, t));
    const optLine = comp.desde === 1
      ? t.dupCmpFrom1
      : t.dupCmpFrom.replace("{desde}", String(comp.desde));
    dupAvisoHtml = `<p class="br-aviso" role="note">${escapeHTML(`${verdict} ${ccLine} ${optLine}`)}</p>`;
  }

  const rowsHtml = filas.map((f) => {
    const tierIdx = Math.min(6, Math.max(0, f.nivel));
    const nextPct = fmtPct(Math.min(99.9, f.siguiente * 100), t);
    const trAttr = dupOn && f.combo === duplicate.comboMaxDano ? ' class="br-fila-max" aria-current="true"' : "";
    const dupCell = dupOn ? `<td class="br-num">${escapeHTML(fmtPct(f.duplicado * 100, t))}</td>` : "";
    const avgVal = dupOn ? f.medioDup : f.medio;
    return `<tr${trAttr}><td class="br-num">${escapeHTML(t.fmtMult.replace("{v}", String(f.combo)))}</td><td class="br-num">${escapeHTML(fmtNum(f.golpes, 0))}</td><td class="br-num">${escapeHTML(fmtPct(f.cc, t))}</td>${dupCell}<td class="br-num br-avg">${escapeHTML(fmtMult(avgVal, t))}</td><td><span class="br-tier br-nivel-${tierIdx}">${escapeHTML(tierLabel(f.nivel, t))}</span></td><td class="br-num">${escapeHTML(nextPct)}</td></tr>`;
  }).join("");

  const hitosHtml = hitos.length
    ? `<ul class="br-milestones">${hitos.map((h) => {
        const tierIdx = Math.min(6, Math.max(0, h.nivel));
        const line = t.milestoneLine
          .replace("{combo}", String(h.combo))
          .replace("{hits}", fmtNum(h.golpes, 0))
          .replace("{unit}", h.golpes === 1 ? t.hitOne : t.hitMany);
        return `<li class="br-milestone"><span class="br-tier br-nivel-${tierIdx}">${escapeHTML(tierLabel(h.nivel, t))}</span><span class="br-milestone-meta">${escapeHTML(line)}</span></li>`;
      }).join("")}</ul>`
    : `<p class="vs-empty br-empty-inline">${escapeHTML(t.noMilestones)}</p>`;

  const maimingHtml = config.maiming
    ? `<p class="br-aviso" role="note">${escapeHTML(t.maimingWarn)}</p>`
    : "";

  const dupHead = dupOn ? `<th scope="col" class="br-num">${escapeHTML(t.colDup)}</th>` : "";
  const avgHead = dupOn ? t.colAvgDup : t.colAvg;

  body.innerHTML = `${maimingHtml}${bisHtml}${resumenHtml}${dupAvisoHtml}<div class="br-table-wrap"><table class="br-table" aria-label="${escapeHTML(t.tableAria)}"><thead><tr><th scope="col" class="br-num">${escapeHTML(t.colCombo)}</th><th scope="col" class="br-num">${escapeHTML(t.colHits)}</th><th scope="col" class="br-num">${escapeHTML(t.colCC)}</th>${dupHead}<th scope="col" class="br-num">${escapeHTML(avgHead)}</th><th scope="col">${escapeHTML(t.colTier)}</th><th scope="col" class="br-num">${escapeHTML(t.colNext)}</th></tr></thead><tbody>${rowsHtml}</tbody></table></div><div class="br-milestones-box"><h3 class="vs-section-title br-sub-title">${escapeHTML(t.milestonesTitle)}</h3>${hitosHtml}</div>`;
  syncBisBadge(!bis.sinDuplicate && config.bloodRush === bis.rango);
}

async function cargarArmas() {
  const seq = ++loadSeq;
  loadState = "loading";
  syncWeaponStatus();
  let list = [];
  try {
    const [res] = await Promise.all([cargaArmasBloodRush(), cargaDetallesArmas().catch(() => undefined)]);
    list = Array.isArray(res) ? res : [];
  } catch {
    list = [];
  }
  if (seq !== loadSeq) return;
  armas = list;
  armasMap = new Map(armas.map((w) => [w.name, w]));
  loadState = armas.length ? "ready" : "empty";
  if (mounted && rootEl) {
    picker?.refresca(armas.map((w) => w.name));
    if (loadState === "ready") picker?.fija(config.arma);
    picker?.habilita(!config.manual);
    syncWeaponStatus();
    syncIncarnonUI();
    renderResults();
  }
}

function wireEvents(root) {
  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-br-retry]")) return cargarArmas();
    const bisBtn = e.target.closest("[data-br-bis]");
    if (bisBtn) {
      updateConfig({ bloodRush: Number(bisBtn.dataset.brBis) });
      syncModCards();
      renderResults();
      return;
    }
    if (e.target.closest("#br-reset")) {
      config = normalizaConfigBR({ arma: config.arma });
      guardaConfigBloodRush(config);
      syncAllControls();
      renderResults();
      return;
    }
    const rankBtn = e.target.closest("[data-br-rank][data-br-step]");
    if (rankBtn && !rankBtn.disabled) {
      const key = rankBtn.dataset.brRank;
      const mod = rankBtn.dataset.brMod;
      const step = Number(rankBtn.dataset.brStep);
      updateConfig({ [key]: config[key] + step });
      syncModCards();
      renderResults();
      restoreFocus(
        `[data-br-rank="${key}"][data-br-mod="${mod}"][data-br-step="${step}"]`,
        `[data-br-rank="${key}"][data-br-mod="${mod}"][data-br-step="${-step}"]`
      );
      return;
    }
    const slotBtn = e.target.closest("[data-br-slot][data-br-mod]");
    if (slotBtn) {
      const slot = slotBtn.dataset.brSlot;
      const modKey = slotBtn.dataset.brMod;
      const group = slot === "steel" ? steelModsGroup() : slot === "organ" ? BR_MODS.organ : null;
      if (!group || !Object.hasOwn(group, modKey)) return;
      const rankKey = `${slot}Rango`;
      const active = config[slot] === modKey;
      updateConfig(active
        ? { [slot]: "", [rankKey]: 0 }
        : { [slot]: modKey, [rankKey]: group[modKey].valores.length - 1 });
      syncModCards();
      renderResults();
      restoreFocus(`[data-br-slot="${slot}"][data-br-mod="${modKey}"]`);
      return;
    }
    const toggleBtn = e.target.closest("[data-br-toggle]");
    if (toggleBtn) {
      const flag = toggleBtn.dataset.brToggle;
      updateConfig({ [flag]: !config[flag] });
      syncModCards();
      renderResults();
      restoreFocus(`[data-br-toggle="${flag}"]`);
    }
  });

  root.addEventListener("input", (e) => {
    const key = e.target.dataset?.num;
    if (!key) return;
    updateConfig({ [key]: e.target.value });
    renderResults();
  });

  root.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset?.num) {
      updateConfig({ [el.dataset.num]: el.value });
      el.value = String(config[el.dataset.num]);
    } else if (el.id === "br-manual") {
      updateConfig({ manual: el.checked });
      byId("br-manual-box")?.classList.toggle("hidden", !config.manual);
      picker?.habilita(!config.manual);
      syncWeaponBase();
      syncIncarnonUI();
      syncModCards();
    } else if (el.id === "br-sacrificial") {
      updateConfig({ setSacrificial: el.checked });
      syncModCards();
      byId("br-sacrificial")?.focus();
    } else if (el.id === "br-inc-forma") {
      updateConfig({ incarnonForma: el.checked });
      syncIncarnonUI();
    } else if (el.id === "br-inc-ataque") {
      updateConfig({ incarnonAtaque: el.value });
      syncIncarnonUI();
    } else if (el.id === "br-inc-evo") {
      updateConfig({ incarnonEvo: el.value });
      syncIncarnonUI();
    } else if (el.id === "br-inc-adept") {
      updateConfig({ incarnonAdept: el.checked });
      syncIncarnonUI();
    } else {
      return;
    }
    renderResults();
  });
}

function buildShell(host) {
  const t = txt();
  const root = document.createElement("div");
  root.className = "br-root";

  root.innerHTML = `<div class="br-head"><h2 class="vs-section-title br-title">${escapeHTML(t.title)}</h2><div class="br-head-actions"><button type="button" id="br-reset" class="br-btn">${escapeHTML(t.reset)}</button><span id="br-formula-help"></span></div></div>
    <div class="br-layout">
      <section class="br-panel br-settings">
        <h3 class="vs-section-title br-sub-title">${escapeHTML(t.settingsTitle)}</h3>
        <div class="br-group">
          <div id="br-weapon-status" class="hidden"></div>
          <div id="br-weapon-combo" class="br-combo">
            <label class="br-label" for="br-weapon-input">${escapeHTML(t.weapon)}</label>
            <div id="br-weapon-picker"></div>
          </div>
          <p id="br-weapon-base" class="br-base-summary hidden"></p>
          <div id="br-incarnon" class="br-incarnon hidden"></div>
          <label class="br-check br-manual-toggle" for="br-manual"><input type="checkbox" id="br-manual" class="br-check-input"${config.manual ? " checked" : ""} /><span>${escapeHTML(t.manual)}</span><span class="br-hint-inline">${escapeHTML(t.manualHint)}</span></label>
          <div id="br-manual-box" class="br-grid-2${config.manual ? "" : " hidden"}">${numField("ccManual", t.baseCC, 0, 1000, 0.1)}${numField("cdManual", t.baseCD, 1, 100, 0.1)}</div>
        </div>
        <div class="br-group">
          <h4 class="br-group-title">${escapeHTML(t.mods)}</h4>
          <div id="br-mod-cards" class="br-mod-sections"></div>
        </div>
        <div class="br-group">
          <h4 class="br-group-title">${escapeHTML(t.arcane)}</h4>
          <div id="br-arc-cards" class="br-mod-sections"></div>
        </div>
        <div class="br-group">
          <div class="br-group-head"><h4 class="br-group-title">${escapeHTML(t.extras)}</h4><span id="br-flat-help"></span></div>
          <div class="br-grid-2">${numField("rivenCC", t.rivenCC, -1000, 1000, 0.1)}${numField("rivenCD", t.rivenCD, -1000, 1000, 0.1)}${numField("planaCC", t.flatCC, 0, 1000, 0.1)}${numField("planaCD", t.flatCD, 0, 1000, 0.1)}</div>
          ${numField("comboInicial", t.initialCombo, 0, 240, 1)}
        </div>
      </section>
      <section class="br-panel br-results"><h3 class="vs-section-title br-sub-title">${escapeHTML(t.resultsTitle)}</h3><div id="br-results-body"></div></section>
    </div>`;

  root.querySelector("#br-formula-help").appendChild(
    createHelpButton({ title: t.helpTitle, body: t.helpBody, label: t.helpAria, align: "right" }));
  root.querySelector("#br-flat-help").appendChild(
    createHelpButton({ title: t.flatHelpTitle, body: t.flatHelpBody, label: t.flatHelpAria, align: "left" }));

  host.replaceChildren(root);
  rootEl = root;
  picker?.destruye();
  picker = creaSelectorArma({
    raiz: root.querySelector("#br-weapon-picker"),
    idPrefijo: "br-weapon",
    textos: { placeholder: t.searchPh, aria: t.searchAria, listAria: t.listAria, noResults: t.noResults },
    alElegir: selectWeapon,
    detalle: (n) => {
      const w = armasMap.get(n);
      return w ? `${fmtPct(w.cc, t)} · ${fmtMult(w.cd, t)}` : "";
    },
  });
  picker.refresca(armas.map((w) => w.name));
  picker.fija(config.arma || "");
  picker.habilita(!config.manual);
  wireEvents(root);
  syncModCards();
  syncIncarnonUI();
  syncWeaponStatus();
  renderResults();
}

state.subscribe("currentLang", () => {
  if (!mounted) return;
  const host = document.getElementById("tools-content");
  if (!host) return;
  buildShell(host);
});

export function renderToolsTab() {
  const host = document.getElementById("tools-content");
  if (!host) return;
  if (!config) config = leeConfigBloodRush();
  ensureSteelAvailable();
  if (mounted && rootEl && host.contains(rootEl)) {
    if (loadState === "idle") cargarArmas();
    return;
  }
  mounted = true;
  buildShell(host);
  if (loadState === "idle") cargarArmas();
}
