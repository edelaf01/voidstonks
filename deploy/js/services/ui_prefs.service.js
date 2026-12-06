export function leePref(clave, siFalla = null) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return siFalla;
  }
}

export function guardaPref(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch {}
}
