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

export function yaEnEstaVisita(clave) {
  try {
    return sessionStorage.getItem(clave) !== null;
  } catch {
    return false;
  }
}

export function anotaEnEstaVisita(clave) {
  try {
    sessionStorage.setItem(clave, "1");
  } catch (error) {
    console.warn("[prefs]", error);
  }
}
