const TONOS = new Set([
  "blanco", "gris", "cian", "oro", "ducado", "verde", "morado", "naranja", "apagado", "rojo",
  "gradoS", "gradoA", "gradoB", "gradoC", "gradoF",
]);
const CHIPS = new Set(["valor", "valor-justo", "set", "set-cerca", "pl", "duc"]);
const BORDES = new Set(["valor", "pl", "duc", "set"]);
const ANCLAJES = new Set(["izquierda", "derecha"]);
const RE_ACCION = /^[a-z]{1,16}:[A-Za-z0-9]{1,16}$/;

export const ICONO_LOGO = "/assets/remolino.webp";
export const ICONO_PLAT = "/assets/relic_contents/platinum.webp";
export const ICONO_DUCADO = "/assets/Ducats.webp";
export const ICONO_VOSFOR = "/assets/relic_contents/vosfor.webp";

const NOMBRES_GRUPO = {
  recompensas: { es: "Recompensas", en: "Rewards" },
  riven: { es: "Riven", en: "Riven" },
  reliquias: { es: "Reliquias", en: "Relics" },
  inventario: { es: "Inventario", en: "Inventory" },
  kiosko: { es: "Kiosko", en: "Kiosk" },
  arcanos: { es: "Arcanos", en: "Arcanes" },
  colecciones: { es: "Colecciones", en: "Collections" },
};
const TEXTOS_CTRL = {
  es: { min: "Minimizar", rest: "Restaurar", max: "Maximizar", norm: "Tamaño normal", cerrar: "Cerrar", vender: "vender", disolver: "disolver", parejo: "parejo", items: "ítems" },
  en: { min: "Minimize", rest: "Restore", max: "Maximize", norm: "Normal size", cerrar: "Close", vender: "sell", disolver: "dissolve", parejo: "even", items: "items" },
};
export const textosCtrl = (idioma) => TEXTOS_CTRL[idioma === "en" ? "en" : "es"];
const nombreGrupo = (grupo, idioma) => NOMBRES_GRUPO[grupo]?.[idioma === "en" ? "en" : "es"] || grupo || "";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ICONOS = { plat: ICONO_PLAT, ducado: ICONO_DUCADO, vosfor: ICONO_VOSFOR };
const icono = (nombre) => (ICONOS[nombre] ? `<img class="ico" src="${ICONOS[nombre]}" alt="">` : "");
const RE_IMAGEN = /^\/?assets\/[\w-]+(?:\/[\w-]+)*\.(?:webp|png|svg)$/;
const imagen = (ruta) => (RE_IMAGEN.test(ruta || "") ? `<img class="img" src="/${ruta.replace(/^\//, "")}" alt="">` : "");
const tono = (t, defecto) => `tono-${TONOS.has(t) ? t : defecto}`;
const NIVELES = new Set(["alta", "media", "baja", "fuera", "nula"]);
const porcentaje = (v) => Math.min(100, Math.max(0, Number(v) || 0));
const medidor = (m) => (m && typeof m === "object"
  ? `<span class="medidor nivel-${NIVELES.has(m.nivel) ? m.nivel : "nula"}${m.atenuado ? " atenuado" : ""}" style="--pos: ${porcentaje(m.pos)}%"></span>`
  : "");
const columna = (v) => (Number(v) > 0 && Number(v) <= 20 ? `minmax(${Number(v)}em, max-content)` : "max-content");

function htmlLista(filas, b = {}) {
  const cols = Math.max(1, ...filas.map((f) => f.length));
  const cuerpo = filas.map((fila) => {
    const seccion = cols > 1 && fila.length === 1 && fila[0]?.tono === "cian";
    const cab = !seccion && cols > 1 && fila[0] && !fila[0].texto && fila.some((c) => c?.texto);
    const cls = seccion ? "lista-fila es-seccion" : cab ? "lista-fila es-cab" : "lista-fila";
    const celdas = Array.from({ length: cols }, (_, i) => {
      const pt = fila[i];
      if (!pt) return `<span></span>`;
      return `<span class="${i ? "dato" : "nombre"} ${tono(pt.tono, i ? "gris" : "blanco")}">${imagen(pt.imagen)}${medidor(pt.medidor)}${esc(pt.texto)}${pt.texto ? icono(pt.icono) : ""}</span>`;
    }).join("");
    return `<div class="${cls}">${celdas}</div>`;
  }).join("");
  const columnas = cols === 1 ? "minmax(0, 1fr)" : Array.isArray(b.anchos) ? `minmax(0, 1fr) ${Array.from({ length: cols - 1 }, (_, i) => columna(b.anchos[i])).join(" ")}` : `minmax(0, 1fr) repeat(${cols - 1}, max-content)`;
  return `<div class="lista${b.alinear === "izquierda" ? " izq" : ""}${b.partir ? " partir" : ""}" style="grid-template-columns: ${columnas}">${cuerpo}</div>`;
}

function htmlRejilla(b) {
  const cols = Math.min(12, Math.max(1, Math.round(Number(b.cols) || 1)));
  const celdas = (Array.isArray(b.celdas) ? b.celdas : []).slice(0, 48).map((c) => {
    const lineas = Array.isArray(c?.lineas) ? c.lineas : [];
    if (!lineas.length) return `<div class="celda vacia"></div>`;
    const acento = TONOS.has(c?.tono) ? ` acento-${c.tono}` : "";
    return `<div class="celda${acento}">${lineas.map((l, i) => `<span class="${i ? "dato" : "nombre"} ${tono(l?.tono, i ? "gris" : "blanco")}">${esc(l?.texto)}</span>`).join("")}</div>`;
  });
  return `<div class="rejilla" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr))">${celdas.join("")}</div>`;
}

export function htmlBloque(b) {
  switch (b?.tipo) {
    case "titulo":
      return `<div class="titulo ${tono(b.tono, "ducado")}">${imagen(b.imagen)}${esc(b.texto)}</div>`;
    case "chips":
      return `<div class="chips">${(b.chips || []).map((c) => `<span class="chip chip-${CHIPS.has(c.tipo) ? c.tipo : "pl"}">${esc(c.texto)}</span>`).join("")}</div>`;
    case "estado":
      return `<div class="estado-fila"><span class="estado ${tono(b.tono, "verde")}">${esc(b.texto)}</span></div>`;
    case "separador":
      return `<div class="separador"></div>`;
    case "precio": {
      const duc = b.ducados ? `<span class="duc"><img src="${ICONO_DUCADO}" alt="">${esc(b.ducados)}</span>` : "";
      return `<div class="precio"><span class="plat"><img src="${ICONO_PLAT}" alt="">${esc(b.plat)}</span>${duc}</div>`;
    }
    case "lista":
      return htmlLista(Array.isArray(b.filas) ? b.filas : [], b);
    case "rejilla":
      return htmlRejilla(b);
    case "botones": {
      const botones = (b.botones || []).filter((x) => RE_ACCION.test(x?.accion || ""));
      const rotulo = b.rotulo ? `<span class="rotulo">${esc(b.rotulo)}</span>` : "";
      return `<div class="botones${b.envolver ? " envolver" : ""}">${rotulo}${botones.map((x) => `<button type="button" class="boton${x.lista ? " lista" : ""}${x.activo ? " activo" : ""}" data-accion="${esc(x.accion)}">${esc(x.texto)}</button>`).join("")}</div>`;
    }
    default:
      return "";
  }
}

const celdaPrecioHtml = (c) => `<span class="${tono(c.tono, c.icono === "ducado" ? "cian" : "oro")}">${esc(c.texto)}${icono(c.icono)}</span>`;
const valorNum = (s) => {
  const n = parseFloat(String(s || "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function htmlResumen(p, grupo = "", idioma = "es") {
  if (typeof p?.resumen === "string" && p.resumen.trim()) return esc(p.resumen.trim());
  const bloques = Array.isArray(p?.bloques) ? p.bloques : [];
  const tit = bloques.find((b) => b?.tipo === "titulo");
  const base = tit?.texto || nombreGrupo(grupo, idioma);
  const precio = bloques.find((b) => b?.tipo === "precio");
  const estado = bloques.find((b) => b?.tipo === "estado");
  const listas = bloques.filter((b) => b?.tipo === "lista");
  const rejilla = bloques.find((b) => b?.tipo === "rejilla");
  const chips = bloques.filter((b) => b?.tipo === "chips").flatMap((b) => b.chips || []);
  const t = textosCtrl(idioma);
  const partes = [];

  if (grupo === "recompensas" || precio) {
    const marca = p?.borde === "valor" ? `<span class="tono-verde">★</span> ` : "";
    if (base) partes.push(`${marca}<span class="tono-blanco">${esc(base)}</span>`);
    if (precio) {
      if (valorNum(precio.plat)) partes.push(`<span class="tono-oro">${esc(precio.plat)}${icono("plat")}</span>`);
      if (valorNum(precio.ducados)) partes.push(`<span class="tono-cian">${esc(precio.ducados)}${icono("ducado")}</span>`);
    }
    return partes.join(" · ");
  }

  if (grupo === "riven") {
    if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
    const chipGanador = chips.find((c) => c?.tipo === "valor");
    if (chipGanador?.texto) {
      partes.push(`<span class="tono-verde">${esc(chipGanador.texto)}</span>`);
      const ganFila = listas.flatMap((l) => l.filas || []).find((f) => f[0]?.tono === "verde");
      const cPlat = ganFila?.find((c) => c?.icono === "plat");
      if (cPlat?.texto) partes.push(celdaPrecioHtml(cPlat));
    } else {
      const filas0 = listas.find((l) => l.alinear !== "izquierda")?.filas?.[0] || [];
      const cPlat = filas0.find((c) => c?.icono === "plat");
      const cGrado = filas0.find((c) => String(c?.tono || "").startsWith("grado"));
      if (cPlat?.texto) partes.push(celdaPrecioHtml(cPlat));
      if (cGrado?.texto) partes.push(`<span class="${tono(cGrado.tono, "blanco")}">${esc(cGrado.texto)}</span>`);
    }
    return partes.join(" · ");
  }

  if (grupo === "reliquias") {
    const filas = listas.flatMap((l) => l.filas || []);
    const primera = filas.find((f) => f.length > 1);
    if (primera) {
      if (primera[0]?.texto) partes.push(`<span class="tono-blanco">${esc(primera[0].texto)}</span>`);
      if (primera[1]?.texto) partes.push(`<span class="${tono(primera[1].tono, "gris")}">${esc(primera[1].texto)}</span>`);
      const cVal = primera.find((c) => c?.icono === "plat" || c?.icono === "ducado");
      if (cVal?.texto) partes.push(celdaPrecioHtml(cVal));
      return partes.join(" · ");
    }
    const aviso = filas[0]?.[0]?.texto;
    return esc(aviso || base);
  }

  if (grupo === "inventario") {
    if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
    if (estado?.texto) partes.push(`<span class="${tono(estado.tono, "verde")}">${esc(estado.texto)}</span>`);
    const btnAuto = bloques.filter((b) => b?.tipo === "botones").flatMap((b) => b.botones || []).find((x) => x?.accion === "inv:auto" && x.activo);
    if (btnAuto?.texto) partes.push(`<span class="tono-cian">${esc(btnAuto.texto)}</span>`);
    return partes.join(" · ");
  }

  if (grupo === "kiosko") {
    const filas = listas.flatMap((l) => l.filas || []);
    if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
    if (filas.length === 1 && filas[0]?.[0]?.texto) partes.push(esc(filas[0][0].texto));
    else if (filas.length > 1) partes.push(`<span class="tono-blanco">${filas.length} ${esc(t.items)}</span>`);
    const totalDuc = filas.reduce((sum, f) => sum + valorNum(f.find((c) => c?.icono === "ducado")?.texto), 0);
    if (totalDuc > 0) partes.push(`<span class="tono-ducado">${Math.round(totalDuc)}${icono("ducado")}</span>`);
    return partes.join(" · ");
  }

  if (grupo === "arcanos" || rejilla) {
    const celdas = (rejilla?.celdas || []).filter((c) => c?.lineas?.length);
    const vender = celdas.filter((c) => c.tono === "verde").length;
    const disolver = celdas.filter((c) => c.tono === "cian").length;
    const parejo = celdas.filter((c) => c.tono === "gris").length;
    if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
    if (vender) partes.push(`<span class="tono-verde">${vender} ${esc(t.vender)}</span>`);
    if (disolver) partes.push(`<span class="tono-cian">${disolver} ${esc(t.disolver)}</span>`);
    if (parejo) partes.push(`<span class="tono-gris">${parejo} ${esc(t.parejo)}</span>`);
    return partes.join(" · ");
  }

  if (grupo === "colecciones") {
    const primera = (listas[0]?.filas || []).find((f) => f?.[0]?.texto);
    if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
    if (primera?.[0]?.texto) partes.push(`<span class="tono-blanco">${esc(primera[0].texto)}</span>`);
    const cPlat = primera?.find((c) => c?.icono === "plat");
    if (cPlat?.texto) partes.push(celdaPrecioHtml(cPlat));
    if (String(primera?.[2]?.texto || "").startsWith("+")) partes.push(`<span class="tono-verde">${esc(primera[2].texto)}</span>`);
    return partes.join(" · ");
  }

  if (base) partes.push(`<span class="tono-blanco">${esc(base)}</span>`);
  if (estado?.texto) partes.push(`<span class="${tono(estado.tono, "verde")}">${esc(estado.texto)}</span>`);
  return partes.join(" · ");
}

export function htmlPanel(p, opts = null) {
  const borde = BORDES.has(p.borde) ? ` borde-${p.borde}` : "";
  const bloques = p.bloques || [];
  const interactivo = bloques.some((b) => b?.tipo === "botones") ? " interactivo" : "";
  if (!opts) return `<div class="panel${borde}${interactivo}">${bloques.map(htmlBloque).join("")}</div>`;
  const idioma = opts.idioma === "en" ? "en" : "es";
  const estado = opts.estado === "minimizado" || opts.estado === "maximizado" ? opts.estado : "normal";
  const idxTit = bloques.findIndex((b) => b?.tipo === "titulo");
  const tit = idxTit >= 0 ? bloques[idxTit] : null;
  const resto = idxTit >= 0 ? bloques.filter((_, i) => i !== idxTit) : bloques;
  const tituloTexto = tit?.texto || nombreGrupo(opts.grupo, idioma);
  const tituloTono = tono(tit?.tono, "blanco");
  const tituloImg = tit?.imagen ? imagen(tit.imagen) : "";
  const t = textosCtrl(idioma);
  const minLbl = estado === "minimizado" ? t.rest : t.min;
  const maxLbl = estado === "maximizado" ? t.norm : t.max;
  const barra = `<header class="barra-titulo">`
    + `<img class="barra-logo" src="${ICONO_LOGO}" alt="">`
    + `<span class="barra-texto ${tituloTono}">${tituloImg}${esc(tituloTexto)}</span>`
    + `<span class="barra-resumen">${htmlResumen(p, opts.grupo, idioma)}</span>`
    + `<div class="controles">`
    + `<button type="button" class="ctrl-btn${estado === "minimizado" ? " activo" : ""}" data-ctrl="min" title="${esc(minLbl)}" aria-label="${esc(minLbl)}">▁</button>`
    + `<button type="button" class="ctrl-btn${estado === "maximizado" ? " activo" : ""}" data-ctrl="max" title="${esc(maxLbl)}" aria-label="${esc(maxLbl)}">▢</button>`
    + `<button type="button" class="ctrl-btn cerrar" data-ctrl="cerrar" title="${esc(t.cerrar)}" aria-label="${esc(t.cerrar)}">✕</button>`
    + `</div></header>`;
  return `<div class="panel${borde}${interactivo}" data-estado="${estado}">${barra}<div class="cuerpo">${resto.map(htmlBloque).join("")}</div></div>`;
}

export function zonasEnPixeles(rects, escala = 1) {
  return rects
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({
      x: Math.floor(r.left * escala), y: Math.floor(r.top * escala),
      width: Math.ceil(r.width * escala), height: Math.ceil(r.height * escala),
    }));
}

export function coloca(paneles, anchos, { ancho, alto }, mismoAncho = false, altos = []) {
  const maximo = ancho * 0.34;
  const ws = anchos.map((w) => Math.min(w, maximo));
  const comun = Math.max(0, ...ws);
  const hs = altos.map((h) => Math.max(0, Number(h) || 0));
  const altoComun = Math.max(0, ...hs);
  const xs = paneles.map((p) => (Number(p.x) || 0) * ancho).sort((a, b) => a - b);
  const hueco = Math.max(1, Math.min(Infinity, ...xs.slice(1).map((x, i) => x - xs[i] - 8)));
  return paneles.map((p, i) => {
    const tope = Math.min(maximo, (Number(p.anchoMax) || 1) * ancho);
    const w = mismoAncho ? Math.min(maximo, hueco, Math.max(comun, ancho / 10)) : Math.min(tope, Math.max(ws[i], (Number(p.anchoMin) || 0) * ancho));
    let x = (Number(p.x) || 0) * ancho;
    const anclaje = ANCLAJES.has(p.anclaje) ? p.anclaje : "centro";
    if (anclaje === "derecha") x -= w;
    else if (anclaje === "centro") x -= w / 2;
    x = Math.max(0, Math.min(x, ancho - w));
    const h = mismoAncho ? altoComun : (hs[i] || 0);
    const y = Math.max(0, Math.min((Number(p.y) || 0) * alto, alto - h));
    return { left: Math.round(x), top: Math.round(y), width: Math.ceil(w) };
  });
}
