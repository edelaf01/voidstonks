import http from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

export const GOOGLE_CLIENT_ID_DESKTOP = "846590462819-i4qcjqunq4mi8198mi4i5k5pvis65hcr.apps.googleusercontent.com";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const ESPERA_MAX_MS = 5 * 60 * 1000;
const TIMEOUT_RED_MS = 20_000;

const base64url = (buf) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

const igualesConstante = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

const tienePermiso = (scopeTexto, requerido = SCOPE) =>
  String(scopeTexto || "").split(/\s+/).includes(requerido);

export const normalizaRefreshGoogle = (datos) => {
  if (!datos || typeof datos !== "object") return null;
  if (typeof datos.refreshToken !== "string" || datos.refreshToken.length < 1 || datos.refreshToken.length > 4096) {
    return null;
  }
  return { refreshToken: datos.refreshToken };
};

export async function leeSecretoGoogle(ruta, leeFichero = readFile) {
  try {
    const secreto = JSON.parse(await leeFichero(ruta, "utf8"))?.installed?.client_secret;
    if (typeof secreto === "string") return secreto;
    console.warn("[google-auth] el fichero del cliente no es de escritorio");
  } catch (e) {
    console.warn("[google-auth] sin fichero del cliente:", e?.code || e?.name || "error");
  }
  return "";
}

export function creaPkce(bytesAzar = randomBytes) {
  const verifier = base64url(bytesAzar(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const state = base64url(bytesAzar(24));
  return { verifier, challenge, state };
}

const paginaRetorno = (ok, idioma) => {
  const es = idioma === "es";
  const texto = ok
    ? (es ? "Listo. Ya puedes volver a VoidStonks." : "Done. You can return to VoidStonks.")
    : (es ? "No se pudo completar el acceso. Puedes cerrar esta pestaña." : "Could not complete access. You can close this tab.");
  return `<!doctype html><html lang="${es ? "es" : "en"}"><head><meta charset="utf-8"><title>VoidStonks</title></head><body><p>${texto}</p></body></html>`;
};

export function creaGoogleAuth({
  clientId = "",
  fetch: fetchFn = globalThis.fetch,
  abreExterno,
  credenciales = null,
  leeSecreto = async () => "",
  ahora = Date.now,
  creaServidor = http.createServer,
  bytesAzar = randomBytes,
  esperaMaxMs = ESPERA_MAX_MS,
  authUrl = AUTH_URL,
  tokenUrl = TOKEN_URL,
  revokeUrl = REVOKE_URL,
  scope = SCOPE,
} = {}) {
  const idCliente = typeof clientId === "string" ? clientId.trim() : "";
  let refreshMemoria = null;
  let cancelaPendiente = null;

  const leeRefresh = async () => {
    if (refreshMemoria) return refreshMemoria;
    const guardado = credenciales ? await credenciales.lee() : null;
    if (guardado?.refreshToken) {
      refreshMemoria = guardado.refreshToken;
      return refreshMemoria;
    }
    return null;
  };

  const guardaRefresh = async (token) => {
    refreshMemoria = token;
    if (credenciales?.disponible()) {
      await credenciales.guarda({ refreshToken: token }).catch((e) => console.warn("[google-auth] guardar:", e?.code || "error"));
    }
  };

  const borraRefresh = async () => {
    refreshMemoria = null;
    if (credenciales) await credenciales.borra();
  };

  const canjea = async (params) => {
    const secreto = await leeSecreto();
    if (secreto) params.client_secret = secreto;
    try {
      const res = await fetchFn(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params).toString(),
        signal: AbortSignal.timeout(TIMEOUT_RED_MS),
      });
      let body = null;
      try {
        body = await res.json();
      } catch (e) {
        console.warn("[google-auth] respuesta no JSON:", e?.name || "parse");
      }
      return { ok: res.ok, status: res.status, body };
    } catch (e) {
      console.warn("[google-auth] red:", e?.name || "network");
      return { ok: false, status: 0, red: true, body: null };
    }
  };

  const esperaCodigo = ({ idioma }) => new Promise((resolve) => {
    if (cancelaPendiente) cancelaPendiente();
    const { verifier, challenge, state } = creaPkce(bytesAzar);
    let terminado = false;
    let timer = null;

    const servidor = creaServidor((req, res) => {
      if (req.method !== "GET") {
        res.writeHead(405, { Connection: "close" }).end();
        return;
      }
      let url;
      try {
        url = new URL(req.url, "http://127.0.0.1");
      } catch {
        res.writeHead(400, { Connection: "close" }).end();
        return;
      }
      if (url.pathname !== "/callback") {
        res.writeHead(404, { Connection: "close" }).end();
        return;
      }
      const estadoRecibido = url.searchParams.get("state");
      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      if (!igualesConstante(estadoRecibido, state)) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", Connection: "close" })
          .end(paginaRetorno(false, idioma));
        return;
      }
      if (error || !code) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" })
          .end(paginaRetorno(false, idioma));
        acaba({ ok: false, error: error ? "denied" : "no_code" });
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" })
        .end(paginaRetorno(true, idioma));
      acaba({ ok: true, code, verifier, redirectUri });
    });

    let redirectUri = "";

    const acaba = (resultado) => {
      if (terminado) return;
      terminado = true;
      if (timer) { clearTimeout(timer); timer = null; }
      if (cancelaPendiente === cancela) cancelaPendiente = null;
      servidor.close();
      resolve(resultado);
    };

    const cancela = () => acaba({ ok: false, error: "cancelled" });
    cancelaPendiente = cancela;

    servidor.once("error", () => acaba({ ok: false, error: "server" }));
    servidor.listen(0, "127.0.0.1", () => {
      const dir = servidor.address();
      if (!dir || typeof dir === "string") {
        acaba({ ok: false, error: "server" });
        return;
      }
      redirectUri = `http://127.0.0.1:${dir.port}/callback`;
      timer = setTimeout(() => acaba({ ok: false, error: "timeout" }), esperaMaxMs);
      const destino = new URL(authUrl);
      destino.searchParams.set("client_id", idCliente);
      destino.searchParams.set("redirect_uri", redirectUri);
      destino.searchParams.set("response_type", "code");
      destino.searchParams.set("scope", scope);
      destino.searchParams.set("code_challenge", challenge);
      destino.searchParams.set("code_challenge_method", "S256");
      destino.searchParams.set("state", state);
      destino.searchParams.set("access_type", "offline");
      destino.searchParams.set("prompt", "select_account consent");
      abreExterno(destino.toString());
    });
  });

  return {
    cancela() {
      if (cancelaPendiente) cancelaPendiente();
    },

    async ejecuta(accion, datos, idioma = "es") {
      const p = datos && typeof datos === "object" ? datos : {};
      if (accion === "estado") {
        const guardado = Boolean(await leeRefresh());
        return { guardado, cifrado: Boolean(credenciales?.disponible()) };
      }
      if (accion === "desconectar") {
        this.cancela();
        const token = await leeRefresh();
        await borraRefresh();
        let revocado = false;
        if (token && p.revocar === true) {
          try {
            const res = await fetchFn(revokeUrl, {
              method: "POST",
              headers: { "Content-Type": "application/x-www-form-urlencoded" },
              body: new URLSearchParams({ token }).toString(),
              signal: AbortSignal.timeout(TIMEOUT_RED_MS),
            });
            if (res.ok) {
              revocado = true;
            } else if (res.status === 400) {
              try {
                const body = await res.json();
                revocado = body?.error === "invalid_token";
              } catch (e) {
                console.warn("[google-auth] revocar no JSON:", e?.name || "parse");
              }
            }
          } catch (e) {
            console.warn("[google-auth] revocar:", e?.name || "network");
          }
        }
        return { ok: true, revocado };
      }

      if (!idCliente) return { ok: false, error: "invalid_client" };

      if (accion === "conectar") {
        const paso = await esperaCodigo({ idioma });
        if (!paso.ok) return paso;
        const r = await canjea({
          client_id: idCliente,
          code: paso.code,
          code_verifier: paso.verifier,
          grant_type: "authorization_code",
          redirect_uri: paso.redirectUri,
        });
        if (!r.ok || !r.body?.access_token) {
          return { ok: false, error: r.red || r.status >= 500 ? "network" : "token_error" };
        }
        if (!tienePermiso(r.body.scope, scope)) {
          return { ok: false, error: "missing_scope" };
        }
        if (typeof r.body.refresh_token === "string" && r.body.refresh_token) {
          await guardaRefresh(r.body.refresh_token);
        }
        const expiresAt = ahora() + Math.max(60, Number(r.body.expires_in) || 3600) * 1000;
        return { ok: true, accessToken: r.body.access_token, expiresAt };
      }

      if (accion === "renovar") {
        const refreshToken = await leeRefresh();
        if (!refreshToken) return { ok: false, error: "reconnect" };
        const r = await canjea({
          client_id: idCliente,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        });
        if (r.red || r.status === 429 || r.status >= 500) return { ok: false, error: "network" };
        if (!r.ok || !r.body?.access_token) {
          if (r.body?.error === "invalid_grant" && refreshMemoria === refreshToken) await borraRefresh();
          return { ok: false, error: "reconnect" };
        }
        if (r.body.scope && !tienePermiso(r.body.scope, scope)) {
          if (refreshMemoria === refreshToken) await borraRefresh();
          return { ok: false, error: "missing_scope" };
        }
        if (typeof r.body.refresh_token === "string" && r.body.refresh_token && refreshMemoria === refreshToken) {
          await guardaRefresh(r.body.refresh_token);
        }
        const expiresAt = ahora() + Math.max(60, Number(r.body.expires_in) || 3600) * 1000;
        return { ok: true, accessToken: r.body.access_token, expiresAt };
      }

      return { ok: false, error: "invalid_action" };
    },
  };
}
