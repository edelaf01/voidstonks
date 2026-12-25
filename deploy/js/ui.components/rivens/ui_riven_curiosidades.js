import { state } from "../../state.js";
import { escapeHTML } from "../../utils/escape_html.js";
import { getWeaponImagePath } from "../../utils/rivens/weapon_image.js";
import { extractFamilyName } from "../../utils/rivens/riven_family.js";
import { getCuriosidades } from "../../services/rivens/curiosidades.service.js";
import { seEstaMirando } from "../../utils/shell.js";

let _curioCache = null;

let _curioIdx = 0;
let _curioTurno = 0;
let _curioTimer = null;

const CURIO_TIPOS = {
  subida_venta: { es: "Se revaloriza", en: "Gaining value", clase: "curio-t-sube" },
  bajada_venta: { es: "Pierde valor", en: "Losing value", clase: "curio-t-baja" },
  volatil: { es: "Precios dispersos", en: "Scattered prices", clase: "curio-t-humo" },
  global_weekly: { es: "Tabla semanal de DE", en: "DE weekly", clase: "curio-t-global" },
  global_prima: { es: "Dato del mercado", en: "Market fact", clase: "curio-t-global" },
  global_cara: { es: "La más cara", en: "Top price", clase: "curio-t-global" },
};

export function _curioVisible(e) {
  if (!e || !Object.hasOwn(CURIO_TIPOS, e.tipo)) return false;
  return e.tipo.startsWith("global_") || (e.fuente === "de" && Number.isFinite(e.pct));
}

function _curioBaseDedup(lista) {
  const vistos = new Set();
  const out = [];
  for (let i = 0; i < lista.length; i++) {
    const e = lista[i];
    const norm = e.arma ? { ...e, arma: extractFamilyName(String(e.arma)) } : e;
    const key = norm.arma ? `${norm.tipo}|${norm.arma.toLowerCase()}` : `${norm.tipo}#${i}`;
    if (vistos.has(key)) continue;
    vistos.add(key);
    out.push(norm);
  }
  return out;
}

export function _curioEventosDe(weaponName) {
  if (!_curioCache || !Array.isArray(_curioCache.eventos)) return [];
  const nl = String(weaponName || "").toLowerCase();
  const fam = extractFamilyName(String(weaponName || "")).toLowerCase();
  return _curioBaseDedup(_curioCache.eventos.filter(e => {
    if (!_curioVisible(e)) return false;
    const a = String(e.arma || "").toLowerCase();
    const ef = extractFamilyName(String(e.arma || "")).toLowerCase();
    return a === nl || a === fam || ef === fam;
  }));
}

function _curioNombre(bruto) {
  const n = String(bruto || "");
  const k = state.weaponMap
    ? Object.keys(state.weaponMap).find(x => x.toLowerCase() === n.toLowerCase()) : null;
  return k || n;
}

export function _curioFrase(e, isEs) {
  const arma = `<span class="curio-arma">${escapeHTML(_curioNombre(e.arma))}</span>`;
  const num = (v) => (v > 300 ? ">+300 %" : v < -300 ? ">-300 %" : `${v > 0 ? "+" : ""}${v}%`);
  const pinta = (v) => `<span class="${v > 0 ? "curio-sube" : "curio-baja"}">${num(v)}</span>`;
  switch (e.tipo) {
    case "global_weekly":
      return isEs
        ? `En la última tabla semanal de DE la mediana de venta de rivens sin ciclar subió en <b>${e.suben}</b> armas y bajó en <b>${e.bajan}</b>.`
        : `In DE's latest weekly data the median sale of unrolled rivens rose for <b>${e.suben}</b> weapons and fell for <b>${e.bajan}</b>.`;
    case "global_prima":
      return isEs
        ? `Según las ventas de DE, un riven ciclado se paga de mediana <b>${e.valor}×</b> lo que uno sin ciclar de la misma arma (${e.armas} armas).`
        : `In DE's sales data a rerolled riven sells for a median <b>${e.valor}×</b> an unrolled one of the same weapon (${e.armas} weapons).`;
    case "global_cara":
      return isEs
        ? `${arma} tiene la mediana de venta sin ciclar más alta de la tabla semanal de DE: <b>${e.valor} pl</b>.`
        : `${arma} has the highest unrolled median sale in DE's weekly data: <b>${e.valor} pl</b>.`;
    case "subida_venta":
    case "bajada_venta":
      return isEs
        ? `En la tabla semanal de DE, la mediana de venta de un riven de ${arma} sin ciclar pasó de ${e.de} pl a ${e.a} pl (${pinta(e.pct)}).`
        : `In DE's weekly data, the median sale of an unrolled ${arma} riven went from ${e.de} pl to ${e.a} pl (${pinta(e.pct)}).`;
    case "volatil":
      return isEs
        ? `En la tabla semanal de DE, las ventas de ${arma} sin ciclar se dispersaron: la desviación subió a <b>${e.a}×</b> la mediana (antes ${e.de}×). Hubo ventas muy lejos del precio habitual.`
        : `In DE's weekly data, unrolled ${arma} sales spread out: the deviation rose to <b>${e.a}×</b> the median (was ${e.de}×). Some sales landed far from the usual price.`;
    default:
      return arma;
  }
}

function _curioFechaPartes(iso, isEs) {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-");
  const M = isEs
    ? ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mes = M[Number(m) - 1] || "";
  const dia = Number(d);
  if (!mes || !Number.isFinite(dia) || dia <= 0) return null;
  return { y: /^\d{4}$/.test(y) ? y : "", d: String(dia), m: mes };
}

function _curioFecha(iso, isEs) {
  const p = _curioFechaPartes(iso, isEs);
  if (!p) return "";
  return p.y ? `${p.d} ${p.m} ${p.y}` : `${p.d} ${p.m}`;
}

function _curioTramo(e, isEs) {
  if (!e.fecha) return "";
  const b = _curioFechaPartes(e.fecha, isEs);
  if (!b) return "";
  if (!e.desde) return `<span class="curio-fecha">${escapeHTML(`${b.d} ${b.m}`)}</span>`;
  const a = _curioFechaPartes(e.desde, isEs);
  if (!a) return `<span class="curio-fecha">${escapeHTML(`${b.d} ${b.m}`)}</span>`;
  const txt = a.m === b.m ? `${a.d}-${b.d} ${b.m}` : `${a.d} ${a.m} - ${b.d} ${b.m}`;
  return `<span class="curio-fecha">${escapeHTML(txt)}</span>`;
}

function _curioPop(e, isEs) {
  if (!Number.isFinite(e.pop_de) || e.pop_de < 4) return "";
  const txt = isEs ? "Muy ciclada en DE (arma meta)" : "Heavily rerolled in DE (meta weapon)";
  const tip = isEs ? "Popularidad de los rivens ciclados en DE" : "Reroll popularity in DE";
  return `<span class="curio-chip curio-t-pincha" title="${tip}">${txt}</span>`;
}

function _curioNota(isEs) {
  const base = isEs
    ? "Mediana de venta sin ciclar según la tabla semanal de DE. Cambia de una semana a otra y con pocas ventas puede ser ruido; no es una predicción."
    : "Median sale of unrolled rivens from DE's weekly table. It can move week to week and with few sales it may be noise; it is not a forecast.";
  const fecha = _curioFecha(_curioCache?.serie_hasta, isEs) || _curioFecha(_curioCache?.generado, isEs);
  if (!fecha) return base;
  return isEs ? `${base} Datos del ${fecha}.` : `${base} Data from ${fecha}.`;
}

function _curioLista() {
  if (!_curioCache) return [];
  const g = _curioBaseDedup((_curioCache.globales || []).filter(_curioVisible));
  const ev = _curioBaseDedup((_curioCache.eventos || []).filter(_curioVisible));
  const out = [];
  for (let i = 0; i < Math.max(g.length, ev.length); i++) {
    if (i < g.length) out.push(g[i]);
    for (let k = 0; k < 3 && i * 3 + k < ev.length; k++) out.push(ev[i * 3 + k]);
  }
  return out;
}

// DE publishes on Mondays: placing the move against it tells a reaction from noise
function _curioWeekly(e, isEs) {
  const d = e.dias_tras_weekly;
  if (d == null || d > 2) return "";
  const txt = d === 0
    ? (isEs ? "el día de la tabla semanal" : "on weekly day")
    : (isEs ? `${d}d tras el weekly` : `${d}d after weekly`);
  return `<span class="curio-weekly">${txt}</span>`;
}

function _pintaCurio(cont, lista, idx) {
  const txt = cont.querySelector("[data-curio-texto]");
  const dots = cont.querySelector("[data-curio-dots]");
  if (!txt || !lista.length) return;
  const isEs = state.currentLang === "es";
  const e = lista[idx % lista.length];
  let icono = txt.querySelector(".curio-icon");
  let cuerpo = txt.querySelector(".curio-cuerpo");
  if (!cuerpo) {
    txt.innerHTML = `<img class="curio-icon" alt="" loading="lazy">
      <div class="curio-cuerpo"><div class="curio-cab"></div><div class="curio-frase"></div></div>`;
    icono = txt.querySelector(".curio-icon");
    cuerpo = txt.querySelector(".curio-cuerpo");
    icono.onerror = () => { icono.style.visibility = "hidden"; };
  }
  const src = e.arma ? getWeaponImagePath(_curioNombre(e.arma), null) : "";
  if (src && icono.getAttribute("src") !== src) {
    icono.setAttribute("src", src);
    icono.style.visibility = "visible";
  } else if (!src) {
    icono.removeAttribute("src");
    icono.style.visibility = "hidden";
  }
  const meta = CURIO_TIPOS[e.tipo] || { es: "Mercado", en: "Market", clase: "curio-t-global" };
  cuerpo.querySelector(".curio-cab").innerHTML =
    `<span class="curio-chip ${meta.clase}">${isEs ? meta.es : meta.en}</span>`
    + _curioPop(e, isEs) + _curioTramo(e, isEs) + _curioWeekly(e, isEs);
  const frase = cuerpo.querySelector(".curio-frase");
  const textoPrevio = frase.textContent;
  frase.innerHTML = _curioFrase(e, isEs);
  if (frase.textContent !== textoPrevio) {
    frase.classList.remove("curio-entra");
    void frase.offsetWidth;
    frase.classList.add("curio-entra");
  }
  if (e.arma) {
    txt.title = isEs ? `Ver ${_curioNombre(e.arma)}` : `View ${_curioNombre(e.arma)}`;
    txt.onclick = () => {
      globalThis.selectRivenWeapon?.(_curioNombre(e.arma));
      document.getElementById("rivenWeaponInput")?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    txt.style.cursor = "pointer";
  } else {
    txt.title = ""; txt.onclick = null; txt.style.cursor = "default";
  }
  if (dots) {
    const n = Math.min(lista.length, 8);
    dots.innerHTML = Array.from({ length: n },
      (_, i) => `<span class="${i === (idx % lista.length) % n ? "on" : ""}"></span>`).join("");
  }
  const host = cont.querySelector(".curio-viewport") || cont;
  let nota = host.querySelector("[data-curio-nota]");
  if (!nota) {
    nota = document.createElement("div");
    nota.className = "curio-nota";
    nota.setAttribute("data-curio-nota", "");
    host.appendChild(nota);
  }
  nota.textContent = _curioNota(isEs);
}

async function _cargaCurios() {
  _curioCache = await getCuriosidades();
  return _curioCache;
}

export async function renderCuriosidades() {
  const cont = document.getElementById("rivenCuriosidades");
  if (!cont) return;
  const d = await _cargaCurios();
  const lista = _curioLista();
  if (!d || !lista.length) return;
  cont.classList.remove("hidden");
  _pintaCurio(cont, lista, _curioIdx);

  const avanza = () => { if (seEstaMirando()) mueve(1); };
  const mueve = (paso) => {
    _curioIdx = (_curioIdx + paso + lista.length) % lista.length;
    _pintaCurio(cont, lista, _curioIdx);
    if (_curioTimer) { clearInterval(_curioTimer); _curioTimer = setInterval(avanza, 9000); }
  };
  const prev = cont.querySelector("[data-curio-prev]");
  const next = cont.querySelector("[data-curio-next]");
  if (prev) prev.onclick = () => mueve(-1);
  if (next) next.onclick = () => mueve(1);
  if (!cont.dataset.listo) {
    cont.addEventListener("mouseenter", () => { clearInterval(_curioTimer); _curioTimer = null; });
    cont.addEventListener("mouseleave", () => { if (!_curioTimer) _curioTimer = setInterval(avanza, 9000); });
    cont.dataset.listo = "1";
  }
  if (!_curioTimer) _curioTimer = setInterval(avanza, 9000);
}

export function stopCuriosidades() {
  clearInterval(_curioTimer);
  _curioTimer = null;
}

export async function renderCuriosidadesArma(weaponName) {
  const cont = document.getElementById("rivenCuriosidadesArma");
  if (!cont) return;
  const turno = ++_curioTurno;
  const clave = () => `${extractFamilyName(String(weaponName)).toLowerCase()}|${state.currentLang}|${_curioCache.generado}`;
  if (weaponName && _curioCache && cont.dataset.pintado === clave()) return;
  cont.classList.add("hidden");
  delete cont.dataset.pintado;
  if (!weaponName) return;
  const d = await _cargaCurios();
  if (!d || turno !== _curioTurno) return;
  const suyos = _curioEventosDe(weaponName);
  if (!suyos.length) return;
  cont.classList.remove("hidden");
  let i = 0;
  _pintaCurio(cont, suyos, i);
  const prev = cont.querySelector("[data-curio-prev]");
  const next = cont.querySelector("[data-curio-next]");
  if (prev) prev.onclick = () => _pintaCurio(cont, suyos, (i = (i - 1 + suyos.length) % suyos.length));
  if (next) next.onclick = () => _pintaCurio(cont, suyos, (i = (i + 1) % suyos.length));
  cont.querySelectorAll("[data-curio-prev],[data-curio-next]").forEach(b => {
    b.style.display = suyos.length > 1 ? "" : "none";
  });
  cont.dataset.pintado = clave();
}
