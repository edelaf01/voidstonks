import { state } from "../state.js";
import { ARROZAL_EXTRAS_TEXTS } from "../assets/arrozal_extras_texts.js";
import { ARROZAL_MODS_TEXTS } from "../assets/arrozal_mods_texts.js";
import { ARROZAL_RELICS_TEXTS } from "../assets/arrozal_relics_texts.js";
import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import { guardaPref, leePref } from "../services/ui_prefs.service.js";
import {
  cambiosPlantilla,
  despliegaExtractor,
  EXTRACTORES,
  extractoresListos,
  guardaPlantilla,
  MAX_PLANTILLAS,
  ORDEN_EXTRACTORES,
  repiteExtractores,
  slotsExtractores,
} from "../utils/arrozal/expediciones.js";
import { cobraExtractores, desbloqueados, terrenosDe } from "../utils/arrozal/motor.js";
import { HORA_ARROZAL, PALETAS_VISITA } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { boton, escribe, grano, iconoTerreno, rehaz } from "./ui_arrozal_tienda.js";
import { createClimateUI } from "./ui_arrozal_climate.js";
import { createDecreesUI } from "./ui_arrozal_decrees.js";
import { createHelpUI } from "./ui_arrozal_help.js";
import { createHybridsUI } from "./ui_arrozal_hybrids.js";
import { createModsUI } from "./ui_arrozal_mods.js";
import { createRelicMarketUI } from "./ui_arrozal_relics.js";
import { createSteelPathUI } from "./ui_arrozal_steel_path.js";
import { bindRelicScannerSync } from "./ui_arrozal_relic_scanner.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CLAVE_ENFOQUE = "vs_arrozal_enfoque";
const PERIODO_DEBIL_MS = 3200;
const VENTANA_DEBIL_MS = 900;

const PATHS = {
  extractor: "M12 2l3 5h5l-3.5 5L19 20l-7-3.5L5 20l2.5-8L4 7h5l3-5zm0 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  titan: "M7 3h10l3 4v7l-2.5 2.5V21h-2.5v-3.5H9V21H6.5v-4.5L4 14V7l3-4zm1 5v4h8V8H8zm2 1.2h4v1.6h-4V9.2z",
  destilador: "M12 2l2.6 4.5v10.2L12 22l-2.6-5.3V6.5L12 2zM6.2 7C4.4 8.2 3.5 10.2 3.5 12.2c0 2.1 1 4 2.7 5l1.6-1.9c-.9-.7-1.4-1.8-1.4-3.1s.5-2.4 1.4-3.1L6.2 7zm11.6 0l-1.6 2.1c.9.7 1.4 1.8 1.4 3.1s-.5 2.4-1.4 3.1l1.6 1.9c1.7-1 2.7-2.9 2.7-5 0-2-.9-4-2.7-5.2z",
  guardar: "M5 3h11l3 3v15H5V3zm2 2v5h8V5H7zm0 8v6h10v-6H7z",
  enfoque: "M12 5C6.5 5 2 12 2 12s4.5 7 10 7 10-7 10-7-4.5-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-2.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  reticula: "M12 2v4m0 12v4M2 12h4m12 0h4M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z",
};

const tx = () => ARROZAL_EXTRAS_TEXTS[state.currentLang] ?? ARROZAL_EXTRAS_TEXTS.es;
const ta = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
const tiempo = (ms) => fmtRestante(ms, { desde: "s", segundos: ms < HORA_ARROZAL });

function creaSvg(id, clase = "arz-ext-svg", trazo = false) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", clase);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", PATHS[id] || PATHS.extractor);
  if (trazo) {
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
  } else {
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
  }
  svg.append(path);
  return svg;
}

function iconoDrone(tipo) {
  const caja = creaNodo("span", "arz-ext-drone");
  caja.dataset.extractor = tipo;
  caja.append(creaSvg(tipo, "arz-ext-drone-svg"));
  return caja;
}

export const esCriticoVisita = (ahora) => (((ahora % PERIODO_DEBIL_MS) + PERIODO_DEBIL_MS) % PERIODO_DEBIL_MS) < VENTANA_DEBIL_MS;

const esMultiGolpe = (visita) => Boolean(visita) && (PALETAS_VISITA[visita.paleta]?.golpes ?? 1) + (visita.especial ? 1 : 0) >= 2;

function mensajeRecogida(t, out) {
  const n = grano(out.grano);
  const s = out.sellos === 1 ? t.selloUno : plantilla(t.sellosVarios, { s: fmtNumero(out.sellos) });
  const a = fmtNumero(out.album.length);
  if (out.sellos > 0 && out.album.length > 0) return plantilla(t.recogidoTodo, { n, s, a });
  if (out.sellos > 0) return plantilla(t.recogidoSellos, { n, s });
  if (out.album.length > 0) return plantilla(t.recogidoAlbum, { n, a });
  return plantilla(t.recogidoGrano, { n });
}

export function creaExtras({ raiz, lee, di, alCambiar, alAplicarPlantilla, alEnfoque }) {
  let enfoque = leePref(CLAVE_ENFOQUE) === "1";
  let vistaModal = null;
  let reticula = null;
  let tipoSel = ORDEN_EXTRACTORES[0];

  const nodo = creaNodo("section", "arz-extras");
  const extGrupo = creaNodo("div", "arz-ext-grupo");
  const btnExt = boton("arz-chip arz-ext-btn", "extractores", abreExtractores);
  const btnExtTxt = creaNodo("span");
  btnExt.append(creaSvg("extractor"), btnExtTxt);
  const btnRecoge = boton("arz-boton arz-ext-recoger hidden", "ext-recoger", recogeYa);
  const btnRepite = boton("arz-chip arz-ext-repetir hidden", "ext-repetir", repiteYa);
  extGrupo.append(btnExt, btnRecoge, btnRepite);

  const tplGrupo = creaNodo("div", "arz-tpl-grupo hidden");
  const tplControles = Array.from({ length: MAX_PLANTILLAS }, (_, idx) => {
    const par = creaNodo("div", "arz-tpl-par");
    const aplica = boton("arz-chip arz-tpl-btn", `tpl-aplica-${idx}`, () => aplicaTpl(idx));
    const guarda = boton("arz-chip arz-tpl-save", `tpl-guarda-${idx}`, () => guardaTpl(idx));
    guarda.append(creaSvg("guardar"));
    par.append(aplica, guarda);
    tplGrupo.append(par);
    return { aplica, guarda };
  });

  let lastRewardToast = { text: "", at: 0 };

  function notifyReward(msg) {
    const now = Date.now();
    const combined = lastRewardToast.text && now - lastRewardToast.at < 120
      ? `${lastRewardToast.text} · ${msg}`
      : msg;
    lastRewardToast = { text: combined, at: now };
    di(combined);
  }

  const climateUI = createClimateUI({ lee, di: notifyReward, alCambiar: () => alCambiar() });
  const decreesUI = createDecreesUI({ lee, di, alCambiar: () => alCambiar() });
  const modsUI = createModsUI({ lee, di, alCambiar: () => alCambiar() });
  const relicsUI = createRelicMarketUI({ lee, di, alCambiar: (res) => alCambiar(res), isWeakPoint: (now) => esCriticoVisita(now) });
  const hybridsUI = createHybridsUI({ lee, di, alCambiar: (res) => alCambiar(res) });
  const steelPathUI = createSteelPathUI({ lee, di, alCambiar: (res) => alCambiar(res) });
  const relicScanner = bindRelicScannerSync({ lee, di: notifyReward, alCambiar: () => { alCambiar(); relicsUI.actualiza(); } });

  const btnEnfoque = boton("arz-chip arz-enfoque-btn", "enfoque", alternaEnfoque);
  const btnEnfoqueTxt = creaNodo("span");
  btnEnfoque.append(creaSvg("enfoque"), btnEnfoqueTxt);

  const helpUI = createHelpUI({ raiz, lee });

  const sysGrupo = creaNodo("div", "arz-ext-systems");
  sysGrupo.append(extGrupo, climateUI.nodo, decreesUI.nodo, modsUI.nodo, relicsUI.nodo, hybridsUI.nodo, steelPathUI.nodo);
  const utilGrupo = creaNodo("div", "arz-ext-utils");
  utilGrupo.append(tplGrupo, btnEnfoque, helpUI.nodo);

  nodo.append(sysGrupo, utilGrupo, helpUI.banner);

  const alVisibilidad = () => raiz.classList.toggle("arz-pausada", Boolean(document.hidden));
  document.addEventListener("visibilitychange", alVisibilidad);
  alVisibilidad();
  raiz.classList.toggle("arz-enfoque", enfoque);
  alEnfoque?.(enfoque);
  pintaEnfoque();

  function recogeYa() {
    const e = lee();
    if (!e) return;
    const res = cobraExtractores(e, Date.now());
    if (!res) return;
    let msg = mensajeRecogida(tx(), res.extractores);
    const drops = res.extractores.modDrops;
    if (drops?.length) {
      const tm = ARROZAL_MODS_TEXTS[state.currentLang] ?? ARROZAL_MODS_TEXTS.es;
      const notices = drops.map((drop) =>
        plantilla(drop.isNew ? tm.dropNewToast : tm.dropToast, {
          n: tm.mods[drop.modId]?.name ?? drop.modId,
          e: fmtNumero(drop.endo),
        }),
      );
      msg = `${msg} · ${notices.join(" · ")}`;
    }
    const relicDrops = res.extractores.relicDrops;
    const tracesAdded = res.extractores.tracesAdded ?? 0;
    if (relicDrops?.length || tracesAdded > 0) {
      const tr = ARROZAL_RELICS_TEXTS[state.currentLang] ?? ARROZAL_RELICS_TEXTS.es;
      const tierNames = relicDrops?.map((d) => tr.tiers[d.tier] ?? d.tier).join(", ") ?? "";
      const extra = relicDrops?.length && tracesAdded > 0
        ? plantilla(tr.relicDropToast, { t: tierNames, v: fmtNumero(tracesAdded) })
        : relicDrops?.length
          ? plantilla(tr.relicOnlyDropToast, { t: tierNames })
          : plantilla(tr.tracesOnlyToast, { v: fmtNumero(tracesAdded) });
      msg = `${msg} · ${extra}`;
    }
    di(msg);
    alCambiar(res);
    pinta();
  }

  function repiteYa() {
    const e = lee();
    if (!e) return;
    const puestos = repiteExtractores(e, Date.now());
    if (!puestos) return;
    di(plantilla(tx().repetidos, { n: fmtNumero(puestos) }));
    alCambiar();
    pinta();
  }

  function guardaTpl(idx) {
    const e = lee();
    if (!e || !guardaPlantilla(e, idx)) return;
    di(plantilla(tx().guardada, { n: idx + 1 }));
    alCambiar();
    pinta();
  }

  function aplicaTpl(idx) {
    const e = lee();
    if (!e) return;
    const cambios = cambiosPlantilla(e, idx, desbloqueados(e));
    if (!cambios.length) return;
    alAplicarPlantilla(cambios);
    di(plantilla(tx().aplicada, { n: idx + 1 }));
  }

  function alternaEnfoque() {
    enfoque = !enfoque;
    guardaPref(CLAVE_ENFOQUE, enfoque ? "1" : "0");
    raiz.classList.toggle("arz-enfoque", enfoque);
    alEnfoque?.(enfoque);
    pintaEnfoque();
  }

  function pintaEnfoque() {
    const t = tx();
    btnEnfoque.setAttribute("aria-pressed", String(enfoque));
    escribe(btnEnfoqueTxt, enfoque ? t.salirEnfoque : t.enfoque);
  }

  function abreExtractores() {
    const e = lee();
    if (!e) return;
    vistaModal?.cerrar();
    const t = tx();
    const box = creaNodo("div", "arz-ext-modal");
    const ventana = creaVentana(t.extractores, t.cerrar, "arz-ventana", () => {
      if (vistaModal?.box === box) vistaModal = null;
    });
    ventana.caja.append(box);
    vistaModal = { box, cerrar: ventana.cerrar, clave: "", cuentas: [] };
    ventana.mostrar();
    pintaModal(e, Date.now());
  }

  function pintaModal(e, ahora) {
    if (!vistaModal) return;
    if (!vistaModal.box.isConnected) {
      vistaModal = null;
      return;
    }
    const t = tx();
    const at = ta();
    const activos = e.extractores ?? [];
    const listos = extractoresListos(e, ahora);
    const slots = slotsExtractores(e);
    const abiertos = terrenosDe(e).abiertos;
    const zen = (e.vacio?.zen ?? 0) > 0;
    const clave = [
      state.currentLang,
      tipoSel,
      slots,
      zen ? 1 : 0,
      listos.length,
      abiertos.join(","),
      activos.map((x) => `${x.tipo}:${x.terreno}:${x.fin <= ahora ? 1 : 0}`).join(";"),
    ].join("|");

    if (clave !== vistaModal.clave) {
      vistaModal.clave = clave;
      vistaModal.cuentas = [];
      const cab = creaNodo("div", "arz-vacio-top");
      cab.append(creaNodo("span", "arz-ritmo", plantilla(t.plazas, { n: activos.length, m: slots })));
      if (zen) cab.append(creaNodo("span", "arz-vacio-pill", t.zenurikActivo));
      if (listos.length > 0) cab.append(boton("arz-boton", "ext-modal-recoger", recogeYa, t.recoger));

      const listaAct = creaNodo("div", "arz-ext-activos");
      if (!activos.length) {
        listaAct.append(creaNodo("span", "arz-ritmo", t.sinActivos));
      } else {
        for (const x of activos) {
          const fila = creaNodo("div", `arz-sindicato${x.fin <= ahora ? " arz-sindicato-on" : ""}`);
          const info = creaNodo("div", "arz-sindicato-info");
          const nom = creaNodo("strong", "arz-ext-terreno");
          nom.append(iconoTerreno(x.terreno), creaNodo("span", "", `${at.terrenos[x.terreno] ?? x.terreno} · ${t[x.tipo]}`));
          info.append(nom);
          const estado = creaNodo("span", "arz-ritmo", x.fin <= ahora ? t.listo : tiempo(x.fin - ahora));
          vistaModal.cuentas.push({ fin: x.fin, nodo: estado });
          fila.append(iconoDrone(x.tipo), info, estado);
          listaAct.append(fila);
        }
      }

      const tipos = creaNodo("div", "arz-ext-tipos");
      for (const tipo of ORDEN_EXTRACTORES) {
        const b = boton(`arz-sindicato arz-ext-tipo${tipoSel === tipo ? " arz-ext-tipo-on" : ""}`, `ext-tipo-${tipo}`, () => {
          tipoSel = tipo;
          const cur = lee();
          if (cur) pintaModal(cur, Date.now());
        });
        const info = creaNodo("div", "arz-sindicato-info");
        info.append(creaNodo("strong", "", t[tipo]), creaNodo("span", "arz-sindicato-pro", t[`${tipo}Desc`]));
        b.append(iconoDrone(tipo), info);
        tipos.append(b);
      }

      const ocupados = new Set(activos.map((x) => x.terreno));
      const lleno = activos.length >= slots;
      const listaTer = creaNodo("div", "arz-ext-terrenos");
      for (const ter of abiertos) {
        const ocupado = ocupados.has(ter);
        const fila = creaNodo("div", "arz-sindicato");
        const nom = creaNodo("strong", "arz-ext-terreno");
        nom.append(iconoTerreno(ter), creaNodo("span", "", at.terrenos[ter] ?? ter));
        const b = boton("arz-boton", `ext-desp-${ter}`, () => {
          const cur = lee();
          if (!cur || !despliegaExtractor(cur, tipoSel, ter, Date.now())) return;
          di(plantilla(tx().desplegado, { t: ta().terrenos[ter] ?? ter }));
          alCambiar();
          pinta();
        }, ocupado ? t.ocupado : t.desplegar);
        b.disabled = ocupado || lleno;
        fila.append(nom, b);
        listaTer.append(fila);
      }

      rehaz(vistaModal.box, cab, listaAct, tipos, listaTer);
      return;
    }

    for (const c of vistaModal.cuentas) {
      escribe(c.nodo, c.fin <= ahora ? t.listo : tiempo(c.fin - ahora));
    }
  }

  function pinta() {
    const e = lee();
    if (!e) return;
    const ahora = Date.now();
    const t = tx();
    const activos = e.extractores ?? [];
    const listos = extractoresListos(e, ahora);
    const slots = slotsExtractores(e);

    btnExt.classList.toggle("arz-ext-listo", listos.length > 0);
    escribe(
      btnExtTxt,
      listos.length > 0
        ? plantilla(listos.length === 1 ? t.extractoresListos : t.extractoresListosPl, { n: listos.length })
        : plantilla(t.extractoresCuenta, { n: activos.length, m: slots }),
    );
    btnRecoge.classList.toggle("hidden", listos.length === 0);
    escribe(btnRecoge, t.recoger);

    const abiertos = terrenosDe(e).abiertos;
    const ocupados = new Set(activos.map((x) => x.terreno));
    const puedeRepetir =
      listos.length === 0 &&
      activos.length < slots &&
      (e.ultimoExtractor ?? []).some((x) => !ocupados.has(x.terreno) && abiertos.includes(x.terreno) && Object.hasOwn(EXTRACTORES, x.tipo));
    btnRepite.classList.toggle("hidden", !puedeRepetir);
    escribe(btnRepite, t.repetir);

    const conPlantillas = desbloqueados(e).length > 1;
    tplGrupo.classList.toggle("hidden", !conPlantillas);
    if (conPlantillas) {
      tplControles.forEach(({ aplica }, idx) => {
        aplica.disabled = !e.plantillas?.[idx];
      });
    }

    if (vistaModal) pintaModal(e, ahora);
    climateUI.actualiza();
    decreesUI.actualiza();
    modsUI.actualiza();
    relicsUI.actualiza();
    hybridsUI.actualiza();
    steelPathUI.actualiza();
    helpUI.actualiza();
  }

  function traduce() {
    const t = tx();
    nodo.setAttribute("aria-label", t.barra);
    tplGrupo.setAttribute("aria-label", t.plantillas);
    tplControles.forEach(({ aplica, guarda }, idx) => {
      escribe(aplica, t[`p${idx + 1}`]);
      aplica.title = plantilla(t.aplicarP, { n: idx + 1 });
      const txtG = plantilla(t.guardarP, { n: idx + 1 });
      guarda.title = txtG;
      guarda.setAttribute("aria-label", txtG);
    });
    pintaEnfoque();
    climateUI.traduce();
    decreesUI.traduce();
    modsUI.traduce();
    relicsUI.traduce();
    hybridsUI.traduce();
    steelPathUI.traduce();
    helpUI.traduce();
    pinta();
  }

  function pintaDebil(intruso, visita, ahora = Date.now()) {
    if (!reticula || reticula.parentNode !== intruso) {
      reticula = creaNodo("span", "arz-reticula");
      reticula.append(creaSvg("reticula", "arz-reticula-svg", true));
      intruso.append(reticula);
    }
    intruso.classList.toggle("arz-debil", esMultiGolpe(visita) && esCriticoVisita(ahora));
  }

  return {
    nodo,
    pinta,
    traduce,
    esCritico: (ahora = Date.now()) => esMultiGolpe(lee()?.visita) && esCriticoVisita(ahora),
    pintaDebil,
    avisoCritico: (granoTxt) => plantilla(tx().puntoDebil, { n: granoTxt }),
    desmonta() {
      climateUI.desmonta();
      decreesUI.desmonta();
      modsUI.desmonta();
      relicsUI.desmonta();
      hybridsUI.desmonta();
      steelPathUI.desmonta();
      helpUI.desmonta();
      relicScanner.desmonta();
      vistaModal?.cerrar();
      vistaModal = null;
      document.removeEventListener("visibilitychange", alVisibilidad);
      raiz.classList.remove("arz-pausada", "arz-enfoque");
    },
  };
}
