import { seguirEELogDelLanzador } from "../../repositories/launcher.repository.js";
import { parseLinea } from "../../utils/eelog_events.js";
import { ESTADO_JUEGO_INICIAL, siguienteEstado, modoEscaner } from "../../utils/eelog_estado.js";
import { relicKey } from "../../utils/inventory/relic_counts.js";

const MAX_EVENTOS = 200;
const COLA_INICIAL = 1024 * 1024;
const MISMA_RAFAGA_MS = 60_000;
const DIALOGOS = new Set(["reliquia", "refino", "rivenCiclo", "construir", "ventaKiosco", "dialogo"]);

export const EELogLive = {
  ruta: "",
  estado: "parado",
  eventos: [],
  juego: ESTADO_JUEGO_INICIAL,
  pantalla: null,
  reliquia: null,
  onReliquiaAbierta: null,
  onConstruido: null,
  onVendido: null,
  _porGastar: null,
  _antesDeEquipar: null,
  _abiertaEnLog: null,
  _gastadasPorEscaneo: [],
  _porConstruir: null,
  _porVender: null,
  _atrasado: false,
  _oyentes: new Set(),
  _cortar: null,

  escuchar(fn) {
    this._oyentes.add(fn);
    return () => this._oyentes.delete(fn);
  },

  iniciar({ sigue = seguirEELogDelLanzador } = {}) {
    if (this._cortar) return;
    this._cortar = sigue({
      cola: COLA_INICIAL,
      alLeer: (lineas) => this.leer(lineas),
      alEstado: (nombre, datos) => this.cambiaEstado(nombre, datos),
    });
  },

  parar() {
    this._cortar?.();
    this._cortar = null;
    this.estado = "parado";
    this._avisa();
  },

  leer(lineas) {
    let hay = this.estado !== "leyendo";
    const enVivo = !this._atrasado;
    this._atrasado = false;
    this.estado = "leyendo";
    for (const linea of lineas) {
      const ev = parseLinea(linea);
      if (!ev) continue;
      hay = true;
      this.eventos.push(ev);
      const yaLlenas = this.juego.recompensas?.fase === "llenas";
      this.juego = siguienteEstado(this.juego, ev);
      if (ev.tipo === "pantalla") this.pantalla = ev;
      if (DIALOGOS.has(ev.tipo)) {
        this._antesDeEquipar = ev.tipo === "reliquia" ? { reliquia: this.reliquia, porGastar: this._porGastar } : null;
        this._porConstruir = null;
      }
      if (ev.tipo === "reliquia") this.reliquia = this._porGastar = ev;
      if (ev.tipo === "reliquia" && !this._abiertaEnLog?.clave) this._abiertaEnLog = null;
      if (ev.tipo === "nivel" && ev.empieza) this._envejeceGastadas();
      if (ev.tipo === "construir") this._porConstruir = ev;
      if (ev.tipo === "ventaKiosco") this._porVender = ev;
      if (ev.tipo === "resultadoDialogo") {
        if (ev.ok && this._porConstruir && enVivo) this.onConstruido?.(this._porConstruir.nombre);
        this._porConstruir = null;
        if (!ev.ok) this._porVender = null;
        if (!ev.ok && this._antesDeEquipar) {
          this.reliquia = this._antesDeEquipar.reliquia;
          this._porGastar = this._antesDeEquipar.porGastar;
        }
        this._antesDeEquipar = null;
      }
      if (ev.tipo === "ventaHecha") {
        if (ev.ok && this._porVender && enVivo) this.onVendido?.(this._porVender);
        this._porVender = null;
      }
      if (ev.tipo === "recompensas" && ev.fase === "llenas" && (this._porGastar || !yaLlenas)) {
        if (enVivo) this._abreReliquia(this._porGastar?.nombre);
        this._porGastar = null;
        this._antesDeEquipar = null;
      }
    }
    if (this.eventos.length > MAX_EVENTOS) this.eventos.splice(0, this.eventos.length - MAX_EVENTOS);
    if (hay) this._avisa();
  },

  _envejeceGastadas(ahora = Date.now()) {
    this._gastadasPorEscaneo = this._gastadasPorEscaneo.filter((g) => {
      if (ahora - g.contado < MISMA_RAFAGA_MS) return true;
      g.contado = ahora;
      return ++g.inicios < 2;
    });
  },

  _abreReliquia(nombre) {
    const clave = nombre ? relicKey(nombre) : null;
    const i = this._gastadasPorEscaneo.findIndex((g) => !clave || g.clave === clave);
    if (i >= 0) {
      this._gastadasPorEscaneo.splice(i, 1);
      this._abiertaEnLog = null;
    } else if (clave) {
      this._abiertaEnLog = { clave };
      this.onReliquiaAbierta?.(nombre);
    } else {
      this._abiertaEnLog = { clave: null };
    }
  },

  escaneoGasta(nombre) {
    if (this.reliquiaPorGastar()) return false;
    const abierta = this._abiertaEnLog;
    this._abiertaEnLog = null;
    if (abierta) return !abierta.clave;
    if (this.estado === "leyendo") this._gastadasPorEscaneo.push({ clave: relicKey(nombre), inicios: 0, contado: 0 });
    return true;
  },

  cambiaEstado(nombre, datos) {
    if (nombre === "ruta" || nombre === "reinicio" || nombre === "error") {
      this.eventos = [];
      this.pantalla = null;
      this.reliquia = null;
      this._porGastar = null;
      this._antesDeEquipar = null;
      this._porConstruir = null;
      this._porVender = null;
      this.juego = ESTADO_JUEGO_INICIAL;
    }
    if (nombre === "reinicio") {
      this._abiertaEnLog = null;
      this._gastadasPorEscaneo = [];
    }
    if (nombre === "ruta") {
      this._atrasado = true;
      this.ruta = datos;
      this.estado = datos ? "leyendo" : "falta";
    } else if (nombre === "falta" || nombre === "error") {
      this.estado = nombre;
    } else if (nombre === "reinicio") {
      this.estado = "leyendo";
    }
    this._avisa();
  },

  reliquiaPorGastar() {
    return this.estado === "leyendo" ? this._porGastar?.nombre || null : null;
  },

  modoEscaner(ahora = Date.now()) {
    return this.estado === "leyendo" ? modoEscaner(this.juego, ahora) : null;
  },

  _avisa() {
    for (const fn of this._oyentes) fn(this);
  },
};
