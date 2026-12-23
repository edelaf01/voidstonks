import { guardarPermisos, configuraAtajoEscaneo, posponPermisos } from "../services/desktop.service.js";
import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { abreVentana, cierraVentana } from "./ui_ventana.js";

const bilingue = (es, en) => `<span class="lang-es">${es}</span><span class="lang-en">${en}</span>`;
const ERROR_GUARDAR = bilingue("No se pudo guardar. ¿Sigue abierta la app de VoidStonks?", "Could not save. Is the VoidStonks app still running?");

const PERMISOS = [
  {
    id: "eelog",
    disponible: () => true,
    titulo: ["Leer el registro del juego (EE.log)", "Read the game log (EE.log)"],
    texto: [
      "Para saber en qué pantalla estás y qué reliquia llevas equipada. Solo se lee y no sale de tu equipo.",
      "To know which screen you are on and which relic you have equipped. It is only read and never leaves your computer.",
    ],
  },
  {
    id: "clip",
    disponible: (caps) => caps.clip,
    titulo: ["Copiar con el juego delante", "Copy while the game has focus"],
    texto: [
      "El escáner y LFG escriben el mensaje en tu portapapeles aunque la app no tenga el foco.",
      "The scanner and LFG put the message on your clipboard even when the app is not focused.",
    ],
  },
  {
    id: "overlay",
    disponible: (caps) => caps.overlay,
    titulo: ["Etiquetas encima del juego", "Labels over the game"],
    texto: [
      "Precio y ducados bajo cada tarjeta en la pantalla de recompensas, como WFInfo. Las etiquetas no se pueden pulsar: el ratón sigue en el juego. Los paneles con botones (reliquias, rivens, inventario) sí.",
      "Price and ducats under each card on the rewards screen, like WFInfo. The labels can't be clicked: the mouse stays in the game. Panels with buttons (relics, rivens, inventory) can.",
    ],
  },
  {
    id: "atajo",
    disponible: (caps) => Boolean(caps?.atajo),
    titulo: [TEXTS.es.desktopPermissions.scanHotkeyTitle, TEXTS.en.desktopPermissions.scanHotkeyTitle],
    texto: [TEXTS.es.desktopPermissions.scanHotkeyHelp, TEXTS.en.desktopPermissions.scanHotkeyHelp],
  },
];

let modal = null;

function cierraPermisos() {
  if (!modal) return;
  const raiz = modal;
  modal = null;
  raiz.remove();
  cierraVentana(raiz);
}

export function abrirPermisos(caps, { alGuardar } = {}) {
  cierraPermisos();
  const visibles = PERMISOS.filter((p) => p.disponible(caps));
  const marcado = (id) => (caps.pendientes?.includes(id) ? true : !!caps.permisos?.[id]);
  modal = document.createElement("div");
  modal.id = "ds-permisos";
  modal.innerHTML = `
    <div class="ds-permisos-caja">
      <div class="ds-permisos-cabecera">
        <h2 id="ds-permisos-titulo">${bilingue("Permisos de la app de escritorio", "Desktop app permissions")}</h2>
        <button type="button" class="close-modal-btn" data-aria="cerrar" aria-label="${TEXTS[state.currentLang]?.controls?.cerrar || "Close"}">✕</button>
      </div>
      <p class="ds-permisos-intro">${bilingue(
        "Estas funciones solo existen en la versión de escritorio. Puedes cambiarlas cuando quieras desde «Permisos», abajo.",
        "These features only exist in the desktop version. You can change them any time from “Permissions” at the bottom.")}</p>
      ${visibles.map((p) => `
        <label class="ds-permiso">
          <input type="checkbox" data-permiso="${p.id}" ${marcado(p.id) ? "checked" : ""} />
          <span><strong>${bilingue(...p.titulo)}</strong><small>${bilingue(...p.texto)}</small></span>
        </label>`).join("")}
      <div class="ds-permisos-botones">
        <button type="button" class="ds-permisos-luego">${bilingue("Ahora no", "Not now")}</button>
        <button type="button" class="ds-permisos-guardar">${bilingue("Guardar", "Save")}</button>
      </div>
      <p class="ds-permisos-error" hidden>${ERROR_GUARDAR}</p>
    </div>`;
  document.body.appendChild(modal);
  const raiz = modal;

  const luego = () => {
    posponPermisos(caps.pendientes);
    cierraPermisos();
  };
  modal.querySelector(".ds-permisos-luego").addEventListener("click", luego);
  modal.querySelector(".close-modal-btn").addEventListener("click", luego);
  abreVentana(modal, {
    caja: modal.querySelector(".ds-permisos-caja"),
    cerrar: luego,
    titulo: modal.querySelector("#ds-permisos-titulo"),
  });
  modal.querySelector(".ds-permisos-guardar").addEventListener("click", async () => {
    const elegidos = Object.fromEntries(PERMISOS.map((p) => [p.id, false]));
    for (const caja of modal.querySelectorAll("[data-permiso]")) elegidos[caja.dataset.permiso] = caja.checked;
    const errorEl = modal.querySelector(".ds-permisos-error");
    errorEl.hidden = true;
    const resultado = await guardarPermisos(elegidos);
    if (resultado === "cancelado") return;
    if (!resultado) {
      errorEl.innerHTML = ERROR_GUARDAR;
      errorEl.hidden = false;
      return;
    }
    if (caps?.atajo && elegidos.atajo && !(await configuraAtajoEscaneo(true))) {
      const cajaAtajo = raiz.querySelector('[data-permiso="atajo"]');
      if (cajaAtajo) cajaAtajo.checked = false;
      errorEl.innerHTML = bilingue(TEXTS.es.desktopPermissions.scanHotkeyFailed, TEXTS.en.desktopPermissions.scanHotkeyFailed);
      errorEl.hidden = false;
      alGuardar?.({ ...elegidos, atajo: false });
      return;
    }
    if (modal === raiz) cierraPermisos();
    alGuardar?.(elegidos);
  });
}
