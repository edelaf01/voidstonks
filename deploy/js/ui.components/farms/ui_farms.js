import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { GOALS_TEXTS } from "../../assets/goals_texts.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { renderBountiesTab, stopBountyTimers } from "./ui_bounties.js";
import { renderTradersTab, stopTradersTimers } from "./ui_traders.js";
import { renderVendedoresSemanales, stopVendedoresSemanalesTimers } from "./ui_vendedores_semanales.js";
import { renderInvasionsBanner } from "./ui_invasions.js";
import {
  renderLichWeaponsTab,
  getFarmsSubview,
  setFarmsSubview,
  stopRotationTimers,
} from "../market/ui_lich_weapons.js";

export function renderFarmsTab() {
  const view = getFarmsSubview();
  const t = TEXTS[state.currentLang];
  const gt = GOALS_TEXTS[state.currentLang === "es" ? "es" : "en"];

  const goalsPane = document.getElementById("goals-container");
  const bountiesPane = document.getElementById("bounties-list-container");
  const weaponsPane = document.getElementById("lich-weapons-container");
  goalsPane?.classList.toggle("hidden", view !== "goals");
  bountiesPane?.classList.toggle("hidden", view !== "bounties");
  weaponsPane?.classList.toggle("hidden", view !== "weapons");
  document.getElementById("traders-container")?.classList.toggle("hidden", view !== "traders");
  document.getElementById("weekly-vendors-container")?.classList.toggle("hidden", view !== "weekly");

  document.querySelectorAll("#mode-bounties .farms-sub-btn").forEach((btn) => {
    const active = btn.dataset.subview === view;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
    const sub = btn.dataset.subview;
    const label =
      sub === "goals"
        ? gt.tab
        : sub === "weapons"
          ? t.lichWeapons.tab
          : sub === "traders"
            ? t.traders.tab
            : sub === "weekly"
              ? t.weeklyVendors.tab
              : t.farmsBountiesTab;
    const span = btn.querySelector(".farms-sub-label");
    if (span) span.textContent = label;
  });

  renderInvasionsBanner();

  if (view === "goals") {
    stopBountyTimers();
    stopRotationTimers();
    stopTradersTimers();
    stopVendedoresSemanalesTimers();
    globalThis.renderGoalsTab?.();
  } else if (view === "weapons") {
    stopBountyTimers();
    stopTradersTimers();
    stopVendedoresSemanalesTimers();
    globalThis.stopGoalsTimers?.();
    renderLichWeaponsTab();
  } else if (view === "traders") {
    stopBountyTimers();
    stopRotationTimers();
    stopVendedoresSemanalesTimers();
    globalThis.stopGoalsTimers?.();
    renderTradersTab();
  } else if (view === "weekly") {
    stopBountyTimers();
    stopRotationTimers();
    stopTradersTimers();
    globalThis.stopGoalsTimers?.();
    renderVendedoresSemanales();
  } else {
    stopRotationTimers();
    stopTradersTimers();
    stopVendedoresSemanalesTimers();
    globalThis.stopGoalsTimers?.();
    renderBountiesTab();
  }
}

export function stopFarmsTimers() {
  stopBountyTimers();
  stopRotationTimers();
  stopTradersTimers();
  stopVendedoresSemanalesTimers();
  globalThis.stopGoalsTimers?.();
}

export function switchFarmsSubview(view) {
  if (getFarmsSubview() === view) return;
  setFarmsSubview(view);
  renderFarmsTab();
}

exposeGlobals({ switchFarmsSubview }, "ui.components/farms/ui_farms.js");
