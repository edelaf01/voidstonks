import http from "node:http";
import https from "node:https";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, createReadStream, statSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { X509Certificate } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = import.meta.dirname;
const LOCAL = path.join(AQUI, "local");
const OCR = path.resolve(AQUI, "../../deploy/assets/ocr");
const PUERTO_HTTPS = 8443;
const PUERTO_CABLE = 8080;
const DIAS = 30;
const HORAS_MAX = 4;
const PID = path.join(LOCAL, "servidor.pid");
const REGISTRO = path.join(LOCAL, "servidor.log");
const CLAVE = path.join(LOCAL, "servidor.key");
const CERT = path.join(LOCAL, "servidor.crt");
const AUTORIDAD = path.join(LOCAL, "autoridad.crt");

const FICHEROS = {
    "/": [path.join(AQUI, "index.html"), "text/html; charset=utf-8"],
    "/estilo.css": [path.join(AQUI, "estilo.css"), "text/css; charset=utf-8"],
    "/app.js": [path.join(AQUI, "app.js"), "text/javascript; charset=utf-8"],
    "/lectura.js": [path.join(AQUI, "lectura.js"), "text/javascript; charset=utf-8"],
    "/motor.worker.js": [path.join(AQUI, "motor.worker.js"), "text/javascript; charset=utf-8"],
    "/catalogo.json": [path.join(AQUI, "catalogo.json"), "application/json"],
    "/certificado.crt": [AUTORIDAD, "application/x-x509-ca-cert"],
    "/modelos/det.ort": [path.join(OCR, "PP-OCRv6_tiny_det.ort"), "application/octet-stream"],
    "/modelos/rec.ort": [path.join(OCR, "PP-OCRv6_tiny_rec.ort"), "application/octet-stream"],
    "/modelos/dict.txt": [path.join(OCR, "ppocrv6_tiny_dict.txt"), "text/plain; charset=utf-8"],
};

const MOTOR = "https://esm.sh https://cdn.jsdelivr.net";
const CABECERAS = {
    "content-security-policy": [
        "default-src 'none'",
        `script-src 'self' 'wasm-unsafe-eval' ${MOTOR}`,
        `connect-src 'self' ${MOTOR}`,
        "worker-src 'self'",
        "style-src 'self'",
        "img-src 'self' blob:",
        "media-src 'self' blob:",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].join("; "),
    "permissions-policy": "camera=(self), microphone=(), geolocation=()",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
};

function ipLocal() {
    const redes = Object.entries(networkInterfaces())
        .filter(([nombre]) => !/^(docker|podman|veth|virbr|br-|tun|tap|wg|tailscale)/.test(nombre))
        .flatMap(([, lista]) => lista)
        .filter((r) => r.family === "IPv4" && !r.internal && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(r.address));
    return redes[0]?.address ?? null;
}

function openssl(...args) {
    const r = spawnSync("openssl", args, { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`openssl ${args[0]}: ${r.stderr || r.error}`);
}

function certificadoSirve(ip) {
    if (![CLAVE, CERT, AUTORIDAD].every(existsSync)) return false;
    const c = new X509Certificate(readFileSync(CERT));
    return c.checkIP(ip) !== undefined && new Date(c.validTo).getTime() > Date.now() + 86400000;
}

function creaCertificado(ip) {
    const claveAut = path.join(LOCAL, "autoridad.key");
    const peticion = path.join(LOCAL, "servidor.csr");
    const extras = path.join(LOCAL, "servidor.ext");
    try {
        openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", String(DIAS), "-keyout", claveAut, "-out", AUTORIDAD,
            "-subj", "/CN=Prueba de camara VoidStonks", "-addext", "keyUsage=critical,keyCertSign");
        openssl("req", "-newkey", "rsa:2048", "-nodes", "-sha256", "-keyout", CLAVE, "-out", peticion, "-subj", `/CN=${ip}`);
        writeFileSync(extras, `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:${ip}\n`);
        openssl("x509", "-req", "-sha256", "-days", String(DIAS), "-in", peticion, "-CA", AUTORIDAD, "-CAkey", claveAut, "-CAcreateserial", "-extfile", extras, "-out", CERT);
    } finally {
        for (const f of [claveAut, peticion, extras, path.join(LOCAL, "autoridad.srl")]) rmSync(f, { force: true });
    }
}

function atiende(req, res) {
    const ruta = (req.url || "/").split("?")[0];
    const entrada = Object.hasOwn(FICHEROS, ruta) ? FICHEROS[ruta] : null;
    if (!entrada || !["GET", "HEAD"].includes(req.method)) {
        res.writeHead(entrada ? 405 : 404, CABECERAS).end();
        return;
    }
    const [fichero, tipo] = entrada;
    let tam;
    try {
        tam = statSync(fichero).size;
    } catch {
        res.writeHead(404, CABECERAS).end();
        return;
    }
    res.writeHead(200, {
        ...CABECERAS,
        "content-type": tipo,
        "content-length": tam,
        "cache-control": ruta.startsWith("/modelos/") ? "private, max-age=86400" : "no-store",
    });
    if (req.method === "HEAD") { res.end(); return; }
    createReadStream(fichero).on("error", () => res.destroy()).pipe(res);
}

function sirve(ip) {
    const cae = (e) => { console.error(e.message); process.exit(1); };
    https.createServer({ key: readFileSync(CLAVE), cert: readFileSync(CERT) }, atiende).on("error", cae).listen(PUERTO_HTTPS, ip);
    http.createServer(atiende).on("error", cae).listen(PUERTO_CABLE, "127.0.0.1");
    setTimeout(() => process.exit(0), HORAS_MAX * 3600000);
    for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
    process.on("exit", () => { if (pidVivo() === process.pid) rmSync(PID, { force: true }); });
}

function pidVivo() {
    if (!existsSync(PID)) return null;
    const pid = Number(readFileSync(PID, "utf8"));
    if (!Number.isInteger(pid) || pid <= 1) return null;
    try {
        const orden = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
        return orden.includes(fileURLToPath(import.meta.url)) && orden.includes("sirve") ? pid : null;
    } catch {
        return null;
    }
}

async function arranca() {
    const ip = ipLocal();
    if (!ip) { console.error("No encuentro la red local. Conecta el ordenador a la misma wifi que el móvil."); process.exit(1); }
    if (pidVivo()) { console.log("Ya había un servidor de la prueba; lo reinicio."); await para(); }
    mkdirSync(LOCAL, { recursive: true, mode: 0o700 });
    process.umask(0o077);
    if (!certificadoSirve(ip)) creaCertificado(ip);
    const log = openSync(REGISTRO, "w");
    const hijo = spawn(process.execPath, [fileURLToPath(import.meta.url), "sirve", ip], { detached: true, stdio: ["ignore", log, log] });
    writeFileSync(PID, String(hijo.pid));
    const fallo = await Promise.race([
        new Promise((r) => hijo.on("exit", () => r(true))),
        new Promise((r) => setTimeout(() => r(false), 800)),
    ]);
    if (fallo) { console.error(`No ha arrancado: ${readFileSync(REGISTRO, "utf8").trim()}`); process.exit(1); }
    hijo.unref();
    console.log(`Servidor en marcha. Se apaga solo a las ${HORAS_MAX} horas.

  Por wifi (iPhone o Android):   https://${ip}:${PUERTO_HTTPS}
  Por cable (solo Android):      http://localhost:${PUERTO_CABLE}  (mira LEEME.md)

Para pararlo: node informes/prueba-camara/servidor.mjs parar`);
}

async function para() {
    const pid = pidVivo();
    if (!pid) { rmSync(PID, { force: true }); console.log("No hay ningún servidor de la prueba en marcha."); return; }
    process.kill(pid, "SIGTERM");
    for (let i = 0; i < 30 && pidVivo(); i++) await new Promise((r) => setTimeout(r, 100));
    console.log(pidVivo() ? "El servidor no se ha parado." : "Servidor parado.");
}

const orden = process.argv[2];
if (orden === "arrancar") await arranca();
else if (orden === "parar") await para();
else if (orden === "sirve") sirve(process.argv[3]);
else console.log("Uso: node informes/prueba-camara/servidor.mjs arrancar | parar");
