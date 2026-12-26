const { contextBridge, ipcRenderer } = require("electron");

const idiomaActual = () => globalThis.document?.documentElement?.lang;
let oyenteAccion = null;
let oyenteEELog = null;
let oyenteJuego = null;

contextBridge.exposeInMainWorld("voidstonksNativo", {
  desarrollo: process.argv.includes("--vs-desarrollo"),
  capacidades: () => ipcRenderer.invoke("vs:caps"),
  guardarPermisos: (permisos, idioma) => ipcRenderer.invoke("vs:permisos", permisos, idioma ?? idiomaActual()),
  copiar: (texto) => (typeof texto === "string" ? ipcRenderer.invoke("vs:copiar", texto) : Promise.resolve(false)),
  paneles: (datos) => ipcRenderer.invoke("vs:paneles", datos, idiomaActual()),
  atajoEscaneo: (activo) => ipcRenderer.invoke("vs:atajo", Boolean(activo)),
  wfm: (tipo, peticion) => ipcRenderer.invoke("vs:wfm", String(tipo), peticion),
  google: (accion, datos) => ipcRenderer.invoke("vs:google", String(accion), datos, idiomaActual()),
  actualizacion: () => ipcRenderer.invoke("vs:actualizacion"),
  abrirReleases: () => ipcRenderer.invoke("vs:abrir-releases"),
  alAccion(fn) {
    if (oyenteAccion) ipcRenderer.removeListener("vs:accion", oyenteAccion);
    const oyente = (_e, grupo, accion) => fn(grupo, accion);
    oyenteAccion = oyente;
    ipcRenderer.on("vs:accion", oyente);
    return () => {
      ipcRenderer.removeListener("vs:accion", oyente);
      if (oyenteAccion === oyente) oyenteAccion = null;
    };
  },
  seguirEELog(cola, alEvento) {
    if (oyenteEELog) ipcRenderer.removeListener("vs:eelog", oyenteEELog);
    const oyente = (_e, nombre, datos) => alEvento(nombre, datos);
    oyenteEELog = oyente;
    ipcRenderer.on("vs:eelog", oyente);
    ipcRenderer.send("vs:eelog-seguir", Number(cola) || 0);
    return () => {
      ipcRenderer.removeListener("vs:eelog", oyente);
      if (oyenteEELog === oyente) {
        oyenteEELog = null;
        ipcRenderer.send("vs:eelog-parar");
      }
    };
  },
  seguirJuego(alCambio) {
    if (oyenteJuego) ipcRenderer.removeListener("vs:juego", oyenteJuego);
    const oyente = (_e, estado) => alCambio(estado);
    oyenteJuego = oyente;
    ipcRenderer.on("vs:juego", oyente);
    ipcRenderer.send("vs:juego-seguir");
    return () => {
      ipcRenderer.removeListener("vs:juego", oyente);
      if (oyenteJuego === oyente) {
        oyenteJuego = null;
        ipcRenderer.send("vs:juego-parar");
      }
    };
  },
});
