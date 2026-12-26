import { Catalogo, Seguimiento, cuantil, motivo } from "./lectura.js";

const $ = (id) => document.getElementById(id);
const ANCHO_LECTURA = 1600;
const AMPLIA_MAX = 3;
const FILA_PEQUENA = 700;
const PAUSA_MS = 60;
const ESPERA_LECTURA_MS = 30000;
const ESPERA_ARRANQUE_MS = 180000;
const SESION = "pruebaCamara.sesion";
const CIERRES = "pruebaCamara.cierres";
const CARGADO = "pruebaCamara.motorCargado";

const m = {
    modo: null, inicio: 0, activaMs: 0, desde: 0, motor: null, cargadoAntes: false, camaraMs: null, resolucion: null, filaPx: null,
    lecturas: [], hechas: 0, sinNombres: 0, webgpu: "comprobando", memoriaWeb: null, memoriaWebMax: null, memoriaMotor: null, calor: "", calorMin: null, fallos: [],
};
let catalogo = null, fechaPrecios = "";
let seguimiento = new Seguimiento();
let medio = null, pista = null, urlMedio = null, worker = null, siguienteId = 0;
let turno = 0, vista = { zoom: 1, dx: 0, dy: 0 }, bloqueo = null, reloj = null, cargando = null;
const pendientes = new Map();
const lienzo = document.createElement("canvas");
const mini = document.createElement("canvas");
mini.width = 128;
mini.height = 39;
const FIJA = { ancho: mini.width, alto: mini.height, gris: new Uint8Array(mini.width * mini.height) };

const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const guarda = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { apuntaFallo(`No se puede guardar el estado: ${e.name}`); } };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (ms) => (ms == null ? "sin datos" : `${(ms / 1000).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s`);
const mb = (b) => (b ? `${Math.round(b / 1048576)} MB` : "sin datos");

function apuntaFallo(texto) {
    if (m.fallos.at(-1) !== texto && m.fallos.length < 20) m.fallos.push(texto);
}

function avisa(texto) {
    $("aviso").textContent = texto || "";
    $("aviso").hidden = !texto;
    if (texto) apuntaFallo(texto);
}

function estado(texto) { if ($("estado").textContent !== texto) $("estado").textContent = texto; }

function navegador() {
    const ua = navigator.userAgent;
    const iphone = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const saca = (r) => ua.match(r)?.[1];
    if (iphone) return `iPhone o iPad, ${/CriOS/.test(ua) ? "Chrome" : /FxiOS/.test(ua) ? "Firefox" : "Safari"} ${saca(/Version\/([\d.]+)/) ?? saca(/(?:CriOS|FxiOS)\/([\d.]+)/) ?? ""}`.trim();
    const nombre = /Firefox/.test(ua) ? `Firefox ${saca(/Firefox\/([\d.]+)/)}` : /Chrome/.test(ua) ? `Chrome ${saca(/Chrome\/([\d.]+)/)}` : "otro";
    return `${/Android/.test(ua) ? "Android" : "ordenador"}, ${nombre}`;
}

async function miraWebgpu() {
    try {
        m.webgpu = navigator.gpu && await navigator.gpu.requestAdapter() ? "sí (esta prueba no la usa)" : "no";
    } catch {
        m.webgpu = "no";
    }
    pintaMedidas();
}

function revisaCierre() {
    const previa = lee(SESION);
    const cierres = lee(CIERRES) ?? [];
    if (previa?.activa) {
        const minutos = Math.round((previa.latido - previa.inicio) / 6000) / 10;
        const donde = previa.oculta ? "mientras no estaba a la vista" : previa.fase === "motor" ? "cargando el motor" : "leyendo";
        cierres.push({ cuando: previa.latido, minutos, donde, lecturas: previa.lecturas, resumen: previa.resumen });
        while (cierres.length > 5) cierres.shift();
        guarda(CIERRES, cierres);
        $("cierre").textContent = `La última vez la página se cerró sola ${donde}, a los ${minutos.toLocaleString("es")} min. Lecturas hechas: ${previa.lecturas}.${previa.oculta ? "En segundo plano puede ser normal." : "Puede ser falta de memoria."} Queda apuntado en los resultados.`;
        $("cierre").hidden = false;
    }
    guarda(SESION, { activa: false });
}

function late(activa = true) {
    if (!m.inicio) return;
    guarda(SESION, {
        activa, inicio: m.inicio, latido: Date.now(), oculta: document.hidden, fase: m.motor ? "lectura" : "motor",
        lecturas: m.hechas, resumen: resumenTiempos(),
    });
}

function pide(datos, transferibles, limite) {
    return new Promise((resolve, reject) => {
        const id = ++siguienteId;
        const timer = setTimeout(() => {
            pendientes.delete(id);
            reject(new Error(`El motor no ha respondido en ${limite / 1000} segundos.`));
        }, limite);
        pendientes.set(id, { resolve, reject, timer });
        worker.postMessage({ ...datos, id }, transferibles);
    });
}

function apagaMotor(error = new Error("Motor parado.")) {
    worker?.terminate();
    worker = null;
    m.motor = null;
    for (const p of pendientes.values()) { clearTimeout(p.timer); p.reject(error); }
    pendientes.clear();
}

function cargaMotor() {
    cargando ??= (async () => {
        if (m.motor) return;
        if (typeof OffscreenCanvas !== "function") throw new Error("Este navegador es demasiado antiguo para el motor. En iPhone hace falta iOS 17 o posterior.");
        catalogo ??= await (async () => {
            const r = await fetch("catalogo.json");
            if (!r.ok) throw new Error("No se ha podido cargar la lista de piezas.");
            const datos = await r.json();
            fechaPrecios = datos.fecha;
            return new Catalogo(datos.piezas);
        })();
        m.cargadoAntes = lee(CARGADO) === true;
        worker = new Worker("motor.worker.js", { type: "module" });
        worker.onmessage = ({ data }) => {
            const p = pendientes.get(data.id);
            if (!p) return;
            pendientes.delete(data.id);
            clearTimeout(p.timer);
            if (data.error) p.reject(new Error(data.error)); else p.resolve(data.resultado);
        };
        worker.onerror = (e) => apagaMotor(new Error(e.message || "El motor se ha cerrado."));
        const info = await pide({ tipo: "arranca" }, [], ESPERA_ARRANQUE_MS);
        m.motor = info;
        m.memoriaMotor = info.memoria;
        guarda(CARGADO, true);
    })().finally(() => { cargando = null; });
    return cargando;
}

function medidasMedio() {
    return { w: medio.videoWidth || medio.naturalWidth || medio.width, h: medio.videoHeight || medio.naturalHeight || medio.height };
}

function encaja() {
    if (!medio) return;
    const { w, h } = medidasMedio();
    if (!w || !h) return;
    const { clientWidth: cw, clientHeight: ch } = $("escena");
    const k = Math.max(cw / w, ch / h) * vista.zoom;
    const mw = w * k, mh = h * k;
    vista.dx = Math.max(-mw / 2, Math.min(mw / 2, vista.dx));
    vista.dy = Math.max(-mh / 2, Math.min(mh / 2, vista.dy));
    Object.assign(medio.style, { width: `${mw}px`, height: `${mh}px`, left: `${(cw - mw) / 2 + vista.dx}px`, top: `${(ch - mh) / 2 + vista.dy}px` });
}

function recorte() {
    const { w, h } = medidasMedio();
    const g = $("marco").getBoundingClientRect(), r = medio.getBoundingClientRect();
    if (!w || !r.width || !g.width) return null;
    const kx = w / r.width, ky = h / r.height;
    const x0 = Math.max(0, (g.left - r.left) * kx), y0 = Math.max(0, (g.top - r.top) * ky);
    const x1 = Math.min(w, (g.right - r.left) * kx), y1 = Math.min(h, (g.bottom - r.top) * ky);
    return x1 - x0 > 60 && y1 - y0 > 20 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function captura() {
    if (m.modo === "ejemplo") dibujaEjemplo();
    const c = recorte();
    if (!c) return null;
    m.filaPx = Math.round(c.w);
    const k = Math.min(AMPLIA_MAX, ANCHO_LECTURA / c.w);
    const w = Math.round(c.w * k), h = Math.round(c.h * k);
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    const ctx = lienzo.getContext("2d", { alpha: false });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(medio, c.x, c.y, c.w, c.h, 0, 0, w, h);
    if (m.modo === "foto") return { ancho: w, huella: FIJA };
    const cm = mini.getContext("2d", { alpha: false, willReadFrequently: true });
    cm.imageSmoothingQuality = "high";
    cm.drawImage(lienzo, 0, 0, mini.width, mini.height);
    const d = cm.getImageData(0, 0, mini.width, mini.height).data;
    const gris = new Uint8Array(mini.width * mini.height);
    for (let i = 0; i < gris.length; i++) gris[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return { ancho: w, huella: { ancho: mini.width, alto: mini.height, gris } };
}

async function unaLectura(mio) {
    const t = performance.now();
    const c = captura();
    if (!c) { estado("La fila queda fuera de la imagen."); await espera(300); return; }
    const imagen = await createImageBitmap(lienzo);
    if (mio !== turno) { imagen.close(); return; }
    const r = await pide({ tipo: "lee", imagen }, [imagen], ESPERA_LECTURA_MS);
    if (mio !== turno) return;
    const cartas = catalogo.cartas(r.cajas, c.ancho);
    const ahora = performance.now();
    m.hechas++;
    m.lecturas.push({ t: ahora, ms: ahora - t, conFila: cartas.length > 0 });
    if (m.lecturas.length > 20000) m.lecturas.splice(1, 1000);
    m.memoriaMotor = Math.max(m.memoriaMotor ?? 0, r.memoria);
    if (performance.memory) {
        m.memoriaWeb = performance.memory.usedJSHeapSize;
        m.memoriaWebMax = Math.max(m.memoriaWebMax ?? 0, m.memoriaWeb);
    }
    if (!cartas.length) m.sinNombres++;
    seguimiento.procesa({ t, ahora, cartas, huella: c.huella });
    const pequena = m.filaPx < FILA_PEQUENA ? " La fila se ve pequeña: acércate." : "";
    estado(cartas.length ? `Leyendo: ${cartas.length} ${cartas.length === 1 ? "carta" : "cartas"} a la vista.${pequena}` : `Buscando la fila.${pequena}`);
    pintaCartas();
    pintaMedidas();
}

async function bucle() {
    const mio = ++turno;
    let seguidos = 0;
    m.desde = performance.now();
    while (mio === turno) {
        if (document.hidden) { await espera(400); continue; }
        try {
            await unaLectura(mio);
            seguidos = 0;
        } catch (e) {
            if (mio !== turno) return;
            apuntaFallo(e.message);
            if (++seguidos >= 3 || !worker || /no ha respondido/.test(e.message)) {
                sumaActiva();
                turno++;
                apagaMotor();
                avisa(`El motor ha fallado: ${e.message}`);
                estado("Lectura parada.");
                $("reintenta").hidden = false;
                return;
            }
        }
        await espera(PAUSA_MS);
    }
}

function sumaActiva() {
    if (m.desde) m.activaMs += performance.now() - m.desde;
    m.desde = 0;
}

async function preparaYLee() {
    $("reintenta").hidden = true;
    const modo = m.modo;
    estado(lee(CARGADO) ? "Cargando el motor." : "Descargando el motor, unos 9 MB.");
    late();
    try {
        await cargaMotor();
    } catch (e) {
        apagaMotor();
        if (!m.modo) return;
        avisa(`No se ha podido cargar el motor. ${e.message}`);
        estado("Motor sin cargar.");
        $("reintenta").hidden = false;
        return;
    }
    if (modo !== m.modo || !medio) return;
    avisa("");
    estado("Buscando la fila.");
    pintaMedidas();
    bucle();
}

function muestra(elemento, modo) {
    for (const id of ["video", "foto", "dibujo"]) $(id).hidden = $(id) !== elemento;
    medio = elemento;
    vista = { zoom: 1, dx: 0, dy: 0 };
    $("zoom").value = 1;
    $("inicio").hidden = true;
    $("visor").hidden = false;
    $("escena").classList.toggle("movible", modo === "foto" || modo === "vídeo");
    $("ayuda").textContent = modo === "cámara" ? "Mete las cartas dentro del marco, de lado a lado."
        : modo === "ejemplo" ? "Es un dibujo que se mueve solo, para probar sin tele."
        : "Arrastra y acerca hasta meter las cartas dentro del marco.";
    encaja();
    const { w, h } = medidasMedio();
    m.resolucion = `${w} x ${h}`;
    if (modo === "foto") $("ayuda").textContent += " Una foto fija no se confirma, porque siempre es la misma imagen.";
}

function empieza(modo) {
    Object.assign(m, {
        modo, inicio: Date.now(), activaMs: 0, desde: 0, camaraMs: null, resolucion: null, filaPx: null, lecturas: [], hechas: 0, sinNombres: 0,
        memoriaWeb: null, memoriaWebMax: null, calor: "", calorMin: null, fallos: [],
    });
    seguimiento = new Seguimiento();
    $("calor").value = "";
    $("copiado").textContent = "";
    $("texto").hidden = true;
    avisa("");
    late();
    clearInterval(reloj);
    reloj = setInterval(late, 2000);
    pideBloqueo();
    pintaCartas();
    pintaMedidas();
}

async function pideBloqueo() {
    try { bloqueo = await navigator.wakeLock?.request("screen"); } catch { bloqueo = null; }
}

function para() {
    sumaActiva();
    turno++;
    seguimiento.cierra();
    pista?.getTracks().forEach((t) => t.stop());
    pista = null;
    $("video").pause();
    $("video").srcObject = null;
    for (const id of ["video", "foto"]) $(id).removeAttribute("src");
    if (urlMedio) URL.revokeObjectURL(urlMedio);
    urlMedio = null;
    medio = null;
    m.modo &&= `${m.modo}, parada`;
    clearInterval(reloj);
    late(false);
    bloqueo?.release().catch(() => {});
    bloqueo = null;
    $("visor").hidden = true;
    $("inicio").hidden = false;
    pintaCartas();
    pintaMedidas();
}

const ERRORES_CAMARA = {
    NotAllowedError: "No hay permiso para usar la cámara. Dale permiso en los ajustes del navegador para esta página y vuelve a pulsar, o prueba con una foto.",
    NotFoundError: "No se encuentra ninguna cámara. Puedes probar con una foto o sin cámara.",
    NotReadableError: "Otra aplicación está usando la cámara. Ciérrala y vuelve a pulsar.",
};

async function abreCamara() {
    if (!navigator.mediaDevices?.getUserMedia) {
        avisa("El navegador no deja usar la cámara aquí. La dirección tiene que empezar por https, o ser localhost por cable.");
        return;
    }
    $("abre").disabled = true;
    empieza("cámara");
    const t0 = performance.now();
    try {
        pista = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
        const v = $("video");
        v.loop = false;
        v.srcObject = pista;
        v.hidden = false;
        await v.play();
        while (!v.videoWidth) await espera(50);
        m.camaraMs = performance.now() - t0;
        pista.getVideoTracks()[0].onended = () => { avisa("La cámara se ha cortado."); para(); };
    } catch (e) {
        para();
        m.modo = null;
        avisa(ERRORES_CAMARA[e.name] ?? `La cámara no se ha abierto: ${e.message || e.name}`);
        return;
    } finally {
        $("abre").disabled = false;
    }
    muestra($("video"), "cámara");
    await preparaYLee();
}

async function abreGaleria(fichero) {
    if (!fichero) return;
    const esVideo = fichero.type.startsWith("video/");
    empieza(esVideo ? "vídeo" : "foto");
    urlMedio = URL.createObjectURL(fichero);
    const el = $(esVideo ? "video" : "foto");
    try {
        el.hidden = false;
        el.src = urlMedio;
        if (esVideo) { el.loop = true; await el.play(); } else await el.decode();
    } catch (e) {
        para();
        m.modo = null;
        avisa(`No se puede abrir ese archivo en este navegador (${e.name}).`);
        return;
    }
    muestra(el, m.modo);
    await preparaYLee();
}

const EJEMPLO = [["Braton Prime", "Receiver"], ["Gunsen Prime", "Blueprint"], ["Grendel Prime", "Neuroptics Blueprint"], ["Dual Keres Prime", "Blade"]];

function dibujaEjemplo() {
    const c = $("dibujo");
    if (c.width !== 1440) { c.width = 1440; c.height = 1080; }
    const x = c.getContext("2d");
    const t = performance.now() / 1000;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = "#401d2b";
    x.fillRect(0, 0, 1440, 1080);
    x.setTransform(1, 0, 0, 1, Math.sin(t * 1.3) * 14, Math.cos(t * 1.7) * 9);
    EJEMPLO.forEach((lineas, i) => {
        const x0 = 72 + i * 326;
        x.fillStyle = "#722f43";
        x.fillRect(x0, 380, 314, 320);
        x.fillStyle = "#c9a86a";
        x.fillRect(x0 + 87, 430, 140, 130);
        x.fillStyle = "#f4f1ea";
        x.font = "30px sans-serif";
        x.textAlign = "center";
        lineas.forEach((l, n) => x.fillText(l, x0 + 157, 625 + n * 36));
    });
}

function abreEjemplo() {
    empieza("ejemplo");
    dibujaEjemplo();
    muestra($("dibujo"), "ejemplo");
    preparaYLee();
}

function tiempos() {
    const ms = m.lecturas.map((l) => l.ms);
    const resto = ms.slice(1);
    const fin = m.lecturas.at(-1)?.t ?? 0;
    const conFila = m.lecturas.slice(1).filter((l) => l.conFila).map((l) => l.ms);
    const tramo = Math.min(40, Math.floor(conFila.length / 3));
    const antes = tramo >= 5 ? cuantil(conFila.slice(0, tramo), 0.5) : null;
    const despues = tramo >= 5 ? cuantil(conFila.slice(-tramo), 0.5) : null;
    const activa = m.activaMs + (m.desde ? performance.now() - m.desde : 0);
    const ultimas = m.lecturas.filter((l) => l.t > fin - 60000).length;
    const cartas = seguimiento.todas();
    const prov = cartas.map((c) => c.provisionalMs).filter((v) => v != null);
    const conf = cartas.map((c) => c.confirmadaMs).filter((v) => v != null);
    return {
        primera: ms[0] ?? null, central: cuantil(resto, 0.5), lento: cuantil(resto, 0.9), activa,
        porMinuto: activa > 5000 ? Math.round(m.hechas / (activa / 60000)) : null,
        ultimoMinuto: activa > 60000 ? ultimas : null,
        frena: antes ? Math.round((despues / antes - 1) * 100) : null, antes, despues,
        prov, conf, cartas, peligro: cartas.filter((c) => c.peligro && c.confirmadaMs == null).length,
        revocadas: cartas.reduce((s, c) => s + (c.revocada || 0), 0),
    };
}

function resumenTiempos() {
    const t = tiempos();
    return `${m.hechas} lecturas en ${seg(t.activa)}, valor central ${seg(t.central)}, 10 % más lento ${seg(t.lento)}, memoria del motor ${mb(m.memoriaMotor)}`;
}

function textoFrena(t) {
    if (t.frena == null) return "faltan lecturas";
    if (t.frena > 15) return `sí, tarda un ${t.frena} % más que al empezar`;
    return `no (${t.frena > 0 ? "+" : ""}${t.frena} %)`;
}

const reparto = (l) => (l.length ? `${seg(cuantil(l, 0.5))} / ${seg(cuantil(l, 0.9))} (${l.length})` : "sin datos");

function filas() {
    const t = tiempos();
    const motor = m.motor;
    return [
        ["Modo", m.modo ?? "sin empezar"],
        ["Navegador", navegador()],
        ["Gráfica WebGPU", m.webgpu],
        ["Imagen", m.resolucion ?? "sin datos"],
        ["Ancho real de la fila", m.filaPx ? `${m.filaPx} píxeles` : "sin datos"],
        ["Abrir la cámara", seg(m.camaraMs)],
        ["Descarga del motor", motor ? `${seg(motor.descarga)}${m.cargadoAntes ? " (ya se había cargado antes)" : " (primera vez)"}` : "sin datos"],
        ["Arranque del motor", motor ? seg(motor.descarga == null ? null : motor.total - motor.descarga) : "sin datos"],
        ["Total hasta poder leer", motor ? seg(motor.total) : "sin datos"],
        ["Primera lectura", seg(t.primera)],
        ["Lectura, valor central", seg(t.central)],
        ["Lectura, 10 % más lento", seg(t.lento)],
        ["Hasta provisional (central / 10 % lento)", reparto(t.prov)],
        ["Hasta confirmada (central / 10 % lento)", reparto(t.conf)],
        ["Cartas confirmadas", `${t.conf.length} de ${t.cartas.length}${t.peligro ? `, ${t.peligro} sin poder confirmar por el color` : ""}`],
        ["Confirmadas y luego retiradas", String(t.revocadas)],
        ["Rondas vistas", String(seguimiento.numero)],
        ["Tiempo leyendo", seg(t.activa)],
        ["Lecturas", `${m.hechas}, ${m.sinNombres} sin ningún nombre`],
        ["Lecturas por minuto", t.porMinuto == null ? "sin datos" : `${t.porMinuto}${t.ultimoMinuto == null ? "" : `, ${t.ultimoMinuto} en el último`}`],
        ["¿Se va frenando?", textoFrena(t)],
        ["Memoria del motor", mb(m.memoriaMotor)],
        ["Memoria de la página", m.memoriaWeb ? `${mb(m.memoriaWeb)}, máximo ${mb(m.memoriaWebMax)}` : performance.memory ? "sin datos" : "el navegador no la da"],
    ];
}

let ultimaPintada = 0;
function pintaMedidas(forzada = false) {
    if (!forzada && m.desde && performance.now() - ultimaPintada < 500) return;
    ultimaPintada = performance.now();
    const dl = $("medidas");
    filas().forEach(([k, v], i) => {
        let div = dl.children[i];
        if (!div) {
            div = document.createElement("div");
            div.append(document.createElement("dt"), document.createElement("dd"));
            dl.append(div);
        }
        if (div.children[0].textContent !== k) div.children[0].textContent = k;
        if (div.children[1].textContent !== v) div.children[1].textContent = v;
    });
}

function pintaCartas() {
    const cartas = seguimiento.ronda?.cartas ?? [];
    $("sinCartas").hidden = cartas.length > 0;
    const ol = $("cartas");
    while (ol.children.length > cartas.length) ol.lastChild.remove();
    cartas.forEach((c, i) => {
        let li = ol.children[i];
        if (!li) {
            li = document.createElement("li");
            li.append(document.createElement("strong"), document.createElement("span"), document.createElement("small"));
            ol.append(li);
        }
        const [nombre, est, nota] = li.children;
        const precio = c.precio == null ? "" : `, ${c.precio} platino`;
        const textos = [`${i + 1}. ${c.nombre}`, `${c.estado === "confirmado" ? "Confirmada" : "Provisional"}${precio}`, motivo(c)];
        [nombre, est, nota].forEach((n, j) => { if (n.textContent !== textos[j]) n.textContent = textos[j]; });
        est.className = c.estado;
    });
}

function porMinutos() {
    if (!m.lecturas.length) return [];
    const t0 = m.lecturas[0].t, grupos = [];
    for (const l of m.lecturas) (grupos[Math.floor((l.t - t0) / 60000)] ??= []).push(l.ms);
    return Object.entries(grupos).map(([i, g]) => `  minuto ${Number(i) + 1}: ${g.length} lecturas, valor central ${seg(cuantil(g, 0.5))}`);
}

function informe() {
    const rondas = [...seguimiento.cerradas, ...(seguimiento.ronda ? [seguimiento.ronda] : [])];
    const cierres = lee(CIERRES) ?? [];
    const lineas = [
        "PRUEBA DE CÁMARA VOIDSTONKS",
        new Date().toLocaleString("es"),
        ...filas().map(([k, v]) => `${k}: ${v}`),
        `¿Móvil caliente?: ${m.calor ? `${m.calor}, a los ${m.calorMin} min` : "sin responder"}`,
        `Memoria total del aparato: ${navigator.deviceMemory ? `${navigator.deviceMemory} GB o más` : "el navegador no la da"}`,
        `Precios del ${fechaPrecios || "catálogo sin cargar"}`,
        "", "Por minutos:", ...porMinutos(),
        "", "Cartas por ronda (hasta provisional / hasta confirmada):",
        ...rondas.slice(-40).flatMap((r) => [`  ronda ${r.numero}`, ...r.cartas.map((c) => `    ${c.nombre}: ${c.estado}, ${seg(c.provisionalMs)} / ${c.confirmadaMs == null ? "no" : seg(c.confirmadaMs)}`)]),
        "", `Cierres inesperados apuntados: ${cierres.length}`,
        ...cierres.map((c) => `  ${new Date(c.cuando).toLocaleString("es")}: ${c.donde}, a los ${c.minutos.toLocaleString("es")} min. ${c.resumen}`),
        "", `Avisos: ${m.fallos.length ? m.fallos.join(" | ") : "ninguno"}`,
        `Navegador completo: ${navigator.userAgent}`,
    ];
    return lineas.join("\n");
}

async function copia() {
    pintaMedidas(true);
    const texto = informe();
    $("texto").value = texto;
    $("texto").hidden = false;
    try {
        await navigator.clipboard.writeText(texto);
        $("copiado").textContent = "Copiado. Pégalo donde quieras.";
    } catch {
        $("texto").focus();
        $("texto").select();
        $("copiado").textContent = "No se ha podido copiar solo. Mantén pulsado el texto y cópialo.";
    }
}

$("abre").onclick = abreCamara;
$("ejemplo").onclick = abreEjemplo;
$("galeria").onchange = (e) => { abreGaleria(e.target.files[0]); e.target.value = ""; };
$("para").onclick = para;
$("reintenta").onclick = preparaYLee;
$("copia").onclick = copia;
$("zoom").oninput = (e) => { vista.zoom = Number(e.target.value); encaja(); };
$("calor").onchange = (e) => {
    m.calor = e.target.value;
    m.calorMin = m.inicio ? Math.round((Date.now() - m.inicio) / 60000) : 0;
};

let arrastre = null, saliendo = false;
$("escena").onpointerdown = (e) => {
    if (!$("escena").classList.contains("movible")) return;
    arrastre = { x: e.clientX - vista.dx, y: e.clientY - vista.dy };
    $("escena").setPointerCapture(e.pointerId);
};
$("escena").onpointermove = (e) => {
    if (!arrastre) return;
    vista.dx = e.clientX - arrastre.x;
    vista.dy = e.clientY - arrastre.y;
    encaja();
};
$("escena").onpointerup = $("escena").onpointercancel = () => { arrastre = null; };

$("video").onresize = () => {
    if (medio !== $("video")) return;
    m.resolucion = `${$("video").videoWidth} x ${$("video").videoHeight}`;
    encaja();
};
new ResizeObserver(encaja).observe($("escena"));
document.addEventListener("visibilitychange", () => {
    if (!medio) return;
    if (!saliendo) late();
    if (document.hidden) { sumaActiva(); return; }
    m.desde = performance.now();
    pideBloqueo();
    $("video").play().catch(() => {});
});
window.addEventListener("pagehide", () => { saliendo = true; late(false); });
window.addEventListener("pageshow", (e) => { saliendo = false; if (e.persisted && medio) late(); });

revisaCierre();
miraWebgpu();
pintaMedidas();
