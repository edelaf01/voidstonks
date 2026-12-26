import { state, saveAppState } from "../../state.js";
import { TEXTS } from "../../config.js";
import { DRIVE_SYNC_TEXTS } from "../../assets/drive_sync_texts.js";
import { creaNodo } from "../ui_ventana.js";
import { showToast, showCustomConfirm } from "../ui_components.js";
import { syncDrive, syncDisponible, CLAVE_SYNC_ESTADO } from "../../services/inventory/drive_sync.service.js";

const textos = () => DRIVE_SYNC_TEXTS[state.currentLang] || DRIVE_SYNC_TEXTS.en;

let iniciado = false;
let borrando = false;

export function initDriveSync({ sync = syncDrive } = {}) {
  if (iniciado || !syncDisponible()) return;
  const header = document.querySelector("#inventory-container .panel-main-header-refined");
  if (!header || !header.parentElement) return;
  iniciado = true;

  const barra = creaNodo("div", "inv-sync-bar");
  barra.id = "inv-sync-bar";
  barra.setAttribute("role", "region");
  header.insertAdjacentElement("afterend", barra);

  const boton = (clase, texto, titulo, alClick) => {
    const btn = creaNodo("button", `inv-card-btn inv-sync-btn ${clase}`, texto);
    btn.type = "button";
    if (titulo) {
      btn.title = titulo;
      btn.setAttribute("aria-label", titulo);
    }
    btn.addEventListener("click", alClick);
    return btn;
  };

  const alConectar = () => {
    sync.conectar().catch((e) => console.warn("[drive-sync] conectar:", e));
  };

  const alDesconectar = async () => {
    await sync.desconectar();
    showToast(textos().desconectado, { tag: "drive-sync-estado" });
  };

  const alBorrar = () => {
    if (borrando) return;
    const t = textos();
    showCustomConfirm(t.confirmarBorrar, async () => {
      borrando = true;
      pinta();
      try {
        const res = await sync.borrarCopia();
        showToast(res.ok ? textos().borrado : textos().errorBorrar, {
          type: res.ok ? "success" : "error",
          tag: "drive-sync-borrar",
        });
      } finally {
        borrando = false;
        pinta();
      }
    });
  };

  function pinta() {
    const t = textos();
    const est = sync.estado();
    barra.dataset.estado = est;
    barra.replaceChildren();

    if (est === "desconectado") {
      const conectar = boton("inv-sync-connect", t.conectar, t.conectar, alConectar);
      const logo = creaNodo("img", "inv-sync-logo");
      logo.src = "assets/google-g.png";
      logo.alt = "";
      conectar.prepend(logo);
      const nota = creaNodo("span", "inv-sync-note", `${t.nota} `);
      const enlace = creaNodo("a", "inv-sync-privacy", TEXTS[state.currentLang]?.privacyLink || TEXTS.en.privacyLink);
      enlace.href = t.enlacePrivacidad;
      enlace.target = "_blank";
      enlace.rel = "noopener";
      nota.append(enlace);
      barra.append(conectar, nota);
      return;
    }

    const etiquetas = {
      sincronizado: t.sincronizado,
      sincronizando: t.sincronizando,
      sin_conexion: t.sinConexion,
      reconectar: t.sinAcceso,
      actualizar: t.actualizar,
    };
    const estadoWrap = creaNodo("span", "inv-sync-status");
    estadoWrap.setAttribute("aria-live", "polite");
    estadoWrap.append(creaNodo("span", "inv-sync-dot"), creaNodo("span", "inv-sync-label", etiquetas[est] || t.sincronizado));

    const acciones = creaNodo("div", "inv-sync-actions");
    if (est === "reconectar") {
      acciones.append(boton("inv-sync-primary", t.reconectar, t.reconectar, alConectar));
    }
    acciones.append(boton("inv-sync-quiet", t.desconectar, t.desconectarTitulo, alDesconectar));
    if (est === "sincronizado" || est === "sincronizando") {
      const btnBorrar = boton("inv-sync-danger", t.borrar, t.borrarTitulo, alBorrar);
      btnBorrar.disabled = borrando;
      acciones.append(btnBorrar);
    }

    barra.append(estadoWrap, acciones);
  }

  sync.suscribeEstado(pinta);
  sync.suscribeAviso((aviso) => {
    const t = textos();
    if (aviso.tipo === "primera_mezcla") {
      const u = TEXTS[state.currentLang]?.undo || TEXTS.en.undo;
      showToast(t.primeraMezcla, {
        tag: "drive-sync-primera",
        action: {
          label: u.label,
          onClick: () => {
            if (aviso.revierteInv) state.inventory = aviso.revierteInv(state.inventory);
            if (aviso.reviertePrime) state.primeInventory = aviso.reviertePrime(state.primeInventory);
            saveAppState();
            globalThis.inventarioCambiado?.();
          },
        },
      });
    } else if (aviso.tipo === "archivo_malo") {
      showToast(t.archivoMalo, { type: "warning", tag: "drive-sync-malo" });
    } else if (aviso.tipo === "version_futura") {
      showToast(t.versionFutura, { type: "warning", tag: "drive-sync-version", duration: 15000 });
    } else if (aviso.tipo === "sin_permiso") {
      showToast(t.sinPermiso, { type: "warning", tag: "drive-sync-permiso" });
    } else if (aviso.tipo === "error_conectar") {
      showToast(t.errorConectar, { type: "error", tag: "drive-sync-error" });
    }
  });

  state.subscribe("currentLang", pinta);
  document.addEventListener("visibilitychange", () => sync.setVisible(!document.hidden));
  globalThis.addEventListener("online", () => sync.setEnLinea(true));
  globalThis.addEventListener("offline", () => sync.setEnLinea(false));
  globalThis.addEventListener("storage", (ev) => {
    if (ev.key === CLAVE_SYNC_ESTADO) sync.alEstadoExterno(ev.newValue);
  });

  pinta();
  sync.setVisible(!document.hidden);
  sync.iniciar().catch((e) => console.warn("[drive-sync] iniciar:", e));
}
