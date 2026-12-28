import { state } from "../state.js";
import { ARROZAL_HELP_TEXTS } from "../assets/arrozal_help_texts.js";
import { guardaPref, leePref } from "../services/ui_prefs.service.js";
import {
  dismissHelpHint,
  formatLiveStatValue,
  HELP_STAT_META,
  HELP_STAT_ORDER,
  HELP_STORAGE_KEY,
  liveStatSummary,
  migrateHelpState,
  muteHelpHints,
  nextHelpHint,
  resetHelpHints,
} from "../utils/arrozal/help.js";
import { fmtNumero } from "../utils/formato.js";
import { boton, escribe, grano, rehaz } from "./ui_arrozal_tienda.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const GROUPS = ["all", "production", "fissures_void", "orders_idle", "currencies"];
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 150;

const SVG_PATHS = {
  help: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 16a1.1 1.1 0 1 1 1.1-1.1A1.1 1.1 0 0 1 12 18zm1.4-5.7-.4.4V14h-2v-1.8a1.4 1.4 0 0 1 .4-1l1.1-1a1.5 1.5 0 0 0-1-2.6 1.5 1.5 0 0 0-1.5 1.3H8a3.5 3.5 0 0 1 7 .2 3.3 3.3 0 0 1-1.6 3.2z",
  close: "M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
};

const th = () => ARROZAL_HELP_TEXTS[state.currentLang] ?? ARROZAL_HELP_TEXTS.es;
const isTouchDevice = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: none), (pointer: coarse)").matches);

function buildSvg(name, className = "arz-help-svg") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", SVG_PATHS[name] || SVG_PATHS.help);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  return svg;
}

function readPersistedHelp() {
  const raw = leePref(HELP_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writePersistedHelp(helpState) {
  try {
    guardaPref(HELP_STORAGE_KEY, JSON.stringify(helpState));
  } catch {}
}

function formatStat(e, key) {
  return formatLiveStatValue(e, key, {
    fmtNum: (n, opts) => fmtNumero(n, opts),
    fmtGrain: (n) => grano(n),
  });
}

export function createHelpUI({ raiz, lee }) {
  let helpState = null;
  let activeHint = null;
  let modalView = null;
  let filterGroup = "all";
  let searchQuery = "";
  let tipAnchor = null;
  let tipStat = null;
  let openTimer = 0;
  let closeTimer = 0;
  let tipVisible = false;
  let lastBannerKey = "";
  let lastPointerType = "";
  const isTouch = () => (lastPointerType === "touch" || lastPointerType === "pen") || (lastPointerType !== "mouse" && isTouchDevice());

  const nodo = boton("arz-chip arz-help-btn", "help-guide", () => openGuide(activeHint?.guideTab ?? "scaling"));
  const btnLabel = creaNodo("span", "arz-help-btn-label");
  nodo.append(buildSvg("help"), btnLabel);

  const banner = creaNodo("div", "arz-help-banner arz-help-hidden");
  banner.setAttribute("role", "status");
  const bannerText = creaNodo("span", "arz-help-banner-text");
  const bannerActions = creaNodo("div", "arz-help-banner-actions");
  const bannerOpen = boton("arz-chip arz-help-banner-btn", "help-hint-open", () => {
    openGuide(activeHint?.guideTab ?? "scaling");
  });
  const bannerMute = boton("arz-help-link", "help-hint-mute", () => {
    ensureHelpState();
    helpState = muteHelpHints(helpState, true, Date.now());
    writePersistedHelp(helpState);
    actualiza();
  });
  const bannerClose = boton("arz-help-close", "help-hint-close", () => {
    ensureHelpState();
    if (!activeHint) return;
    helpState = dismissHelpHint(helpState, activeHint.bit, Date.now());
    writePersistedHelp(helpState);
    actualiza();
  });
  bannerClose.append(buildSvg("close", "arz-help-close-svg"));
  bannerActions.append(bannerOpen, bannerMute, bannerClose);
  banner.append(bannerText, bannerActions);

  const tip = creaNodo("div", "arz-help-tip arz-help-hidden");
  tip.setAttribute("popover", "manual");
  tip.hidden = true;
  document.body.append(tip);

  function ensureHelpState() {
    const e = lee();
    if (!helpState) {
      const persisted = readPersistedHelp();
      helpState = migrateHelpState(persisted, e, Date.now());
      if (!persisted || persisted.v !== 1) writePersistedHelp(helpState);
    }
    return helpState;
  }

  function clearTimers() {
    if (openTimer) clearTimeout(openTimer);
    if (closeTimer) clearTimeout(closeTimer);
    openTimer = 0;
    closeTimer = 0;
  }

  function hideTip() {
    clearTimers();
    tipVisible = false;
    tipAnchor = null;
    tipStat = null;
    tip.classList.add("arz-help-hidden");
    tip.hidden = true;
    tip.style.left = "";
    tip.style.top = "";
    try {
      tip.hidePopover?.();
    } catch {}
  }

  function positionTip(anchor) {
    if (isTouch()) {
      tip.classList.add("arz-help-tip-sheet");
      tip.setAttribute("role", "status");
      tip.style.left = "";
      tip.style.top = "";
      return;
    }
    tip.classList.remove("arz-help-tip-sheet");
    tip.setAttribute("role", "tooltip");
    const rect = anchor.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const gap = 8;
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(vw - tipRect.width - 8, left));
    let top = rect.bottom + gap;
    if (top + tipRect.height > vh - 8 && rect.top - tipRect.height - gap >= 8) {
      top = rect.top - tipRect.height - gap;
    } else {
      top = Math.max(8, Math.min(vh - tipRect.height - 8, top));
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function renderTip(statKey, anchor) {
    const meta = HELP_STAT_META[statKey];
    const t = th();
    const entry = t.stats[statKey];
    if (!meta || !entry) return;
    const [name, desc, example] = entry;
    const head = creaNodo("div", "arz-help-tip-head");
    head.append(
      creaNodo("strong", "arz-help-tip-name", name),
      creaNodo("span", `arz-help-badge arz-help-badge-${meta.badge}`, t.badges[meta.badge] ?? meta.badge),
    );
    const body = creaNodo("p", "arz-help-tip-desc", desc);
    const e = lee();
    const metaRows = [head, body];
    if (e) {
      const liveText = formatStat(e, statKey);
      if (liveText) {
        metaRows.push(creaNodo("div", "arz-help-tip-live", `${t.liveLabel}: ${liveText}`));
      }
    }
    metaRows.push(creaNodo("div", "arz-help-tip-example", `${t.exampleLabel}: ${example}`));
    if (isTouch()) {
      const closeBtn = boton("arz-help-close arz-help-tip-close", "help-tip-close", hideTip);
      closeBtn.setAttribute("aria-label", t.close);
      closeBtn.append(buildSvg("close", "arz-help-close-svg"));
      head.append(closeBtn);
    }
    rehaz(tip, ...metaRows);
    tip.hidden = false;
    tip.classList.remove("arz-help-hidden");
    try {
      if (!tip.matches(":popover-open")) tip.showPopover?.();
    } catch {}
    tipVisible = true;
    tipAnchor = anchor;
    tipStat = statKey;
    positionTip(anchor);
  }

  function findStatTarget(eventTarget) {
    if (!eventTarget || typeof eventTarget.closest !== "function") return null;
    const el = eventTarget.closest("[data-stat]");
    if (!el || !Object.hasOwn(HELP_STAT_META, el.dataset.stat)) return null;
    if (raiz.contains(el) || el.closest(".arz-ventana")) return el;
    return null;
  }

  function scheduleShow(el) {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = 0;
    }
    if (tipVisible && tipAnchor === el) return;
    const delay = tipVisible ? 0 : OPEN_DELAY_MS;
    if (openTimer) clearTimeout(openTimer);
    if (delay === 0) {
      renderTip(el.dataset.stat, el);
      return;
    }
    openTimer = setTimeout(() => {
      openTimer = 0;
      if (el.isConnected) renderTip(el.dataset.stat, el);
    }, delay);
  }

  function scheduleHide() {
    if (openTimer) {
      clearTimeout(openTimer);
      openTimer = 0;
    }
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      closeTimer = 0;
      hideTip();
    }, CLOSE_DELAY_MS);
  }

  function onMouseOver(ev) {
    if (isTouch()) return;
    if (tip.contains(ev.target)) {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      }
      return;
    }
    const target = findStatTarget(ev.target);
    if (target) scheduleShow(target);
  }

  function onMouseOut(ev) {
    if (isTouch()) return;
    const leavingTip = tip.contains(ev.target);
    const leavingStat = findStatTarget(ev.target);
    if (!leavingTip && !leavingStat) return;
    const to = ev.relatedTarget;
    if (to && (tip.contains(to) || findStatTarget(to))) return;
    scheduleHide();
  }

  function onFocusIn(ev) {
    if (isTouch()) return;
    const target = findStatTarget(ev.target);
    if (target) renderTip(target.dataset.stat, target);
  }

  function onFocusOut(ev) {
    if (isTouch()) return;
    if (findStatTarget(ev.target)) scheduleHide();
  }

  function onPointerDown(ev) {
    lastPointerType = ev.pointerType || "";
  }

  function onClick(ev) {
    const clickIsTouch = ev.pointerType === "touch" || ev.pointerType === "pen" || isTouch();
    if (!clickIsTouch) return;
    if (tip.contains(ev.target)) return;
    const target = findStatTarget(ev.target);
    if (!target) {
      if (tipVisible) hideTip();
      return;
    }
    if (tipVisible && tipAnchor === target) {
      hideTip();
      return;
    }
    renderTip(target.dataset.stat, target);
  }

  function onKeyDown(ev) {
    if (ev.key === "Escape" && tipVisible) hideTip();
  }

  function buildScalingSection(t, e, open) {
    const details = creaNodo("details", "arz-help-section");
    details.setAttribute("name", "paddy-guide");
    details.dataset.section = "scaling";
    if (open) details.open = true;
    details.append(creaNodo("summary", "arz-help-summary", t.sections.scaling));

    const body = creaNodo("div", "arz-help-section-body");
    if (e) {
      const snap = liveStatSummary(e);
      const grid = creaNodo("div", "arz-help-live-grid");
      const rows = [
        [t.liveSummary.base, `${grano(snap.baseProd)}/min`],
        [t.liveSummary.field, `+${fmtNumero(Math.round(snap.fieldBonus * 100))}%`],
        [t.liveSummary.light, `+${fmtNumero(Math.round(snap.lightBonus * 100))}%`],
        [t.liveSummary.active, `${grano(snap.activeProd)}/min`],
        [t.liveSummary.offline, `${fmtNumero(Math.round((1 + snap.offlineBonus) * 100))}% (${fmtNumero(snap.siloHours)} h)`],
      ];
      for (const [label, value] of rows) {
        const card = creaNodo("div", "arz-help-live-card");
        card.append(creaNodo("span", "arz-help-live-label", label), creaNodo("strong", "arz-help-live-val", value));
        grid.append(card);
      }
      body.append(grid);
    }
    body.append(creaNodo("strong", "arz-help-sub", t.formulaTitle));
    const formulaList = creaNodo("ul", "arz-help-list");
    for (const line of t.formulaLines) formulaList.append(creaNodo("li", "", line));
    body.append(formulaList, creaNodo("strong", "arz-help-sub", t.limitsTitle));
    const limitList = creaNodo("ul", "arz-help-list");
    for (const line of t.limits) limitList.append(creaNodo("li", "", line));
    body.append(limitList);
    details.append(body);
    return details;
  }

  function renderGlossaryList(listNode, t, e) {
    const q = searchQuery.trim().toLowerCase();
    const items = [];
    for (const key of HELP_STAT_ORDER) {
      const meta = HELP_STAT_META[key];
      const entry = t.stats[key];
      if (!meta || !entry) continue;
      if (filterGroup !== "all" && meta.group !== filterGroup) continue;
      const [name, desc, example] = entry;
      if (q && !`${name} ${desc} ${example} ${key}`.toLowerCase().includes(q)) continue;
      const card = creaNodo("div", "arz-help-stat-card");
      card.dataset.stat = key;
      const head = creaNodo("div", "arz-help-stat-head");
      head.append(
        creaNodo("strong", "arz-help-stat-name", name),
        creaNodo("span", `arz-help-badge arz-help-badge-${meta.badge}`, t.badges[meta.badge] ?? meta.badge),
      );
      if (e) {
        head.append(creaNodo("span", "arz-help-stat-live", formatStat(e, key)));
      }
      card.append(
        head,
        creaNodo("p", "arz-help-stat-desc", desc),
        creaNodo("span", "arz-help-stat-example", `${t.exampleLabel}: ${example}`),
      );
      items.push(card);
    }
    if (!items.length) items.push(creaNodo("p", "arz-ritmo", t.noResults));
    rehaz(listNode, ...items);
  }

  function buildGlossarySection(t, e, open) {
    const details = creaNodo("details", "arz-help-section");
    details.setAttribute("name", "paddy-guide");
    details.dataset.section = "glossary";
    if (open) details.open = true;
    details.append(creaNodo("summary", "arz-help-summary", t.sections.glossary));

    const body = creaNodo("div", "arz-help-section-body");
    const controls = creaNodo("div", "arz-help-controls");
    const chips = creaNodo("div", "arz-help-filters");
    const listNode = creaNodo("div", "arz-help-stat-list");

    const chipButtons = {};
    for (const grp of GROUPS) {
      const label = grp === "all" ? t.allGroup : t.groups[grp];
      const b = boton(`arz-chip arz-help-filter${filterGroup === grp ? " arz-help-filter-on" : ""}`, `help-grp-${grp}`, () => {
        filterGroup = grp;
        for (const id of GROUPS) {
          chipButtons[id].classList.toggle("arz-help-filter-on", id === grp);
          chipButtons[id].setAttribute("aria-pressed", String(id === grp));
        }
        renderGlossaryList(listNode, th(), lee());
      }, label);
      b.setAttribute("aria-pressed", String(filterGroup === grp));
      chipButtons[grp] = b;
      chips.append(b);
    }

    const search = creaNodo("input", "arz-help-search");
    search.type = "search";
    search.value = searchQuery;
    search.placeholder = t.searchPlaceholder;
    search.setAttribute("aria-label", t.searchPlaceholder);
    search.addEventListener("input", () => {
      searchQuery = search.value;
      renderGlossaryList(listNode, th(), lee());
    });

    controls.append(chips, search);
    body.append(controls, listNode);
    renderGlossaryList(listNode, t, e);
    details.append(body);
    return details;
  }

  function buildFormaSection(t, open) {
    const details = creaNodo("details", "arz-help-section");
    details.setAttribute("name", "paddy-guide");
    details.dataset.section = "forma";
    if (open) details.open = true;
    details.append(creaNodo("summary", "arz-help-summary", t.sections.forma));

    const body = creaNodo("div", "arz-help-section-body");
    const cols = creaNodo("div", "arz-help-forma-grid");
    const keepCol = creaNodo("div", "arz-help-forma-col arz-help-forma-keep");
    keepCol.append(creaNodo("strong", "arz-help-sub", t.formaKeepTitle));
    const keepList = creaNodo("ul", "arz-help-list");
    for (const line of t.formaKeep) keepList.append(creaNodo("li", "", line));
    keepCol.append(keepList);

    const resetCol = creaNodo("div", "arz-help-forma-col arz-help-forma-reset");
    resetCol.append(creaNodo("strong", "arz-help-sub", t.formaResetTitle));
    const resetList = creaNodo("ul", "arz-help-list");
    for (const line of t.formaReset) resetList.append(creaNodo("li", "", line));
    resetCol.append(resetList);

    cols.append(keepCol, resetCol);
    body.append(cols);
    details.append(body);
    return details;
  }

  function buildFlowSection(t, open) {
    const details = creaNodo("details", "arz-help-section");
    details.setAttribute("name", "paddy-guide");
    details.dataset.section = "flow";
    if (open) details.open = true;
    details.append(creaNodo("summary", "arz-help-summary", t.sections.flow));

    const body = creaNodo("div", "arz-help-section-body");
    const list = creaNodo("ol", "arz-help-list arz-help-flow-list");
    for (const line of t.flowLines) list.append(creaNodo("li", "", line));
    body.append(list);
    details.append(body);
    return details;
  }

  function renderModal(sectionToOpen = "scaling") {
    if (!modalView) return;
    if (!modalView.box.isConnected) {
      modalView = null;
      return;
    }
    const t = th();
    const e = lee();
    const st = ensureHelpState();
    const muted = st.m === 1;

    const foot = creaNodo("div", "arz-help-footer");
    if (muted) foot.append(creaNodo("span", "arz-ritmo", t.mutedNotice));
    const muteBtn = boton("arz-chip arz-help-foot-btn", "help-modal-mute", () => {
      helpState = muteHelpHints(ensureHelpState(), st.m !== 1, Date.now());
      writePersistedHelp(helpState);
      actualiza();
      renderModal(currentOpenSection());
    }, muted ? t.unmuteHints : t.muteHints);
    const resetBtn = boton("arz-chip arz-help-foot-btn", "help-modal-reset", () => {
      helpState = resetHelpHints(Date.now());
      writePersistedHelp(helpState);
      actualiza();
      renderModal(currentOpenSection());
    }, t.resetHints);
    foot.append(muteBtn, resetBtn);

    rehaz(
      modalView.box,
      buildScalingSection(t, e, sectionToOpen === "scaling"),
      buildGlossarySection(t, e, sectionToOpen === "glossary"),
      buildFormaSection(t, sectionToOpen === "forma"),
      buildFlowSection(t, sectionToOpen === "flow"),
      foot,
    );
  }

  function currentOpenSection() {
    const open = modalView?.box?.querySelector("details[open]");
    return open?.dataset?.section ?? "scaling";
  }

  function openGuide(section = "scaling") {
    hideTip();
    modalView?.close();
    const t = th();
    const box = creaNodo("div", "arz-help-modal");
    const win = creaVentana(t.guideTitle, t.close, "arz-ventana", () => {
      if (modalView?.box === box) modalView = null;
    });
    win.caja.append(box);
    modalView = { box, close: win.cerrar };
    win.mostrar();
    renderModal(section);
  }

  function actualiza() {
    const e = lee();
    const t = th();
    escribe(btnLabel, t.guideButton);
    nodo.title = t.guideTitle;
    if (!e) return;
    const st = ensureHelpState();
    const { hint, completedMask } = nextHelpHint(e, st);
    if (completedMask && ((st.s & completedMask) !== completedMask || (st.d & completedMask) !== completedMask)) {
      helpState = { ...st, s: st.s | completedMask, d: st.d | completedMask, t: Math.floor(Date.now()) };
      writePersistedHelp(helpState);
    }
    activeHint = hint;
    const bannerKey = `${state.currentLang}|${hint?.id ?? "none"}`;
    if (bannerKey !== lastBannerKey) {
      lastBannerKey = bannerKey;
      banner.classList.toggle("arz-help-hidden", !hint);
      if (hint) {
        escribe(bannerText, t.hints[hint.id] ?? "");
        escribe(bannerOpen, t.openGuide);
        escribe(bannerMute, t.muteHints);
        bannerClose.setAttribute("aria-label", t.dismissHint);
        bannerClose.title = t.dismissHint;
      }
    }
  }

  function traduce() {
    lastBannerKey = "";
    actualiza();
    if (modalView) renderModal(currentOpenSection());
    if (tipVisible && tipStat && tipAnchor?.isConnected) renderTip(tipStat, tipAnchor);
  }

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("mouseover", onMouseOver);
  document.addEventListener("mouseout", onMouseOut);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeyDown);

  return {
    nodo,
    banner,
    actualiza,
    traduce,
    desmonta() {
      hideTip();
      modalView?.close();
      modalView = null;
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("mouseover", onMouseOver);
      document.removeEventListener("mouseout", onMouseOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      tip.remove();
    },
  };
}
