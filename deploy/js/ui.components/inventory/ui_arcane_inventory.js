import { state, saveAppState } from "../../state.js";
import { TEXTS } from "../../config.js";
import {
  loadVosforData,
  requestPackStats,
  requestAllPacks,
  bestBalancedPackRate,
  arcaneVerdict,
  onArcaneStats,
  coleccionesConInventario,
} from "../../services/vosfor.service.js";
import { resumenInventarioArcanos, filtraYOrdenaArcanos } from "../../utils/inventory/arcanos_inventario.js";
import { isValidRankedSlug, cloneRankedArcanes, summarizeRankedArcanes } from "../../utils/inventory/ranked_arcanes.js";
import { sinAcentos } from "../../utils/vision/ocr_words.js";
import { creaNodo } from "../ui_ventana.js";
import { emptyStateHtml } from "../ui_components.js";
import { fmtNumero } from "../../utils/formato.js";
import { exposeGlobals } from "../../utils/global_registry.js";

let filtroActual = "all";
let busquedaActual = "";
let ordenActual = "plat";
let escuchandoStats = false;
let datosVosfor = null;
let filasPorSlug = new Map();
let rankedRowsByKey = new Map();
let searchTimer = null;
let statsTimer = null;
let renderSeq = 0;
let pendingFetch = false;

export function sellArcaneRow(slug, rank) {
  if (rank !== undefined && rank !== "") {
    const row = rankedRowsByKey.get(`${slug}@${rank}`);
    if (row?.isMax) {
      globalThis.sellArcaneFromInventory?.({
        slug: row.slug,
        name: row.name,
        maxRank: row.maxRank,
        qty: 0,
        rangosMax: row.count,
        accion: "sell_max",
        precioR0: row.sellR0,
        precioMax: row.sellMax,
      });
    }
    return;
  }
  const fila = filasPorSlug.get(slug);
  if (fila) globalThis.sellArcaneFromInventory?.({ ...fila, name: fila.nombre });
}

function aseguraEscuchaStats() {
  if (escuchandoStats) return;
  escuchandoStats = true;
  onArcaneStats(() => {
    clearTimeout(statsTimer);
    statsTimer = setTimeout(() => {
      statsTimer = null;
      if (state.currentInvView === "arcanes" && document.getElementById("inventory-container")?.classList.contains("open")) {
        renderArcaneInventory({ skipFetch: true });
      }
    }, 200);
  });
}

function etiquetaAccion(f, t) {
  const v = t.vosfor || {};
  if (f.accion === "sell_max") return { texto: `${v.verdictSell} R${f.maxRank}`, clase: "inv-arc-badge-sell" };
  if (f.accion === "sell_r0") return { texto: v.verdictSellR0, clase: "inv-arc-badge-sell" };
  if (f.accion === "dissolve") return { texto: v.verdictDissolve, clase: "inv-arc-badge-dissolve" };
  if (f.accion === "even") return { texto: v.verdictEven, clase: "inv-arc-badge-even" };
  if (f.accion === "nodata") return { texto: v.verdictNoData, clase: "inv-arc-badge-muted" };
  return { texto: "…", clase: "inv-arc-badge-muted" };
}

function fmtPl(v) {
  if (!(v > 0)) return "—";
  const n = v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${fmtNumero(n, state.currentLang)} pl`;
}

export function updateArcaneInvLabels() {
  const inv = TEXTS[state.currentLang]?.inventory || {};
  const search = document.getElementById("arcane-inv-search");
  if (search && inv.arcaneSearchPlaceholder) search.placeholder = inv.arcaneSearchPlaceholder;
  const filters = inv.arcaneFilters || {};
  document.querySelectorAll("#arcane-inv-filters .inv-arc-chip").forEach((btn) => {
    const key = btn.dataset.filter;
    if (filters[key]) btn.textContent = filters[key];
    btn.classList.toggle("inv-arc-chip-on", key === filtroActual);
  });
  const sort = document.getElementById("arcane-inv-sort");
  if (sort) {
    sort.value = ordenActual;
    const labels = inv.arcaneSort || {};
    Array.from(sort.options).forEach((opt) => {
      if (labels[opt.value]) opt.textContent = labels[opt.value];
    });
  }
}

export function setArcaneFilter(filtro) {
  filtroActual = filtro || "all";
  updateArcaneInvLabels();
  renderArcaneInventory();
}

export function handleArcaneSearch(val) {
  busquedaActual = String(val || "");
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchTimer = null;
    renderArcaneInventory({ skipFetch: true });
  }, 120);
}

export function setArcaneSort(orden) {
  ordenActual = orden || "plat";
  renderArcaneInventory();
}

export function modifyArcane(slug, delta) {
  if (!slug) return;
  const next = { ...(state.arcaneInventory || {}) };
  const qty = Math.max(0, (Number(next[slug]) || 0) + delta);
  if (qty <= 0) delete next[slug];
  else next[slug] = qty;
  state.arcaneInventory = next;
  saveAppState();
  if (qty > 0 && filtroActual !== "packs" && datosVosfor) {
    const list = document.getElementById("inventory-list-arcanes");
    const existingRow = list?.querySelector(`.inv-arc-row[data-slug="${CSS.escape(slug)}"]`);
    if (existingRow) {
      const t = TEXTS[state.currentLang] || {};
      const inv = t.inventory || {};
      const spend = bestBalancedPackRate(datosVosfor);
      const { filas, totales } = resumenInventarioArcanos(state.arcaneInventory, datosVosfor.arcanes, {
        veredictoDe: (s) => arcaneVerdict(s, datosVosfor.arcanes, spend),
        lang: state.currentLang,
      });
      filasPorSlug = new Map(filas.map((f) => [f.slug, f]));
      const summary = list.querySelector(".inv-arc-summary");
      if (summary) summary.replaceWith(pintaResumen(totales, inv));
      const visibles = filtraYOrdenaArcanos(filas, { filtro: filtroActual, busqueda: busquedaActual, orden: ordenActual });
      const updatedRow = visibles.find((f) => f.slug === slug);
      if (updatedRow) existingRow.replaceWith(pintaFila(updatedRow, t));
      else if (!visibles.length) renderArcaneInventory({ skipFetch: true });
      else existingRow.remove();
      return;
    }
  }
  renderArcaneInventory({ skipFetch: true });
}

export function modifyRankedArcane(slug, rank, delta) {
  const rankNum = Number(rank);
  const deltaNum = Number(delta);
  if (!isValidRankedSlug(slug) || !Number.isInteger(rankNum) || rankNum < 1 || rankNum > 5 || !Number.isFinite(deltaNum)) return;
  const next = cloneRankedArcanes(state.rankedArcanes);
  const rankKey = String(rankNum);
  const qty = Math.max(0, (next[slug]?.[rankKey] || 0) + Math.trunc(deltaNum));
  if (qty <= 0) {
    if (next[slug]) {
      delete next[slug][rankKey];
      if (!Object.keys(next[slug]).length) delete next[slug];
    }
  } else {
    if (!next[slug]) next[slug] = {};
    next[slug][rankKey] = qty;
  }
  state.rankedArcanes = next;
  saveAppState();
  renderArcaneInventory({ skipFetch: true });
}

function renderRankedSummary(totalCopies, totalPlat, inv) {
  const box = creaNodo("div", "inv-arc-summary");
  const s = inv.rankedSummary || {};
  const cells = [
    [s.copies || "Ranked", fmtNumero(totalCopies, state.currentLang), ""],
    [s.value || "Max rank value", `${fmtNumero(totalPlat, state.currentLang)} pl`, "inv-arc-val-sell"],
  ];
  for (const [lbl, val, cls] of cells) {
    const item = creaNodo("div", "inv-arc-stat");
    item.appendChild(creaNodo("span", "inv-arc-stat-lbl", lbl));
    item.appendChild(creaNodo("span", `inv-arc-stat-val ${cls}`.trim(), val));
    box.appendChild(item);
  }
  return box;
}

function renderRankedRow(r, t) {
  const row = creaNodo("div", "inv-arc-row");
  row.dataset.slug = r.slug;
  row.dataset.rank = String(r.rank);
  row.appendChild(creaImg(`assets/relic_contents/${r.slug}.webp`, "inv-arc-img", "assets/relic_contents/blueprint.webp"));
  const body = creaNodo("div", "inv-arc-body");
  const top = creaNodo("div", "inv-arc-row-top");
  top.appendChild(creaNodo("span", "inv-arc-name", r.name));
  top.appendChild(creaNodo("span", "inv-arc-badge inv-arc-badge-ranked", r.isMax ? `R${r.rank}` : `R${r.rank}/${r.maxRank}`));
  body.appendChild(top);

  const mid = creaNodo("div", "inv-arc-row-mid");
  mid.appendChild(creaNodo("span", "inv-arc-prices", r.isMax ? `R${r.maxRank} ${fmtPl(r.sellMax)}` : "—"));
  body.appendChild(mid);

  const bot = creaNodo("div", "inv-arc-row-bot");
  bot.appendChild(creaNodo("span", `inv-arc-total ${r.totalPlat > 0 ? "inv-arc-val-sell" : "inv-arc-badge-muted"}`, fmtPl(r.totalPlat)));

  const listedMax = r.isMax && Boolean(globalThis.isArcaneListed?.(r.slug, r.maxRank));
  const canSell = r.isMax && Boolean(globalThis.canPublishToWfm?.()) && !listedMax;
  if (listedMax || canSell) {
    const actions = creaNodo("div", "inv-arc-actions");
    if (listedMax) {
      const tag = creaNodo("span", "set-listed-tag inv-arc-listed", `${t.setListed || "Listed"} R${r.maxRank}`);
      tag.tabIndex = 0;
      const tipListed = t.arcaneListedTitle || "";
      tag.dataset.tooltip = tipListed;
      tag.setAttribute("aria-label", tipListed);
      actions.appendChild(tag);
    }
    if (canSell) {
      const sellBtn = creaNodo("button", "set-sell-btn inv-arc-sell-btn", t.sellSet || "Sell");
      sellBtn.type = "button";
      sellBtn.dataset.action = "go-sell-arcane";
      sellBtn.dataset.slug = r.slug;
      sellBtn.dataset.rank = String(r.rank);
      const tipSell = t.sellArcaneTitle || "";
      sellBtn.dataset.tooltip = tipSell;
      sellBtn.setAttribute("aria-label", tipSell);
      actions.appendChild(sellBtn);
    }
    bot.appendChild(actions);
  }

  const ctrls = creaNodo("div", "inv-arc-ctrls");
  const dec = creaNodo("button", "inv-arc-btn", "−");
  dec.type = "button";
  dec.dataset.action = "modify-ranked-arcane";
  dec.dataset.slug = r.slug;
  dec.dataset.rank = String(r.rank);
  dec.dataset.amount = "-1";
  const qty = creaNodo("span", "inv-arc-qty", fmtNumero(r.count, state.currentLang));
  const inc = creaNodo("button", "inv-arc-btn", "+");
  inc.type = "button";
  inc.dataset.action = "modify-ranked-arcane";
  inc.dataset.slug = r.slug;
  inc.dataset.rank = String(r.rank);
  inc.dataset.amount = "1";
  const del = creaNodo("button", "inv-arc-btn inv-arc-del", "×");
  del.type = "button";
  del.dataset.action = "modify-ranked-arcane";
  del.dataset.slug = r.slug;
  del.dataset.rank = String(r.rank);
  del.dataset.amount = String(-r.count);
  ctrls.append(dec, qty, inc, del);
  bot.appendChild(ctrls);
  body.appendChild(bot);
  row.appendChild(body);
  return row;
}

function pintaResumen(totales, inv) {
  const box = creaNodo("div", "inv-arc-summary");
  const s = inv.arcaneSummary || {};
  const celdas = [
    [s.copies || "R0", fmtNumero(totales.copias, state.currentLang), ""],
    [s.sell || "Sell", `${fmtNumero(totales.platVendible, state.currentLang)} pl`, "inv-arc-val-sell"],
    [s.dissolve || "Dissolve", fmtNumero(totales.vosforDisoluble, state.currentLang), "inv-arc-val-dissolve"],
  ];
  for (const [lbl, val, cls] of celdas) {
    const item = creaNodo("div", "inv-arc-stat");
    item.appendChild(creaNodo("span", "inv-arc-stat-lbl", lbl));
    item.appendChild(creaNodo("span", `inv-arc-stat-val ${cls}`.trim(), val));
    box.appendChild(item);
  }
  return box;
}

function nombreCortoPack(col, es) {
  return (es ? col.es : col.en)
    .replace(/\s+Arcane Collection$/i, "")
    .replace(/^Colección de Arcanos\s+/i, "");
}

function creaImg(src, clase, fallback) {
  const img = creaNodo("img", clase);
  img.src = src;
  img.alt = "";
  img.loading = "lazy";
  if (fallback) img.onerror = () => { img.onerror = null; img.src = fallback; };
  return img;
}

function pintaColecciones(lista, data, inv) {
  const frag = document.createDocumentFragment();
  const cont = creaNodo("div", "inv-arc-pack-table");
  const tPacks = inv.arcanePacks || {};
  const tips = tPacks.tips || {};
  const es = state.currentLang === "es";
  const cols = coleccionesConInventario(data, state.arcaneInventory);
  if (!cols.length) {
    cont.appendChild(creaNodo("div", "vs-empty", inv.emptyFilter || "No matches."));
    return cont;
  }
  const mejor = cols[0]?.evConInv > 0 ? cols[0] : null;
  const mejorBase = cols.reduce((acc, c) => ((c.evBase || 0) > (acc?.evBase || 0) ? c : acc), null);
  const mejorInv = mejor
    ? cols.reduce((acc, c) => (c.id !== mejor.id && (c.extra || 0) >= 0.3 && (c.extra || 0) > (acc?.extra || 0) ? c : acc), null)
    : null;
  if (mejor) {
    const chipsWrap = creaNodo("div", "inv-arc-pack-chips");
    const evStr = `${fmtNumero(mejor.evConInv, state.currentLang)} pl`;
    const extraStr = mejor.extra >= 0.1 ? ` (+${fmtNumero(mejor.extra, state.currentLang)})` : "";
    chipsWrap.appendChild(creaNodo("span", "inv-arc-pack-chip-best", `★ ${nombreCortoPack(mejor, es)} · ${evStr}${extraStr}`));
    if (mejorInv) {
      const p = mejorInv.enProgreso?.[0];
      const prog = p ? ` (${(es ? (p.es || p.en) : p.en).replace(/^Arcane /, "")} ${p.rem}/${p.copiesMax})` : "";
      chipsWrap.appendChild(creaNodo("span", "inv-arc-pack-chip-inv", `+Inv: ${nombreCortoPack(mejorInv, es)} +${fmtNumero(mejorInv.extra, state.currentLang)} pl${prog}`));
    } else if (mejorBase && mejorBase.evBase > 0 && mejorBase.id !== mejor.id) {
      const baseTxt = (tPacks.bestBase || "base: {name} {ev}")
        .replace("{name}", nombreCortoPack(mejorBase, es))
        .replace("{ev}", `${fmtNumero(mejorBase.evBase, state.currentLang)} pl`);
      chipsWrap.appendChild(creaNodo("span", "inv-arc-pack-chip-inv", baseTxt));
    }
    frag.appendChild(chipsWrap);
  }
  const corteDebil = mejor ? mejor.evConInv * 0.6 : 0;
  const hd = creaNodo("div", "inv-arc-pack-hd");
  const cabeceras = [
    ["", ""],
    [tPacks.ev || "Total", tips.ev || ""],
    [tPacks.extra || "+Inv", tips.extra || ""],
    [tPacks.base || "Base", tips.base || ""],
    [tPacks.sales || (es ? "Ventas" : "Sales"), tips.sales || ""],
    [tPacks.vosfor || "Vosfor", tips.vosfor || ""],
  ];
  for (const [lbl, tip] of cabeceras) {
    const span = creaNodo("span", lbl ? "inv-arc-pack-num" : "inv-arc-pack-name", lbl);
    if (tip) span.title = tip;
    hd.appendChild(span);
  }
  cont.appendChild(hd);
  cols.forEach((col, i) => {
    const cargando = !col.ready && !(col.evConInv > 0);
    const esMejor = i === 0 && !cargando && col.evConInv > 0;
    const debil = mejor && !cargando && i > 0 && col.evConInv < corteDebil;
    const cardCls = esMejor ? "inv-arc-pack-card inv-arc-pack-best" : debil ? "inv-arc-pack-card inv-arc-pack-dim" : "inv-arc-pack-card";
    const card = creaNodo("div", cardCls);
    const row = creaNodo("div", "inv-arc-pack-row");
    const nombre = nombreCortoPack(col, es);
    const title = creaNodo("span", "inv-arc-pack-name");
    title.appendChild(creaImg(`assets/relic_contents/pack_${col.id}.webp`, "inv-arc-pack-ico", "assets/relic_contents/arcane_battery.webp"));
    title.appendChild(creaNodo("span", "", esMejor ? `★ ${nombre}` : nombre));
    if (col.enInv > 0 && col.total > 0) {
      title.appendChild(creaNodo("span", "inv-arc-pack-own", `${col.enInv}/${col.total}`));
    }
    row.appendChild(title);
    if (cargando) {
      row.appendChild(creaNodo("span", "inv-arc-pack-num inv-arc-pack-muted", "…"));
      for (let j = 0; j < 4; j++) row.appendChild(creaNodo("span", "inv-arc-pack-num inv-arc-pack-muted", "—"));
    } else {
      row.appendChild(creaNodo("span", `inv-arc-pack-num ${debil ? "inv-arc-pack-muted" : "inv-arc-pack-ev"}`, `${fmtNumero(col.evConInv, state.currentLang)} pl`));
      row.appendChild(creaNodo("span", `inv-arc-pack-num ${col.extra >= 0.1 ? "inv-arc-pack-extra" : "inv-arc-pack-muted"}`, col.extra >= 0.1 ? `+${fmtNumero(col.extra, state.currentLang)}` : "—"));
      row.appendChild(creaNodo("span", "inv-arc-pack-num inv-arc-pack-muted", col.evBase > 0 ? `${fmtNumero(col.evBase, state.currentLang)} pl` : "—"));
      const vol = Math.round(col.avgVolume || 0);
      const volTxt = vol >= 15 ? (tPacks.fast || (es ? "Rápido" : "Fast")) : vol >= 5 ? (tPacks.med || (es ? "Medio" : "Med")) : vol > 0 ? (tPacks.slow || (es ? "Lento" : "Slow")) : "—";
      const volCls = vol > 0 && vol < 5 ? "inv-arc-pack-warn" : "inv-arc-pack-muted";
      const volSpan = creaNodo("span", `inv-arc-pack-num ${volCls}`, volTxt);
      if (vol > 0) volSpan.title = (tPacks.salesDay || "{n} ventas/día").replace("{n}", fmtNumero(vol, state.currentLang));
      row.appendChild(volSpan);
      const vosSpan = creaNodo("span", "inv-arc-pack-num inv-arc-pack-muted", col.evVosfor > 0 ? fmtNumero(col.evVosfor, state.currentLang) : "—");
      if (col.evVosfor > 0) {
        const ico = document.createElement("img");
        ico.className = "inv-arc-vos-ico";
        ico.src = "assets/relic_contents/vosfor.webp";
        ico.alt = "";
        vosSpan.appendChild(ico);
      }
      row.appendChild(vosSpan);
    }
    card.appendChild(row);
    if (cargando) {
      card.appendChild(creaNodo("div", "inv-arc-pack-sub", tPacks.loading || "…"));
    } else if (col.enProgreso.length) {
      const subline = creaNodo("div", "inv-arc-pack-subline");
      for (const p of col.enProgreso) {
        const nom = (es ? p.es : p.en).replace(/^Arcane /, "");
        subline.appendChild(creaNodo("span", "inv-arc-pack-pill", `${nom} ${p.rem}/${p.copiesMax} (-${p.faltan}) · R${p.maxRank} ${fmtNumero(p.sellR5, state.currentLang)} pl`));
      }
      card.appendChild(subline);
    } else if (col.top) {
      const subline = creaNodo("div", "inv-arc-pack-subline");
      const nom = (es ? col.top.es : col.top.en).replace(/^Arcane /, "");
      subline.appendChild(creaNodo("span", "inv-arc-pack-pill", `${tPacks.top || "Top"}: ${nom} · R${col.top.maxRank} ${fmtNumero(col.top.sellMax, state.currentLang)} pl`));
      card.appendChild(subline);
    }
    cont.appendChild(card);
  });
  frag.appendChild(cont);
  if (tPacks.legend) frag.appendChild(creaNodo("div", "inv-arc-pack-legend", tPacks.legend));
  return frag;
}

function pintaFila(f, t) {
  const row = creaNodo("div", "inv-arc-row");
  row.dataset.slug = f.slug;
  row.appendChild(creaImg(`assets/relic_contents/${f.slug}.webp`, "inv-arc-img", "assets/relic_contents/blueprint.webp"));
  const body = creaNodo("div", "inv-arc-body");
  const top = creaNodo("div", "inv-arc-row-top");
  top.appendChild(creaNodo("span", "inv-arc-name", f.nombre));
  const badge = etiquetaAccion(f, t);
  top.appendChild(creaNodo("span", `inv-arc-badge ${badge.clase}`, badge.texto));
  body.appendChild(top);

  const mid = creaNodo("div", "inv-arc-row-mid");
  const progTxt = f.rangosMax > 0 ? `${f.rangosMax}×R${f.maxRank}${f.rem > 0 ? ` · ${f.rem}/${f.copiesMax}` : ""}` : `${f.rem}/${f.copiesMax}`;
  mid.appendChild(creaNodo("span", "inv-arc-prog", progTxt));
  const precios = `R0 ${fmtPl(f.precioR0)} · R${f.maxRank} ${fmtPl(f.precioMax)}`;
  mid.appendChild(creaNodo("span", "inv-arc-prices", precios));
  body.appendChild(mid);

  const bot = creaNodo("div", "inv-arc-row-bot");
  const val = f.categoria === "dissolve" && f.vosforTotal != null
    ? `${fmtNumero(f.vosforTotal, state.currentLang)} Vosfor`
    : fmtPl(f.platTotal);
  bot.appendChild(creaNodo("span", `inv-arc-total ${f.categoria === "dissolve" ? "inv-arc-val-dissolve" : "inv-arc-val-sell"}`, val));

  const listadoR0 = Boolean(globalThis.isArcaneListed?.(f.slug, 0));
  const listadoMax = f.maxRank > 0 && Boolean(globalThis.isArcaneListed?.(f.slug, f.maxRank));
  const puedeVender = Boolean(globalThis.canPublishToWfm?.()) && !(listadoR0 && (f.rangosMax < 1 || listadoMax));
  if (listadoR0 || listadoMax || puedeVender) {
    const acciones = creaNodo("div", "inv-arc-actions");
    if (listadoR0 || listadoMax) {
      const rangos = listadoR0 && listadoMax ? `R0·R${f.maxRank}` : listadoMax ? `R${f.maxRank}` : "R0";
      const tag = creaNodo("span", "set-listed-tag inv-arc-listed", `${t.setListed || "Listed"} ${rangos}`);
      tag.tabIndex = 0;
      const tipListed = t.arcaneListedTitle || "";
      tag.dataset.tooltip = tipListed;
      tag.setAttribute("aria-label", tipListed);
      acciones.appendChild(tag);
    }
    if (puedeVender) {
      const sellBtn = creaNodo("button", "set-sell-btn inv-arc-sell-btn", t.sellSet || "Sell");
      sellBtn.type = "button";
      sellBtn.dataset.action = "go-sell-arcane";
      sellBtn.dataset.slug = f.slug;
      const tipSell = t.sellArcaneTitle || "";
      sellBtn.dataset.tooltip = tipSell;
      sellBtn.setAttribute("aria-label", tipSell);
      acciones.appendChild(sellBtn);
    }
    bot.appendChild(acciones);
  }

  const ctrls = creaNodo("div", "inv-arc-ctrls");
  const dec = creaNodo("button", "inv-arc-btn", "−");
  dec.type = "button";
  dec.dataset.action = "modify-arcane";
  dec.dataset.slug = f.slug;
  dec.dataset.amount = "-1";
  const qty = creaNodo("span", "inv-arc-qty", fmtNumero(f.qty, state.currentLang));
  const inc = creaNodo("button", "inv-arc-btn", "+");
  inc.type = "button";
  inc.dataset.action = "modify-arcane";
  inc.dataset.slug = f.slug;
  inc.dataset.amount = "1";
  const del = creaNodo("button", "inv-arc-btn inv-arc-del", "×");
  del.type = "button";
  del.dataset.action = "modify-arcane";
  del.dataset.slug = f.slug;
  del.dataset.amount = String(-f.qty);
  ctrls.append(dec, qty, inc, del);
  bot.appendChild(ctrls);
  body.appendChild(bot);
  row.appendChild(body);
  return row;
}

export async function renderArcaneInventory({ skipFetch = false } = {}) {
  const list = document.getElementById("inventory-list-arcanes");
  const panel = document.getElementById("inventory-container");
  if (!list || !panel?.classList.contains("open") || state.currentInvView !== "arcanes") return;
  const seq = ++renderSeq;
  aseguraEscuchaStats();
  updateArcaneInvLabels();

  if (!skipFetch) pendingFetch = true;
  if (!datosVosfor) {
    datosVosfor = await loadVosforData().catch(() => null);
    if (seq !== renderSeq || !panel.classList.contains("open") || state.currentInvView !== "arcanes") return;
  }
  const t = TEXTS[state.currentLang] || {};
  const inv = t.inventory || {};
  const data = datosVosfor || { arcanes: {}, packs: [] };
  const slugs = Object.keys(state.arcaneInventory || {}).filter((s) => state.arcaneInventory[s] > 0);
  const rankedSlugs = Object.keys(state.rankedArcanes || {});

  if (pendingFetch) {
    pendingFetch = false;
    if (filtroActual === "packs") {
      requestAllPacks().catch(console.warn);
    } else if (filtroActual === "ranked") {
      if (rankedSlugs.length) requestPackStats({ id: "inventario-arcanos-rango", items: rankedSlugs }, false).catch(console.warn);
    } else if (slugs.length) {
      requestPackStats({ id: "inventario-arcanos", items: slugs }, false).catch(console.warn);
    }
  }

  const spend = bestBalancedPackRate(data);
  if (filtroActual === "ranked") {
    const { rows, totalCopies, totalPlat } = summarizeRankedArcanes(state.rankedArcanes, data.arcanes, {
      verdictOf: (slug) => arcaneVerdict(slug, data.arcanes, spend),
      lang: state.currentLang,
    });
    rankedRowsByKey = new Map(rows.map((r) => [`${r.slug}@${r.rank}`, r]));
    if (!rows.length) {
      list.innerHTML = emptyStateHtml(inv.emptyRankedArcanes || "No ranked arcanes saved yet.", inv.emptyScannerHint);
      return;
    }
    const wrap = document.createDocumentFragment();
    wrap.appendChild(renderRankedSummary(totalCopies, totalPlat, inv));
    const q = sinAcentos(busquedaActual).toLowerCase().trim();
    const visible = q ? rows.filter((r) => sinAcentos(r.name).toLowerCase().includes(q) || r.slug.includes(q)) : rows;
    if (!visible.length) {
      wrap.appendChild(creaNodo("div", "vs-empty", inv.emptyFilter || "No matches."));
      list.replaceChildren(wrap);
      return;
    }
    for (const r of visible) wrap.appendChild(renderRankedRow(r, t));
    list.replaceChildren(wrap);
    return;
  }

  const { filas, totales } = resumenInventarioArcanos(state.arcaneInventory, data.arcanes, {
    veredictoDe: (slug) => arcaneVerdict(slug, data.arcanes, spend),
    lang: state.currentLang,
  });
  filasPorSlug = new Map(filas.map((f) => [f.slug, f]));

  const wrap = document.createDocumentFragment();
  wrap.appendChild(pintaResumen(totales, inv));
  if (filtroActual === "packs") {
    wrap.appendChild(pintaColecciones(filas, data, inv));
    list.replaceChildren(wrap);
    return;
  }

  if (!filas.length) {
    list.innerHTML = emptyStateHtml(inv.emptyArcanes || "No arcanes saved yet.", inv.emptyScannerHint);
    return;
  }

  const visibles = filtraYOrdenaArcanos(filas, { filtro: filtroActual, busqueda: busquedaActual, orden: ordenActual });
  if (!visibles.length) {
    wrap.appendChild(creaNodo("div", "vs-empty", inv.emptyFilter || "No matches."));
    list.replaceChildren(wrap);
    return;
  }
  for (const f of visibles) wrap.appendChild(pintaFila(f, t));
  list.replaceChildren(wrap);
}

exposeGlobals({
  renderArcaneInventory,
  setArcaneFilter,
  handleArcaneSearch,
  setArcaneSort,
  modifyArcane,
  modifyRankedArcane,
}, "ui.components/inventory/ui_arcane_inventory.js");
