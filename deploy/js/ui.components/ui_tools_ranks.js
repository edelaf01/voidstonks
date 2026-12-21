import { MD_MODS } from "../utils/melee_duplicate.js";

const EPS = 1e-9;
const FALLBACK_MOD_IMG = "assets/mod.svg";
const LOCK_SVG = '<svg class="md-lock-ico" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="5.5" width="7.6" height="5.2" rx="1.2"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5"/></svg>';

export const mkEl = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

export const fmtAltLabel = (alt, t) => (alt.mods === 1 ? t.altOne : t.altMany.replace("{n}", String(alt.mods)));

export const fmtAltVal = (alt, t, fmtCC, fmtDup) =>
  (alt.cc > 100 + EPS ? t.altVal.replace("{cc}", fmtCC(alt.cc, t)) : t.altValDup).replace("{dup}", fmtDup(alt.dup, t));

export function buildAltRow(alt, t, fmtCC, fmtDup) {
  const li = mkEl("li", "tr-item md-row-alt");
  li.append(mkEl("span", "md-alt-label", fmtAltLabel(alt, t)), mkEl("span", "md-alt-val", fmtAltVal(alt, t, fmtCC, fmtDup)));
  return li;
}

function buildRankCtrl(mod, locked, t) {
  const ctrl = mkEl("div", "md-rank-ctrl");
  ctrl.setAttribute("role", "group");
  ctrl.setAttribute("aria-label", (locked ? t.rankGroupLocked : t.rankGroup).replace("{mod}", mod.name));

  const stepper = mkEl("div", `md-stepper${locked ? " is-locked" : ""}`);

  const dec = mkEl("button", "md-rank-btn", "−");
  dec.type = "button";
  dec.dataset.rankMod = mod.id;
  dec.dataset.rankNext = String(mod.rank - 1);
  dec.dataset.rankDir = "dec";
  dec.disabled = mod.rank <= 0;
  dec.setAttribute("aria-label", t.rankDec.replace("{mod}", mod.name));

  const rankCls = locked ? " is-locked" : mod.rank < mod.maxRank ? " is-tuned" : "";
  const rankEl = mkEl("span", `md-mod-rank${rankCls}`);
  if (locked) {
    rankEl.title = t.rankLockedTag;
    rankEl.innerHTML = LOCK_SVG;
  }
  rankEl.appendChild(mkEl("span", "", `r${mod.rank}`));

  const inc = mkEl("button", "md-rank-btn", "+");
  inc.type = "button";
  inc.dataset.rankMod = mod.id;
  inc.dataset.rankNext = String(mod.rank + 1);
  inc.dataset.rankDir = "inc";
  inc.disabled = mod.rank >= mod.maxRank;
  inc.setAttribute("aria-label", t.rankInc.replace("{mod}", mod.name));

  stepper.append(dec, rankEl, inc);
  ctrl.appendChild(stepper);

  if (locked) {
    const unlock = mkEl("button", "md-unlock-btn", "↺");
    unlock.type = "button";
    unlock.dataset.rankUnlock = mod.id;
    const label = t.rankUnlock.replace("{mod}", mod.name);
    unlock.setAttribute("aria-label", label);
    unlock.title = label;
    ctrl.appendChild(unlock);
  }

  return ctrl;
}

export function buildModRow(mod, bonusText, locked, t) {
  const hasRank = mod.maxRank > 0;
  const li = mkEl("li", `tr-item md-mod-row${hasRank ? " has-rank" : ""}${locked ? " is-locked" : ""}`);
  const iconWrap = mkEl("span", "tr-icons");
  const img = mkEl("img", `tr-icon md-mod-img${mod.img ? "" : " is-fallback"}`);
  img.src = mod.img || FALLBACK_MOD_IMG;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  if (mod.img) {
    img.addEventListener("error", () => {
      img.src = FALLBACK_MOD_IMG;
      img.classList.add("is-fallback");
    }, { once: true });
  }
  iconWrap.appendChild(img);

  const name = mkEl("span", "tr-item-name md-mod-name", mod.name);
  name.title = mod.name;
  const pill = mkEl("span", "tr-item-cost md-mod-pill", bonusText);

  if (hasRank) li.append(iconWrap, name, buildRankCtrl(mod, locked, t), pill);
  else li.append(iconWrap, name, pill);
  return li;
}

export function withRankLock(fijosMap, key, modId, rank) {
  const meta = Object.hasOwn(MD_MODS, modId) ? MD_MODS[modId] : null;
  if (!meta || meta.maxRank <= 0) return fijosMap || {};
  const clamped = Math.min(meta.maxRank, Math.max(0, Math.round(rank)));
  const prev = fijosMap && typeof fijosMap === "object" ? fijosMap : {};
  const entry = prev[key] && typeof prev[key] === "object" ? prev[key] : {};
  return { ...prev, [key]: { ...entry, [modId]: clamped } };
}

export function withoutRankLock(fijosMap, key, modId) {
  const prev = fijosMap && typeof fijosMap === "object" ? fijosMap : {};
  const entry = prev[key];
  if (!entry || !Object.hasOwn(entry, modId)) return prev;
  const { [modId]: _, ...rest } = entry;
  const next = { ...prev };
  if (Object.keys(rest).length) next[key] = rest;
  else delete next[key];
  return next;
}

export function restoreRankFocus(rootEl, modId, dir) {
  if (!rootEl) return;
  const safeId = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(modId) : modId;
  const target =
    (dir === "dec" || dir === "inc"
      ? rootEl.querySelector(`[data-rank-mod="${safeId}"][data-rank-dir="${dir}"]:not(:disabled)`)
      : null) ||
    rootEl.querySelector(`[data-rank-mod="${safeId}"]:not(:disabled)`) ||
    rootEl.querySelector(`[data-rank-unlock="${safeId}"]`);
  if (target) target.focus({ preventScroll: true });
}
