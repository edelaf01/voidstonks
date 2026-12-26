import { PREFIJO_ARCHIVO_INV } from "../../deploy/js/utils/inventory/sync_inventario.js";
import { PREFIJO_ARCHIVO_ARZ } from "../../deploy/js/utils/arrozal/sync_partida.js";

export function creaDriveSimulado({ cuenta = "cuenta-1" } = {}) {
  const archivos = new Map();
  let seq = 0;
  let tick = 1000;
  let cuentaActual = cuenta;
  const llamadas = [];
  const errores = [];
  const puertas = [];
  const puertasListado = [];
  const puertasCuenta = [];

  const sigResp = (tipo, detalle = {}) => {
    llamadas.push({ tipo, ...detalle });
    if (errores.length) return errores.shift();
    return null;
  };

  const creaPuerta = (lista) => {
    let abre;
    let llega;
    const abierta = new Promise((r) => { abre = r; });
    const enCurso = new Promise((r) => { llega = r; });
    lista.push({ llega, abierta });
    return { abre, enCurso };
  };

  const fetchSim = async (url, init = {}) => {
    const u = new URL(url);
    const method = init.method || "GET";
    const auth = init.headers?.Authorization || "";
    const err = sigResp(method, { path: u.pathname, query: u.search });
    if (err === "network") throw new TypeError("offline");
    if (err) {
      return new Response(JSON.stringify(err.body || {}), {
        status: err.status,
        headers: err.headers || { "Content-Type": "application/json" },
      });
    }
    if (!auth.startsWith("Bearer ")) return new Response("{}", { status: 401 });
    if (u.pathname === "/drive/v3/about" && method === "GET") {
      if (puertasCuenta.length) {
        const { llega, abierta } = puertasCuenta.shift();
        llega();
        await abierta;
      }
      const id = typeof cuentaActual === "function" ? cuentaActual() : cuentaActual;
      return new Response(JSON.stringify({ user: { permissionId: id } }), { status: 200 });
    }
    if (u.pathname === "/drive/v3/files" && method === "GET" && puertasListado.length) {
      const { llega, abierta } = puertasListado.shift();
      llega();
      await abierta;
    }
    if ((method === "POST" || method === "PATCH") && puertas.length) {
      const { llega, abierta } = puertas.shift();
      llega();
      await abierta;
    }

    if (u.pathname === "/drive/v3/files" && method === "GET") {
      const files = [...archivos.values()].map((f) => ({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime,
        size: String(Buffer.byteLength(f.texto, "utf8")),
      }));
      return new Response(JSON.stringify({ files }), { status: 200 });
    }
    if (u.pathname === "/upload/drive/v3/files" && method === "POST") {
      const partes = String(init.body || "").split("\r\n\r\n");
      const meta = JSON.parse(partes[1].split("\r\n--")[0]);
      const texto = partes[2].split("\r\n--")[0];
      const id = `f${++seq}`;
      const modifiedTime = new Date(tick += 1000).toISOString();
      archivos.set(id, { id, name: meta.name, texto, modifiedTime });
      return new Response(JSON.stringify({ id, name: meta.name, modifiedTime }), { status: 200 });
    }
    const m = /^\/(?:upload\/)?drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const f = archivos.get(id);
      if (method === "GET" && u.searchParams.get("alt") === "media") {
        if (!f) return new Response("{}", { status: 404 });
        return new Response(f.texto, {
          status: 200,
          headers: { "Content-Length": String(Buffer.byteLength(f.texto, "utf8")) },
        });
      }
      if (method === "GET") {
        if (!f) return new Response("{}", { status: 404 });
        return new Response(JSON.stringify({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime,
          size: String(Buffer.byteLength(f.texto, "utf8")),
        }), { status: 200 });
      }
      if (method === "PATCH") {
        if (!f) return new Response("{}", { status: 404 });
        f.texto = String(init.body || "");
        f.modifiedTime = new Date(tick += 1000).toISOString();
        return new Response(JSON.stringify({ id: f.id, name: f.name, modifiedTime: f.modifiedTime }), { status: 200 });
      }
      if (method === "DELETE") {
        archivos.delete(id);
        return new Response(null, { status: 204 });
      }
    }
    return new Response("{}", { status: 404 });
  };

  return {
    archivos,
    llamadas,
    inyectaError(e) { errores.push(e); },
    escrituras: () => llamadas.filter((l) => l.tipo === "PATCH" || l.tipo === "POST").length,
    copiaDe(id, prefijo = PREFIJO_ARCHIVO_INV) {
      const f = [...archivos.values()].find((a) => a.name === `${prefijo}${id}.json`);
      return f ? JSON.parse(f.texto) : null;
    },
    copiaArrozalDe(id) {
      const f = [...archivos.values()].find((a) => a.name === `${PREFIJO_ARCHIVO_ARZ}${id}.json`);
      return f ? JSON.parse(f.texto) : null;
    },
    retenSubida: () => creaPuerta(puertas),
    retenListado: () => creaPuerta(puertasListado),
    retenCuenta: () => creaPuerta(puertasCuenta),
    ponCuenta(id) { cuentaActual = id; },
    cuenta() { return typeof cuentaActual === "function" ? cuentaActual() : cuentaActual; },
    ponArchivo(name, texto) {
      const id = `f${++seq}`;
      const modifiedTime = new Date(tick += 1000).toISOString();
      archivos.set(id, { id, name, texto, modifiedTime });
      return id;
    },
    fetch: fetchSim,
  };
}

export function creaLocksSimulados() {
  let cola = Promise.resolve();
  return {
    request(_nombre, fn) {
      const turno = cola.then(fn);
      cola = turno.catch(() => {});
      return turno;
    },
  };
}
