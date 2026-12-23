export function copiaPorSeleccion(texto) {
  const doc = globalThis.document;
  if (!doc?.body || doc.hasFocus?.() === false) return false;
  const area = doc.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  doc.body.appendChild(area);
  area.select();
  area.setSelectionRange?.(0, texto.length);
  try {
    return doc.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

export const portapapeles = {
  async copia(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return "clipboard";
    } catch {
      return copiaPorSeleccion(texto) ? "clipboard" : "failed";
    }
  },
};
