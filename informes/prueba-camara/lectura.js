const GRUPOS = ["O0QDCG", "IL1T|J", "S5", "B8", "G6", "Z2", "UV", "NMH", "PF", "EF", "RT", "VY", "A4", "KR", "W", "Q9"];
const CONFUSIONES = new Map();
for (const g of GRUPOS) for (const ch of g) CONFUSIONES.set(ch, (CONFUSIONES.get(ch) || "") + g);

export const REGLA = { parecido: 0.9, ventaja: 0.05, minimo: 0.7, palabra: 0.75, movimiento: 3, quieto: 0.5, separacionMs: 1500, sinFilaMs: 2500 };

export function parecido(a, b) {
    const m = a.length, n = b.length;
    if (!m || !n) return m === n ? 1 : 0;
    let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
        cur[0] = i;
        const conf = CONFUSIONES.get(a[i - 1]);
        for (let j = 1; j <= n; j++) {
            const sub = a[i - 1] === b[j - 1] ? 0 : (conf?.includes(b[j - 1]) ? 0.4 : 1);
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
        }
        [prev, cur] = [cur, prev];
    }
    const largo = Math.max(m, n);
    return (largo - prev[n]) / largo;
}

const limpia = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim();

export class Catalogo {
    constructor(piezas) {
        this.piezas = piezas.map(([nombre, precio]) => {
            const texto = limpia(nombre).toUpperCase();
            return { nombre, precio, texto, palabras: texto.split(" ") };
        });
        this.vocabulario = [...new Set(this.piezas.flatMap((p) => p.palabras))];
        this._palabra = new Map();
        for (const p of this.piezas) p.peligro = this._peligro(p);
    }

    _peligro(p) {
        if (p.texto.endsWith(" PRIME BLUEPRINT")) {
            const base = p.texto.slice(0, -"BLUEPRINT".length);
            if (this.piezas.some((o) => o !== p && o.texto.startsWith(base))) return true;
        }
        return this.piezas.some((o) => {
            if (o.palabras.length <= p.palabras.length) return false;
            let i = 0;
            for (const w of o.palabras) if (w === p.palabras[i]) i++;
            return i === p.palabras.length;
        });
    }

    parecidoPalabra(w) {
        let r = this._palabra.get(w);
        if (r) return r;
        let mejor = 0;
        for (const v of this.vocabulario) if (Math.abs(v.length - w.length) <= 4) mejor = Math.max(mejor, parecido(w, v));
        r = { mejor };
        if (this._palabra.size > 2000) this._palabra.clear();
        this._palabra.set(w, r);
        return r;
    }

    palabras(texto) {
        return limpia(texto).split(" ").filter(Boolean).flatMap((w) => {
            if (this.parecidoPalabra(w.toUpperCase()).mejor >= REGLA.palabra) return [w];
            return w.replace(/([a-z])([A-Z0-9])/g, "$1 $2").split(" ");
        }).map((w) => w.toUpperCase());
    }

    evalua(texto) {
        const leidas = this.palabras(texto);
        const junto = leidas.join(" ");
        let a = 0, b = 0, pieza = null, otra = null;
        for (const p of this.piezas) {
            const largo = Math.max(junto.length, p.texto.length);
            if (1 - Math.abs(junto.length - p.texto.length) / largo <= b) continue;
            const s = parecido(junto, p.texto);
            if (s > a) { b = a; otra = pieza; a = s; pieza = p; } else if (s > b) { b = s; otra = p; }
        }
        if (!pieza || a < REGLA.minimo) return null;
        const libres = [...leidas];
        let faltan = 0;
        for (const w of pieza.palabras) {
            const i = libres.findIndex((l) => {
                const s = parecido(l, w);
                return s >= REGLA.palabra && s >= this.parecidoPalabra(l).mejor - 1e-6;
            });
            if (i < 0) faltan++; else libres.splice(i, 1);
        }
        const completa = faltan === 0 && libres.length === 0;
        const parecidoOk = a >= REGLA.parecido, ventajaOk = a - b >= REGLA.ventaja;
        return {
            nombre: pieza.nombre, precio: pieza.precio, peligro: pieza.peligro, parecido: a, otra: otra?.nombre ?? null,
            completa, parecidoOk, ventajaOk, valida: completa && parecidoOk && ventajaOk,
        };
    }

    cartas(cajas, ancho) {
        const partes = cajas.flatMap((c) => this._parteCaja(c));
        const usadas = new Set();
        const salida = [];
        const esPrime = (c) => this.palabras(c.texto).some((w) => parecido(w, "PRIME") >= REGLA.palabra);
        const anclas = partes.filter(esPrime);
        for (const ancla of anclas) {
            if (usadas.has(ancla)) continue;
            const grupo = [ancla];
            usadas.add(ancla);
            const cx = ancla.x + ancla.w / 2, cy = ancla.y + ancla.h / 2;
            const libres = partes.filter((c) => !usadas.has(c) && !anclas.includes(c));
            const lado = libres.filter((c) => Math.abs(c.y + c.h / 2 - cy) < ancla.h * 0.5
                && Math.max(c.x - ancla.x - ancla.w, ancla.x - c.x - c.w) < ancla.h * 0.6);
            for (const c of lado) { grupo.push(c); usadas.add(c); }
            for (const signo of [-1, 1]) {
                const vecinas = libres.filter((c) => {
                    if (usadas.has(c)) return false;
                    const dy = (c.y + c.h / 2 - cy) * signo;
                    const comun = Math.min(c.x + c.w, ancla.x + ancla.w) - Math.max(c.x, ancla.x);
                    return dy > ancla.h * 0.45 && dy < ancla.h * 1.6 && comun > Math.min(c.w, ancla.w) * 0.5;
                });
                for (const c of vecinas) { grupo.push(c); usadas.add(c); }
            }
            const alto = ancla.h * 0.45;
            grupo.sort((p, q) => (Math.abs(p.y - q.y) > alto ? p.y - q.y : p.x - q.x));
            const lectura = this.evalua(grupo.map((c) => c.texto).join(" "));
            if (lectura) salida.push(this._carta(cx, grupo, ancho, lectura));
        }
        for (const c of partes) {
            if (usadas.has(c) || limpia(c.texto).length < 3) continue;
            const lectura = this.evalua(c.texto);
            if (lectura?.completa && !lectura.nombre.includes("Prime") && lectura.parecido >= REGLA.parecido) {
                salida.push(this._carta(c.x + c.w / 2, [c], ancho, lectura));
            }
        }
        return salida.sort((p, q) => p.x - q.x);
    }

    _carta(cx, grupo, ancho, lectura) {
        return {
            x: cx / ancho,
            x0: Math.max(0, Math.min(...grupo.map((c) => c.x)) / ancho),
            x1: Math.min(1, Math.max(...grupo.map((c) => c.x + c.w)) / ancho),
            lectura,
        };
    }

    _parteCaja(caja) {
        const trozos = caja.texto.split(/\s+/).filter(Boolean);
        const primes = trozos.flatMap((w, i) => (parecido(w.toUpperCase(), "PRIME") >= REGLA.palabra ? [i] : []));
        if (primes.length < 2) return [caja];
        const total = trozos.join(" ").length;
        const nota = (t) => this.evalua(t)?.parecido ?? 0;
        let corte = primes[0] + 1, mejor = -1;
        for (let i = primes[0] + 1; i <= primes[1]; i++) {
            const s = nota(trozos.slice(0, i).join(" ")) + nota(trozos.slice(i, primes[2] ?? trozos.length).join(" "));
            if (s > mejor) { mejor = s; corte = i; }
        }
        const izq = trozos.slice(0, corte).join(" "), der = trozos.slice(corte).join(" ");
        const w0 = caja.w * izq.length / total, w1 = caja.w * der.length / total;
        return [{ ...caja, texto: izq, w: w0 }, ...this._parteCaja({ ...caja, texto: der, x: caja.x + caja.w - w1, w: w1 })];
    }
}

export function diferencia(a, b, x0 = 0, x1 = 1) {
    const { ancho, alto } = a;
    const c0 = Math.floor(x0 * ancho), c1 = Math.max(c0 + 1, Math.ceil(x1 * ancho));
    let suma = 0;
    for (let y = 0; y < alto; y++) for (let x = c0; x < c1; x++) suma += Math.abs(a.gris[y * ancho + x] - b.gris[y * ancho + x]);
    return suma / ((c1 - c0) * alto);
}

export function sonDistintas(a, b, x0, x1) {
    const d = diferencia(a.huella, b.huella, x0, x1);
    return d >= REGLA.movimiento || (d >= REGLA.quieto && Math.abs(b.t - a.t) >= REGLA.separacionMs);
}

export function cuantil(lista, q) {
    if (!lista.length) return null;
    const o = [...lista].sort((a, b) => a - b);
    return o[Math.min(o.length - 1, Math.floor(o.length * q))];
}

export class Seguimiento {
    constructor() {
        this.ronda = null;
        this.cerradas = [];
        this.numero = 0;
        this.vacias = 0;
    }

    procesa({ t, ahora, cartas, huella }) {
        if (!cartas.length) {
            this.vacias++;
            if (this.ronda && this.vacias >= 2 && t - this.ronda.vista > REGLA.sinFilaMs) this.cierra();
            return;
        }
        this.vacias = 0;
        if (this.ronda && this._esOtra(cartas)) this.cierra();
        if (!this.ronda) this.ronda = { numero: ++this.numero, inicio: t, vista: t, cartas: [] };
        const r = this.ronda;
        r.vista = t;
        const parejas = this._empareja(r.cartas, cartas);
        for (const [carta, nueva] of parejas) this._actualiza(carta, nueva, { t, ahora, huella });
        const vistas = new Set(parejas.map(([c]) => c));
        for (const c of r.cartas) if (!vistas.has(c)) c.ausente++;
        r.cartas = r.cartas.filter((c) => c.estado === "confirmado" || c.ausente < 5).sort((a, b) => a.x - b.x);
        while (r.cartas.length > 4) {
            const peor = r.cartas.reduce((a, b) => (b.veces < a.veces ? b : a));
            r.cartas.splice(r.cartas.indexOf(peor), 1);
        }
    }

    _esOtra(cartas) {
        const validas = cartas.filter((c) => c.lectura.valida);
        const actuales = this.ronda.cartas.filter((c) => c.buena);
        if (validas.length < 2 || actuales.length < 2) return false;
        return !validas.some((v) => actuales.some((c) => c.nombre === v.lectura.nombre));
    }

    _empareja(actuales, nuevas) {
        const parejas = [];
        const libresA = new Set(actuales), libresN = new Set(nuevas);
        const pares = nuevas.flatMap((n) => actuales.map((a) => ({ a, n, d: Math.abs(a.x - n.x), igual: a.nombre === n.lectura.nombre })))
            .sort((p, q) => Number(q.igual) - Number(p.igual) || p.d - q.d);
        for (const { a, n, d, igual } of pares) {
            if (!libresA.has(a) || !libresN.has(n) || (!igual && d > 0.12)) continue;
            parejas.push([a, n]);
            libresA.delete(a);
            libresN.delete(n);
        }
        for (const n of libresN) {
            const a = { x: n.x, nombre: null, estado: "provisional", votos: 0, veces: 0, ausente: 0, contrarias: 0, buena: null, provisionalMs: null, confirmadaMs: null, revocada: 0 };
            this.ronda.cartas.push(a);
            parejas.push([a, n]);
        }
        return parejas;
    }

    _actualiza(c, { x, x0, x1, lectura }, { t, ahora, huella }) {
        c.x = x;
        c.veces++;
        c.ausente = 0;
        c.provisionalMs ??= ahora - this.ronda.inicio;
        const misma = c.buena && c.nombre === lectura.nombre;
        if (c.estado === "confirmado" && !misma) {
            if (!lectura.valida) return;
            if (++c.contrarias < 2) return;
            c.estado = "provisional";
            c.revocada++;
            c.buena = null;
        }
        if (!lectura.valida) {
            if (!c.buena) this._pinta(c, lectura);
            return;
        }
        c.contrarias = 0;
        const actual = { t, huella };
        if (!misma || !c.buena) {
            c.buena = actual;
            c.votos = 1;
        } else if (sonDistintas(c.buena, actual, x0, x1)) {
            c.buena = actual;
            c.votos++;
        }
        this._pinta(c, lectura);
        if (c.estado !== "confirmado" && c.votos >= 2 && !lectura.peligro) {
            c.estado = "confirmado";
            c.confirmadaMs = ahora - this.ronda.inicio;
        }
    }

    _pinta(c, l) {
        c.nombre = l.nombre;
        c.precio = l.precio;
        c.lectura = l;
    }

    cierra() {
        if (!this.ronda) return;
        const { numero, cartas } = this.ronda;
        this.cerradas.push({ numero, cartas: cartas.map(({ nombre, estado, provisionalMs, confirmadaMs, revocada, lectura }) => ({ nombre, estado, provisionalMs, confirmadaMs, revocada, peligro: lectura.peligro })) });
        if (this.cerradas.length > 200) this.cerradas.shift();
        this.ronda = null;
        this.vacias = 0;
    }

    todas() {
        return [...this.cerradas.flatMap((r) => r.cartas), ...(this.ronda?.cartas.map((c) => ({ ...c, peligro: c.lectura.peligro })) ?? [])];
    }
}

export function motivo(c) {
    const l = c.lectura;
    if (c.estado === "confirmado") return "Leída dos veces en imágenes distintas.";
    if (!l.completa) return "Falta leer bien alguna palabra.";
    if (!l.parecidoOk) return "Hay letras que no cuadran.";
    if (!l.ventajaOk) return `Se parece demasiado a ${l.otra}.`;
    if (l.peligro) return "Puede ser otra pieza a la que le falte una palabra. Para confirmarla habría que mirar el color de la barra, y esta prueba no lo hace.";
    return "Falta leer lo mismo en otra imagen distinta.";
}
