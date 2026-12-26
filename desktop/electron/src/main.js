import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, safeStorage, screen, session, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { arrancaServidor, PREFIJO_OVERLAY, PRIMER_PUERTO } from "./servidor.js";
import { creaPermisos, PERMISOS_CONOCIDOS, PERMISOS_OPCIONALES } from "./permisos.js";
import { creaLectorEELog, rutaEELog } from "./eelog.js";
import { peticionValida } from "./paneles.js";
import { estadoDelJuego, puedePintar, ventanaDelJuego } from "./juego.js";
import { creaEligeFuente } from "./captura.js";
import { creaOverlay } from "./ventana-overlay.js";
import { creaVigiaDelJuego } from "./vigia-juego.js";
import { creaRegistroConsola } from "./consola.js";
import { creaZoom, zoomPorDefecto } from "./zoom.js";
import { HOSTS_PROPIOS, conCorsDeLaApp } from "./cors.js";
import { creaWfm } from "./wfm.js";
import { cifradoDeElectron, creaCredenciales } from "./credenciales.js";
import { creaGoogleAuth, GOOGLE_CLIENT_ID_DESKTOP, leeSecretoGoogle, normalizaRefreshGoogle } from "./google_auth.js";
import { comprobarActualizacion, URL_RELEASES } from "./actualizaciones.js";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PAQUETE = path.resolve(AQUI, "..");
const DESARROLLO = !app.isPackaged;
const PERMITIDOS = new Set(["clipboard-sanitized-write", "notifications", "media", "display-capture", "fullscreen"]);
const ATAJO_ESCANEO = "CommandOrControl+Shift+S";

app.setName("VoidStonks");
if (process.platform === "win32") app.setAppUserModelId("com.voidstonks.app");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
const SOBRE_X11 = "--ozone-platform=x11";
const relanzaEnX11 = process.platform === "linux" && !!process.env.DISPLAY && !process.argv.includes(SOBRE_X11);
if (relanzaEnX11) {
  app.relaunch({ execPath: process.env.APPIMAGE || process.execPath, args: [...process.argv.slice(1), SOBRE_X11] });
  app.exit(0);
}

const unica = !relanzaEnX11 && app.requestSingleInstanceLock();
if (!unica && !relanzaEnX11) app.quit();

function raizApp() {
  if (process.env.VOIDSTONKS_DIR) return path.resolve(process.env.VOIDSTONKS_DIR);
  return app.isPackaged ? path.join(process.resourcesPath, "app") : path.resolve(RAIZ_PAQUETE, "..", "..", "deploy");
}

const origenDe = (url) => {
  try { return new URL(url).origin; } catch { return ""; }
};

let principal = null;
let paginas = null;

app.on("second-instance", () => {
  if (!principal) return;
  if (principal.isMinimized()) principal.restore();
  principal.focus();
});

app.on("window-all-closed", () => app.quit());

app.whenReady().then(async () => {
  if (!unica) return;
  Menu.setApplicationMenu(null);
  const servidor = await arrancaServidor({ raizApp: raizApp(), raizOverlay: path.join(RAIZ_PAQUETE, "overlay"), idioma: app.getLocale() });
  const { origen } = servidor;
  const idiomaDe = (idioma) => {
    if (idioma === "es" || idioma === "en") return idioma;
    return String(app.getLocale() || "").toLowerCase().startsWith("es") ? "es" : "en";
  };
  if (servidor.puerto !== PRIMER_PUERTO) {
    const es = idiomaDe() === "es";
    const { response } = await dialog.showMessageBox({
      type: "warning",
      buttons: es ? ["Salir", "Abrir de todos modos"] : ["Quit", "Open anyway"],
      defaultId: 0,
      cancelId: 0,
      title: "VoidStonks",
      message: es ? `El puerto ${PRIMER_PUERTO} está ocupado` : `Port ${PRIMER_PUERTO} is in use`,
      detail: es
        ? `Otro programa, o VoidStonks abierto en otra sesión del equipo, está usando el puerto donde la app guarda tus datos. Tu inventario y tus ajustes no se han borrado, pero en esta sesión no se verán.\n\nPara recuperarlos, sal, cierra ese programa (o reinicia el equipo) y vuelve a abrir VoidStonks.\n\nSi la abres de todos modos usará el puerto ${servidor.puerto}, y lo que guardes ahora no aparecerá cuando vuelva al de siempre.`
        : `Another program, or VoidStonks open in another session on this computer, is using the port where the app keeps your data. Your inventory and settings have not been deleted, but you will not see them in this session.\n\nTo get them back, quit, close that program (or restart the computer) and open VoidStonks again.\n\nIf you open it anyway it will use port ${servidor.puerto}, and anything you save now will not show up once it is back on the usual one.`,
    });
    if (response !== 1) {
      servidor.cerrar();
      app.quit();
      return;
    }
  }
  const permisos = creaPermisos(path.join(app.getPath("userData"), "permisos.json"));
  const cifrado = cifradoDeElectron(safeStorage);
  const credenciales = creaCredenciales({ ruta: path.join(app.getPath("userData"), "wfm-credenciales.bin"), cifrado });
  const credencialesGoogle = creaCredenciales({
    ruta: path.join(app.getPath("userData"), "google-drive.bin"),
    cifrado,
    normaliza: normalizaRefreshGoogle,
  });
  const wfm = creaWfm({ fetch: globalThis.fetch, rutaCatalogo: path.join(app.getPath("userData"), "wfm-catalogo.json"), credenciales });
  const overlay = creaOverlay({
    url: `${origen}${PREFIJO_OVERLAY}index.html`,
    preload: path.join(AQUI, "overlay-preload.cjs"),
    alAccion: (grupo, accion) => {
      if (principal && !principal.isDestroyed()) principal.webContents.send("vs:accion", grupo, accion);
    },
  });
  const esDeLaApp = (e) => !!principal && e.sender === principal.webContents && origenDe(e.senderFrame?.url) === origen;
  let atajoActivo = false;
  const activaAtajo = () => {
    if (atajoActivo) return true;
    try {
      atajoActivo = globalShortcut.register(ATAJO_ESCANEO, () => {
        if (principal && !principal.isDestroyed() && !principal.webContents.isDestroyed()) {
          principal.webContents.send("vs:accion", "atajo", "escanear");
        }
      });
    } catch {
      atajoActivo = false;
    }
    return atajoActivo;
  };
  const quitaAtajo = () => {
    if (!atajoActivo) return;
    atajoActivo = false;
    try {
      globalShortcut.unregister(ATAJO_ESCANEO);
    } catch {}
  };

  session.defaultSession.webRequest.onHeadersReceived({ urls: HOSTS_PROPIOS }, (detalles, responde) => {
    responde({ responseHeaders: conCorsDeLaApp(detalles.responseHeaders, origen) });
  });

  session.defaultSession.setPermissionRequestHandler((_wc, permiso, cb, detalles) => {
    cb(PERMITIDOS.has(permiso) && origenDe(detalles?.requestingUrl) === origen && !(permiso === "media" && detalles?.mediaTypes?.includes("audio")));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permiso, origenPeticion, detalles) =>
    PERMITIDOS.has(permiso) && origenDe(origenPeticion) === origen && !(permiso === "media" && detalles?.mediaType === "audio")
  );
  const eligeFuente = creaEligeFuente({ plataforma: process.platform, env: process.env, juegoEnX11: () => !!ventanaDelJuego(), listaFuentes: () => desktopCapturer.getSources({ types: ["window", "screen"], thumbnailSize: { width: 0, height: 0 } }) });
  session.defaultSession.setDisplayMediaRequestHandler(async (peticion, responde) => {
    if (origenDe(peticion?.securityOrigin || peticion?.frame?.url) !== origen) {
      responde({});
      return;
    }
    try {
      const fuente = await eligeFuente();
      responde(fuente ? { video: fuente } : {});
    } catch (e) {
      console.error("[captura]", e);
      responde({});
    }
  }, { useSystemPicker: true });

  ipcMain.handle("vs:caps", (e) => {
    if (!esDeLaApp(e)) return null;
    const { concedidos, pendientes } = permisos.estado();
    return {
      so: process.platform === "win32" ? "windows" : process.platform,
      clip: true,
      eelog: rutaEELog(),
      overlay: puedePintar(),
      atajo: true,
      permisos: concedidos,
      pendientes,
    };
  });

  let colaPermisos = Promise.resolve();
  ipcMain.handle("vs:permisos", (e, nuevos, idioma) => {
    if (!esDeLaApp(e) || !nuevos || typeof nuevos !== "object") return false;
    const tarea = colaPermisos.then(async () => {
      const solicitados = [...PERMISOS_CONOCIDOS, ...PERMISOS_OPCIONALES].filter((id) => nuevos[id] === true && !permisos.concedido(id));
      if (solicitados.length > 0) {
        if (!principal || principal.isDestroyed()) return false;
        const es = idiomaDe(idioma) === "es";
        const etiquetas = {
          eelog: ["Leer el registro del juego (EE.log)", "Read the game log (EE.log)"],
          clip: ["Copiar con el juego delante", "Copy while the game has focus"],
          overlay: ["Etiquetas encima del juego", "Labels over the game"],
          atajo: ["Atajo de escaneo (Ctrl+Shift+S)", "Scan hotkey (Ctrl+Shift+S)"],
        };
        const lista = solicitados.map((id) => `• ${etiquetas[id]?.[es ? 0 : 1] || id}`).join("\n");
        const res = await dialog.showMessageBox(principal, {
          type: "question",
          buttons: es ? ["Permitir", "Cancelar"] : ["Allow", "Cancel"],
          defaultId: 1,
          cancelId: 1,
          title: "VoidStonks",
          message: es ? "¿Conceder los siguientes permisos?" : "Grant the following permissions?",
          detail: lista,
        });
        if (res.response !== 0) return "cancelado";
      }
      let ok = false;
      try {
        ok = permisos.guardar(nuevos);
      } catch (err) {
        console.error("[permisos]", err);
        return false;
      }
      if (!permisos.concedido("overlay")) overlay.quitaTodos();
      if (!permisos.concedido("eelog")) paraTodosLosSeguidores();
      if (!permisos.concedido("atajo")) quitaAtajo();
      return ok;
    });
    colaPermisos = tarea.catch(() => {});
    return tarea;
  });

  ipcMain.handle("vs:atajo", (e, activo) => {
    if (!esDeLaApp(e)) return false;
    if (!activo) {
      quitaAtajo();
      return true;
    }
    if (!permisos.concedido("atajo")) return false;
    if (activaAtajo()) return true;
    try {
      permisos.guardar({ atajo: false });
    } catch {}
    return false;
  });

  ipcMain.handle("vs:copiar", (e, texto) => {
    if (!esDeLaApp(e) || !permisos.concedido("clip") || typeof texto !== "string" || texto.length > 64 * 1024) return false;
    clipboard.writeText(texto);
    return true;
  });

  ipcMain.handle("vs:paneles", (e, datos, idioma) => {
    if (!esDeLaApp(e) || !permisos.concedido("overlay") || !peticionValida(datos)) return false;
    return overlay.paneles(datos, idiomaDe(idioma));
  });

  let abortaWfm = new AbortController();
  const reiniciaWfm = () => {
    abortaWfm.abort();
    abortaWfm = new AbortController();
  };
  ipcMain.handle("vs:wfm", (e, tipo, peticion) => esDeLaApp(e) && typeof tipo === "string" && peticion && typeof peticion === "object" ? wfm.ejecuta(tipo, peticion, { signal: abortaWfm.signal }) : null);

  const seguidores = new Map();
  const paraSeguidor = (id) => {
    clearInterval(seguidores.get(id));
    seguidores.delete(id);
  };
  function paraTodosLosSeguidores() {
    for (const id of [...seguidores.keys()]) paraSeguidor(id);
  }

  ipcMain.on("vs:eelog-seguir", (e, cola) => {
    if (!esDeLaApp(e) || !permisos.concedido("eelog")) return;
    const wc = e.sender;
    paraSeguidor(wc.id);
    const lector = creaLectorEELog({ cola });
    wc.send("vs:eelog", "ruta", lector.ruta);
    seguidores.set(wc.id, setInterval(() => {
      if (wc.isDestroyed() || !permisos.concedido("eelog")) return paraSeguidor(wc.id);
      for (const [nombre, datos] of lector.tick()) wc.send("vs:eelog", nombre, datos);
    }, 500));
  });

  ipcMain.on("vs:eelog-parar", (e) => {
    if (esDeLaApp(e)) paraSeguidor(e.sender.id);
  });

  const vigia = creaVigiaDelJuego({ estado: estadoDelJuego });
  ipcMain.on("vs:juego-seguir", (e) => {
    if (esDeLaApp(e)) vigia.sigue(e.sender);
  });
  ipcMain.on("vs:juego-parar", (e) => {
    if (esDeLaApp(e)) vigia.para(e.sender.id);
  });

  principal = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 480,
    minHeight: 560,
    show: false,
    backgroundColor: "#0e1014",
    title: "VoidStonks",
    icon: path.join(RAIZ_PAQUETE, "build", "icon.png"),
    webPreferences: {
      preload: path.join(AQUI, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
      spellcheck: false,
      additionalArguments: DESARROLLO ? ["--vs-desarrollo"] : [],
    },
  });
  const wc = principal.webContents;
  const anota = creaRegistroConsola(path.join(app.getPath("userData"), "consola.log"));
  wc.on("console-message", (e, nivel, mensaje) => anota(e.level ?? nivel, e.message ?? mensaje));
  app.on("quit", anota.vuelca);
  process.on("exit", anota.vuelca);
  process.on("uncaughtExceptionMonitor", anota.vuelca);
  wc.on("render-process-gone", anota.vuelca);
  principal.on("closed", anota.vuelca);
  principal.on("session-end", anota.vuelca);
  const zoom = creaZoom(path.join(app.getPath("userData"), "zoom.json"), { porDefecto: zoomPorDefecto(screen.getPrimaryDisplay().size.width) });
  wc.on("did-finish-load", () => wc.setZoomFactor(zoom.get()));
  let resuelveVentanaLista;
  const ventanaLista = new Promise((r) => { resuelveVentanaLista = r; });
  const abortaActualizacion = new AbortController();
  let avisoActualizacionMostrado = false;
  const actualizacion = ventanaLista.then(() =>
    comprobarActualizacion({ versionActual: app.getVersion(), signal: abortaActualizacion.signal })
  ).catch(() => null);
  principal.once("ready-to-show", () => {
    principal.show();
    resuelveVentanaLista();
  });
  const abreExterno = (url) => {
    try {
      const { protocol } = new URL(url);
      if (protocol === "http:" || protocol === "https:") shell.openExternal(url).catch((err) => console.error("[externo]", err));
    } catch { }
  };
  const googleAuth = creaGoogleAuth({
    clientId: GOOGLE_CLIENT_ID_DESKTOP,
    fetch: globalThis.fetch,
    abreExterno,
    credenciales: credencialesGoogle,
    leeSecreto: () => leeSecretoGoogle(path.join(RAIZ_PAQUETE, "secretos", "google-escritorio.json")),
  });
  ipcMain.handle("vs:google", (e, accion, datos, idioma) =>
    esDeLaApp(e) && typeof accion === "string" ? googleAuth.ejecuta(accion, datos, idiomaDe(idioma)) : null);
  const limpiaPrincipal = () => {
    paraTodosLosSeguidores();
    vigia.paraTodos();
    reiniciaWfm();
    googleAuth.cancela();
    quitaAtajo();
    overlay.cierra();
  };
  principal.on("closed", () => {
    limpiaPrincipal();
    principal = null;
    paginas?.destroy();
  });
  wc.on("did-navigate", limpiaPrincipal);
  wc.on("render-process-gone", limpiaPrincipal);
  wc.on("before-input-event", (_e, input) => {
    if (input.type !== "keyDown") return;
    if (input.key === "F12") wc.toggleDevTools();
    if (input.key === "F5") wc.reloadIgnoringCache();
    if (input.control || input.meta) {
      if (input.key === "+" || input.key === "=") wc.setZoomFactor(zoom.sube());
      else if (input.key === "-") wc.setZoomFactor(zoom.baja());
      else if (input.key === "0") wc.setZoomFactor(zoom.reinicia());
    }
  });
  const esPaginaAparte = (url) => {
    try {
      const { protocol, origin, pathname } = new URL(url);
      return protocol === "http:" && origin === origen && pathname !== "/" && pathname !== "/index.html";
    } catch {
      return false;
    }
  };
  const abrePagina = (url) => {
    if (!paginas) {
      paginas = new BrowserWindow({
        width: 1100,
        height: 820,
        minWidth: 480,
        minHeight: 560,
        backgroundColor: "#0e1014",
        title: "VoidStonks",
        icon: path.join(RAIZ_PAQUETE, "build", "icon.png"),
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
      });
      paginas.on("closed", () => { paginas = null; });
      paginas.webContents.setWindowOpenHandler(({ url: destino }) => {
        abreDesdePagina(destino);
        return { action: "deny" };
      });
      paginas.webContents.on("will-navigate", (e, destino) => {
        if (esPaginaAparte(destino)) return;
        e.preventDefault();
        abreDesdePagina(destino);
      });
    }
    paginas.loadURL(url).catch((err) => console.error("[pagina]", err));
    if (paginas.isMinimized()) paginas.restore();
    paginas.focus();
  };
  const abreDesdePagina = (url) => {
    if (esPaginaAparte(url)) abrePagina(url);
    else if (origenDe(url) !== origen) abreExterno(url);
    else if (principal) {
      if (principal.isMinimized()) principal.restore();
      principal.focus();
    }
  };
  ipcMain.handle("vs:actualizacion", async (e) => {
    if (!esDeLaApp(e) || avisoActualizacionMostrado) return null;
    const info = await actualizacion;
    if (!info || avisoActualizacionMostrado) return null;
    avisoActualizacionMostrado = true;
    return info;
  });
  ipcMain.handle("vs:abrir-releases", (e) => {
    if (!esDeLaApp(e)) return false;
    abreExterno(URL_RELEASES);
    return true;
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (esPaginaAparte(url)) abrePagina(url);
    else abreExterno(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => {
    const aparte = esPaginaAparte(url);
    if (!aparte && origenDe(url) === origen) return;
    e.preventDefault();
    if (aparte) abrePagina(url);
    else abreExterno(url);
  });
  app.on("before-quit", () => {
    paraTodosLosSeguidores();
    vigia.paraTodos();
    abortaWfm.abort();
    abortaActualizacion.abort();
    googleAuth.cancela();
    quitaAtajo();
    overlay.cierra();
    servidor.cerrar();
  });
  principal.loadURL(`${origen}/`);
}).catch((e) => {
  dialog.showErrorBox("VoidStonks", String(e?.message || e));
  app.exit(1);
});
