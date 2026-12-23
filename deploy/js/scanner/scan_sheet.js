import { TEXTS } from "../config.js";
import { state } from "../state.js";
import { creaNodo, creaVentana } from "../ui.components/ui_ventana.js";

let abierta = null;

function creaOpcion(icono, texto) {
  const boton = creaNodo("button", "scan-sheet-option");
  boton.type = "button";
  const dibujo = creaNodo("span", "scan-sheet-icon", icono);
  dibujo.setAttribute("aria-hidden", "true");
  boton.append(dibujo, creaNodo("span", "", texto));
  return boton;
}

export function abreHojaEscaner({ aviso = "", hacerFoto, subirImagen }) {
  if (abierta?.isConnected) return;
  const t = TEXTS[state.currentLang]?.rewardScanner || TEXTS.es.rewardScanner;
  const hayCamara = Boolean(navigator.mediaDevices?.getUserMedia);
  const { caja, cerrar, mostrar } = creaVentana(t.sheetTitle, t.camClose, "scan-sheet");
  const cuerpo = creaNodo("div", "scan-sheet-body");

  const mensaje = aviso || (hayCamara ? "" : t.sheetNoCamera);
  if (mensaje) {
    const nota = creaNodo("p", "scan-sheet-warning", mensaje);
    nota.setAttribute("role", "alert");
    cuerpo.append(nota);
  }
  cuerpo.append(creaNodo("p", "scan-sheet-text", t.sheetReads));

  const archivo = creaNodo("input", "scan-sheet-file");
  archivo.type = "file";
  archivo.accept = "image/*";
  archivo.addEventListener("change", () => {
    const elegido = archivo.files[0];
    if (!elegido) return;
    cerrar();
    subirImagen(elegido);
  });

  const foto = creaOpcion("📷", t.sheetPhoto);
  foto.disabled = !hayCamara;
  foto.addEventListener("click", () => {
    cerrar();
    hacerFoto();
  });
  const subir = creaOpcion("🖼", t.sheetUpload);
  subir.addEventListener("click", () => archivo.click());

  const opciones = creaNodo("div", "scan-sheet-options");
  opciones.append(foto, subir);
  cuerpo.append(opciones, archivo);
  caja.append(cuerpo);
  abierta = caja;
  mostrar(mensaje ? subir : foto);
}
