import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { optionalSource } from "./_helpers/optional-source.mjs";

const apiSrc = readFileSync(
  fileURLToPath(new URL("../deploy/js/repositories/api.repository.js", import.meta.url)),
  "utf8",
);
const { src: workerSrc, test } = optionalSource(new URL("../worker-code.js", import.meta.url));

function bodyOf(src, signature) {
  const start = src.indexOf(signature);
  if (start === -1) return "";
  let p = src.indexOf("(", start);
  let parens = 0;
  while (p < src.length) {
    if (src[p] === "(") parens++;
    else if (src[p] === ")") { parens--; if (!parens) break; }
    p++;
  }
  const open = src.indexOf("{", p);
  let depth = 0, i = open;
  while (i < src.length) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (!depth) break; }
    i++;
  }
  return src.slice(open, i);
}

const ROTATING = [
  "getActiveBounties",
  "getActiveFissures",
  "getArbitration",
  "getLichWeapons",
];

const LIVE = ["getServerTime"];

test("fetchRotating revalida siempre contra el servidor", () => {
  const sig = apiSrc.match(/async function fetchRotating\([^)]*\)/)?.[0] || "";
  const fn = bodyOf(apiSrc, "async function fetchRotating");
  assert.ok(fn, "falta el helper fetchRotating");
  assert.match(
    sig,
    /cache\s*=\s*["']no-cache["']/,
    "sin no-cache por defecto el navegador responde con su copia de 5h sin salir a la red",
  );
  assert.match(
    fn,
    /cache:\s*force\s*\?\s*["']no-cache["']\s*:\s*cache/,
    "fetchRotating debe pasar cache al fetch y forzar no-cache con force",
  );
});

test("fetchRotating estrena clave de caché cuando se fuerza", () => {
  const fn = bodyOf(apiSrc, "async function fetchRotating");
  assert.ok(
    /if\s*\(force\)\s*url\s*\+=\s*`&_cb=\$\{Date\.now\(\)\}`/.test(fn),
    "el edge sigue sirviendo stale durante su swr justo cuando se acaba de rotar",
  );
});

test("fetchLive no deja guardar la respuesta en ninguna caché", () => {
  const fn = bodyOf(apiSrc, "async function fetchLive");
  assert.ok(fn, "falta el helper fetchLive");
  assert.ok(
    /cache:\s*["']no-store["']/.test(fn),
    "no-cache no basta: aquí no hay copia que pueda valer ni para revalidar",
  );
});

for (const name of ROTATING) {
  test(`${name} pasa por fetchRotating`, () => {
    const fn = bodyOf(apiSrc, `export async function ${name}(force = false)`);
    assert.ok(fn, `${name} debe aceptar force`);
    assert.ok(
      /return fetchRotating\(/.test(fn),
      `${name} pide datos que rotan: un fetch a pelo cae en la copia de 5h del navegador`,
    );
    assert.ok(
      !/cache\s*:/.test(fn),
      `${name} rota en vivo: no debe desactivar no-cache`,
    );
  });
}

for (const name of LIVE) {
  test(`${name} pasa por fetchLive`, () => {
    const fn = bodyOf(apiSrc, `export async function ${name}(`);
    assert.ok(fn, `no se encuentra ${name}`);
    assert.ok(
      /return fetchLive\(/.test(fn),
      `${name} solo vale en el instante en que se pide`,
    );
  });
}

test("el perfil se revalida: quien lo consulta dos veces espera ver el cambio", () => {
  const fn = bodyOf(apiSrc, "export async function getProfileData");
  assert.ok(
    /cache:\s*["']no-cache["']/.test(fn),
    "el worker le pone ttl 300 justo porque cambia al jugar; 5h de caché lo congelan",
  );
});

test("las respuestas vivas del worker declaran no-store", () => {
  const fn = bodyOf(workerSrc, "    live(data, status = 200)");
  assert.ok(fn, "falta ResponseHelper.live");
  assert.ok(
    /"Cache-Control":\s*"no-store"/.test(fn),
    "json() tiene ttl mínimo 300 y swr 24h por defecto: para estos datos no hay ttl correcto",
  );
  for (const type of ["time"]) {
    assert.ok(
      /ResponseHelper\.live\(/.test(bodyOf(workerSrc, `async '${type}'`)),
      `${type} debe responder con live()`,
    );
  }
});
