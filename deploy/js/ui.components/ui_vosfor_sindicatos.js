import { escapeHTML } from "./ui_components.js";
import { exposeGlobals } from "../utils/global_registry.js";
import { fmtNumero } from "../utils/formato.js";

const CATHEDRALE_ARCANES = new Set([
    "primary_bulwark",
    "primary_debilitate",
    "primary_overcharge",
    "arcane_concentration",
    "arcane_expertise",
    "arcane_persistence",
    "arcane_circumvent",
    "melee_careen",
    "secondary_irradiate",
]);

const TEKTOLYST_ARCANES = new Set([
    "zid-an-asheir",
    "zid-an-haras",
    "zid-an-sek-eel",
    "zid-an-uskos",
    "zid-an-osbok",
]);

const OTHERS_SYNDICATE_MAP = {
    tektolyst: {
        es: "Artefacto Tektolisto (La Cathédrale)",
        en: "Tektolyst Artifact (La Cathédrale)",
        icon: "pack_tektolyst.webp",
        wikiIcon: "TektolystArtifact",
    },
    cathedrale: {
        es: "La Cathédrale (Höllvania 1999 - Descendencia)",
        en: "La Cathédrale (Höllvania 1999 - Descent)",
        icon: "pack_hollvania.webp",
        wikiIcon: "HöllvaniaArcaneCollection",
    },
    default: {
        es: "Fuentes Especiales / Eventos",
        en: "Special Sources / Events",
        icon: "syn_lotus.webp",
        wikiIcon: "Lotus",
    },
};

export function getArcaneOtherSyndicate(slug) {
    if (TEKTOLYST_ARCANES.has(slug)) return OTHERS_SYNDICATE_MAP.tektolyst;
    if (CATHEDRALE_ARCANES.has(slug)) return OTHERS_SYNDICATE_MAP.cathedrale;
    return OTHERS_SYNDICATE_MAP.default;
}

const abiertos = new Set();
const completos = new Set();
let orden = "pl";
let filtro = "";

function toggleVosforSindicato(id, abierto) {
    if (filtro.trim()) return;
    if (abierto) abiertos.add(id);
    else abiertos.delete(id);
}

export const ordenSindicatos = () => orden;

export function setOrdenSindicatos(valor) {
    orden = valor === "vos" ? "vos" : "pl";
}

export const filtroSindicatos = () => filtro;

export function setFiltroSindicatos(valor) {
    filtro = valor || "";
}

const normalizar = (txt) => String(txt || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const uno = (n) => (n > 0 ? fmtNumero(n, { maximumFractionDigits: 1, minimumFractionDigits: n < 10 ? 1 : 0 }) : "–");

function celda(valor, detalleHtml, gana) {
    return `<td class="vos-sind-num${gana ? " vos-sind-gana" : ""}">${uno(valor)}<div class="vos-sind-detalle">${detalleHtml}</div></td>`;
}

function celdaVosfor(f, { t, plat, vos }) {
    if (!f.vosPorMil) return `<td class="vos-sind-num"><span class="vos-sind-detalle">${escapeHTML(f.vosforPendiente ? t.syndNoData : t.syndNoDissolve)}</span></td>`;
    const detalle = `${f.vosfor}${vos}${f.plEquivalente ? ` · ≈ ${uno(f.plEquivalente)}${plat}` : ""}`;
    return celda(f.vosPorMil, detalle, f.cargado && f.plEquivalente > f.renta);
}

function lineaPlatino(s, { t, nombreDe, sinPrecio }) {
    const m = s.mejorPl;
    const terminado = s.filas.every((f) => f.cargado || sinPrecio?.(f.slug));
    const celdas = m
        ? `<span class="vos-sind-item">${escapeHTML(nombreDe(m.slug))}</span><span class="vos-sind-val"><b>${uno(m.renta)}</b> ${escapeHTML(t.syndPlPer1k || "pl por 1000 rep.")}</span><span></span>`
        : `<span class="vos-sind-vacio">${escapeHTML(terminado ? t.syndNoData : t.syndLoading)}</span>`;
    return `<div class="vos-sind-linea"><span class="vos-sind-etiqueta" title="${escapeHTML(t.syndSellTip || "Mejor arcano para comprar con la reputación y venderlo por platino")}">${escapeHTML(t.syndLabelSell || "Vender")}</span>${celdas}</div>`;
}

function lineaVosfor(s, { t, nombreDe }) {
    const m = s.mejorVos;
    let celdas = `<span class="vos-sind-vacio">${escapeHTML(t.syndNoData || "sin dato")}</span>`;
    if (m) {
        const empates = s.empatesVos > 1 ? ` (+${s.empatesVos - 1})` : "";
        const marca = s.disolverRindeMas ? `<span class="vos-sind-marca" title="${escapeHTML(t.syndDissolveBetter || "disolver rinde más")}">▲ ${escapeHTML(t.syndDissolveBetterShort || "rinde más")}</span>` : "";
        celdas = `<span class="vos-sind-item">${escapeHTML(nombreDe(m.slug))}${empates}</span><span class="vos-sind-val"><b>${uno(m.vosPorMil)}</b> ${escapeHTML(t.syndVosPer1k || "Vosfor por 1000 rep.")}</span><span>${marca}</span>`;
    }
    return `<div class="vos-sind-linea"><span class="vos-sind-etiqueta" title="${escapeHTML(t.syndDissolveTip || "Mejor arcano para comprar con la reputación y disolverlo en Vosfor")}">${escapeHTML(t.syndLabelDissolve || "Disolver")}</span>${celdas}</div>`;
}

const LIMITE_FILAS = 10;

function toggleVosforSindCompleto(id, boton) {
    const caja = boton.closest(".vos-sindicato");
    const completo = caja.classList.toggle("vos-sind-completo");
    if (completo) completos.add(id);
    else completos.delete(id);
    boton.textContent = completo ? boton.dataset.menos : boton.dataset.mas;
}

function bloqueSindicato(s, ctx, filtrado = false) {
    const { es, t, nombreDe, plat, vos, imgArcano, iconoSindicato } = ctx;
    const completo = filtrado || completos.has(s.id);
    const abierto = filtrado || abiertos.has(s.id);
    const ocultas = filtrado ? 0 : s.filas.length - LIMITE_FILAS;
    const mas = (t.syndShowMore || "Ver más ({n})").replace("{n}", ocultas);
    const menos = t.syndShowLess || "Ver menos";
    const botonMas = ocultas > 0
        ? `<button type="button" class="vosfor-ranking-nav-btn vos-sind-mas" data-mas="${escapeHTML(mas)}" data-menos="${escapeHTML(menos)}" onclick="toggleVosforSindCompleto('${escapeHTML(s.id)}', this)">${escapeHTML(completo ? menos : mas)}</button>`
        : "";
    const filas = s.filas.map((f) => {
        const nombre = nombreDe(f.slug);
        return `
        <tr>
          <td class="vos-sind-arcano"><div class="vos-sind-arc-cab">${imgArcano ? imgArcano(f.slug, nombre) : ""}<div class="vos-sind-arc-info">${escapeHTML(nombre)}<div class="vos-sind-detalle">${fmtNumero(f.standing)} ${escapeHTML(t.syndStanding || "rep.")}${f.rango ? ` · ${escapeHTML(t.syndRank || "rango")} ${f.rango}` : ""}</div></div></div></td>
          ${celda(f.porMilSuelto, f.suelto > 0 ? `${Math.round(f.suelto)}${plat}` : "", f.mejor === "suelto" && f.renta > 0)}
          ${celda(f.porMilSet, f.max > 0 ? `${Math.round(f.max)}${plat} · ${f.copias}×` : "", f.mejor === "set" && f.renta > 0)}
          ${celdaVosfor(f, ctx)}
        </tr>`;
    }).join("");
    return `
      <details class="vos-sindicato${completo ? " vos-sind-completo" : ""}" ${abierto ? "open" : ""} ontoggle="toggleVosforSindicato('${escapeHTML(s.id)}', this.open)">
        <summary class="vos-sind-resumen">
          <div class="vos-sind-cab">
            ${iconoSindicato ? iconoSindicato(s.id) : ""}
            <span class="vos-sind-nombre">${escapeHTML(es ? s.es : s.en)}</span>
          </div>
          <div class="vos-sind-lineas">${lineaPlatino(s, ctx)}${lineaVosfor(s, ctx)}</div>
        </summary>
        <div class="vos-sind-scroll">
        <table class="vos-sind-tabla">
          <thead><tr>
            <th>${escapeHTML(t.syndColArcane || "Arcano")}</th>
            <th>${escapeHTML(t.syndColSingle || "Suelto (R0)")} ${plat}/1000</th>
            <th>${escapeHTML(t.syndColSet || "Set al máximo")} ${plat}/1000</th>
            <th>${escapeHTML(t.syndColVos || "Disolver")} ${vos}/1000</th>
          </tr></thead>
          <tbody>${filas}</tbody>
        </table>
        </div>
        ${botonMas}
      </details>`;
}

export function sindicatosResultadosHtml(sindicatos, ctx) {
    const q = normalizar(filtro).trim();
    if (!q) {
        return `<div class="vos-sind-grid">${sindicatos.map((s) => bloqueSindicato(s, ctx, false)).join("")}</div>`;
    }
    const filtrados = [];
    for (const s of sindicatos) {
        if (normalizar(s.en).includes(q) || normalizar(s.es).includes(q)) {
            filtrados.push(s);
            continue;
        }
        const filas = s.filas.filter((f) => {
            if (normalizar(f.slug).includes(q)) return true;
            const nombres = ctx.nombresDe ? ctx.nombresDe(f.slug) : [ctx.nombreDe(f.slug)];
            return nombres.some((n) => normalizar(n).includes(q));
        });
        if (filas.length) filtrados.push({ ...s, filas });
    }
    if (!filtrados.length) return ctx.estadoVacio ? ctx.estadoVacio(filtro) : "";
    return `<div class="vos-sind-grid">${filtrados.map((s) => bloqueSindicato(s, ctx, true)).join("")}</div>`;
}

export function sindicatosCard(sindicatos, ctx) {
    if (!sindicatos.length) return "";
    const { t } = ctx;
    const boton = (id, etiqueta) => `<button class="vosfor-ranking-nav-btn ${orden === id ? "active" : ""}" onclick="setVosforSindOrden('${id}')">${escapeHTML(etiqueta)}</button>`;
    return `
      <div class="vosfor-sindicatos-widget">
        <details class="vos-sind-intro"><summary>ⓘ ${escapeHTML(t.syndMoreInfo || "Más info")}</summary><p>${escapeHTML(t.syndIntro || "")}</p></details>
        <div class="vosfor-search-bar vos-search-bar-row vos-sind-filtro">
          <input type="text" id="sindFiltroInput" aria-label="${escapeHTML(t.searchArcanePlaceholder || "")}" class="wf-input vosfor-search-input vos-search-input" placeholder="${escapeHTML(t.searchArcanePlaceholder || "")}" value="${escapeHTML(filtro)}" autocomplete="off" oninput="globalThis.onVosforSindFiltro(this.value)">
          <button type="button" id="sindFiltroClear" class="vos-sind-filtro-x" aria-label="${escapeHTML(t.searchClear || "")}" onclick="globalThis.onVosforSindFiltroClear()"${filtro ? "" : " hidden"}>×</button>
        </div>
        <div class="vos-sind-orden">
          <span>${escapeHTML(t.syndSortBy || "Ordenar por")}</span>
          ${boton("pl", t.syndSortPl || "Platino")}${boton("vos", t.syndSortVos || "Vosfor")}
        </div>
        <div id="vos-sind-resultados">${sindicatosResultadosHtml(sindicatos, ctx)}</div>
      </div>`;
}

exposeGlobals({ toggleVosforSindicato, toggleVosforSindCompleto }, "ui.components/ui_vosfor_sindicatos.js");
