import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { fmtNumero, fmtFecha } from "../../utils/formato.js";
import { iconoItem, iconoMoneda } from "../../utils/iconos_items.js";
import { inicioSemana, finSemana, indiceCiclo } from "../../utils/semana_wf.js";
import { showLoadingIn } from "../ui_loader.js";
import { serverNow } from "../../services/server_clock.service.js";
import {
  cargaVendedores,
  stockDeLaSemana,
  leeVisitados,
  marcaVisitado,
} from "../../services/farms/vendedores_semanales.service.js";
import { cartaModHtml } from "../shared/ui_carta_mod.js";
import { errorHtml } from "../ui_error.js";

const MS_SEMANA = 7 * 86400000;

const VENDOR_SIGILS = {
  teshin: { code: "T", short: { es: "Teshin", en: "Teshin" } },
  bird3: { code: "B3", short: { es: "Bird 3", en: "Bird 3" } },
  yonta: { code: "Y", short: { es: "Yonta", en: "Yonta" } },
  palladino: { code: "P", short: { es: "Palladino", en: "Palladino" } },
  acrithis: { code: "A", short: { es: "Acrithis", en: "Acrithis" } },
  natahgasa: { code: "N", short: { es: "Natahgasa", en: "Natahgasa" } },
  catulast: { code: "C", short: { es: "Catulast", en: "Catulast" } },
};

let tickInterval = null;
let renderGen = 0;
let lastData = null;

function langActual() {
  return state.currentLang === "es" ? "es" : "en";
}

function textos(lang) {
  return TEXTS[lang]?.weeklyVendors || TEXTS.en.weeklyVendors;
}

function textoLocal(obj, lang) {
  if (!obj) return "";
  if (typeof obj === "string") return obj;
  return obj[lang] || obj.en || obj.es || "";
}

function formatNumero(n, lang) {
  return fmtNumero(n, { useGrouping: "always" }, lang);
}

function formatFechaCorta(ms, lang) {
  return fmtFecha(ms, { day: "numeric", month: "short", timeZone: "UTC" }, lang);
}

function tieneNumero(val) {
  return val !== undefined && val !== null && val !== "" && Number.isFinite(Number(val));
}

function checkSvg(size = 10) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2 6.2L4.8 9L10.2 3.2" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>`;
}

function toneDeObjeto(item) {
  const u = typeof item?.uniqueName === "string" ? item.uniqueName : "";
  if (u.includes("ArchonCrystalAmar")) return "crimson";
  if (u.includes("ArchonCrystalNira")) return "amber";
  if (u.includes("ArchonCrystalBoreal")) return "azure";
  if (u.includes("ArchonCrystalViolet")) return "violet";
  if (u.includes("ArchonCrystalOrange")) return "topaz";
  if (u.includes("Kuva")) return "kuva";
  if (u.includes("OrokinCatalyst")) return "catalyst";
  if (u.includes("Forma") || u.includes("OrokinReactor") || u.includes("Projection")) return "orokin";
  if (u.includes("Booster")) return "booster";
  return "steel";
}

function proximasSemanas(vendedor, ms) {
  const ciclo = vendedor?.ciclo;
  const ancla = vendedor?.ancla;
  if (
    !Array.isArray(ciclo)
    || !ancla
    || !ciclo.length
    || ciclo.length !== ancla.longitud
    || typeof ancla.lunes !== "string"
    || !Number.isFinite(Date.parse(ancla.lunes))
    || !Number.isFinite(Number(ancla.indice))
  ) {
    return [];
  }
  const n = ciclo.length;
  const count = Math.min(3, n - 1);
  if (count <= 0) return [];
  const baseStart = inicioSemana(ms);
  const out = [];
  for (let step = 1; step <= count; step += 1) {
    const fechaMs = baseStart + step * MS_SEMANA;
    const idx = indiceCiclo(ancla.lunes, Number(ancla.indice), n, fechaMs);
    const item = ciclo[idx];
    if (item) out.push({ fechaMs, item });
  }
  return out;
}

function etiquetaObjeto(item, lang) {
  const nombre = textoLocal(item?.nombre, lang);
  const qty = Number(item?.cantidad);
  if (tieneNumero(item?.cantidad) && qty > 1) {
    const num = formatNumero(qty, lang);
    return qty >= 1000 ? `${num} ${nombre}` : `${num}x ${nombre}`;
  }
  return nombre;
}

function fichaTiendaHtml(item, lang, t) {
  const nombre = textoLocal(item?.nombre, lang);
  const nombreEsc = escapeHTML(nombre);
  const iconSrc = iconoItem(item);
  const tone = toneDeObjeto(item);
  const unique = typeof item?.uniqueName === "string" ? item.uniqueName : "";
  const isBp = /Blueprint$/i.test(unique);
  const isTau = /Mythic$/i.test(unique);
  const qty = Number(item?.cantidad);
  const qtyHtml = tieneNumero(item?.cantidad) && qty > 1
    ? `<span class="ficha-tienda__qty">x${escapeHTML(formatNumero(qty, lang))}</span>`
    : "";
  const badgeText = isBp ? t.bpBadge : isTau ? t.tauBadge : "";
  const badgeHtml = badgeText ? `<span class="ficha-tienda__badge">${escapeHTML(badgeText)}</span>` : "";
  const gridHtml = isBp ? `<span class="ficha-tienda__grid"></span>` : "";
  const artHtml = iconSrc
    ? `<img class="ficha-tienda__img" src="${escapeHTML(iconSrc)}" alt="" loading="lazy">`
    : `<span class="ficha-tienda__placeholder" aria-hidden="true"></span>`;
  const cls = `ficha-tienda ficha-tienda--${escapeHTML(tone)}${isBp ? " ficha-tienda--bp" : ""}`;

  return `<div class="${cls}" title="${nombreEsc}">`
    + gridHtml
    + `<div class="ficha-tienda__art-wrap">${artHtml}</div>`
    + qtyHtml
    + badgeHtml
    + `<div class="ficha-tienda__tab"><span class="ficha-tienda__nombre">${nombreEsc}</span></div>`
    + `</div>`;
}

function visualObjetoHtml(item, lang, t) {
  const nombre = textoLocal(item?.nombre, lang);
  if (item?.riven || item?.mod) {
    const img = iconoItem(item);
    return item.riven
      ? cartaModHtml({
          riven: true,
          nombre,
          img,
          copias: item.cantidad,
        })
      : cartaModHtml({
          nombre,
          img,
          rareza: item.mod.rareza,
          polaridad: item.mod.polaridad,
          drenaje: item.mod.drenaje ?? item.mod.drenajeBase,
          rango: item.mod.rango ?? 0,
          rangoMax: item.mod.rangoMax ?? 0,
          copias: item.cantidad,
        });
  }
  return fichaTiendaHtml(item, lang, t);
}

function slotHtml(item, lang, t) {
  const probSlug = item?.prob ? String(item.prob).replace(/[^a-z0-9_-]/gi, "") : "";
  const probLabel = probSlug && t.prob ? t.prob[probSlug] || "" : "";
  const probCls = probLabel ? ` wv-slot--prob wv-slot--prob-${escapeHTML(probSlug)}` : "";
  const probTagHtml = probLabel
    ? `<div class="wv-slot-prob-tag">${escapeHTML(probLabel)}</div>`
    : "";

  let footHtml = "";
  const hasAmount = tieneNumero(item?.coste?.cantidad);
  const moneda = item?.coste?.moneda;
  const currIcon = iconoMoneda(moneda);
  const currName = textoLocal(moneda, lang);
  const hasCost = hasAmount || Boolean(currName);
  const hasLimit = Number(item?.limiteSemanal) > 0;

  if (!hasCost && Array.isArray(item?.costs) && item.costs.length > 0) {
    const label = item.costs
      .map((c) => {
        const resName = textoLocal(c.resource, lang);
        return `${formatNumero(c.amount, lang)} ${resName}`.trim();
      })
      .filter(Boolean)
      .join(" + ");
    if (label || hasLimit) {
      const costInner = label
        ? `<span class="wv-slot-cost" title="${escapeHTML(label)}"><span>${escapeHTML(label)}</span></span>`
        : `<span></span>`;
      const limitInner = hasLimit
        ? `<span class="wv-slot-limit">${escapeHTML(t.perWeek.replace("{n}", String(item.limiteSemanal)))}</span>`
        : "";
      footHtml = `<div class="wv-slot-foot">${costInner}${limitInner}</div>`;
    }
  } else if (hasCost || hasLimit) {
    const costLabel = hasAmount ? formatNumero(item.coste.cantidad, lang) : currName;
    const costInner = hasCost
      ? `<span class="wv-slot-cost" title="${escapeHTML(currName)}">${currIcon ? `<img src="${escapeHTML(currIcon)}" alt="" loading="lazy">` : ""}<span>${escapeHTML(costLabel)}</span></span>`
      : `<span></span>`;
    const limitInner = hasLimit
      ? `<span class="wv-slot-limit">${escapeHTML(t.perWeek.replace("{n}", String(item.limiteSemanal)))}</span>`
      : "";
    footHtml = `<div class="wv-slot-foot">${costInner}${limitInner}</div>`;
  }

  return `<div class="wv-slot${probCls}">
    <div class="wv-slot-frame">${visualObjetoHtml(item, lang, t)}</div>
    ${probTagHtml}
    ${footHtml}
  </div>`;
}

function featuredPriceHtml(item, lang, t) {
  const parts = [];
  if (item?.coste) {
    const currIcon = iconoMoneda(item.coste.moneda);
    const currName = textoLocal(item.coste.moneda, lang);
    const hasAmount = tieneNumero(item.coste.cantidad);
    if (hasAmount || currName) {
      const iconHtml = currIcon ? `<img src="${escapeHTML(currIcon)}" alt="" loading="lazy">` : "";
      const amtHtml = hasAmount ? `<span>${escapeHTML(formatNumero(item.coste.cantidad, lang))}</span>` : "";
      const nameHtml = currName ? `<span class="wv-featured-cost-name">${escapeHTML(currName)}</span>` : "";
      parts.push(`<div class="wv-featured-cost">${iconHtml}${amtHtml}${nameHtml}</div>`);
    }
  }
  if (Number(item?.limiteSemanal) > 0) {
    parts.push(`<span class="wv-pill-limit">${escapeHTML(t.perWeek.replace("{n}", String(item.limiteSemanal)))}</span>`);
  }
  if (Number(item?.coste?.rangoMinimo) > 0) {
    parts.push(`<span class="wv-pill-rank">${escapeHTML(t.rankRequired.replace("{n}", String(item.coste.rangoMinimo)))}</span>`);
  }
  return parts.length ? `<div class="wv-featured-price-row">${parts.join("")}</div>` : "";
}

function featuredBandHtml(vendedor, stock, now, lang, t) {
  if (stock.sinConfirmar) {
    return `<div class="wv-featured-band wv-featured-band--solo"><div class="wv-unconfirmed-box">${escapeHTML(`${t.thisWeek}: ${t.cycleUnconfirmed}`)}</div></div>`;
  }
  if (!stock.exacto.length) return "";

  const item = stock.exacto[0];
  const upcoming = proximasSemanas(vendedor, now);
  const upcomingHtml = upcoming.length
    ? `<div class="wv-upcoming-box">
        <div class="wv-upcoming-title">${escapeHTML(t.upcomingWeeks)}</div>
        <div class="wv-upcoming-strip">${upcoming.map((u) => {
          const currIcon = iconoMoneda(u.item?.coste?.moneda);
          const hasAmount = tieneNumero(u.item?.coste?.cantidad);
          const costNum = hasAmount ? formatNumero(u.item.coste.cantidad, lang) : "";
          return `<div class="wv-upcoming-item" title="${escapeHTML(etiquetaObjeto(u.item, lang))}">
            <span class="wv-upcoming-date">${escapeHTML(formatFechaCorta(u.fechaMs, lang))}</span>
            <div class="wv-upcoming-mini">${visualObjetoHtml(u.item, lang, t)}</div>
            ${costNum ? `<span class="wv-upcoming-cost">${currIcon ? `<img src="${escapeHTML(currIcon)}" alt="" loading="lazy">` : ""}${escapeHTML(costNum)}</span>` : ""}
          </div>`;
        }).join("")}</div>
      </div>`
    : "";

  return `<div class="wv-featured-band${upcomingHtml ? "" : " wv-featured-band--solo"}">
    <div class="wv-featured-stage">
      <div class="wv-featured-card-wrap">${visualObjetoHtml(item, lang, t)}</div>
      <div class="wv-featured-info">
        <span class="wv-this-week-pill">${escapeHTML(t.thisWeek)}</span>
        <div class="wv-featured-title">${escapeHTML(etiquetaObjeto(item, lang))}</div>
        ${featuredPriceHtml(item, lang, t)}
      </div>
    </div>
    ${upcomingHtml}
  </div>`;
}

function shelfHtml(title, items, lang, t, opts = {}) {
  if (!items.length) return "";
  if (opts.singleHighlight && items.length === 1) {
    const it = items[0];
    return `<section class="wv-shelf">
      <div class="wv-shelf-head">
        <div class="wv-shelf-title">${escapeHTML(title)}</div>
      </div>
      <div class="wv-single-shelf">
        <div class="wv-single-card-wrap">${visualObjetoHtml(it, lang, t)}</div>
        <div class="wv-single-info">
          <div class="wv-featured-title">${escapeHTML(etiquetaObjeto(it, lang))}</div>
          ${featuredPriceHtml(it, lang, t)}
        </div>
      </div>
    </section>`;
  }

  const legendHtml = opts.showProbLegend && t.prob
    ? `<div class="wv-prob-legend">
        <span class="wv-prob-legend-item"><span class="wv-prob-swatch wv-prob-swatch--muy_probable"></span>${escapeHTML(t.prob.muy_probable)}</span>
        <span class="wv-prob-legend-item"><span class="wv-prob-swatch wv-prob-swatch--probable"></span>${escapeHTML(t.prob.probable)}</span>
        <span class="wv-prob-legend-item"><span class="wv-prob-swatch wv-prob-swatch--posible"></span>${escapeHTML(t.prob.posible)}</span>
      </div>`
    : "";

  return `<section class="wv-shelf">
    <div class="wv-shelf-head">
      <div class="wv-shelf-title">${escapeHTML(title)}<span class="wv-shelf-count">${items.length}</span></div>
      ${legendHtml}
    </div>
    <div class="wv-shelf-grid">${items.map((it) => slotHtml(it, lang, t)).join("")}</div>
  </section>`;
}

function resumenColapsado(vendedor, stock, lang, t) {
  if (stock.exacto.length) {
    const main = stock.exacto[0];
    const extraCount = stock.fijos.length + stock.posible.length;
    const extra = extraCount > 0 ? t.moreItems.replace("{n}", String(extraCount)) : "";
    return { icon: iconoItem(main), text: etiquetaObjeto(main, lang), extra };
  }
  if (stock.fijos.length) {
    const main = stock.fijos[0];
    const extraCount = stock.fijos.length - 1 + stock.posible.length;
    const extra = extraCount > 0 ? t.moreItems.replace("{n}", String(extraCount)) : "";
    return { icon: iconoItem(main), text: etiquetaObjeto(main, lang), extra };
  }
  if (stock.posible.length) {
    const main = stock.posible[0];
    const elige = Number(vendedor?.sorteo?.elige);
    const text = elige > 0 ? t.randomPickTitle.replace("{n}", String(elige)) : t.possibleStock;
    return { icon: iconoItem(main), text, extra: stock.posible.length > 1 ? t.possibleCount.replace("{n}", String(stock.posible.length)) : "" };
  }
  return { icon: "", text: vendedor?.ciclo ? t.cycleUnconfirmed : "", extra: "" };
}

function vendorSigil(vendedor, lang) {
  const id = typeof vendedor?.id === "string" ? vendedor.id : "";
  const nombre = textoLocal(vendedor?.nombre, lang) || id;
  const meta = VENDOR_SIGILS[id];
  return {
    id,
    nombre,
    code: meta?.code || nombre.slice(0, 1).toUpperCase() || "?",
    short: meta ? textoLocal(meta.short, lang) : nombre,
  };
}

function vendorPanelHtml(vendedor, stock, isVisited, now, lang, t) {
  const { id, nombre, code } = vendorSigil(vendedor, lang);
  const idEsc = escapeHTML(id);
  const lugar = textoLocal(vendedor?.lugar, lang);

  if (isVisited) {
    const sum = resumenColapsado(vendedor, stock, lang, t);
    return `<article class="wv-panel is-visited" data-vendor-id="${idEsc}">
      <div class="wv-collapsed-row">
        <div class="wv-collapsed-main">
          <div class="wv-collapsed-vendor">
            <span class="wv-collapsed-sigil">${escapeHTML(code)}</span>
            <span class="wv-collapsed-name">${escapeHTML(nombre)}</span>
          </div>
          <div class="wv-collapsed-summary">
            ${sum.icon ? `<img class="wv-collapsed-thumb" src="${escapeHTML(sum.icon)}" alt="" loading="lazy">` : ""}
            <span class="wv-collapsed-text">${escapeHTML(sum.text)}</span>
            ${sum.extra ? `<span class="wv-collapsed-extra">${escapeHTML(sum.extra)}</span>` : ""}
          </div>
        </div>
        <button type="button" class="wv-visit-btn is-visited" data-toggle-vendor="${idEsc}" aria-pressed="true">
          <span class="wv-visit-box">${checkSvg(10)}</span>
          <span>${escapeHTML(t.visited)}</span>
        </button>
      </div>
    </article>`;
  }

  let tagHtml = "";
  if (stock.confirmado) {
    tagHtml = `<span class="wv-vendor-tag">${escapeHTML(t.confirmedTag)}</span>`;
  } else if (vendedor?.provisional) {
    tagHtml = `<span class="wv-vendor-tag">${escapeHTML(t.unconfirmedTag)}</span>`;
  } else if (Number(vendedor?.sorteo?.elige) > 0 && stock.posible.length) {
    const txt = t.poolTag
      .replace("{n}", String(vendedor.sorteo.elige))
      .replace("{total}", String(stock.posible.length));
    tagHtml = `<span class="wv-vendor-tag wv-vendor-tag--pool">${escapeHTML(txt)}</span>`;
  }

  let noticeHtml = "";
  if (!stock.confirmado && vendedor?.provisional) {
    noticeHtml = `<div class="wv-notice"><span class="wv-notice-dot"></span><span>${escapeHTML(t.provisionalNotice)}</span></div>`;
  } else if (!stock.confirmado && stock.pendienteSemana) {
    noticeHtml = `<div class="wv-notice"><span class="wv-notice-dot"></span><span>${escapeHTML(t.pendingWeekNotice)}</span></div>`;
  }

  const featuredHtml = stock.confirmado && stock.exacto.length > 1
    ? shelfHtml(t.confirmedThisWeek, stock.exacto, lang, t)
    : featuredBandHtml(vendedor, stock, now, lang, t);
  const fijosTitle = vendedor?.provisional ? t.fixedStock : t.cappedStock;
  const singleHighlight = !stock.exacto.length && !stock.posible.length && stock.fijos.length === 1;
  const fijosHtml = shelfHtml(fijosTitle, stock.fijos, lang, t, { singleHighlight });

  const elige = Number(vendedor?.sorteo?.elige);
  const posibleTitle = elige > 0 ? t.randomPickTitle.replace("{n}", String(elige)) : t.possibleStock;
  const posibleHtml = shelfHtml(posibleTitle, stock.posible, lang, t, {
    showProbLegend: stock.posible.some((it) => Boolean(it?.prob && t.prob?.[it.prob])),
  });

  return `<article class="wv-panel" data-vendor-id="${idEsc}">
    <header class="wv-panel-head">
      <div class="wv-vendor-id">
        <div class="wv-vendor-badge">${escapeHTML(code)}</div>
        <div class="wv-vendor-titles">
          <div class="wv-vendor-name-row">
            <h2 class="wv-vendor-name">${escapeHTML(nombre)}</h2>
            ${tagHtml}
          </div>
          ${lugar ? `<div class="wv-vendor-place">${escapeHTML(lugar)}</div>` : ""}
        </div>
      </div>
      <button type="button" class="wv-visit-btn" data-toggle-vendor="${idEsc}" aria-pressed="false">
        <span class="wv-visit-box"></span>
        <span>${escapeHTML(t.visited)}</span>
      </button>
    </header>
    ${noticeHtml}
    ${featuredHtml}
    ${fijosHtml}
    ${posibleHtml}
  </article>`;
}

function countdownParts(ms) {
  const safe = Math.max(0, ms);
  const total = Math.floor(safe / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return {
    d: String(d),
    h: String(h).padStart(2, "0"),
    m: String(m).padStart(2, "0"),
    s: String(s).padStart(2, "0"),
  };
}

function updateClockDom(container, startMs, targetMs, now, t) {
  const p = countdownParts(targetMs - now);
  const dEl = container.querySelector('[data-cd="d"]');
  const hEl = container.querySelector('[data-cd="h"]');
  const mEl = container.querySelector('[data-cd="m"]');
  const sEl = container.querySelector('[data-cd="s"]');
  if (dEl) dEl.textContent = p.d;
  if (hEl) hEl.textContent = p.h;
  if (mEl) mEl.textContent = p.m;
  if (sEl) sEl.textContent = `${p.s}s`;

  const pct = Math.max(0, Math.min(100, ((now - startMs) / MS_SEMANA) * 100));
  const fillEl = container.querySelector(".wv-week-fill");
  if (fillEl) fillEl.style.width = `${pct.toFixed(2)}%`;
  const pctEl = container.querySelector(".wv-week-pct");
  if (pctEl) pctEl.textContent = t.weekElapsed.replace("{pct}", String(Math.round(pct)));
}

function clearTicker() {
  if (tickInterval) clearInterval(tickInterval);
  tickInterval = null;
}

function startTicker(container, startMs, targetMs, t) {
  clearTicker();
  tickInterval = setInterval(() => {
    const now = serverNow();
    if (now >= targetMs) {
      clearTicker();
      renderVendedoresSemanales();
      return;
    }
    updateClockDom(container, startMs, targetMs, now, t);
  }, 1000);
}

function paintVendedores(container, data) {
  const lang = langActual();
  const t = textos(lang);
  const now = serverNow();
  const startMs = inicioSemana(now);
  const targetMs = finSemana(now);
  const avisos = Array.isArray(data.avisos) ? data.avisos : [];
  const vendors = data.vendedores.filter((v) => v && typeof v === "object");
  const visitados = leeVisitados(now);
  const visitedCount = vendors.filter((v) => Boolean(visitados[v.id])).length;

  const pipsHtml = vendors.map((v) => {
    const done = Boolean(visitados[v.id]);
    const { id, nombre, code, short } = vendorSigil(v, lang);
    return `<button type="button" class="wv-pip${done ? " is-done" : ""}" data-jump-vendor="${escapeHTML(id)}" title="${escapeHTML(nombre)}">
      <span class="wv-pip-hex">${escapeHTML(code)}<span class="wv-pip-check">${checkSvg(9)}</span></span>
      <span class="wv-pip-name">${escapeHTML(short)}</span>
    </button>`;
  }).join("");

  const pending = [];
  const doneList = [];
  for (const v of vendors) {
    const stock = stockDeLaSemana(v, now, avisos);
    if (visitados[v.id]) {
      doneList.push(vendorPanelHtml(v, stock, true, now, lang, t));
    } else {
      pending.push(vendorPanelHtml(v, stock, false, now, lang, t));
    }
  }

  const dividerHtml = pending.length && doneList.length
    ? `<div class="wv-group-divider">${escapeHTML(t.visitedDivider.replace("{n}", String(doneList.length)))}</div>`
    : "";

  const completeCls = vendors.length > 0 && visitedCount === vendors.length ? " is-complete" : "";

  container.innerHTML = `<section class="wv-reset-bar">
      <div class="wv-reset-left">
        <div class="wv-reset-eyebrow">
          <span>${escapeHTML(t.resetLabel || t.refreshesIn)}</span>
          <span class="wv-reset-utc">${escapeHTML(t.resetUtc)}</span>
        </div>
        <div class="wv-countdown-row">
          <div class="wv-countdown-big">
            <span class="wv-cd-part"><span class="wv-cd-num" data-cd="d"></span><span class="wv-cd-unit">d</span></span>
            <span class="wv-cd-part"><span class="wv-cd-num" data-cd="h"></span><span class="wv-cd-unit">h</span></span>
            <span class="wv-cd-part"><span class="wv-cd-num" data-cd="m"></span><span class="wv-cd-unit">m</span></span>
            <span class="wv-cd-sec" data-cd="s"></span>
          </div>
        </div>
        <div class="wv-week-prog">
          <div class="wv-week-track">
            <div class="wv-week-fill"></div>
            <div class="wv-week-ticks"><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          </div>
          <div class="wv-week-meta">
            <span>${escapeHTML(t.weekStart)}</span>
            <span class="wv-week-pct"></span>
            <span>${escapeHTML(t.weekEnd)}</span>
          </div>
        </div>
      </div>
      <div class="wv-reset-right">
        <div class="wv-visited-summary">
          <span>${escapeHTML(t.visitedHeader)}</span>
          <span class="wv-visited-count${completeCls}">${visitedCount}/${vendors.length}</span>
        </div>
        <div class="wv-pips">${pipsHtml}</div>
      </div>
    </section>
    <section class="wv-vendors">${pending.join("")}${dividerHtml}${doneList.join("")}</section>`;

  updateClockDom(container, startMs, targetMs, now, t);
  startTicker(container, startMs, targetMs, t);
}

function bindEvents(container) {
  if (container.dataset.wvBound) return;
  container.dataset.wvBound = "1";
  container.addEventListener("click", (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    if (target.closest(".state-retry")) {
      renderVendedoresSemanales();
      return;
    }

    const toggleBtn = target.closest("[data-toggle-vendor]");
    if (toggleBtn) {
      const id = toggleBtn.dataset.toggleVendor;
      if (!id) return;
      const now = serverNow();
      const visitados = leeVisitados(now);
      marcaVisitado(id, !visitados[id], now);
      if (lastData && Array.isArray(lastData.vendedores)) {
        paintVendedores(container, lastData);
      } else {
        renderVendedoresSemanales();
      }
      return;
    }

    const jumpBtn = target.closest("[data-jump-vendor]");
    if (jumpBtn) {
      const id = jumpBtn.dataset.jumpVendor;
      if (!id) return;
      const panel = Array.from(container.querySelectorAll(".wv-panel")).find(
        (el) => el.dataset.vendorId === id
      );
      if (panel) {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
        panel.classList.remove("is-spotlight");
        void panel.offsetWidth;
        panel.classList.add("is-spotlight");
      }
    }
  });
}

export async function renderVendedoresSemanales() {
  const container = document.getElementById("weekly-vendors-container");
  if (!container) return;
  bindEvents(container);
  const lang = langActual();
  const t = textos(lang);
  const gen = ++renderGen;

  if (!container.children.length) {
    showLoadingIn(container, { label: t.loading });
  }

  const data = await cargaVendedores();
  if (gen !== renderGen) return;

  if (!data || !Array.isArray(data.vendedores)) {
    lastData = null;
    clearTicker();
    container.innerHTML = errorHtml(t.error, t.retry);
    return;
  }

  lastData = data;
  paintVendedores(container, data);
}

export function stopVendedoresSemanalesTimers() {
  renderGen++;
  clearTicker();
}
