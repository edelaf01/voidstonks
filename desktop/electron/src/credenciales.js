import { readFile, writeFile, rename, rm } from "node:fs/promises";

const LINUX_SIN_LLAVERO = new Set(["basic_text", "unknown"]);
const PLATAFORMAS = new Set(["pc", "ps4", "xbox", "switch", "mobile"]);

export function cifradoDeElectron(safeStorage, plataforma = process.platform) {
  return {
    disponible: () => {
      try {
        if (!safeStorage.isEncryptionAvailable()) return false;
        return plataforma !== "linux" || !LINUX_SIN_LLAVERO.has(safeStorage.getSelectedStorageBackend());
      } catch {
        return false;
      }
    },
    cifra: (texto) => safeStorage.encryptString(texto),
    descifra: (datos) => safeStorage.decryptString(datos)
  };
}

const validas = (d) =>
  !!d && typeof d === "object" &&
  typeof d.email === "string" && d.email.length > 0 && d.email.length <= 254 &&
  typeof d.password === "string" && d.password.length > 0 && d.password.length <= 256 &&
  PLATAFORMAS.has(d.platform) &&
  (d.nombre === null || (typeof d.nombre === "string" && d.nombre.length <= 64));

const normalizaWfm = (datos) => {
  if (!datos || typeof datos !== "object") return null;
  const d = {
    email: datos.email,
    password: datos.password,
    platform: datos.platform,
    nombre: typeof datos.nombre === "string" ? datos.nombre.slice(0, 64) : null
  };
  return validas(d) ? d : null;
};

export function creaCredenciales({
  ruta,
  cifrado,
  leeFichero = readFile,
  escribeFichero = writeFile,
  renombra = rename,
  borraFichero = (r) => rm(r, { force: true }),
  normaliza = normalizaWfm
}) {
  const borra = () => borraFichero(ruta).catch(() => {});
  let secuencia = 0;
  return {
    disponible: () => cifrado.disponible(),
    async lee() {
      if (!cifrado.disponible()) return null;
      let bruto;
      try {
        bruto = await leeFichero(ruta);
      } catch {
        return null;
      }
      let texto;
      try {
        texto = cifrado.descifra(bruto);
      } catch {
        return null;
      }
      try {
        const d = normaliza(JSON.parse(texto));
        if (d) return d;
      } catch { }
      await borra();
      return null;
    },
    async guarda(datos) {
      const d = normaliza(datos);
      if (!cifrado.disponible() || !d) return false;
      const cifrados = cifrado.cifra(JSON.stringify(d));
      const temporal = `${ruta}.${process.pid}.${++secuencia}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      try {
        await escribeFichero(temporal, cifrados, { mode: 0o600 });
        await renombra(temporal, ruta);
      } catch (err) {
        await borraFichero(temporal).catch(() => {});
        throw err;
      }
      return true;
    },
    borra
  };
}
