import {
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_CLIENT_ID_WEB,
  GOOGLE_CLIENT_ID_DESKTOP,
} from "../config.js";
import { googleEnLanzador, pideGoogleAlLanzador } from "./launcher.repository.js";

const CLAVE_TOKEN = "vs_drive_token";
const MARGEN_CADUCIDAD_MS = 30_000;
const TIMEOUT_REVOCAR_MS = 10_000;
const GIS_SRC = "https://accounts.google.com/gsi/client";

export function clienteIdGoogle({
  escritorio = googleEnLanzador(),
  webId = GOOGLE_CLIENT_ID_WEB,
  desktopId = GOOGLE_CLIENT_ID_DESKTOP,
} = {}) {
  const id = escritorio ? desktopId : webId;
  return typeof id === "string" ? id.trim() : "";
}

export function tienePermisoDrive(respuesta, oauth2 = globalThis.google?.accounts?.oauth2) {
  if (!respuesta) return false;
  if (typeof oauth2?.hasGrantedAllScopes === "function") {
    return Boolean(oauth2.hasGrantedAllScopes(respuesta, GOOGLE_DRIVE_SCOPE));
  }
  return String(respuesta.scope || "").split(/\s+/).includes(GOOGLE_DRIVE_SCOPE);
}

let cargaGis = null;

function cargaScriptGis(doc = globalThis.document) {
  if (globalThis.google?.accounts?.oauth2?.initTokenClient) return Promise.resolve(true);
  if (!doc?.head) return Promise.resolve(false);
  cargaGis ||= new Promise((resolve) => {
    const script = doc.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(globalThis.google?.accounts?.oauth2?.initTokenClient));
    script.onerror = () => {
      cargaGis = null;
      resolve(false);
    };
    doc.head.appendChild(script);
  });
  return cargaGis;
}

export function creaAuthDrive({
  escritorio = googleEnLanzador(),
  webId = GOOGLE_CLIENT_ID_WEB,
  desktopId = GOOGLE_CLIENT_ID_DESKTOP,
  session = () => globalThis.sessionStorage,
  ahora = () => Date.now(),
  cargaGisFn = cargaScriptGis,
  oauth2De = () => globalThis.google?.accounts?.oauth2,
  pideEscritorio = pideGoogleAlLanzador,
  revokeTimeoutMs = TIMEOUT_REVOCAR_MS,
} = {}) {
  const clientId = () => clienteIdGoogle({ escritorio, webId, desktopId });
  let tokenMemoria = null;

  const leeGuardado = () => {
    if (tokenMemoria && tokenMemoria.expiresAt > ahora() + MARGEN_CADUCIDAD_MS) {
      return tokenMemoria;
    }
    if (escritorio) return null;
    try {
      const crudo = session()?.getItem(CLAVE_TOKEN);
      if (!crudo) return null;
      const d = JSON.parse(crudo);
      if (typeof d?.accessToken === "string" && d.accessToken && Number.isFinite(d.expiresAt)) {
        if (d.expiresAt > ahora() + MARGEN_CADUCIDAD_MS) {
          tokenMemoria = { accessToken: d.accessToken, expiresAt: d.expiresAt };
          return tokenMemoria;
        }
        session()?.removeItem(CLAVE_TOKEN);
      }
    } catch (e) {
      console.warn("[drive-auth] lectura de sesión fallida:", e?.name || "error");
    }
    return null;
  };

  const guardaToken = (accessToken, expiresAt) => {
    tokenMemoria = { accessToken, expiresAt };
    if (escritorio) return;
    try {
      session()?.setItem(CLAVE_TOKEN, JSON.stringify(tokenMemoria));
    } catch (e) {
      console.warn("[drive-auth] no se pudo guardar el token en sesión:", e);
    }
  };

  const limpiaToken = () => {
    tokenMemoria = null;
    if (escritorio) return;
    try {
      session()?.removeItem(CLAVE_TOKEN);
    } catch (e) {
      console.warn("[drive-auth] no se pudo limpiar el token de sesión:", e);
    }
  };

  return {
    disponible: () => Boolean(clientId()),
    esEscritorio: () => Boolean(escritorio),

    tokenVigente() {
      return leeGuardado()?.accessToken || null;
    },

    async conectar() {
      const id = clientId();
      if (!id) return { ok: false, motivo: "no_configurado" };
      if (escritorio) {
        const res = await pideEscritorio("conectar", { clientId: id });
        if (!res?.ok || !res.accessToken) {
          return { ok: false, motivo: res?.error === "missing_scope" ? "sin_permiso" : "error" };
        }
        guardaToken(res.accessToken, res.expiresAt);
        return { ok: true, accessToken: res.accessToken, expiresAt: res.expiresAt };
      }
      const listo = await cargaGisFn();
      const oauth2 = oauth2De();
      if (!listo || typeof oauth2?.initTokenClient !== "function") {
        return { ok: false, motivo: "error" };
      }
      return new Promise((resolve) => {
        let resuelto = false;
        const acaba = (val) => {
          if (resuelto) return;
          resuelto = true;
          resolve(val);
        };
        const cliente = oauth2.initTokenClient({
          client_id: id,
          scope: GOOGLE_DRIVE_SCOPE,
          callback: (resp) => {
            if (!resp || resp.error || !resp.access_token) {
              acaba({ ok: false, motivo: "error" });
              return;
            }
            if (!tienePermisoDrive(resp, oauth2)) {
              acaba({ ok: false, motivo: "sin_permiso" });
              return;
            }
            const expiresAt = ahora() + Math.max(60, Number(resp.expires_in) || 3600) * 1000;
            guardaToken(resp.access_token, expiresAt);
            acaba({ ok: true, accessToken: resp.access_token, expiresAt });
          },
          error_callback: () => acaba({ ok: false, motivo: "error" }),
        });
        cliente.requestAccessToken({ prompt: "select_account" });
      });
    },

    async renovar() {
      const id = clientId();
      if (!id) return { ok: false, motivo: "no_configurado" };
      const vigente = leeGuardado();
      if (vigente) return { ok: true, ...vigente };
      if (!escritorio) {
        limpiaToken();
        return { ok: false, motivo: "reconectar" };
      }
      const res = await pideEscritorio("renovar", { clientId: id });
      if (res?.ok && res.accessToken) {
        guardaToken(res.accessToken, res.expiresAt);
        return { ok: true, accessToken: res.accessToken, expiresAt: res.expiresAt };
      }
      limpiaToken();
      return { ok: false, motivo: res?.error === "network" ? "red" : "reconectar" };
    },

    async tieneSesionGuardada() {
      if (!clientId()) return false;
      if (leeGuardado()) return true;
      if (!escritorio) return false;
      const res = await pideEscritorio("estado", {});
      return Boolean(res?.guardado);
    },

    invalidaToken() {
      limpiaToken();
    },

    async desconectar({ revocar = false } = {}) {
      const previo = leeGuardado()?.accessToken || null;
      limpiaToken();
      if (escritorio) {
        const res = await pideEscritorio("desconectar", { revocar }).catch((e) => {
          console.warn("[drive-auth] desconectar:", e?.name || "error");
          return null;
        });
        return { revocado: Boolean(revocar && res?.ok && res?.revocado) };
      }
      if (!revocar || !previo) return { revocado: false };
      await cargaGisFn();
      const oauth2 = oauth2De();
      if (typeof oauth2?.revoke !== "function") return { revocado: false };
      const revocado = await new Promise((resolve) => {
        let resuelto = false;
        const acaba = (val) => {
          if (resuelto) return;
          resuelto = true;
          clearTimeout(timer);
          resolve(val);
        };
        const timer = setTimeout(() => acaba(false), revokeTimeoutMs);
        try {
          oauth2.revoke(previo, (resp) => acaba(Boolean(resp?.successful) && !resp?.error));
        } catch (e) {
          console.warn("[drive-auth] revocar:", e?.name || "error");
          acaba(false);
        }
      });
      return { revocado };
    },
  };
}
