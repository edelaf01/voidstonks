import { state } from "../state.js";
import { TEXTS } from "../config.js";
import { escapeHTML, showToast } from "./ui_components.js";
import { momentoSets, ventaUrgente, cicloVault } from "../services/inventory/inventory.service.js";
import { serverNow } from "../services/server_clock.service.js";
import { getFreshnessInfo } from "./ui_data_freshness.js";
import { setIntervalVisible } from "../utils/intervalo_visible.js";
import { leePref, guardaPref } from "../services/ui_prefs.service.js";
import { saveFarmRoutesPrefs } from "../services/inventory/farm_routes.service.js";
import { exposeGlobals } from "../utils/global_registry.js";
import { escucha } from "../utils/ganchos.js";
import { getItemIcon, progresoSets, etiquetaProgresoSet } from "../utils/ui_utils.js";
import { getRelicCounts, relicKey } from "../utils/inventory/relic_counts.js";
import { MEMORY_CACHE } from "../services/market/prices.service.js";
import { getSlug } from "../utils/slugs.utils.js";
import { DISMISS_PREFIX, recorta, limpiaDescartesAntiguos } from "../utils/hoy_lineas.js";
import { missionMinutes, normalizeTier, refLabel } from "../utils/inventory/relic_route.js";

const STORAGE_KEY = "voidstonks_hoy_collapsed";
const REFRESH_MS = 60 * 1000;
const DAY_MS = 86400000;
const CONF_BONUS = { alta: 15, media: 8, baja: 0 };
const TIER_ICONS = new Set(["lith", "meso", "neo", "axi", "requiem"]);

let initialized = false;
let loadGen = 0;
let planDirty = true;
let refrescoEnCola = false;
let lastData = {
  sets: [],
  urgentes: [],
  vault: [],
  traders: null,
  cercanos: [],
  plan: null,
  planFirma: "",
  alarmas: [],
  tieneReglas: false,
  fisuras: [],
  arby: null,
  loaded: false,
};

function textos() {
  return TEXTS[state.currentLang]?.hoy || TEXTS.es.hoy;
}

function isCollapsed() {
  return leePref(STORAGE_KEY) === "1";
}

function setCollapsed(collapsed) {
  guardaPref(STORAGE_KEY, collapsed ? "1" : "0");
}

function hasPrimeInventory() {
  return Object.values(state.primeInventory || {}).some((qty) => Number(qty) > 0);
}

function claveDescartes() {
  return DISMISS_PREFIX + new Date(serverNow()).toISOString().slice(0, 10);
}

function descartados() {
  try {
    const arr = JSON.parse(leePref(claveDescartes()) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function descartar(id) {
  const set = descartados();
  set.add(id);
  guardaPref(claveDescartes(), JSON.stringify([...set]));
}

function restaurarDescarte(id) {
  const set = descartados();
  if (!set.delete(id)) return;
  guardaPref(claveDescartes(), JSON.stringify([...set]));
}

function caducado(iso) {
  return Date.parse(iso) <= serverNow();
}

function formatRestante(iso) {
  const ms = Date.parse(iso) - serverNow();
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const totalMin = Math.max(1, Math.floor(ms / 60000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

function precioVivo(nombre) {
  const v = Number.parseInt(MEMORY_CACHE.get(getSlug(nombre)), 10);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function variacion(precio, p7) {
  if (!(precio > 0) || !(p7 > 0)) return "";
  const pct = Math.round(((precio - p7) / p7) * 100);
  if (pct === 0) return "";
  return `${pct > 0 ? "▲" : "▼"}${Math.abs(pct)} %`;
}

async function cargaTraders() {
  const fn = globalThis.resumenTraders || (await import("./farms/ui_traders.js")).resumenTraders;
  return fn ? fn() : null;
}

function firmaFisuras(fisuras) {
  return fisuras
    .map((f) => `${f.node}|${f.tier}|${f.type}|${f.expiry}|${f.isSP ? 1 : 0}`)
    .sort()
    .join(";");
}

function filtraFisurasHoy(fisuras, prefs) {
  const elegidas = fisuras.filter((f) => (
    f.isStorm
      ? Boolean(prefs.includeRailjack) && prefs.railjackTypes.includes(f.type)
      : prefs.missionTypes.includes(f.type) || (prefs.includeOmnia && f.tier === "Omnia")
  ));
  if (elegidas.length) return elegidas;
  const sinStorm = fisuras.filter((f) => !f.isStorm);
  return sinStorm.length ? sinStorm : fisuras;
}

async function cargaFarm(inv) {
  const [fisSvc, alertas] = await Promise.all([
    import("../services/farms/fissures.service.js"),
    import("../services/farms/alerts.service.js"),
  ]);
  const [fisurasRaw, arbyLista] = await Promise.all([
    fisSvc.fetchAllFissures().catch(() => []),
    inv ? Promise.resolve([]) : fisSvc.fetchActiveArbitration().catch(() => []),
  ]);
  const fisuras = Array.isArray(fisurasRaw) ? fisurasRaw : [];
  const ahora = serverNow();
  const firma = firmaFisuras(fisuras);
  let plan = lastData.plan;
  if (planDirty || firma !== lastData.planFirma) {
    const { planDesdePrefs } = await import("../services/farms/plan_reliquias.service.js");
    try {
      plan = planDesdePrefs({ fisuras, ahora });
    } catch {
      plan = null;
    }
  }
  const prefs = alertas.getAlarmPrefs();
  const tieneReglas = prefs.rules.some((r) => (r.kind || "bounty") === "fissure");
  const alarmas = alertas.alarmasQueCumplen("fissure", fisuras, ahora);
  const fisurasHoy = inv ? [] : filtraFisurasHoy(fisuras, fisSvc.getFissurePrefs());
  return { plan, planFirma: firma, alarmas, tieneReglas, fisuras: fisurasHoy, arby: arbyLista?.[0] || null };
}

function setsCercanos() {
  if (!hasPrimeInventory()) return [];
  const counts = getRelicCounts();
  const propias = new Set(
    Object.entries(counts)
      .filter(([, n]) => Number(n) > 0)
      .map(([k]) => relicKey(k)),
  );
  const out = [];
  for (const set of Object.keys(state.setsDatabase || {})) {
    const p = progresoSets([set]);
    const faltan = p.total - p.tengo;
    if (p.tengo <= 0 || p.sets > 0 || faltan < 1 || faltan > 2) continue;
    let reliquia = "";
    for (const pieza of p.piezas) {
      if (reliquia || pieza.qty >= pieza.req) continue;
      const drop = (state.itemsDatabase?.[pieza.name] || []).find((d) => propias.has(relicKey(d.relic)));
      if (drop) reliquia = String(drop.relic).replace(/\s+Relic$/i, "");
    }
    out.push({ set, p, faltan, precio: precioVivo(`${set} Set`), reliquia });
  }
  return out.sort((a, b) => a.faltan - b.faltan || b.precio - a.precio);
}

function modoLabel(type) {
  const modes = TEXTS[state.currentLang]?.modes || TEXTS.es.modes || {};
  return modes[String(type || "").toLowerCase()] || type || "";
}

function lineasMercado(data, t, ocultos, inv) {
  const out = [];
  if (inv) {
    const vistos = new Set();
    const comprando = new Set();
    for (const f of data.sets || []) {
      if (f.estado === "comprar" && f.propio) {
        comprando.add(f.nombre.toLowerCase());
        continue;
      }
      if (f.estado !== "vender" || !f.propio) continue;
      vistos.add(f.nombre.toLowerCase());
      out.push({
        id: `sell:${f.slug || f.nombre}`,
        tipo: "sell",
        titulo: t.sellVerb.replace("{n}", f.nombre),
        dato: [`${f.precio} pl`, variacion(f.precio, f.p7)].filter(Boolean).join(" "),
        plazo: "",
        prioridad: 80 + (CONF_BONUS[f.confianza] || 0),
        accion: { tab: "set", ctx: f.nombre },
        icono: getItemIcon(`${f.nombre} Set`),
        conf: f.confianza,
      });
    }
    for (const u of data.urgentes || []) {
      if (u.motivo !== "resurgenciaProxima" && u.motivo !== "bajando") continue;
      if (!/\s+Set$/i.test(u.name) || ocultos.has(u.name.toLowerCase())) continue;
      const base = u.name.replace(/\s+Set$/i, "");
      const clave = base.toLowerCase();
      if (vistos.has(clave)) continue;
      const bajando = u.motivo === "bajando";
      if (bajando && comprando.has(clave)) continue;
      vistos.add(clave);
      out.push({
        id: `${bajando ? "drop" : "sell"}:${u.name}`,
        tipo: bajando ? "drop" : "sell",
        titulo: (bajando ? t.dropNow : t.sellVerb).replace("{n}", base),
        dato: [`${u.precio} pl`, variacion(u.precio, u.p7)].filter(Boolean).join(" "),
        plazo: "",
        prioridad: bajando ? 30 : 70,
        accion: { tab: "set", ctx: base },
        icono: getItemIcon(u.name),
        conf: bajando ? "" : "alta",
      });
    }
  }
  for (const f of data.sets || []) {
    if (f.estado !== "comprar" || !((inv && f.propio) || f.confianza === "alta")) continue;
    const pct = Number.isFinite(f.pct) ? f.pct : 0;
    out.push({
      id: `buy:${f.slug || f.nombre}`,
      tipo: "buy",
      titulo: t.buyVerb.replace("{n}", f.nombre),
      dato: [`${f.precio} pl`, pct ? `▼${pct} %` : ""].filter(Boolean).join(" "),
      plazo: "",
      prioridad: 50 + pct,
      accion: { tab: "set", ctx: f.nombre },
      icono: getItemIcon(`${f.nombre} Set`),
      conf: f.confianza,
    });
  }
  return out;
}

function iconoFisura(tier) {
  const k = String(normalizeTier(tier) || "").toLowerCase();
  return TIER_ICONS.has(k) ? `assets/relic_tiers/${k}.webp` : "assets/fissureicon.webp";
}

function lineasFarm(data, t, inv) {
  const out = [];
  const paso = data.plan?.pasos?.find((p) => !caducado(p.fisura?.expiry));
  const r = paso?.reliquias?.[0];
  if (paso && r) {
    const piezas = [...(r.porQue?.piezas || [])].sort((a, b) => (b.aporte || 0) - (a.aporte || 0));
    const mejor = piezas[0];
    const fis = paso.fisura || {};
    out.push({
      id: `open:${r.id}|${r.refino}|${fis.node}`,
      tipo: "open",
      titulo: t.openNow.replace("{r}", r.id).replace("{ref}", refLabel(r.refino, t)),
      nota: [modoLabel(fis.type), fis.node, mejor?.nombre].filter(Boolean).join(" · "),
      dato: mejor && Number.isFinite(mejor.prob) ? `${Math.round(mejor.prob * 100)} %` : "",
      plazo: fis.expiry ? formatRestante(fis.expiry) : "",
      prioridad: 100,
      accion: { act: "routes" },
      icono: getItemIcon(mejor?.nombre),
    });
  }
  if (inv) {
    for (const c of data.cercanos || []) {
      const nota = [etiquetaProgresoSet(c.p), c.precio ? `${c.precio} pl` : ""]
        .filter(Boolean)
        .join(" · ");
      out.push({
        id: `near:${c.set}`,
        tipo: "near",
        titulo: c.set,
        nota,
        dato: c.reliquia ? t.freeRelic.replace("{r}", c.reliquia) : "",
        plazo: "",
        prioridad: 60 - c.faltan * 10 + Math.min(c.precio / 10, 20),
        accion: { tab: "set", ctx: c.set },
        icono: getItemIcon(`${c.set} Set`),
      });
    }
    return out;
  }
  const ahora = serverNow();
  const arby = data.arby;
  if (arby && (!arby.expiry || Date.parse(arby.expiry) > ahora)) {
    const modo = modoLabel(arby.type);
    const arbyT = TEXTS[state.currentLang]?.arbitration || TEXTS.es.arbitration;
    const tierTxt = arby.tier
      ? (arby.tier === "Special" ? (arbyT?.tierSpecial || "*") : `Tier ${arby.tier}`)
      : "";
    out.push({
      id: `arby:${arby.node || ""}|${arby.expiry || ""}`,
      tipo: "arby",
      titulo: modo ? t.arbyNow.replace("{n}", modo) : (arbyT?.title || ""),
      nota: arby.node || "",
      dato: tierTxt,
      plazo: arby.expiry ? formatRestante(arby.expiry) : "",
      prioridad: 90,
      accion: { act: "fissures" },
      icono: "assets/farm.webp",
    });
  }
  const ordenadas = (data.fisuras || [])
    .filter((f) => f && (!f.expiry || Date.parse(f.expiry) > ahora))
    .sort((a, b) =>
      (missionMinutes(a.type) - missionMinutes(b.type))
      || ((a.isSP ? 1 : 0) - (b.isSP ? 1 : 0))
      || ((Date.parse(b.expiry) || 0) - (Date.parse(a.expiry) || 0)),
    );
  for (let i = 0; i < ordenadas.length && i < 6; i++) {
    const f = ordenadas[i];
    out.push({
      id: `fissure:${f.tier || ""}|${f.node || ""}|${f.isSP ? 1 : 0}|${f.expiry || ""}`,
      tipo: "fissure",
      titulo: `${f.tier || ""} ${modoLabel(f.type)}`.trim(),
      nota: f.node || "",
      dato: f.isStorm ? "RJ" : f.isSP ? "SP" : "",
      plazo: f.expiry ? formatRestante(f.expiry) : "",
      prioridad: 80 - i,
      accion: { act: "fissures" },
      icono: iconoFisura(f.tier),
    });
  }
  return out;
}

function lineasLimitado(data, t, inv) {
  const out = [];
  const ahora = serverNow();
  const vistos = new Set();
  for (const { item } of data.alarmas || []) {
    const clave = `${item.node}|${item.tier}`;
    if (vistos.has(clave) || caducado(item.expiry)) continue;
    vistos.add(clave);
    out.push({
      id: `alarm:${clave}|${item.expiry}`,
      tipo: "alarm",
      titulo: t.alarmNow.replace("{n}", `${item.tier} ${modoLabel(item.type)}`.trim()),
      nota: item.node || "",
      dato: "",
      plazo: item.expiry ? formatRestante(item.expiry) : "",
      prioridad: 95,
      accion: { act: "alarms" },
      icono: "assets/fissureicon.webp",
    });
  }
  const baro = data.traders?.baro;
  if (baro?.activo && baro.fin && !caducado(baro.fin)) {
    out.push({
      id: `baro:${baro.fin}`,
      tipo: "trader",
      titulo: t.baroName,
      nota: t.traderHere,
      dato: "",
      plazo: formatRestante(baro.fin),
      prioridad: 85,
      accion: { tab: "bounties", ctx: "traders" },
      icono: "assets/Ducats.webp",
    });
  }
  const varzia = data.traders?.varzia;
  if (varzia?.activo && varzia.fin && !caducado(varzia.fin)) {
    out.push({
      id: `varzia:${varzia.fin}`,
      tipo: "trader",
      titulo: t.varziaName,
      nota: t.traderHere,
      dato: "",
      plazo: formatRestante(varzia.fin),
      prioridad: 75,
      accion: { tab: "bounties", ctx: "traders" },
      icono: "assets/aya.webp",
    });
  }
  for (const v of data.vault || []) {
    if ((inv && !v.propio) || (v.tipo !== "resurgence_proxima" && v.tipo !== "resurgence_actual" && v.tipo !== "vault")) continue;
    const base = String(v.nombre || "").replace(/\s+Set$/i, "");
    const proxima = v.tipo === "resurgence_proxima";
    const actual = v.tipo === "resurgence_actual";
    const finValido = actual && v.h && Date.parse(v.h) > ahora;
    const dias = !proxima && !actual ? Math.max(0, Math.floor((ahora - Date.parse(v.d)) / DAY_MS) || 0) : 0;
    out.push({
      id: `vault:${v.slug}|${v.tipo}`,
      tipo: "vault",
      titulo: base,
      nota: proxima ? (inv ? t.sellBeforeBack : t.nextResurgence) : actual ? t.inResurgence : t.vaultRecent.replace("{n}", dias),
      dato: proxima ? "" : v.precio ? `${v.precio} pl` : "",
      plazo: proxima ? (v.d ? formatRestante(v.d) : "") : finValido ? formatRestante(v.h) : "",
      prioridad: inv ? (proxima ? 80 : actual ? 70 : 55) : (proxima ? 65 : actual ? 60 : 55),
      accion: { tab: "set", ctx: base },
      icono: getItemIcon(v.nombre),
      clave: String(v.nombre || "").toLowerCase(),
    });
  }
  return out;
}

function construyeBloques(data, t, inv = hasPrimeInventory()) {
  const ocultos = descartados();
  const limitado = recorta(lineasLimitado(data, t, inv), ocultos);
  const enLimitado = new Set(limitado.filter((l) => l.clave).map((l) => l.clave));
  return [
    { key: "market", titulo: t.blkMarket, lineas: recorta(lineasMercado(data, t, enLimitado, inv), ocultos) },
    { key: "farm", titulo: t.blkFarm, lineas: recorta(lineasFarm(data, t, inv), ocultos) },
    { key: "limited", titulo: t.blkLimited, lineas: limitado },
  ];
}

function vacioBloque(key, data, t, inv = hasPrimeInventory()) {
  let texto;
  let act = "";
  let label = "";
  if (key === "market") {
    texto = inv ? t.emptyMarket : t.emptyNoInv;
    if (!inv) [act, label] = ["import", t.importInv];
  } else if (key === "farm") {
    texto = t.emptyFarm;
    if (!inv) [act, label] = ["import", t.importInv];
  } else {
    texto = t.emptyLimited;
    if (!data.tieneReglas) [act, label] = ["alarms", t.configAlarms];
  }
  const boton = act
    ? `<button type="button" class="hoy-empty-act" data-act="${act}" aria-label="${escapeHTML(label)}">${escapeHTML(label)}</button>`
    : "";
  return `<div class="hoy-empty"><span>${escapeHTML(texto)}</span>${boton}</div>`;
}

function filaHtml(l, t) {
  const icono = l.icono
    ? `<img class="hoy-ico" src="${escapeHTML(l.icono)}" alt="" loading="lazy" width="20" height="20">`
    : `<span class="hoy-ico hoy-ico--none" aria-hidden="true"></span>`;
  const conf = l.conf
    ? `<span class="hoy-dot hoy-dot--${escapeHTML(l.conf)}" role="img" aria-label="${escapeHTML(t.confLabel.replace("{c}", t.conf?.[l.conf] || l.conf))}"></span>`
    : "";
  const pill = [l.dato, l.plazo].filter(Boolean).join(" · ");
  const accion = l.accion?.act
    ? `data-act="${escapeHTML(l.accion.act)}"`
    : `data-tab="${escapeHTML(l.accion?.tab || "")}" data-ctx="${escapeHTML(l.accion?.ctx || "")}"`;
  const nota = l.nota ? `<span class="hoy-meta">${escapeHTML(l.nota)}</span>` : "";
  return `<li class="hoy-row hoy-row--${escapeHTML(l.tipo)}">`
    + `<button type="button" class="hoy-main" ${accion} aria-label="${escapeHTML(l.titulo)}">${icono}`
    + `<span class="hoy-text"><span class="hoy-name">${conf}${escapeHTML(l.titulo)}</span>${nota}</span></button>`
    + (pill ? `<span class="hoy-pill">${escapeHTML(pill)}</span>` : "")
    + `<button type="button" class="hoy-x" data-dismiss="${escapeHTML(l.id)}" aria-label="${escapeHTML(t.dismiss.replace("{n}", l.titulo))}">×</button>`
    + `</li>`;
}

function esqueleto() {
  const fila = `<li class="hoy-row hoy-row--skel" aria-hidden="true"><span class="hoy-ico hoy-skel"></span><span class="hoy-skel hoy-skel--line"></span></li>`;
  return `<ul class="hoy-list">${fila}${fila}</ul>`;
}

export function hoyBodyHtml(data, { t = textos(), inv = hasPrimeInventory(), fresh = null } = {}) {
  const bloques = construyeBloques(data, t, inv);
  const visibles = !inv && data.loaded ? bloques.filter((b) => b.lineas.length > 0) : bloques;
  const total = data.loaded ? visibles.reduce((n, b) => n + b.lineas.length, 0) : 0;

  const bodyInner = visibles
    .map((b) => {
      let contenido;
      if (!data.loaded) contenido = esqueleto();
      else if (!b.lineas.length) contenido = vacioBloque(b.key, data, t, inv);
      else contenido = `<ul class="hoy-list">${b.lineas.map((l) => filaHtml(l, t)).join("")}</ul>`;
      return `<section class="hoy-block hoy-block--${b.key}"><h3 class="hoy-block-title">${escapeHTML(b.titulo)}</h3>${contenido}</section>`;
    })
    .join("");

  const invHintHtml = !inv && data.loaded
    ? `<div class="hoy-empty hoy-inv-hint"><span>${escapeHTML(t.invHint)}</span><button type="button" class="hoy-empty-act" data-act="import" aria-label="${escapeHTML(t.importInv)}">${escapeHTML(t.importInv)}</button></div>`
    : "";
  const footHtml = fresh
    ? `<div class="hoy-foot${fresh.warn ? " hoy-foot--warn" : ""}">${escapeHTML(fresh.text)}</div>`
    : "";
  return { html: `${bodyInner}${invHintHtml}${footHtml}`, total };
}

function renderHoy() {
  if (!initialized) return;
  const card = document.getElementById("hoy-card");
  if (!card) return;
  const t = textos();
  const collapsed = isCollapsed();
  const { html, total } = hoyBodyHtml(lastData, { t, inv: hasPrimeInventory(), fresh: getFreshnessInfo() });
  const countHtml = collapsed && total
    ? `<span class="hoy-count">${escapeHTML(t.actionsCount.replace("{n}", total))}</span>`
    : "";

  const activo = document.activeElement;
  const keepHead = card.contains(activo) && activo.classList.contains("hoy-head");
  card.classList.toggle("is-collapsed", collapsed);
  card.innerHTML = `<button type="button" class="hoy-head" aria-expanded="${String(!collapsed)}" aria-controls="hoy-body"><span class="hoy-title">${escapeHTML(t.title)}</span>${countHtml}<span class="hoy-chev" aria-hidden="true"></span></button><div id="hoy-body" class="hoy-body${collapsed ? " hidden" : ""}" aria-busy="${String(!lastData.loaded)}">${html}</div>`;
  if (keepHead) card.querySelector(".hoy-head")?.focus();
}

function sueltaReserva() {
  document.getElementById("hoy-card")?.classList.remove("hoy-card--reserva");
}

async function refreshHoy() {
  const gen = ++loadGen;
  const inv = hasPrimeInventory();
  const [sets, urgentes, vault, traders, farm] = await Promise.all([
    momentoSets().catch(() => []),
    inv ? ventaUrgente().catch(() => []) : Promise.resolve([]),
    cicloVault().catch(() => []),
    cargaTraders().catch(() => null),
    cargaFarm(inv).catch(() => null),
  ]);
  if (gen !== loadGen) return;
  if (farm) planDirty = false;
  let cercanos = [];
  try {
    cercanos = setsCercanos();
  } catch {
    cercanos = [];
  }
  lastData = {
    sets,
    urgentes,
    vault,
    traders,
    cercanos,
    plan: farm ? farm.plan : lastData.plan,
    planFirma: farm ? farm.planFirma : lastData.planFirma,
    alarmas: farm ? farm.alarmas : [],
    tieneReglas: farm ? farm.tieneReglas : lastData.tieneReglas,
    fisuras: farm ? farm.fisuras : lastData.fisuras,
    arby: farm ? farm.arby : lastData.arby,
    loaded: true,
  };
  renderHoy();
  if (Object.keys(state.setsDatabase || {}).length) sueltaReserva();
}

function irA(tab, ctx = "") {
  if (globalThis.navegarA) globalThis.navegarA({ tab, ctx });
  else globalThis.switchTab?.(tab);
}

function abreRutas() {
  saveFarmRoutesPrefs({ collapsed: false, view: "picks" });
  irA("relic");
  Promise.resolve(globalThis.renderFarmRoutes?.()).catch(console.error);
  const host = document.querySelector('.farm-routes[data-fr-host="relic"]');
  host?.classList.remove("collapsed");
  requestAnimationFrame(() => host?.scrollIntoView({ behavior: "smooth", block: "start" }));
}

function abreFisuras() {
  irA("relic");
  document.getElementById("best-missions-container")?.classList.add("open");
}

function abreAlarmas() {
  abreFisuras();
  const tg = document.getElementById("fissure-filters-toggle");
  if (tg && tg.getAttribute("aria-expanded") !== "true") tg.click();
}

function ejecutaAccion(act) {
  if (act === "routes") abreRutas();
  else if (act === "fissures") abreFisuras();
  else if (act === "alarms") abreAlarmas();
  else if (act === "import") globalThis.importInventory?.();
}

function marcaPlanSucio() {
  planDirty = true;
  loadGen++;
  if (refrescoEnCola || state.activeTab !== "relic") return;
  refrescoEnCola = true;
  queueMicrotask(() => {
    refrescoEnCola = false;
    refreshHoy();
  });
}

export function initHoy() {
  if (initialized) return;
  const card = document.getElementById("hoy-card");
  if (!card) return;
  initialized = true;
  try {
    limpiaDescartesAntiguos(globalThis.localStorage, claveDescartes());
  } catch {}

  card.addEventListener("click", (e) => {
    if (e.target.closest(".hoy-head")) {
      sueltaReserva();
      setCollapsed(!isCollapsed());
      renderHoy();
      card.querySelector(".hoy-head")?.focus();
      return;
    }
    const x = e.target.closest(".hoy-x[data-dismiss]");
    if (x) {
      const id = x.dataset.dismiss;
      descartar(id);
      renderHoy();
      card.querySelector(".hoy-head")?.focus();
      const u = TEXTS[state.currentLang]?.undo || TEXTS.es.undo;
      showToast(u.hoyDismissed, {
        tag: "undo-hoy-dismiss",
        action: {
          label: u.label,
          onClick: () => {
            restaurarDescarte(id);
            renderHoy();
          },
        },
      });
      return;
    }
    const actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      e.stopPropagation();
      ejecutaAccion(actBtn.dataset.act);
      return;
    }
    const link = e.target.closest(".hoy-main[data-tab]");
    if (link?.dataset.tab) {
      irA(link.dataset.tab, link.dataset.ctx || "");
    }
  });

  renderHoy();
  state.subscribe("currentLang", renderHoy);
  state.subscribe("setsDatabase", marcaPlanSucio);
  state.subscribe("primeInventory", marcaPlanSucio);
  state.subscribe("inventory", marcaPlanSucio);
  escucha("inventario-cambiado", marcaPlanSucio);
  state.subscribe("activeTab", (tab) => {
    if (tab === "relic" && planDirty) refreshHoy();
  });
  refreshHoy();
  setIntervalVisible(() => refreshHoy().then(sueltaReserva), REFRESH_MS);
}

exposeGlobals({ renderHoy }, "ui.components/ui_hoy.js");
