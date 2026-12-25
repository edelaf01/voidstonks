import { state } from "../state.js";
import { ARROZAL_LOGROS_TEXTS } from "../assets/arrozal_logros_texts.js";
import { ARROZAL_TITULARES } from "../assets/arrozal_titulares_texts.js";
import { daLogros, MEDIDAS, tramoDeLuz } from "../utils/arrozal/logros.js";
import { luzDelLoto } from "../utils/arrozal/mejoras.js";
import { LOGROS, TITULAR } from "../utils/arrozal/reglas.js";
import { cobraTitular, premioTitular, sorteaTitular } from "../utils/arrozal/titulares.js";
import { fmtNumero } from "../utils/formato.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { boton, escribe, grano, icono, parte } from "./ui_arrozal_tienda.js";
import { creaNodo } from "./ui_ventana.js";

const textos = () => ARROZAL_LOGROS_TEXTS[state.currentLang] ?? ARROZAL_LOGROS_TEXTS.es;

export function creaLoto({ caja, lee, di, alCambiar }) {
  const titular = boton("arz-titular hidden", "titular", cobra);
  const presenta = creaNodo("span", "arz-presenta");
  presenta.setAttribute("aria-hidden", "true");
  presenta.append(creaNodo("span"));
  const columna = creaNodo("span", "arz-noticia-col");
  const cadena = creaNodo("span", "arz-cadena");
  const letras = creaNodo("span", "arz-noticia-texto");
  columna.append(cadena, letras);
  const chapa = creaNodo("span", "arz-noticia-premio");
  const cantidad = creaNodo("span");
  chapa.append(icono("grano"), cantidad);
  titular.append(presenta, columna, chapa);
  let puesto = null;
  let queda = 0;
  let nuevos = [];

  function cobra() {
    const res = cobraTitular(lee());
    puesto.premiado = false;
    queda = 0;
    di(`+${grano(res.grano)}`);
    alCambiar(res);
  }

  function fila(id) {
    const t = textos();
    const e = lee();
    const { mide, meta } = LOGROS[id];
    const hecho = e.logros.includes(id);
    const li = creaNodo("li", hecho ? "" : "arz-por-ver");
    const lleva = hecho ? grano(meta) : `${grano(MEDIDAS[mide](e))}/${grano(meta)}`;
    li.append(creaNodo("span", "", t.nombres[id]), creaNodo("span", "arz-premio", `${t.medidas[mide]} ${lleva}`));
    return li;
  }

  function pasa(ms) {
    queda -= ms;
    const ganados = daLogros(lee());
    nuevos.push(...ganados);
    return ganados.length > 0;
  }

  function avisa() {
    if (!nuevos.length) return;
    const t = textos();
    const [primero, ...mas] = nuevos;
    nuevos = [];
    di(mas.length ? plantilla(t.varios, { n: fmtNumero(mas.length + 1), m: parte(luzDelLoto(lee())) }) : plantilla(t.nuevo, { n: t.nombres[primero] }));
  }

  function pinta(libre) {
    const e = lee();
    caja.dataset.luz = tramoDeLuz(e);
    titular.classList.toggle("hidden", !libre);
    if (!libre) return;
    if (!puesto || queda <= 0) {
      puesto = sorteaTitular(e, ARROZAL_TITULARES, puesto?.fila);
      queda = TITULAR.cadaMs;
    }
    titular.disabled = !puesto.premiado;
    escribe(cadena, textos().cadena);
    escribe(letras, puesto.fila[state.currentLang] ?? puesto.fila.es);
    escribe(cantidad, puesto.premiado ? `+${grano(premioTitular(e))}` : "");
  }

  function ficha() {
    const t = textos();
    const e = lee();
    const ids = Object.keys(LOGROS);
    const nodo = creaNodo("details", "arz-logros");
    const resumen = creaNodo("summary");
    const lista = creaNodo("ul", "arz-ficha-lista");
    resumen.append(
      creaNodo("strong", "", plantilla(t.luz, { n: parte(luzDelLoto(e)) })),
      creaNodo("span", "arz-premio", plantilla(t.cuenta, { n: fmtNumero(e.logros.length), m: fmtNumero(ids.length) })),
    );
    lista.append(...ids.map(fila));
    nodo.append(resumen, lista);
    return nodo;
  }

  function empieza() {
    nuevos = [];
    puesto = null;
  }

  return { titular, pasa, avisa, pinta, ficha, empieza };
}
