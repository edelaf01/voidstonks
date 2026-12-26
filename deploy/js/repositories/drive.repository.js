const API_BASE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_BASE = "https://www.googleapis.com/upload/drive/v3/files";
const ABOUT_URL = "https://www.googleapis.com/drive/v3/about?fields=user/permissionId";
const MAX_BYTES = 1024 * 1024;
const TIMEOUT_MS = 20000;

const retryAfterDe = (res) => {
  const crudo = res?.headers?.get?.("Retry-After");
  if (!crudo) return 0;
  const seg = Number(crudo);
  return Number.isFinite(seg) && seg > 0 ? seg : 0;
};

export function creaClienteDrive({ fetch: fetchFn = globalThis.fetch, getToken } = {}) {
  async function pide(url, { method = "GET", headers = {}, body } = {}) {
    const token = await getToken();
    if (!token) return { ok: false, status: 401, retryAfter: 0, red: false };
    try {
      const res = await fetchFn(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...headers },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { ok: res.ok, status: res.status, retryAfter: retryAfterDe(res), red: false, res };
    } catch (e) {
      console.warn("[drive] error de red:", e?.name || "network");
      return { ok: false, status: 0, retryAfter: 0, red: true };
    }
  }

  return {
    async cuenta() {
      const r = await pide(ABOUT_URL);
      if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
      try {
        const body = await r.res.json();
        const id = typeof body?.user?.permissionId === "string" ? body.user.permissionId.trim() : "";
        if (!id) return { ok: false, status: 502, retryAfter: 0, red: false };
        return { ok: true, status: 200, id };
      } catch (e) {
        console.warn("[drive] cuenta ilegible:", e);
        return { ok: false, status: 502, retryAfter: 0, red: false };
      }
    },

    async listar(prefijo = "") {
      const archivos = [];
      let pageToken = "";
      for (let pagina = 0; pagina < 20; pagina++) {
        const params = new URLSearchParams({
          spaces: "appDataFolder",
          fields: "nextPageToken,files(id,name,modifiedTime,size)",
          pageSize: "100",
        });
        if (prefijo) params.set("q", `name contains '${prefijo.replaceAll("'", "\\'")}' and trashed = false`);
        if (pageToken) params.set("pageToken", pageToken);
        const r = await pide(`${API_BASE}?${params}`);
        if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
        let body;
        try {
          body = await r.res.json();
        } catch (e) {
          console.warn("[drive] respuesta de listado ilegible:", e);
          return { ok: false, status: 502, retryAfter: 0, red: false };
        }
        for (const f of Array.isArray(body?.files) ? body.files : []) {
          if (f?.id && typeof f.name === "string" && (!prefijo || f.name.startsWith(prefijo))) {
            archivos.push({
              id: f.id,
              name: f.name,
              modifiedTime: f.modifiedTime || "",
              size: Number(f.size) || 0,
            });
          }
        }
        if (!body?.nextPageToken) break;
        pageToken = body.nextPageToken;
      }
      return { ok: true, status: 200, archivos };
    },

    async meta(fileId) {
      const url = `${API_BASE}/${encodeURIComponent(fileId)}?fields=id,name,modifiedTime,size`;
      const r = await pide(url);
      if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
      try {
        const f = await r.res.json();
        return {
          ok: true,
          status: 200,
          archivo: {
            id: f.id || fileId,
            name: f.name || "",
            modifiedTime: f.modifiedTime || "",
            size: Number(f.size) || 0,
          },
        };
      } catch (e) {
        console.warn("[drive] metadatos ilegibles:", e);
        return { ok: false, status: 502, retryAfter: 0, red: false };
      }
    },

    async descargar(fileId) {
      const url = `${API_BASE}/${encodeURIComponent(fileId)}?alt=media`;
      const r = await pide(url);
      if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
      const longitud = Number(r.res.headers?.get?.("Content-Length"));
      if (Number.isFinite(longitud) && longitud > MAX_BYTES) {
        await Promise.resolve(r.res.body?.cancel?.()).catch((e) => console.warn("[drive] cancel:", e));
        return { ok: false, status: 413, demasiadoGrande: true, retryAfter: 0, red: false };
      }
      try {
        const texto = await r.res.text();
        if (new TextEncoder().encode(texto).byteLength > MAX_BYTES) {
          return { ok: false, status: 413, demasiadoGrande: true, retryAfter: 0, red: false };
        }
        return { ok: true, status: 200, texto };
      } catch (e) {
        console.warn("[drive] lectura fallida:", e);
        return { ok: false, status: 0, retryAfter: 0, red: true };
      }
    },

    async crear(nombre, texto) {
      const limite = `vs_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
      const meta = JSON.stringify({ name: nombre, parents: ["appDataFolder"] });
      const body =
        `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${texto}\r\n--${limite}--`;
      const r = await pide(`${UPLOAD_BASE}?uploadType=multipart&fields=id,name,modifiedTime`, {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${limite}` },
        body,
      });
      if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
      try {
        const f = await r.res.json();
        return { ok: true, status: 200, archivo: { id: f.id, name: f.name || nombre, modifiedTime: f.modifiedTime || "" } };
      } catch (e) {
        console.warn("[drive] respuesta de alta ilegible:", e);
        return { ok: false, status: 502, retryAfter: 0, red: false };
      }
    },

    async actualizar(fileId, texto) {
      const url = `${UPLOAD_BASE}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime`;
      const r = await pide(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: texto,
      });
      if (!r.ok) return { ok: false, status: r.status, retryAfter: r.retryAfter, red: r.red };
      try {
        const f = await r.res.json();
        return { ok: true, status: 200, archivo: { id: f.id || fileId, name: f.name || "", modifiedTime: f.modifiedTime || "" } };
      } catch (e) {
        console.warn("[drive] respuesta de actualización ilegible:", e);
        return { ok: false, status: 502, retryAfter: 0, red: false };
      }
    },

    async borrar(fileId) {
      const r = await pide(`${API_BASE}/${encodeURIComponent(fileId)}`, { method: "DELETE" });
      if (r.status === 404) return { ok: true, status: 404 };
      return { ok: r.ok, status: r.status, retryAfter: r.retryAfter, red: r.red };
    },
  };
}
