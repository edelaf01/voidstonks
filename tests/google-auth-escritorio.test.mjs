import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { GOOGLE_CLIENT_ID_DESKTOP as CLIENTE_CONFIG } from "../deploy/js/config.js";
import { creaCredenciales } from "../desktop/electron/src/credenciales.js";
import {
  creaGoogleAuth,
  creaPkce,
  GOOGLE_CLIENT_ID_DESKTOP as CLIENTE_ESCRITORIO,
  leeSecretoGoogle,
  normalizaRefreshGoogle,
} from "../desktop/electron/src/google_auth.js";

const cifradoFalso = (disponible = true) => ({
  disponible: () => disponible,
  cifra: (t) => Buffer.from(`enc:${Buffer.from(t).toString("base64")}`),
  descifra: (d) => Buffer.from(Buffer.from(d).toString("utf8").slice(4), "base64").toString("utf8"),
});

const discoMemoria = () => {
  const m = new Map();
  return {
    m,
    leeFichero: async (r) => {
      if (!m.has(r)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      return m.get(r);
    },
    escribeFichero: async (r, d) => m.set(r, d),
    renombra: async (de, a) => { m.set(a, m.get(de)); m.delete(de); },
    borraFichero: async (r) => m.delete(r),
  };
};

test("PKCE S256 genera challenge que coincide con SHA-256 del verifier y state válido", () => {
  const { verifier, challenge, state } = creaPkce();
  assert.ok(verifier.length >= 43);
  assert.ok(state.length >= 32);
  const esperado = createHash("sha256").update(verifier).digest("base64url");
  assert.equal(challenge, esperado);
});

test("el ID de cliente de escritorio coincide entre config.js y el proceso principal", () => {
  assert.equal(CLIENTE_ESCRITORIO, CLIENTE_CONFIG);
  assert.ok(CLIENTE_ESCRITORIO.length > 0);
  const mainSrc = readFileSync(new URL("../desktop/electron/src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /clientId:\s*GOOGLE_CLIENT_ID_DESKTOP/);
});

test("escritorio completa OAuth en 127.0.0.1 con PKCE, cifra el refresh token, ignora el clientId de la página y no expone el refresh", async () => {
  const disco = discoMemoria();
  const credenciales = creaCredenciales({
    ruta: "/tmp/google-drive.bin",
    cifrado: cifradoFalso(true),
    ...disco,
    normaliza: normalizaRefreshGoogle,
  });
  let urlAbierta = null;
  let cuerpoCanje = null;
  const auth = creaGoogleAuth({
    clientId: "cliente-desktop.apps.googleusercontent.com",
    credenciales,
    leeSecreto: () => leeSecretoGoogle("/x/google-escritorio.json", async () => JSON.stringify({ installed: { client_secret: "sec-prueba" } })),
    ahora: () => 1_700_000_000_000,
    abreExterno: (url) => {
      urlAbierta = new URL(url);
      const retorno = new URL(urlAbierta.searchParams.get("redirect_uri"));
      retorno.searchParams.set("code", "codigo-prueba");
      retorno.searchParams.set("state", urlAbierta.searchParams.get("state"));
      globalThis.fetch(retorno).catch((e) => console.warn("[test]", e));
    },
    fetch: async (url, init) => {
      cuerpoCanje = new URLSearchParams(init.body);
      return new Response(JSON.stringify({
        access_token: "acc-123",
        expires_in: 3600,
        refresh_token: "ref-secreto",
        scope: "https://www.googleapis.com/auth/drive.appdata",
      }), { status: 200 });
    },
  });

  const res = await auth.ejecuta("conectar", { clientId: "cliente-ajeno.apps.googleusercontent.com" }, "es");
  assert.equal(res.ok, true);
  assert.equal(res.accessToken, "acc-123");
  assert.equal("refreshToken" in res, false);
  assert.equal("refresh_token" in res, false);

  assert.equal(urlAbierta.searchParams.get("client_id"), "cliente-desktop.apps.googleusercontent.com");
  assert.equal(urlAbierta.searchParams.get("code_challenge_method"), "S256");
  assert.equal(cuerpoCanje.get("client_id"), "cliente-desktop.apps.googleusercontent.com");
  assert.equal(cuerpoCanje.get("client_secret"), "sec-prueba");
  const verifier = cuerpoCanje.get("code_verifier");
  assert.equal(
    createHash("sha256").update(verifier).digest("base64url"),
    urlAbierta.searchParams.get("code_challenge"),
  );
  assert.equal((await credenciales.lee()).refreshToken, "ref-secreto");

  const ren = await auth.ejecuta("renovar", { clientId: "cliente-ajeno.apps.googleusercontent.com" });
  assert.equal(ren.ok, true);
  assert.equal(ren.accessToken, "acc-123");
  assert.equal(cuerpoCanje.get("client_id"), "cliente-desktop.apps.googleusercontent.com");
  assert.equal(cuerpoCanje.get("grant_type"), "refresh_token");
  assert.equal(cuerpoCanje.get("client_secret"), "sec-prueba");
});

test("solo invalid_grant borra el acceso guardado y desconectar informa revocado con precisión", async (t) => {
  t.mock.method(console, "warn", () => {});
  const credenciales = creaCredenciales({
    ruta: "/tmp/google-drive.bin",
    cifrado: cifradoFalso(true),
    ...discoMemoria(),
    normaliza: normalizaRefreshGoogle,
  });
  await credenciales.guarda({ refreshToken: "ref-1" });
  const llamadas = [];
  let respuesta = { status: 400, error: "invalid_client" };
  let fallaRed = false;
  const auth = creaGoogleAuth({
    clientId: "cliente-desktop.apps.googleusercontent.com",
    credenciales,
    abreExterno: () => {},
    fetch: async (url) => {
      llamadas.push(url);
      if (fallaRed) throw new TypeError("offline");
      return new Response(JSON.stringify({ error: respuesta.error }), { status: respuesta.status });
    },
  });
  const renueva = () => auth.ejecuta("renovar", {});

  assert.equal((await renueva()).error, "reconnect");
  respuesta = { status: 429, error: "rate_limit" };
  assert.equal((await renueva()).error, "network");
  assert.equal((await credenciales.lee()).refreshToken, "ref-1");

  respuesta = { status: 400, error: "invalid_grant" };
  await renueva();
  assert.equal(await credenciales.lee(), null);

  await credenciales.guarda({ refreshToken: "ref-2" });
  llamadas.length = 0;
  assert.deepEqual(await auth.ejecuta("desconectar", { revocar: false }), { ok: true, revocado: false });
  assert.equal(llamadas.length, 0);
  assert.equal(await credenciales.lee(), null);

  await credenciales.guarda({ refreshToken: "ref-3" });
  fallaRed = true;
  assert.deepEqual(await auth.ejecuta("desconectar", { revocar: true }), { ok: true, revocado: false });
  assert.equal(await credenciales.lee(), null);
  fallaRed = false;

  await credenciales.guarda({ refreshToken: "ref-4" });
  respuesta = { status: 500, error: "server_error" };
  assert.deepEqual(await auth.ejecuta("desconectar", { revocar: true }), { ok: true, revocado: false });
  assert.equal(await credenciales.lee(), null);

  await credenciales.guarda({ refreshToken: "ref-5" });
  respuesta = { status: 400, error: "invalid_token" };
  assert.deepEqual(await auth.ejecuta("desconectar", { revocar: true }), { ok: true, revocado: true });
  assert.equal(await credenciales.lee(), null);

  await credenciales.guarda({ refreshToken: "ref-6" });
  respuesta = { status: 200, error: "" };
  assert.deepEqual(await auth.ejecuta("desconectar", { revocar: true }), { ok: true, revocado: true });
  assert.equal(await credenciales.lee(), null);
});

test("state falso responde 400 sin cancelar y la respuesta buena posterior funciona; sin cifrado queda solo en memoria", async () => {
  const disco = discoMemoria();
  const credenciales = creaCredenciales({
    ruta: "/tmp/google-drive.bin",
    cifrado: cifradoFalso(false),
    ...disco,
    normaliza: normalizaRefreshGoogle,
  });
  let llamadasToken = 0;
  let estadoFalsoStatus = null;
  let codigoCanjeado = null;
  const auth = creaGoogleAuth({
    clientId: "cliente-desktop.apps.googleusercontent.com",
    credenciales,
    abreExterno: (url) => {
      const u = new URL(url);
      const malo = new URL(u.searchParams.get("redirect_uri"));
      malo.searchParams.set("code", "codigo-falso");
      malo.searchParams.set("state", "estado-distinto");
      const bueno = new URL(u.searchParams.get("redirect_uri"));
      bueno.searchParams.set("code", "codigo-bueno");
      bueno.searchParams.set("state", u.searchParams.get("state"));
      globalThis.fetch(malo)
        .then((r) => {
          estadoFalsoStatus = r.status;
          return globalThis.fetch(bueno);
        })
        .catch((e) => console.warn("[test]", e));
    },
    fetch: async (_url, init) => {
      llamadasToken++;
      codigoCanjeado = new URLSearchParams(init.body).get("code");
      return new Response(JSON.stringify({
        access_token: "acc-mem",
        expires_in: 3600,
        refresh_token: "ref-mem",
        scope: "https://www.googleapis.com/auth/drive.appdata",
      }), { status: 200 });
    },
  });

  const ok = await auth.ejecuta("conectar", {}, "es");
  assert.equal(estadoFalsoStatus, 400);
  assert.equal(ok.ok, true);
  assert.equal(ok.accessToken, "acc-mem");
  assert.equal(llamadasToken, 1);
  assert.equal(codigoCanjeado, "codigo-bueno");
  assert.equal(disco.m.size, 0);
  const est = await auth.ejecuta("estado", {});
  assert.deepEqual(est, { guardado: true, cifrado: false });
});
