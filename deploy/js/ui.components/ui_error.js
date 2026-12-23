import { escapeHTML } from "../utils/escape_html.js";

export function errorHtml(texto, reintentar, { pista = "", atributos = "", rol = "alert" } = {}) {
  const ayuda = pista ? `<small class="state-error-hint">${escapeHTML(pista)}</small>` : "";
  return `<div class="state-error" role="${rol}"><span class="warning-icon" aria-hidden="true">⚠</span><div class="state-error-msg"><strong>${escapeHTML(texto)}</strong>${ayuda}</div><button type="button" class="state-retry"${atributos ? ` ${atributos}` : ""}>${escapeHTML(reintentar)}</button></div>`;
}
