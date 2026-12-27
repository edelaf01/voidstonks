import { avisa, escucha, pistasDelLog } from "../utils/ganchos.js";
import {
  mostrarPaneles, quitarPaneles, quitarTodosLosPaneles, alPulsarEnOverlay, ajustaPanelesAlContexto,
} from "../services/desktop.service.js";
import { panelKiosko, panelReliquias, panelRiven, panelRivenComparacion, panelInventario, panelArcanos, panelColeccionesLoid, enSplice } from "../utils/overlay_paneles.js";
import { CONTEXTOS_RIVEN } from "../utils/vision/context_latch.js";
import { duermePorLog, firmaPorLog, tarjetasPorLog, armaRivenPorLog, rejillaListaPorLog, cambioPantallaPorLog, recompensasAbiertasPorLog, enMisionPorLog, paraVigiaDelJuego } from "../services/scanner/log_gate.service.js";
import { EELogLive } from "../services/scanner/eelog_live.service.js";
import { getItemIcon } from "../utils/ui_utils.js";
import { showToast } from "./ui_components.js";
import { state } from "../state.js";
import { TEXTS } from "../config.js";

const RELIQUIAS_DURACION_MS = 120_000;
const ATAJO_DURACION_MS = 3000;
const POS_ATAJO = { x: 0.985, y: 0.01, anclaje: "derecha" };
let conectado = false;
let pantallaRiven = null;
let escaneosManuales = 0;

const claveDeEscaneo = (...partes) => JSON.stringify([escaneosManuales, ...partes]).slice(0, 4000);

let rivenLeido = null;
let cartasRiven = 0;
const RE_NUMERO = /\d+(?:[.,]\d+)?/;
const cifraDe = (texto) => Number.parseFloat((RE_NUMERO.exec(texto)?.[0] || "0").replace(",", "."));

function claveDeRiven(datos) {
  const leido = (datos.tiradas || [datos]).flatMap((tirada, i) => [`${i}|${datos.arma}`, ...(tirada.stats || []).map((s) => String(s.texto))]);
  const misma = rivenLeido?.length === leido.length && leido.every((texto, i) => {
    const previo = rivenLeido[i];
    if (texto === previo) return true;
    const valor = cifraDe(texto);
    return texto.replace(RE_NUMERO, "") === previo.replace(RE_NUMERO, "") && Math.abs(valor - cifraDe(previo)) <= Math.max(0.6, 0.01 * valor);
  });
  if (!misma) {
    rivenLeido = leido;
    cartasRiven++;
  }
  return String(cartasRiven);
}

export function conectaEscaner() {
  if (conectado) return;
  conectado = true;
  Object.assign(pistasDelLog, {
    duerme: duermePorLog,
    firma: firmaPorLog,
    tarjetas: tarjetasPorLog,
    armaRiven: armaRivenPorLog,
    reliquiaPorGastar: () => EELogLive.reliquiaPorGastar(),
    escaneoGasta: (nombre) => EELogLive.escaneoGasta(nombre),
    rejillaLista: rejillaListaPorLog,
    cambioPantalla: cambioPantallaPorLog,
    recompensasAbiertas: recompensasAbiertasPorLog,
    enMision: enMisionPorLog,
    logLeyendo: () => EELogLive.estado === "leyendo",
  });
  escucha("contexto", (contexto) => {
    if (CONTEXTOS_RIVEN.has(contexto)) pantallaRiven = contexto;
    ajustaPanelesAlContexto(contexto);
  });
  escucha("escaneo-manual", () => { escaneosManuales++; });
  escucha("escaner-parado", () => {
    quitarTodosLosPaneles();
    paraVigiaDelJuego();
  });
  escucha("kiosko", ({ items, rotulo }) => {
    const encima = panelKiosko(items, rotulo);
    if (encima) mostrarPaneles("kiosko", [encima], { clave: claveDeEscaneo() });
    else quitarPaneles("kiosko");
  });
  escucha("riven", (aviso) => {
    if (!aviso) return quitarPaneles("riven");
    const panel = aviso.tipo === "comparacion" ? panelRivenComparacion(aviso.datos) : panelRiven(aviso.datos);
    mostrarPaneles("riven", [pantallaRiven === "RIVEN_SPLICING" ? enSplice(panel) : panel], { clave: claveDeRiven(aviso.datos) });
  });
  alPulsarEnOverlay("riven", (accion) => avisa("overlay-riven", accion));
  escucha("reliquias", ({ picks, era, opciones }) => {
    const panel = panelReliquias(picks, era, TEXTS[state.currentLang].scannerHUD, { ...opciones, iconoDe: getItemIcon });
    mostrarPaneles("reliquias", [panel], { duracionMs: RELIQUIAS_DURACION_MS, clave: String(era) });
  });
  alPulsarEnOverlay("reliquias", (accion) => avisa("overlay-reliquias", accion));

  escucha("inventario", (datos) => {
    if (!datos) return quitarPaneles("inventario");
    mostrarPaneles("inventario", [panelInventario(datos, TEXTS[state.currentLang].scannerHUD)], { clave: claveDeEscaneo() });
  });
  alPulsarEnOverlay("inventario", (accion) => avisa("overlay-inventario", accion));
  alPulsarEnOverlay("atajo", (accion) => {
    if (accion !== "escanear") return;
    const t = TEXTS[state.currentLang];
    const activo = !!document.getElementById("live-video")?.srcObject?.active;
    if (typeof globalThis.manualPrecisionScan === "function") {
      Promise.resolve(globalThis.manualPrecisionScan()).catch(console.warn);
    } else {
      showToast(t.scanner.toastStartFirst);
    }
    mostrarPaneles("atajo", [{
      ...POS_ATAJO,
      bloques: [
        { tipo: "titulo", texto: t.scannerHUD.title, tono: "ducado" },
        { tipo: "estado", texto: activo ? t.scannerHUD.autoScanScanning : t.scanner.toastStartFirst, tono: activo ? "verde" : "cian" },
      ],
    }], { duracionMs: ATAJO_DURACION_MS, clave: String(Date.now()) });
  });

  escucha("arcanos", (datos) => {
    const panel = datos && panelArcanos(datos.filas, TEXTS[state.currentLang], datos.guardados, datos.contexto);
    if (!panel) return quitarPaneles("arcanos");
    mostrarPaneles("arcanos", [panel], { clave: claveDeEscaneo([datos.contexto || "", ...datos.filas.map((f) => `${f.name}:${f.rank ?? ""}:${f.qty ?? ""}`)]) });
  });

  escucha("colecciones-loid", (datos) => {
    const panel = datos && panelColeccionesLoid(datos.colecciones, TEXTS[state.currentLang], state.currentLang);
    if (!panel) return quitarPaneles("colecciones");
    mostrarPaneles("colecciones", [panel], { clave: claveDeEscaneo(datos.colecciones.map((c) => c.id)) });
  });

  EELogLive.onReliquiaAbierta = (nombre) => avisa("reliquia-abierta", nombre);
  EELogLive.onConstruido = (nombre) => avisa("construido", nombre);
  EELogLive.onVendido = (venta) => avisa("vendido", venta);
  EELogLive.escuchar((live) => {
    if (live.estado === "leyendo") {
      avisa("eligiendo-reliquia", {
        ahora: !!live.juego.eligiendoReliquia,
        mision: live.juego.mision,
        enMision: !!live.juego.enMision,
        recompensas: !!live.juego.recompensas,
      });
    }
  });
}
