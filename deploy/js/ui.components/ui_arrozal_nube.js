import { state } from "../state.js";
import { ARROZAL_NUBE_TEXTS } from "../assets/arrozal_nube_texts.js";
import { syncDrive } from "../services/inventory/drive_sync.service.js";
import { CLAVE_ARROZAL_OTRA } from "../utils/arrozal/sync_partida.js";
import { fmtFecha } from "../utils/formato.js";
import { escucha } from "../utils/ganchos.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { showCustomConfirm, showToast } from "./ui_components.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const textos = () => ARROZAL_NUBE_TEXTS[state.currentLang] ?? ARROZAL_NUBE_TEXTS.es;
const FORMATO_FECHA = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };

export function creaNubeArrozal({ sync = syncDrive, aLaVista, alCambiarPartida } = {}) {
  let botonOtra = null;
  let ventana = null;
  let abriendo = false;
  let estuvoALaVista = false;
  let moduloTienda = null;

  const cargaTienda = () => (moduloTienda ??= import("./ui_arrozal_tienda.js"));

  function pintaBotonOtra() {
    if (!botonOtra) return;
    botonOtra.textContent = textos().recuperar;
    botonOtra.classList.toggle("hidden", !sync.hayOtraArrozal());
  }

  function alRecuperar() {
    showCustomConfirm(textos().confirmarRecuperar, async () => {
      const res = await sync.recuperaOtraArrozal();
      const t = textos();
      showToast(res.ok ? t.recuperada : t.sinEspacio, res.ok ? "success" : "error");
      pintaBotonOtra();
    });
  }

  function cierraVentanaActual() {
    if (!ventana) return;
    const actual = ventana;
    ventana = null;
    actual.cerrar();
  }

  async function abreChoque() {
    if (ventana || abriendo || !aLaVista?.() || !sync.choqueArrozal()) return;
    abriendo = true;
    let grano;
    try {
      ({ grano } = await cargaTienda());
    } catch (e) {
      console.warn("[arrozal-nube] no se pudo cargar formato:", e);
      abriendo = false;
      return;
    }
    abriendo = false;
    const datos = sync.choqueArrozal();
    if (ventana || !aLaVista?.() || !datos) return;

    const t = textos();
    const instancia = creaVentana(t.titulo, t.cerrar, "arz-nube-ventana", () => {
      if (ventana === instancia) ventana = null;
    });
    ventana = instancia;

    const explicacion = creaNodo("p", "arz-nube-texto", t.explicacion);
    const opciones = creaNodo("div", "arz-nube-opciones");
    const botones = [];
    let eligiendo = false;

    const creaOpcion = (eleccion, etiqueta, info) => {
      const btn = creaNodo("button", "vs-btn arz-ajuste-btn arz-nube-opcion");
      btn.type = "button";
      const detalle = plantilla(t.detalle, {
        n: grano(info.grano),
        fecha: fmtFecha(info.guardada, FORMATO_FECHA),
      });
      btn.append(
        creaNodo("span", "arz-nube-etiqueta", etiqueta),
        creaNodo("span", "arz-nube-detalle", detalle),
      );
      btn.addEventListener("click", async () => {
        if (eligiendo) return;
        eligiendo = true;
        for (const b of botones) b.disabled = true;
        const res = await sync.resuelveChoqueArrozal(eleccion);
        if (!res.ok) {
          eligiendo = false;
          for (const b of botones) b.disabled = false;
          showToast(textos().sinEspacio, "error");
          return;
        }
        cierraVentanaActual();
      });
      botones.push(btn);
      return btn;
    };

    opciones.append(
      creaOpcion("local", t.local, datos.local),
      creaOpcion("nube", t.nube, datos.remoto),
    );
    const nota = creaNodo("p", "arz-nube-nota", t.nota);
    instancia.caja.append(explicacion, opciones, nota);
    instancia.mostrar();
  }

  function atiendeVista(visible) {
    const ahoraVisible = Boolean(visible);
    if (ahoraVisible && !estuvoALaVista) abreChoque();
    else if (!ahoraVisible && estuvoALaVista) cierraVentanaActual();
    estuvoALaVista = ahoraVisible;
  }

  sync.suscribeChoqueArrozal((choque) => {
    if (!choque) cierraVentanaActual();
    else if (aLaVista?.()) abreChoque();
  });
  sync.suscribeOtraArrozal(pintaBotonOtra);
  escucha("arrozal-cambiada", () => alCambiarPartida?.());
  globalThis.addEventListener?.("storage", (ev) => {
    if (ev.key === CLAVE_ARROZAL_OTRA || ev.key === null) pintaBotonOtra();
  });

  return {
    creaBotonOtra() {
      botonOtra = creaNodo("button", "vs-btn arz-ajuste-btn");
      botonOtra.type = "button";
      botonOtra.addEventListener("click", alRecuperar);
      pintaBotonOtra();
      return botonOtra;
    },
    rotula() {
      pintaBotonOtra();
      if (ventana && aLaVista?.() && sync.choqueArrozal()) {
        cierraVentanaActual();
        abreChoque();
      }
    },
    atiendeVista,
  };
}
