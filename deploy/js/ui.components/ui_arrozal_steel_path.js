import { state } from "../state.js";
import { ARROZAL_STEEL_PATH_TEXTS } from "../assets/arrozal_steel_path_texts.js";
import { ascendSteelPath, runSteelPathAutomation } from "../utils/arrozal/motor.js";
import { HORA_ARROZAL } from "../utils/arrozal/reglas.js";
import {
  abandonArchimedea,
  archimedeaEnableMaxRank,
  ARCHIMEDEA_MODS,
  ARCHON_SHARD_ORDER,
  ARCHON_SHARDS,
  automationMilestones,
  availableShardCount,
  canEnableArchimedeaMod,
  canEnterSteelPath,
  claimArchimedeaRun,
  CODA_ANTIVIRUS,
  CODA_POTENCY_ORDER,
  equipArchonShard,
  forgeArchonShard,
  fuseCoalescentShard,
  fuseTauArchonShard,
  isCodaUnlocked,
  setParazonSlot,
  STEEL_PATH_LIMITS,
  steelEssenceGain,
  steelPathBonuses,
  strikeCodaHunt,
  toggleArchimedeaMod,
  toggleSteelAutomation,
} from "../utils/arrozal/steel_path.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { showCustomConfirm, showToast } from "./ui_components.js";
import { barra, boton, escribe, llena, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const AUTO_INTERVAL_MS = 5000;

const SHARD_ART = {
  crimson: { normal: "assets/items/archon_shard_crimson.webp", tau: "assets/relic_contents/archon_amars_shard.webp" },
  amber: { normal: "assets/items/archon_shard_amber.webp", tau: "assets/items/archon_shard_amber_tau.webp" },
  azure: { normal: "assets/items/archon_shard_azure.webp", tau: "assets/items/archon_shard_azure_tau.webp" },
  emerald: { normal: "assets/relic_contents/emerald_archon_shard.webp", tau: "assets/relic_contents/emerald_archon_shard.webp" },
  topaz: { normal: "assets/items/archon_shard_topaz.webp", tau: "assets/items/archon_shard_topaz.webp" },
  violet: { normal: "assets/items/archon_shard_violet.webp", tau: "assets/items/archon_shard_violet.webp" },
};

const CODA_ART = [
  "assets/relic_contents/coda_hema.webp",
  "assets/relic_contents/coda_sporothrix.webp",
  "assets/relic_contents/coda_catabolyst.webp",
  "assets/relic_contents/coda_pox.webp",
  "assets/relic_contents/coda_mire.webp",
  "assets/relic_contents/coda_bassocyst.webp",
  "assets/relic_contents/coda_synapse.webp",
  "assets/relic_contents/coda_tysis.webp",
];

const ts = () => ARROZAL_STEEL_PATH_TEXTS[state.currentLang] ?? ARROZAL_STEEL_PATH_TEXTS.es;
const formatTime = (ms) => fmtRestante(Math.max(0, ms), { desde: "s", segundos: ms < HORA_ARROZAL });
const safeNow = (e, now = Date.now()) => Math.max(now, Number.isFinite(e?.maxT) ? e.maxT : 0);
const statKeyOf = (key) => (key === "fissureBonus" ? "fissurePower" : key);

function createImg(src, className, size) {
  const img = creaNodo("img", className);
  img.src = src;
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  img.width = size;
  img.height = size;
  img.loading = "lazy";
  img.decoding = "async";
  return img;
}

function shardSrc(color, tau = false) {
  const entry = SHARD_ART[color];
  return entry ? (tau ? entry.tau : entry.normal) : SHARD_ART.crimson.normal;
}

function formatSummary(t, bonuses) {
  const parts = [];
  for (const [k, v] of Object.entries(bonuses)) {
    const pct = Math.round(v * 100);
    if (pct) parts.push(`+${fmtNumero(pct)}% ${t.stats[k] ?? k}`);
  }
  return parts.join(" · ");
}

function shardLabel(t, color, tau) {
  const name = t.shards[color] ?? color;
  return tau ? `${t.shardTau} ${name}` : name;
}

function shardEffectPills(t, color, tau = false) {
  const wrap = creaNodo("div", "arz-sp-fx-row");
  const mult = tau ? 1.5 : 1;
  for (const [k, v] of Object.entries(ARCHON_SHARDS[color]?.effects ?? {})) {
    const pill = creaNodo("span", "arz-sp-fx-pill", `+${fmtNumero(Math.round(v * mult * 100))}% ${t.stats[k] ?? k}`);
    pill.dataset.stat = statKeyOf(k);
    pill.tabIndex = 0;
    wrap.append(pill);
  }
  return wrap;
}

export function createSteelPathUI({ lee, di, alCambiar }) {
  let modalView = null;
  let activeTab = "steel";
  let selectedSlot = 0;
  let lastBtnKey = "";
  let lastModalSecond = -1;
  let lastAutoAt = 0;
  let lastArchReward = null;

  const nodo = boton("arz-chip arz-sp-btn", "steel-path-open", openModal);
  const labelNode = creaNodo("span", "arz-sp-btn-label");
  const badgeNode = creaNodo("span", "arz-sp-badge arz-sp-hidden");
  nodo.append(createImg("assets/items/steel_essence.webp", "arz-sp-ico", 16), labelNode, badgeNode);

  function notifyAndRefresh(msg, res = undefined) {
    if (msg) {
      di(msg);
      showToast(msg, "success");
    }
    alCambiar(res);
    actualiza();
  }

  function openModal() {
    const e = lee();
    if (!e) return;
    modalView?.close();
    const t = ts();
    const box = creaNodo("div", "arz-sp-modal");
    const win = creaVentana(t.title, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar, key: "", cdNode: null, strikeBtn: null };
    lastModalSecond = -1;
    win.mostrar();
    renderModal(e, safeNow(e));
  }

  function onAscend() {
    const e = lee();
    if (!e || !canEnterSteelPath(e)) return;
    const t = ts();
    showCustomConfirm(t.ascendConfirm, () => {
      const cur = lee();
      if (!cur) return;
      const res = ascendSteelPath(cur, safeNow(cur));
      if (!res.ok) return;
      notifyAndRefresh(plantilla(t.ascendDoneToast, { e: fmtNumero(res.essenceAdded) }));
    });
  }

  function onStrikeCoda() {
    const e = lee();
    if (!e) return;
    const t = ts();
    const res = strikeCodaHunt(e, safeNow(e));
    if (!res.ok) return;
    let msg = t.codaMissToast;
    if (res.defeated) {
      const sTxt = res.shardDrop ? shardLabel(t, res.shardDrop.color, res.shardDrop.tau) : "";
      msg = plantilla(t.codaDefeatedToast, { e: fmtNumero(res.essenceAdded), d: fmtNumero(res.ducatsAdded), s: sTxt });
    } else if (res.newlyMatched) {
      const matchedId = CODA_ANTIVIRUS[e.steelPath.coda.target];
      msg = plantilla(t.codaMatchToast, { n: t.antivirus[matchedId] ?? matchedId });
    } else if (res.progressAdded > 0) {
      msg = plantilla(t.codaProgress, { p: fmtNumero(res.progress) });
    }
    notifyAndRefresh(msg);
  }

  function buildTopBar(t, e) {
    const sp = e.steelPath;
    const top = creaNodo("div", "arz-sp-top");
    const archPct = Math.round((STEEL_PATH_LIMITS.archimedeaTiers[sp.archimedea.bestCount] ?? 0) * 100);
    const essPill = creaNodo("span", "arz-vacio-pill arz-sp-essence-pill arz-sp-inline");
    essPill.dataset.stat = "steelEssence";
    essPill.tabIndex = 0;
    essPill.append(createImg("assets/items/steel_essence.webp", "arz-sp-ico", 15), creaNodo("span", "", plantilla(t.essencePill, { n: fmtNumero(sp.essence) })));
    const archPill = creaNodo("span", "arz-vacio-pill arz-sp-inline");
    archPill.append(createImg("assets/items/cavia_standing.webp", "arz-sp-ico", 15), creaNodo("span", "", plantilla(t.archPill, { p: fmtNumero(archPct) })));
    const codaPill = creaNodo("span", "arz-vacio-pill arz-sp-inline");
    codaPill.append(createImg("assets/items/requiem_ultimatum.webp", "arz-sp-ico", 15), creaNodo("span", "", plantilla(t.codaPill, { n: fmtNumero(sp.coda.defeated) })));
    top.append(
      creaNodo("span", "arz-vacio-pill", plantilla(t.cyclesPill, { n: fmtNumero(sp.cycles) })),
      essPill,
      archPill,
      codaPill,
    );
    const summary = formatSummary(t, steelPathBonuses(e));
    if (summary) {
      const line = creaNodo("div", "arz-sp-summary");
      line.append(creaNodo("strong", "", t.activeBonuses), creaNodo("span", "", ` ${summary}`));
      top.append(line);
    }
    return top;
  }

  function archAlert(e) {
    const arch = e?.steelPath?.archimedea;
    if (!arch || arch.claimed) return false;
    if (arch.active.length === 0) return canEnableArchimedeaMod(e);
    return (e.rango ?? 0) >= 30;
  }

  function buildTabs(t, e) {
    const bar = creaNodo("div", "arz-sp-tabs");
    bar.setAttribute("role", "tablist");
    const meta = [
      ["steel", "assets/items/steel_essence.webp"],
      ["archimedea", "assets/items/cavia_standing.webp"],
      ["coda", "assets/items/requiem_ultimatum.webp"],
    ];
    for (const [id, iconSrc] of meta) {
      const selected = activeTab === id;
      const b = boton(`arz-chip arz-sp-tab${selected ? " arz-sp-tab-active" : ""}`, `sp-tab-${id}`, () => {
        activeTab = id;
        const cur = lee();
        if (cur) renderModal(cur, safeNow(cur));
      });
      b.append(createImg(iconSrc, "arz-sp-ico", 15), creaNodo("span", "", t.tabs[id]));
      if (id === "archimedea" && archAlert(e)) {
        b.append(creaNodo("span", "arz-sp-badge", "!"));
      }
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(selected));
      bar.append(b);
    }
    return bar;
  }

  function buildSteelTab(t, e) {
    const sp = e.steelPath;
    const ready = canEnterSteelPath(e);
    const gain = steelEssenceGain(e);
    const frag = creaNodo("div", "arz-sp-section");

    const ascBox = creaNodo("div", `arz-sp-card arz-sp-hero${ready ? " arz-sp-card-ready" : ""}`);
    const crest = creaNodo("span", "arz-sp-crest");
    crest.append(createImg("assets/relic_contents/pack_steel_path_and_arbitrations.webp", "arz-sp-crest-img", 52));
    const ascInfo = creaNodo("div", "arz-sp-info");
    ascInfo.append(
      creaNodo("strong", "arz-sp-hero-title", t.ascendTitle),
      creaNodo("span", "arz-sp-desc", ready ? plantilla(t.ascendReady, { e: fmtNumero(gain) }) : plantilla(t.ascendReq, { f: fmtNumero(STEEL_PATH_LIMITS.minFormas), t: fmtNumero(STEEL_PATH_LIMITS.minTerrains) })),
      creaNodo("span", "arz-sp-hint", t.ascendKeeps),
    );
    const ascBtn = boton(ready ? "arz-boton arz-sp-action arz-sp-inline" : "arz-chip arz-sp-action arz-sp-inline", "sp-ascend", onAscend);
    ascBtn.append(createImg("assets/items/steel_essence.webp", "arz-sp-ico", 15), creaNodo("span", "", plantilla(t.ascendBtn, { e: fmtNumero(gain) })));
    ascBtn.disabled = !ready;
    ascBox.append(crest, ascInfo, ascBtn);
    frag.append(ascBox);

    frag.append(creaNodo("strong", "arz-sp-sub", t.autoTitle));
    const unlocked = automationMilestones(e);
    const autoRow = creaNodo("div", "arz-sp-grid");
    const autoMeta = [["buyBuildings", 1], ["applyTemplate", 2], ["renewExtractors", 3]];
    for (const [key, cycle] of autoMeta) {
      const ok = unlocked[key];
      const on = ok && sp.auto[key];
      const b = boton(`arz-chip arz-sp-auto-btn${on ? " arz-sp-auto-on" : ""}`, `sp-auto-${key}`, () => {
        const cur = lee();
        if (cur && toggleSteelAutomation(cur, key)) notifyAndRefresh(null);
      });
      b.disabled = !ok;
      b.setAttribute("aria-pressed", String(on));
      b.append(
        creaNodo("span", "", t.autoLabels[key]),
        creaNodo("span", "arz-sp-auto-tag", ok ? (on ? t.autoOn : t.autoOff) : plantilla(t.autoLock, { n: cycle })),
      );
      autoRow.append(b);
    }
    frag.append(autoRow);

    const shardsHeading = creaNodo("strong", "arz-sp-sub", t.shardsTitle);
    shardsHeading.dataset.stat = "archonShards";
    shardsHeading.tabIndex = 0;
    frag.append(shardsHeading);
    frag.append(
      creaNodo(
        "span",
        "arz-sp-desc",
        plantilla(t.shardsHowTo, {
          c: fmtNumero(STEEL_PATH_LIMITS.shardForgeCost),
          p: fmtNumero(STEEL_PATH_LIMITS.tauChance, { style: "percent" }),
        }),
      ),
    );
    const slotRow = creaNodo("div", "arz-sp-slots");
    for (let i = 0; i < STEEL_PATH_LIMITS.shardSlots; i++) {
      const eq = sp.equipped[i];
      const b = boton(`arz-sp-socket${selectedSlot === i ? " arz-sp-slot-sel" : ""}${eq?.tau ? " arz-sp-tau-glow" : ""}`, `sp-slot-${i}`, () => {
        selectedSlot = i;
        const cur = lee();
        if (cur) renderModal(cur, safeNow(cur));
      });
      if (eq) {
        b.dataset.shard = eq.color;
        b.title = shardLabel(t, eq.color, eq.tau);
        b.append(
          createImg(shardSrc(eq.color, eq.tau), "arz-sp-socket-img", 36),
          creaNodo("span", "arz-sp-socket-name", eq.tau ? "TAU" : t.shards[eq.color]),
        );
      } else {
        b.title = plantilla(t.shardEmpty, { n: i + 1 });
        b.append(
          creaNodo("span", "arz-sp-socket-empty", String(i + 1)),
          creaNodo("span", "arz-sp-socket-name", t.codaEmpty),
        );
      }
      slotRow.append(b);
    }
    frag.append(slotRow);

    if (sp.equipped[selectedSlot]) {
      frag.append(boton("arz-chip arz-sp-clear-btn", "sp-shard-clear", () => {
        const cur = lee();
        if (cur && equipArchonShard(cur, selectedSlot, null).ok) notifyAndRefresh(null);
      }, t.shardClear));
    }

    const invGrid = creaNodo("div", "arz-sp-grid");
    for (const color of ARCHON_SHARD_ORDER) {
      const freeN = availableShardCount(e, color, false);
      const freeT = availableShardCount(e, color, true);
      const card = creaNodo("div", "arz-sp-shard-card");
      card.dataset.shard = color;
      const head = creaNodo("div", "arz-sp-shard-head");
      const thumb = creaNodo("span", "arz-sp-shard-thumb");
      thumb.dataset.shard = color;
      thumb.append(createImg(shardSrc(color, false), "arz-sp-shard-img", 32));
      const meta = creaNodo("div", "arz-sp-info");
      meta.append(
        creaNodo("strong", "", t.shards[color] ?? color),
        creaNodo("span", "arz-sp-hint", plantilla(t.shardOwned, { n: fmtNumero(freeN), t: fmtNumero(freeT) })),
      );
      head.append(thumb, meta);
      const acts = creaNodo("div", "arz-sp-shard-acts");
      const eqN = boton("arz-chip", `sp-eq-n-${color}`, () => {
        const cur = lee();
        if (cur && equipArchonShard(cur, selectedSlot, color, false).ok) notifyAndRefresh(null);
      }, t.shards[color]);
      eqN.disabled = freeN < 1;
      const eqT = boton("arz-chip", `sp-eq-t-${color}`, () => {
        const cur = lee();
        if (cur && equipArchonShard(cur, selectedSlot, color, true).ok) notifyAndRefresh(null);
      }, "Tau");
      eqT.disabled = freeT < 1;
      const fuseT = boton("arz-chip", `sp-fuse-t-${color}`, () => {
        const cur = lee();
        if (cur && fuseTauArchonShard(cur, color).ok) notifyAndRefresh(plantilla(t.shardFusedToast, { n: shardLabel(t, color, true) }));
      }, t.shardFuseTau);
      fuseT.disabled = freeN < STEEL_PATH_LIMITS.tauFuseCount;
      acts.append(eqN, eqT, fuseT);
      card.append(head, shardEffectPills(t, color, false), acts);
      invGrid.append(card);
    }
    frag.append(invGrid);

    frag.append(creaNodo("strong", "arz-sp-sub", plantilla(t.shardForgeTitle, { c: fmtNumero(STEEL_PATH_LIMITS.shardForgeCost) })));
    const forgeRow = creaNodo("div", "arz-sp-row");
    for (const color of ["crimson", "amber", "azure"]) {
      const b = boton("arz-boton arz-sp-inline", `sp-forge-${color}`, () => {
        const cur = lee();
        const res = cur ? forgeArchonShard(cur, color) : null;
        if (res?.ok) notifyAndRefresh(plantilla(t.shardForgedToast, { n: shardLabel(t, res.color, res.tau) }));
      });
      b.dataset.shard = color;
      b.append(
        createImg(shardSrc(color, false), "arz-sp-ico", 18),
        creaNodo("span", "", plantilla(t.shardForgeBtn, { n: t.shards[color] })),
      );
      b.disabled = sp.essence < STEEL_PATH_LIMITS.shardForgeCost;
      forgeRow.append(b);
    }
    frag.append(forgeRow);

    frag.append(creaNodo("strong", "arz-sp-sub", t.shardCoalescentTitle));
    const coalRow = creaNodo("div", "arz-sp-row");
    for (const color of ["emerald", "topaz", "violet"]) {
      const [c1, c2] = ARCHON_SHARDS[color].recipe;
      const b = boton("arz-chip arz-sp-inline", `sp-coal-${color}`, () => {
        const cur = lee();
        if (cur && fuseCoalescentShard(cur, color, false).ok) notifyAndRefresh(plantilla(t.shardFusedToast, { n: t.shards[color] }));
      });
      b.dataset.shard = color;
      b.append(
        createImg(shardSrc(c1, false), "arz-sp-ico", 15),
        creaNodo("span", "arz-sp-hint", "+"),
        createImg(shardSrc(c2, false), "arz-sp-ico", 15),
        creaNodo("span", "arz-sp-hint", "→"),
        createImg(shardSrc(color, false), "arz-sp-ico", 18),
        creaNodo("span", "", t.shards[color]),
      );
      b.disabled = availableShardCount(e, c1, false) < 1 || availableShardCount(e, c2, false) < 1;
      coalRow.append(b);
    }
    frag.append(coalRow);
    return frag;
  }

  function buildArchimedeaTab(t, e) {
    const sp = e.steelPath;
    const activeCount = sp.archimedea.active.length;
    const archPct = Math.round((STEEL_PATH_LIMITS.archimedeaTiers[sp.archimedea.bestCount] ?? 0) * 100);
    const maxEnableRank = archimedeaEnableMaxRank(e);
    const canEnable = canEnableArchimedeaMod(e);
    const frag = creaNodo("div", "arz-sp-section");

    const hero = creaNodo("div", "arz-sp-card arz-sp-hero");
    const crest = creaNodo("span", "arz-sp-crest");
    crest.append(createImg("assets/items/cavia_standing.webp", "arz-sp-crest-img", 44));
    const heroInfo = creaNodo("div", "arz-sp-info");
    heroInfo.append(
      creaNodo("strong", "arz-sp-hero-title", plantilla(t.archBest, { n: fmtNumero(sp.archimedea.bestCount), p: fmtNumero(archPct) })),
      creaNodo("span", "arz-sp-desc", plantilla(t.archIntro, { m: fmtNumero(maxEnableRank) })),
    );
    hero.append(crest, heroInfo);
    frag.append(hero);

    if (lastArchReward) {
      const doneBox = creaNodo("div", "arz-sp-card arz-sp-step-done");
      doneBox.append(
        createImg("assets/items/steel_essence.webp", "arz-sp-ico", 18),
        creaNodo("strong", "", plantilla(t.archLastReward, {
          n: fmtNumero(lastArchReward.count),
          e: fmtNumero(lastArchReward.essence),
          p: fmtNumero(lastArchReward.pct),
        })),
      );
      frag.append(doneBox);
    }

    const steps = creaNodo("div", "arz-sp-arch-steps");
    for (let i = 1; i <= 4; i++) {
      const pct = Math.round((STEEL_PATH_LIMITS.archimedeaTiers[i] ?? 0) * 100);
      const step = creaNodo("div", `arz-sp-arch-step${sp.archimedea.bestCount >= i ? " arz-sp-step-done" : activeCount >= i ? " arz-sp-step-on" : ""}`);
      step.append(
        creaNodo("strong", "", `${i}/4`),
        creaNodo("span", "arz-sp-hint", plantilla(t.archRewardStep, { p: fmtNumero(pct), e: fmtNumero(i * 5) })),
      );
      steps.append(step);
    }
    frag.append(steps);

    if (!canEnable) {
      frag.append(creaNodo("span", "arz-sp-desc", plantilla(t.archWindowLocked, { r: fmtNumero(e.rango ?? 0), m: fmtNumero(maxEnableRank) })));
    }

    const grid = creaNodo("div", "arz-sp-grid");
    for (const id of ARCHIMEDEA_MODS) {
      const active = sp.archimedea.active.includes(id);
      const [name, desc] = t.archMods[id];
      const b = boton(`arz-sp-card arz-sp-mod-btn${active ? " arz-sp-card-ready" : ""}`, `sp-arch-${id}`, () => {
        const cur = lee();
        if (cur && toggleArchimedeaMod(cur, id)) notifyAndRefresh(null);
      });
      b.disabled = !active && !canEnable;
      b.setAttribute("aria-pressed", String(active));
      const info = creaNodo("div", "arz-sp-info");
      info.append(creaNodo("strong", "", name), creaNodo("span", "arz-sp-desc", desc));
      b.append(info);
      grid.append(b);
    }
    frag.append(grid);

    const actions = creaNodo("div", "arz-sp-row");
    const claimedThisRun = sp.archimedea.claimed === true;
    const rank = e.rango ?? 0;
    const canClaim = !claimedThisRun && activeCount > 0 && rank >= 30;
    const claimLabel = claimedThisRun
      ? t.archClaimedRun
      : activeCount === 0
        ? t.archPickFirst
        : rank < 30
          ? plantilla(t.archNeedRankNum, { r: fmtNumero(rank) })
          : plantilla(t.archClaim, { e: fmtNumero(activeCount * 5) });
    const claimBtn = boton(canClaim ? "arz-boton arz-sp-inline" : "arz-chip arz-sp-inline", "sp-arch-claim", () => {
      const cur = lee();
      const res = cur ? claimArchimedeaRun(cur) : null;
      if (res?.ok) {
        const bestPct = Math.round((STEEL_PATH_LIMITS.archimedeaTiers[cur.steelPath.archimedea.bestCount] ?? 0) * 100);
        lastArchReward = { count: res.count, essence: res.essenceAdded, pct: bestPct };
        notifyAndRefresh(plantilla(t.archDoneToast, { n: res.count, e: fmtNumero(res.essenceAdded) }));
      }
    });
    if (canClaim) claimBtn.append(createImg("assets/items/steel_essence.webp", "arz-sp-ico", 15));
    claimBtn.append(creaNodo("span", "", claimLabel));
    claimBtn.disabled = !canClaim;
    const abandonBtn = boton("arz-chip", "sp-arch-abandon", () => {
      const cur = lee();
      if (cur && abandonArchimedea(cur)) notifyAndRefresh(null);
    }, t.archAbandon);
    abandonBtn.disabled = activeCount === 0;
    actions.append(claimBtn, abandonBtn);
    frag.append(actions);
    return frag;
  }

  function buildCodaTab(t, e, now) {
    const frag = creaNodo("div", "arz-sp-section");
    if (!isCodaUnlocked(e)) {
      const locked = creaNodo("div", "arz-sp-card arz-sp-hero");
      const crest = creaNodo("span", "arz-sp-crest");
      crest.append(createImg("assets/items/requiem_ultimatum.webp", "arz-sp-crest-img", 44));
      locked.append(crest, creaNodo("p", "arz-sp-desc", t.codaLocked));
      frag.append(locked);
      return frag;
    }
    const coda = e.steelPath.coda;
    const targetId = CODA_ANTIVIRUS[coda.target];
    const targetArt = CODA_ART[coda.target] ?? CODA_ART[0];

    const status = creaNodo("div", "arz-sp-card arz-sp-coda-hero");
    const art = creaNodo("span", "arz-sp-coda-art");
    art.append(createImg(targetArt, "arz-sp-coda-img", 56));
    const info = creaNodo("div", "arz-sp-info");
    info.append(
      creaNodo("strong", "arz-sp-hero-title", plantilla(t.codaProgress, { p: fmtNumero(coda.progress) })),
      creaNodo("span", "arz-sp-desc", coda.matched ? plantilla(t.codaMatched, { n: t.antivirus[targetId] ?? targetId }) : plantilla(t.codaSearching, { n: fmtNumero(coda.tested.length) })),
    );
    const meter = barra();
    meter.classList.add("arz-sp-bar");
    llena(meter, coda.progress / 100);
    const rewards = creaNodo("div", "arz-sp-coda-rewards");
    const rEss = creaNodo("span", "arz-sp-fx-pill arz-sp-inline");
    rEss.append(createImg("assets/items/steel_essence.webp", "arz-sp-ico", 13), creaNodo("span", "", `+${fmtNumero(STEEL_PATH_LIMITS.codaEssenceReward)}`));
    const rDuc = creaNodo("span", "arz-sp-fx-pill arz-sp-inline");
    rDuc.append(createImg("assets/Ducats.webp", "arz-sp-ico", 13), creaNodo("span", "", `+${fmtNumero(STEEL_PATH_LIMITS.codaDucatsReward)}`));
    const rShd = creaNodo("span", "arz-sp-fx-pill arz-sp-inline");
    rShd.append(createImg("assets/items/archon_shard_crimson.webp", "arz-sp-ico", 13), creaNodo("span", "", "+1"));
    rewards.append(rEss, rDuc, rShd);
    info.append(meter, rewards);
    status.append(art, info);
    frag.append(status, creaNodo("p", "arz-pacto-intro", t.codaIntro));

    const dockHead = creaNodo("div", "arz-sp-inline");
    dockHead.append(createImg("assets/items/requiem_ultimatum.webp", "arz-sp-ico", 18), creaNodo("strong", "arz-sp-sub", "Parazon"));
    frag.append(dockHead);

    const slotsRow = creaNodo("div", "arz-sp-parazon");
    for (let i = 0; i < 3; i++) {
      const val = coda.parazon[i] ?? "";
      const isMatchedSlot = coda.matched && val === targetId;
      const isPotSlot = CODA_POTENCY_ORDER.includes(val);
      const wrap = creaNodo("label", `arz-sp-parazon-slot${isMatchedSlot ? " arz-sp-pz-match" : isPotSlot ? " arz-sp-pz-pot" : ""}`);
      wrap.append(creaNodo("span", "arz-sp-hint", plantilla(t.codaSlot, { n: i + 1 })));
      const sel = creaNodo("select", "wf-input arz-sp-select");
      const emptyOpt = creaNodo("option", "", t.codaEmpty);
      emptyOpt.value = "";
      sel.append(emptyOpt);
      const avGroup = creaNodo("optgroup");
      avGroup.label = t.codaAntivirusGroup;
      for (const id of CODA_ANTIVIRUS) {
        const opt = creaNodo("option", "", t.antivirus[id] ?? id);
        opt.value = id;
        avGroup.append(opt);
      }
      const potGroup = creaNodo("optgroup");
      potGroup.label = t.codaPotencyGroup;
      for (const id of CODA_POTENCY_ORDER) {
        const opt = creaNodo("option", "", t.potency[id] ?? id);
        opt.value = id;
        potGroup.append(opt);
      }
      sel.append(avGroup, potGroup);
      sel.value = val;
      sel.addEventListener("change", () => {
        const cur = lee();
        if (cur && setParazonSlot(cur, i, sel.value || null)) notifyAndRefresh(null);
      });
      wrap.append(sel);
      slotsRow.append(wrap);
    }
    frag.append(slotsRow);

    const avChips = creaNodo("div", "arz-sp-row");
    CODA_ANTIVIRUS.forEach((id, idx) => {
      const isMatch = coda.matched && idx === coda.target;
      const isOut = coda.tested.includes(idx);
      avChips.append(creaNodo("span", `arz-sp-av-chip${isMatch ? " arz-sp-av-match" : isOut ? " arz-sp-av-out" : ""}`, t.antivirus[id] ?? id));
    });
    frag.append(avChips);

    const leftMs = coda.lastStrikeAt > 0 ? Math.max(0, coda.lastStrikeAt + STEEL_PATH_LIMITS.codaCooldownMs - now) : 0;
    const strikeBtn = boton(leftMs > 0 ? "arz-chip arz-sp-action" : "arz-boton arz-sp-action", "sp-coda-strike", onStrikeCoda, leftMs > 0 ? plantilla(t.codaCooldown, { t: formatTime(leftMs) }) : t.codaStrike);
    strikeBtn.disabled = leftMs > 0 || !coda.parazon.some(Boolean);
    modalView.strikeBtn = strikeBtn;
    modalView.cdNode = strikeBtn;
    frag.append(strikeBtn);
    return frag;
  }

  function renderModal(e, now) {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const sp = e.steelPath;
    const leftMs = sp.coda.lastStrikeAt > 0 ? Math.max(0, sp.coda.lastStrikeAt + STEEL_PATH_LIMITS.codaCooldownMs - now) : 0;
    const key = [
      state.currentLang,
      activeTab,
      selectedSlot,
      sp.cycles,
      sp.essence,
      e.formas ?? 0,
      e.rango ?? 0,
      e.mejoras?.recuerdo ?? 0,
      Object.keys(e.terrenos ?? {}).length,
      Object.entries(sp.shards).map(([k, v]) => `${k}:${v}`).join(","),
      Object.entries(sp.tauShards).map(([k, v]) => `${k}:${v}`).join(","),
      sp.equipped.map((s) => (s ? `${s.color}${s.tau ? "T" : ""}` : "-")).join(","),
      sp.auto.buyBuildings ? 1 : 0,
      sp.auto.applyTemplate ? 1 : 0,
      sp.auto.renewExtractors ? 1 : 0,
      sp.archimedea.active.join(","),
      sp.archimedea.bestCount,
      sp.archimedea.claimed ? 1 : 0,
      lastArchReward ? `${lastArchReward.count}:${lastArchReward.essence}` : "",
      sp.coda.target,
      sp.coda.matched ? 1 : 0,
      sp.coda.progress,
      sp.coda.tested.join(","),
      sp.coda.parazon.map((p) => p ?? "-").join(","),
      sp.coda.defeated,
      leftMs > 0 ? 1 : 0,
    ].join("|");

    if (key !== modalView.key) {
      modalView.key = key;
      modalView.strikeBtn = null;
      modalView.cdNode = null;
      lastModalSecond = Math.floor(now / 1000);
      const t = ts();
      const body = activeTab === "archimedea" ? buildArchimedeaTab(t, e) : activeTab === "coda" ? buildCodaTab(t, e, now) : buildSteelTab(t, e);
      rehaz(modalView.box, buildTopBar(t, e), buildTabs(t, e), body);
      return;
    }

    const sec = Math.floor(now / 1000);
    if (sec !== lastModalSecond && modalView.cdNode && leftMs > 0) {
      lastModalSecond = sec;
      escribe(modalView.cdNode, plantilla(ts().codaCooldown, { t: formatTime(leftMs) }));
    }
  }

  function actualiza() {
    const e = lee();
    if (!e?.steelPath) return;
    const now = safeNow(e);
    if (now - lastAutoAt >= AUTO_INTERVAL_MS) {
      lastAutoAt = now;
      if (runSteelPathAutomation(e, now)) alCambiar();
    }
    const ready = canEnterSteelPath(e);
    const hasAlert = ready || archAlert(e);
    const btnKey = `${state.currentLang}|${e.steelPath.cycles}|${hasAlert ? 1 : 0}`;
    if (btnKey !== lastBtnKey) {
      lastBtnKey = btnKey;
      escribe(labelNode, ts().button);
      const show = hasAlert || e.steelPath.cycles > 0;
      badgeNode.classList.toggle("arz-sp-hidden", !show);
      escribe(badgeNode, hasAlert ? "!" : fmtNumero(e.steelPath.cycles));
      nodo.classList.toggle("arz-sp-ready", hasAlert);
    }
    if (modalView) renderModal(e, now);
  }

  function traduce() {
    lastBtnKey = "";
    lastModalSecond = -1;
    if (modalView) modalView.key = "";
    actualiza();
  }

  return {
    nodo,
    actualiza,
    traduce,
    desmonta() {
      modalView?.close();
      modalView = null;
    },
  };
}
