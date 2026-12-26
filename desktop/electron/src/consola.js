import fs from "node:fs";

const MAX_BYTES = 5 * 1024 * 1024;
const ESPERA_MS = 10_000;
const TOPE_BYTES = 256 * 1024;

const esGrave = (nivel) => nivel === "warning" || nivel === "error" || nivel === 2 || nivel === 3;

export function creaRegistroConsola(ruta, { ahora = () => new Date(), max = MAX_BYTES, espera = ESPERA_MS, tope = TOPE_BYTES } = {}) {
  let fd = null;
  let escritos = 0;
  let pendientes = [];
  let pendBytes = 0;
  let temporizador = null;
  let conFallo = false;

  const abre = (rotar = false) => {
    fd = null;
    if (!rotar) {
      try { escritos = fs.statSync(ruta).size; } catch { escritos = 0; }
    }
    if (rotar || escritos > max) {
      try {
        fs.renameSync(ruta, `${ruta}.1`);
        escritos = 0;
      } catch {}
    }
    try { fd = fs.openSync(ruta, "a", 0o600); } catch { fd = null; }
    conFallo = fd === null;
  };

  const recorta = () => {
    while (pendBytes > tope && pendientes.length > 0) {
      pendBytes -= pendientes.shift().length;
    }
    if (pendientes.length === 0 && temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  };

  const consume = (bytes) => {
    let resto = bytes;
    while (resto > 0 && pendientes.length > 0) {
      if (pendientes[0].length <= resto) {
        resto -= pendientes[0].length;
        pendBytes -= pendientes[0].length;
        pendientes.shift();
      } else {
        pendientes[0] = pendientes[0].subarray(resto);
        pendBytes -= resto;
        resto = 0;
      }
    }
  };

  const arma = () => {
    if (temporizador !== null) return;
    temporizador = setTimeout(vuelca, espera);
    temporizador.unref?.();
  };

  const vuelca = () => {
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
    if (pendientes.length === 0) return;
    if (fd === null) abre();
    if (fd === null) {
      recorta();
      return;
    }
    const bloque = pendientes.length === 1 ? pendientes[0] : Buffer.concat(pendientes, pendBytes);
    if (escritos > 0 && escritos + bloque.length > max) {
      const previo = fd;
      fd = null;
      try { fs.closeSync(previo); } catch {}
      abre(true);
      if (fd === null) {
        recorta();
        return;
      }
    }
    let escrito = 0;
    let fallo = false;
    try {
      while (escrito < bloque.length) {
        const n = fs.writeSync(fd, bloque, escrito, bloque.length - escrito);
        if (!(n > 0)) {
          fallo = true;
          break;
        }
        escrito += n;
        escritos += n;
      }
    } catch {
      fallo = true;
    }
    if (!fallo) {
      pendientes = [];
      pendBytes = 0;
      conFallo = false;
      return;
    }
    if (escrito > 0) consume(escrito);
    conFallo = true;
    recorta();
  };

  abre();

  const anota = (nivel, texto) => {
    const buf = Buffer.from(`${ahora().toISOString()} ${nivel} ${String(texto ?? "").replace(/\r?\n/g, " | ")}\n`, "utf8");
    pendientes.push(buf);
    pendBytes += buf.length;
    if (esGrave(nivel) || (!conFallo && pendBytes >= tope)) {
      vuelca();
    } else {
      recorta();
    }
    if (pendientes.length > 0 && temporizador === null) arma();
  };

  return Object.assign(anota, { vuelca });
}
