import { BrowserWindow, globalShortcut, ipcMain, screen } from "electron";
import { firmaDe, rectEnDip } from "./paneles.js";
import { ventanaDelJuego, sinGestor, zonasDeEntrada } from "./juego.js";

const RE_GRUPO = /^[a-z]{1,16}$/;
const RE_ACCION = /^[a-z]{1,16}:[A-Za-z0-9]{1,16}$/;
const EN_WINDOWS = process.platform === "win32";
const ESPERA_LISTO_MS = 5000;
const CADA_VIGIA_MS = 1000;
const ATAJO_MIN = "CommandOrControl+Alt+M";
const ATAJO_CERRAR = "CommandOrControl+Alt+X";

const mismoRect = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const acota = (n, min, max) => Math.max(min, Math.min(max, Math.round(n)));
const viva = (w) => !!w && !w.isDestroyed() && !w.webContents.isDestroyed();

function displayDe(rect) {
  let mejor = null;
  let maxArea = 0;
  for (const d of screen.getAllDisplays()) {
    const f = d.scaleFactor > 0 ? d.scaleFactor : 1;
    const dx = d.nativeOrigin?.x ?? Math.round(d.bounds.x * f);
    const dy = d.nativeOrigin?.y ?? Math.round(d.bounds.y * f);
    const dw = Math.round(d.bounds.width * f);
    const dh = Math.round(d.bounds.height * f);
    const area = Math.max(0, Math.min(rect.x + rect.width, dx + dw) - Math.max(rect.x, dx))
      * Math.max(0, Math.min(rect.y + rect.height, dy + dh) - Math.max(rect.y, dy));
    if (area > maxArea) {
      maxArea = area;
      mejor = d;
    }
  }
  return mejor || screen.getDisplayMatching({
    x: Math.round(rect.x), y: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)),
  });
}

function aDip(rect) {
  if (EN_WINDOWS) return screen.screenToDipRect(null, rect);
  const d = displayDe(rect);
  const f = d.scaleFactor > 0 ? d.scaleFactor : 1;
  const ox = d.nativeOrigin?.x ?? Math.round(d.bounds.x * f);
  const oy = d.nativeOrigin?.y ?? Math.round(d.bounds.y * f);
  const rel = rectEnDip({ x: rect.x - ox, y: rect.y - oy, width: rect.width, height: rect.height }, f);
  return { x: d.bounds.x + rel.x, y: d.bounds.y + rel.y, width: rel.width, height: rel.height };
}

function rectsValidos(rects) {
  if (!Array.isArray(rects) || rects.length > 64) return [];
  return rects
    .filter((r) => [r?.x, r?.y, r?.width, r?.height].every(Number.isFinite))
    .map((r) => ({
      x: acota(r.x, -32768, 32767),
      y: acota(r.y, -32768, 32767),
      width: acota(r.width, 0, 32767),
      height: acota(r.height, 0, 32767),
    }))
    .filter((r) => r.width > 0 && r.height > 0);
}

export function creaOverlay({ url, preload, alAccion = () => {} }) {
  let ventana = null;
  let lista = null;
  let vigia = null;
  let seq = 0;
  let escuchando = false;
  let ultimoIdioma = null;
  let ultimasZonas = [];
  let atajosActivos = false;
  const grupos = new Map();
  const versiones = new Map();
  const deLaVentana = (e) => viva(ventana) && e.sender === ventana.webContents;
  const enviaAtajo = (accion) => {
    if (viva(ventana) && ventana.isVisible()) ventana.webContents.send("overlay:msg", { tipo: "atajo", accion });
  };
  const activaAtajos = () => {
    if (atajosActivos) return;
    try {
      const okMin = globalShortcut.register(ATAJO_MIN, () => enviaAtajo("minimizar"));
      const okCerrar = globalShortcut.register(ATAJO_CERRAR, () => enviaAtajo("cerrar"));
      atajosActivos = okMin || okCerrar;
    } catch {
      atajosActivos = false;
    }
  };
  const quitaAtajos = () => {
    if (!atajosActivos) return;
    atajosActivos = false;
    try {
      globalShortcut.unregister(ATAJO_MIN);
      globalShortcut.unregister(ATAJO_CERRAR);
    } catch {}
  };
  const aplicaZonas = () => {
    if (EN_WINDOWS || !viva(ventana)) return;
    const ok = zonasDeEntrada(ventana.getNativeWindowHandle(), ultimasZonas);
    if (!ok && ultimasZonas.length) activaAtajos();
  };
  const avanza = (grupo) => {
    const v = ++seq;
    versiones.set(grupo, v);
    return v;
  };
  const paraVigia = () => {
    if (!vigia) return;
    clearInterval(vigia);
    vigia = null;
  };
  const vigila = () => {
    if (!grupos.size || !viva(ventana)) return paraVigia();
    const juego = ventanaDelJuego();
    if (!juego) {
      if (ventana.isVisible()) ventana.hide();
      return;
    }
    const bounds = aDip(juego);
    const movida = !mismoRect(ventana.getBounds(), bounds);
    if (movida) ventana.setBounds(bounds);
    const mostrada = !ventana.isVisible();
    if (mostrada) ventana.showInactive();
    if (movida || mostrada) aplicaZonas();
  };

  const alIpcAccion = (e, grupo, accion) => {
    if (deLaVentana(e) && RE_GRUPO.test(grupo) && RE_ACCION.test(accion)) alAccion(grupo, accion);
  };
  const alIpcRaton = (e, dentro) => {
    if (EN_WINDOWS && deLaVentana(e)) ventana.setIgnoreMouseEvents(!dentro, { forward: true });
  };
  const alIpcZonas = (e, rects) => {
    if (EN_WINDOWS || !deLaVentana(e)) return;
    ultimasZonas = rectsValidos(rects);
    aplicaZonas();
  };
  const registraIpc = () => {
    if (escuchando) return;
    escuchando = true;
    ipcMain.on("overlay:accion", alIpcAccion);
    ipcMain.on("overlay:raton", alIpcRaton);
    ipcMain.on("overlay:zonas", alIpcZonas);
  };
  const quitaIpc = () => {
    if (!escuchando) return;
    escuchando = false;
    ipcMain.off("overlay:accion", alIpcAccion);
    ipcMain.off("overlay:raton", alIpcRaton);
    ipcMain.off("overlay:zonas", alIpcZonas);
  };
  registraIpc();

  function crea(bounds) {
    registraIpc();
    const v = new BrowserWindow({
      ...bounds,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      title: "VoidStonks overlay",
      webPreferences: { preload, sandbox: true, contextIsolation: true, backgroundThrottling: false, spellcheck: false },
    });
    ventana = v;
    v.setIgnoreMouseEvents(true, EN_WINDOWS ? { forward: true } : undefined);
    if (EN_WINDOWS) v.setAlwaysOnTop(true, "screen-saver");
    else sinGestor(v.getNativeWindowHandle());
    lista = new Promise((resolve) => {
      let fin = false;
      const termina = (ok) => {
        if (fin) return;
        fin = true;
        clearTimeout(reloj);
        ipcMain.off("overlay:listo", alListo);
        if (!v.isDestroyed()) {
          v.off("closed", falla);
          if (!v.webContents.isDestroyed()) {
            v.webContents.off("did-fail-load", alFalloCarga);
            v.webContents.off("render-process-gone", falla);
          }
        }
        if (!ok) {
          if (!v.isDestroyed()) v.destroy();
          if (ventana === v) ventana = null;
        }
        resolve(ok);
      };
      const alListo = (e) => {
        if (viva(v) && e.sender === v.webContents) termina(true);
      };
      const falla = () => termina(false);
      const alFalloCarga = (_e, _c, _d, _u, esPrincipal = true) => {
        if (esPrincipal) termina(false);
      };
      const reloj = setTimeout(falla, ESPERA_LISTO_MS);
      ipcMain.on("overlay:listo", alListo);
      v.webContents.on("did-fail-load", alFalloCarga);
      v.webContents.once("render-process-gone", falla);
      v.once("closed", falla);
    });
    v.webContents.once("render-process-gone", () => {
      if (!v.isDestroyed()) v.destroy();
    });
    v.once("closed", () => {
      if (ventana !== v) return;
      ventana = null;
      ultimoIdioma = null;
      ultimasZonas = [];
      quitaAtajos();
      paraVigia();
      for (const g of grupos.values()) clearTimeout(g.reloj);
      grupos.clear();
      versiones.clear();
    });
    v.loadURL(url)?.catch?.(() => {
      if (!v.isDestroyed()) v.destroy();
    });
    return v;
  }

  function quita(grupo) {
    avanza(grupo);
    const g = grupos.get(grupo);
    if (!g) return;
    clearTimeout(g.reloj);
    grupos.delete(grupo);
    if (!grupos.size) {
      paraVigia();
      ultimasZonas = [];
      quitaAtajos();
    }
    if (!ventana || ventana.isDestroyed()) return;
    if (!ventana.webContents.isDestroyed()) ventana.webContents.send("overlay:msg", { tipo: "quita", grupo });
    if (!grupos.size) ventana.hide();
  }

  async function muestra(p, idioma) {
    const ver = avanza(p.grupo);
    const juego = ventanaDelJuego();
    if (!juego) {
      if (ventana && !ventana.isDestroyed() && ventana.isVisible()) ventana.hide();
      return false;
    }
    const bounds = aDip(juego);
    if (!viva(ventana)) {
      if (ventana && !ventana.isDestroyed()) ventana.destroy();
      crea(bounds);
    } else if (!mismoRect(ventana.getBounds(), bounds)) {
      ventana.setBounds(bounds);
      aplicaZonas();
    }
    const v = ventana;
    const ok = await lista;
    if (!ok || ventana !== v || !viva(v) || versiones.get(p.grupo) !== ver) return false;
    const previo = grupos.get(p.grupo);
    clearTimeout(previo?.reloj);
    const firma = firmaDe(p);
    const cambioIdioma = !!idioma && idioma !== ultimoIdioma;
    if (firma !== previo?.firma || cambioIdioma) {
      if (idioma) ultimoIdioma = idioma;
      v.webContents.send("overlay:msg", {
        tipo: "grupo", grupo: p.grupo, paneles: p.paneles, mismoAncho: !!p.mismoAncho, clave: p.clave,
        ...(idioma ? { idioma } : {}),
      });
    }
    const reloj = p.duracionMs > 0 ? setTimeout(() => quita(p.grupo), p.duracionMs) : null;
    grupos.set(p.grupo, { firma, reloj });
    if (!vigia) vigia = setInterval(vigila, CADA_VIGIA_MS);
    if (!v.isVisible()) {
      v.showInactive();
      aplicaZonas();
    }
    return true;
  }

  return {
    paneles(p, idioma) {
      if (p.paneles.length) return muestra(p, idioma);
      quita(p.grupo);
      return Promise.resolve(true);
    },
    quitaTodos() {
      versiones.clear();
      for (const g of [...grupos.keys()]) quita(g);
      paraVigia();
    },
    cierra() {
      this.quitaTodos();
      quitaAtajos();
      ultimasZonas = [];
      quitaIpc();
      if (ventana && !ventana.isDestroyed()) ventana.destroy();
      ventana = null;
      ultimoIdioma = null;
    },
  };
}
