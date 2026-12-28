import { state } from "../state.js";
import { ARROZAL_TEXTS } from "../assets/arrozal_texts.js";
import { cargaArrozal, cargaPiezasArrozal, CLAVE_ARROZAL, guardaArrozal } from "../services/arrozal.service.js";
import { limpiaRopaVoidy } from "../services/voidy_ropa.service.js";
import { cuentaEdificios } from "../utils/arrozal/edificios.js";
import { nivelDe } from "../utils/arrozal/mejoras.js";
import { abreTerreno, admiteForma, avanza, comparaCultivos, compra, desbloqueados, eligePedido, golpeaVisita, mezcla, miraCampo, partidaNueva, plantaEn, ponForma, premioPedido, previa, repara, siguienteCultivo, toca, todasParcelas, viajaA } from "../utils/arrozal/motor.js";
import { fisuraFija, produccionAhora } from "../utils/arrozal/fisuras.js";
import { NUMEROS } from "../utils/arrozal/numeros.js";
import { abrePartida, esPartidaFutura } from "../utils/arrozal/partida.js";
import { creaPulso } from "../utils/arrozal/pulso.js";
import { HORA_ARROZAL, MEJORAS, MINUTO_ARROZAL, ORDEN_CULTIVOS, POSICIONES, RANGO_MAXIMO, REGLAS } from "../utils/arrozal/reglas.js";
import { fmtNumero, fmtRestante } from "../utils/formato.js";
import { avisa } from "../utils/ganchos.js";
import { plantilla } from "../utils/inventory/reward_labels.js";
import { creaCompra } from "./ui_arrozal_compra.js";
import { creaEdificios } from "./ui_arrozal_edificios.js";
import { creaEscena } from "./ui_arrozal_escena.js";
import { creaExtras } from "./ui_arrozal_extras.js";
import { creaFisura } from "./ui_arrozal_fisura.js";
import { creaLoto } from "./ui_arrozal_loto.js";
import { creaVacio } from "./ui_arrozal_vacio.js";
import { alTocar, barra, boton, cambioRitmo, cosecha, creaTienda, escribe, grano, icono, ICONOS, llena, parte, planta, por, rehaz } from "./ui_arrozal_tienda.js";
import { creaVestidor, iconoPieza } from "./ui_arrozal_vestidor.js";
import { showCustomConfirm, showToast } from "./ui_components.js";
import { creaNodo, creaVentana } from "./ui_ventana.js";

const LATIDO_MS = 80;
const TIENDA_CADA = 3;
const GUARDA_MS = 15000;
const MIDE_MS = 2000;
const AUSENCIA_MS = 5 * MINUTO_ARROZAL;
const NOTICIA_MS = 4500;
const PASIVA_MS = 7000;
const PISTA_MS = 15000;
const SOSTEN_MS = 250;
const FLOTANTES = 14;
const PASAJERAS = new Set(["arrastre", "semilla"]);
const FLECHAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const textos = () => ARROZAL_TEXTS[state.currentLang] ?? ARROZAL_TEXTS.es;
const nombreDe = (c) => textos().cultivos[c];
const tiempo = (ms) => fmtRestante(ms, { desde: "s", segundos: ms < HORA_ARROZAL });
const total = (n) => (n < 1e9 ? fmtNumero(Math.floor(n), { maximumFractionDigits: 0 }) : n < 1e15 ? fmtNumero(n, { notation: "compact", minimumFractionDigits: 2, maximumFractionDigits: 2 }) : grano(n));

export function montaArrozal(host) {
  let partida = null, piezas = null, conForma = false, elegida = 0, latidos = 0, visto = 0, pendiente = 0, porMinuto = 0, medido = 0;
  let guardado = Date.now(), sucio = true, avisado = false, futura = null, sinCopia = false, noticia = null;
  let estrenos = [], prendas = [], probada = null, ensayo = null, mirada = [], rayas = 0, tocada = 0;
  let pista = { id: null, desde: 0 }, encargo = null, botones = [], sitio = null, sosten = null, turno = 0, abierto = false, enfoque = false;
  const fallos = new Set();
  const quieta = () => enfoque || (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

  const raiz = creaNodo("div", "arz-raiz");
  const marco = creaNodo("div", "arz-marco");
  const caja = creaNodo("div", "arz-escena");
  const lienzo = creaNodo("canvas", "arz-lienzo");
  lienzo.setAttribute("role", "img");
  const capaVoidy = creaNodo("canvas", "arz-lienzo arz-capa-voidy");
  capaVoidy.setAttribute("aria-hidden", "true");
  const campo = creaNodo("div", "arz-campo");
  const intruso = boton("arz-intruso hidden", "intruso", () => {});
  const intrusoNombre = creaNodo("span", "arz-intruso-nombre");
  const intrusoGolpes = creaNodo("span", "arz-golpes");
  intruso.append(intrusoNombre, intrusoGolpes);
  const numeros = Array.from({ length: FLOTANTES }, () => creaNodo("span", "arz-numero"));
  const cartel = creaNodo("p", "arz-cartel");
  cartel.setAttribute("role", "status");
  const cartelIcono = creaNodo("span", "arz-cartel-icono");
  const cartelTexto = creaNodo("span");
  cartel.append(cartelIcono, cartelTexto);
  const pie = creaNodo("div", "arz-pie");
  const extra = creaNodo("strong", "arz-cambio");
  const plantar = boton("arz-boton arz-planta-ya hidden", "plantar", () => siembra([[elegida, probada]]));
  const loto = creaLoto({ caja, lee: () => partida, di: (texto) => di(texto), alCambiar: trasPremio });
  pie.append(cartel, loto.titular, extra, plantar);
  const vuelta = creaNodo("div", "arz-vuelta hidden");
  const marcador = creaNodo("div", "arz-marcador");
  const cifra = creaNodo("strong", "arz-cifra"), ritmo = creaNodo("span", "arz-ritmo"), sellos = creaNodo("span", "arz-ritmo"), cuenta = creaNodo("div", "arz-cuenta");
  const linea = creaNodo("div", "arz-fila");
  linea.append(icono("grano"), cifra);
  const segunda = creaNodo("div", "arz-fila");
  segunda.append(ritmo, sellos);
  cuenta.append(linea, segunda);
  const meta = creaNodo("div", "arz-meta"), metaDibujo = creaNodo("span", "arz-meta-dibujo"), metaBarra = barra();
  meta.setAttribute("role", "img");
  meta.append(metaDibujo, metaBarra);
  const menu = boton("arz-menu", "menu", abreMenu);
  menu.append(creaNodo("i"), creaNodo("i"), creaNodo("i"));
  marcador.append(cuenta, meta, menu);
  const semillas = creaNodo("section", "arz-semillas"), pedido = creaNodo("section", "arz-pedido"), zonaTienda = creaNodo("section", "arz-tienda");
  const fisura = creaFisura({ raiz, campo, marcador, lee: () => partida, nombreDe, di: (texto) => di(texto), quieta, alCambiar: trasPremio });
  const vacio = creaVacio({ lee: () => partida, di: (texto) => di(texto), alCambiar: trasPremio, alPactar: cambio });
  const extras = creaExtras({ raiz, lee: () => partida, di: (texto) => di(texto), alCambiar: (res) => (res ? trasPremio(res) : cambio()), alAplicarPlantilla: siembra, alEnfoque: (activo) => { enfoque = activo; } });
  cuenta.append(fisura.activos);
  caja.append(lienzo, campo, capaVoidy, fisura.grietas, intruso, ...numeros, marcador, vuelta, fisura.voz);
  marco.append(caja, pie, semillas, pedido, vacio.nodo, extras.nodo);
  raiz.append(marco, zonaTienda);

  const escena = creaEscena(lienzo, { capaVoidy, lee: () => partida, flujos, quieta, iconos: ICONOS, alFallarEscenario: () => showToast(textos().escenarioFallo, "error") });
  const vestidor = creaVestidor({ lee: () => partida, textos });
  const mano = creaCompra(zonaTienda, { alAcabar: cambio });
  const edificios = creaEdificios({ lee: () => partida, textos, alComprar, mano });
  const tienda = creaTienda(zonaTienda, { lee: () => partida, textos, alComprar, mano, alUsarForma, alViajar, alAbrirTerreno, vestidor, edificios });
  const pulso = creaPulso([simula, pinta], LATIDO_MS, { alFallar });

  const di = (texto) => {
    if (!noticia?.c && !noticia?.ropa) noticia = { texto, hasta: Date.now() + NOTICIA_MS };
  };

  const anunciaRopa = (ids) => {
    if (!ids?.length) return;
    prendas.push(...ids);
    tienda.marcaRopa(true);
  };

  function flujos() {
    if (semillas.classList.contains("hidden") || conForma || (!ensayo && Date.now() > rayas)) return [];
    const ayudas = ensayo?.ayudas ?? mirada.map((p) => p.ayudas);
    return ayudas.flatMap((lista, a) => lista.filter(({ de }) => a === elegida || de === elegida).map((ayuda) => ({ ...ayuda, a })));
  }

  function guarda() {
    guardado = Date.now();
    if (futura || guardaArrozal(partida) || avisado) return;
    avisado = true;
    showToast(textos().sinGuardar, "error");
  }

  function cambio() {
    sucio = true;
    guarda();
    if (botones.length !== partida.parcelas.length) mide();
    pintaSemillas();
    pintaPedido();
    tienda.actualiza();
  }

  function alFallar(error, paso) {
    if (!fallos.has(String(error))) console.warn("[arrozal]", error);
    fallos.add(String(error));
    if (paso === simula) repara(partida, Date.now());
  }

  function flota(i, valor, { ayuda, oro }) {
    if (quieta() || valor < 0.05 || !sitio.cajas[i]) return;
    const { x, y, w, h } = sitio.cajas[i];
    const nodo = numeros[turno++ % FLOTANTES];
    nodo.textContent = `+${cosecha(valor)}`;
    nodo.dataset.tono = oro ? "oro" : ayuda ? "ayuda" : "";
    const px = (x + w / 2) * sitio.escala;
    const py = (y + h / 2) * sitio.escala;
    nodo.animate(
      [
        { opacity: 1, transform: `translate(${px}px, ${py}px) translate(-50%, 0) scale(1.15)` },
        { opacity: 0, transform: `translate(${px}px, ${py - 44}px) translate(-50%, 0) scale(1)` },
      ],
      { duration: 900, easing: "ease-out" },
    );
  }

  function procesa(res, conVoidy) {
    const t = textos();
    if (res.ms >= AUSENCIA_MS) {
      if (res.grano >= 1) saluda(res);
    } else {
      for (const corte of res.cortes) {
        escena.corte(corte, conVoidy);
        flota(corte.i, corte.valor, corte);
      }
      for (const { premio, sellos } of res.pedidos) di(sellos > 1 ? vacio.avisoSellos(premio, sellos) : plantilla(t.pedidoHecho, { n: grano(premio) }));
    }
    anunciaRopa(res.ropa);
    if (res.pedidos.length || res.ropa.length || Boolean(partida.pedido) === pedido.classList.contains("hidden")) cambio();
  }

  function trasPremio(res) {
    procesa(res, false);
    sucio = true;
    medido = 0;
    guarda();
  }

  function saluda({ ms, grano: ganado }) {
    const t = textos();
    pendiente = Math.min(partida.grano, pendiente + ganado);
    vuelta.classList.remove("hidden");
    rehaz(
      vuelta,
      creaNodo("span", "", plantilla(t.vuelta, { t: fmtRestante(ms, { segundos: false }) })),
      creaNodo("strong", "arz-cifra", `+${grano(pendiente)}`),
      boton("arz-boton", "recoger", recoge, t.recoger),
    );
  }

  function recoge() {
    pendiente = 0;
    vuelta.classList.add("hidden");
  }

  function pulsa(i) {
    const t = textos();
    if (conForma) {
      if (!admiteForma(partida, i)) return;
      const dondeForma = partida.donde;
      showCustomConfirm(plantilla(partida.parcelas[i].polo ? t.formaRepite : t.formaConfirma, { n: i + 1, p: fmtNumero(NUMEROS.forma.suma, { style: "percent", maximumFractionDigits: 0 }) }), () => {
        if (!conForma || partida.donde !== dondeForma) return;
        const antes = new Set(partida.ropa);
        if (!ponForma(partida, i)) return;
        conForma = false;
        recoge();
        di(plantilla(textos().formaHecha, { n: i + 1 }));
        anunciaRopa(partida.ropa.filter((id) => !antes.has(id)));
        cambio();
      });
      return;
    }
    if (probada && elegida === i) {
      siembra([[i, probada]]);
      return;
    }
    const ahora = Date.now();
    if (elegida !== i || ahora - tocada > NOTICIA_MS) rayas = ahora + NOTICIA_MS;
    tocada = ahora;
    if (elegida !== i) {
      elegida = i;
      pintaSemillas();
      if (!sosten) acercaChip();
    }
    const res = toca(partida, i);
    if (!res) return;
    if (!res.cortes.length) escena.roza(i);
    procesa(res, false);
  }

  function golpea() {
    const res = golpeaVisita(partida, { critico: extras.esCritico(Date.now()) });
    if (!res) return;
    escena.golpea(res.vencida);
    if (!res.vencida) return;
    di(res.critico ? extras.avisoCritico(grano(res.grano)) : `+${grano(res.grano)}`);
    anunciaRopa(res.ropa);
    cambio();
  }

  function alComprar(ids, veces, seguido) {
    const antes = desbloqueados(partida);
    if (!ids.filter((id) => compra(partida, id, veces)).length) return;
    estrenos.push(...desbloqueados(partida).filter((c) => !antes.includes(c)));
    sucio = true;
    if (seguido && botones.length === partida.parcelas.length) tienda.actualiza();
    else cambio();
  }

  function limpiaCampo() {
    conForma = false;
    elegida = rayas = tocada = 0;
    probada = ensayo = sosten = null;
    estrenos = [];
    prendas = [];
    noticia = null;
  }

  function alUsarForma() {
    conForma = true;
    cambio();
  }

  function alViajar(id) {
    if (id === partida.donde) return escena.cargaEscenario();
    if (!viajaA(partida, id)) return;
    limpiaCampo();
    cambio();
    escena.cargaEscenario();
  }

  function alAbrirTerreno(id) {
    if (abreTerreno(partida, id)) cambio();
  }

  function parcelaEn(ev) {
    const { left, top } = campo.getBoundingClientRect();
    const x = (ev.clientX - left) / sitio.escala;
    const y = (ev.clientY - top) / sitio.escala;
    return sitio.cajas.findIndex((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
  }

  function mide() {
    sitio = escena.mide();
    caja.style.height = `${sitio.alto}px`;
    campo.style.setProperty("--escala", sitio.escala);
    if (botones.length !== partida.parcelas.length) {
      botones = partida.parcelas.map((_, i) => {
        const b = boton("arz-parcela", `parcela-${i}`, (ev) => {
          if (!ev.detail) pulsa(i);
        });
        b.append(creaNodo("span", "arz-falta"), creaNodo("span", "arz-prima"));
        return b;
      });
      rehaz(campo, ...botones);
    }
    botones.forEach((b, i) => {
      const { x, y, w, h } = sitio.cajas[i];
      const px = (n) => `${n * sitio.escala}px`;
      Object.assign(b.style, { left: px(x), top: px(y), width: px(w), height: px(h) });
    });
  }

  function recibe(ayudas = []) {
    const suma = new Map();
    for (const { c, valor } of ayudas) suma.set(c, (suma.get(c) ?? 0) + valor);
    return [...suma].map(([c, valor]) => ` · ${nombreDe(c)} ${parte(valor, 0)}`).join("");
  }

  function rotuloDe(i) {
    const t = textos();
    const { c, viva, lista } = partida.parcelas[i];
    const rotulo = !viva ? t.parcelaVacia : lista <= partida.t ? t.parcelaLista : t.parcela;
    return plantilla(rotulo, { n: i + 1, c: nombreDe(c) }) + recibe(mirada[i]?.ayudas);
  }

  function pintaParcelas() {
    const t = textos();
    mirada = miraCampo(partida);
    campo.classList.toggle("arz-ensayo", Boolean(ensayo));
    mirada.forEach(({ prima: actual, falta }, i) => {
      const { prima, toca: afectada } = ensayo?.parcelas[i] ?? { prima: actual, toca: false };
      const b = botones[i];
      const [cuanto, ayuda] = b.children;
      escribe(cuanto, !partida.parcelas[i].viva ? "" : falta ? tiempo(falta) : t.lista);
      escribe(ayuda, Math.abs(prima) >= 0.005 ? parte(prima, 0) : "");
      ayuda.dataset.signo = prima < 0 ? "baja" : "sube";
      b.classList.toggle("arz-afectada", afectada);
      b.setAttribute("aria-disabled", String(conForma && !admiteForma(partida, i)));
      b.classList.toggle("arz-elegida", i === elegida && !semillas.classList.contains("hidden"));
      const rotulo = rotuloDe(i);
      if (b.getAttribute("aria-label") !== rotulo) b.setAttribute("aria-label", rotulo);
    });
  }

  function chip(c, foco, pulsado, alPulsar, detalle) {
    const b = boton("arz-chip", foco, alPulsar);
    b.setAttribute("aria-pressed", String(pulsado));
    const letras = creaNodo("span", "arz-chip-letras");
    const nombre = creaNodo("strong", "", nombreDe(c));
    nombre.prepend(icono(`pasiva${c}`));
    letras.append(nombre, creaNodo("span", "", detalle));
    b.append(planta(c), letras);
    return b;
  }

  function siembra(cambios) {
    const res = plantaEn(partida, cambios);
    probada = null;
    for (const [i] of cambios) escena.roza(i);
    apunta("semilla");
    procesa(res, false);
    cambio();
  }

  function prueba(c) {
    if (c === probada) {
      siembra([[elegida, c]]);
      return;
    }
    probada = c;
    pintaSemillas();
  }

  function filaPasiva(c) {
    const fila = creaNodo("div", "arz-pasiva");
    fila.append(icono(`pasiva${c}`), creaNodo("span", "", textos().pasivas[c]));
    return fila;
  }

  function acercaChip() {
    const fila = semillas.firstChild;
    const puesto = fila?.querySelector("[aria-pressed=true]")?.getBoundingClientRect();
    if (!puesto) return;
    const { left, right } = fila.getBoundingClientRect();
    fila.scrollLeft += Math.min(0, puesto.left - left) + Math.max(0, puesto.right - right);
  }

  function pintaEnsayo() {
    const t = textos();
    const n = ensayo?.cambio ?? 0;
    plantar.classList.toggle("hidden", !ensayo);
    escribe(plantar, t.plantar);
    escribe(extra, ensayo ? cambioRitmo(n, t) : "");
    extra.dataset.signo = n <= -0.05 ? "baja" : "sube";
  }

  function pintaSemillas() {
    const t = textos();
    const hay = comparaCultivos(partida, elegida);
    const { c: puesta, viva } = partida.parcelas[elegida];
    if (conForma || (viva && probada === puesta) || !hay.some(({ c }) => c === probada)) probada = null;
    ensayo = probada && previa(partida, elegida, probada);
    pintaEnsayo();
    campo.classList.toggle("arz-eligiendo", conForma);
    campo.classList.toggle("arz-arrastra", nivelDe(partida, "arrastre") > 0);
    semillas.classList.toggle("hidden", hay.length < 2 && !conForma);
    if (conForma) {
      rehaz(semillas, boton("arz-boton", "forma-no", () => {
        conForma = false;
        cambio();
      }, t.dejarlo));
      return;
    }
    const vista = probada ?? puesta;
    const best = Math.max(0, ...hay.map(({ cambio: d }) => d));
    const fila = creaNodo("div", "arz-chips");
    fila.append(...hay.map(({ c, tarda, cambio: d }) => {
      const b = chip(c, `semilla-${c}`, c === vista, () => prueba(c), Math.abs(d) < 0.05 ? tiempo(tarda) : `${tiempo(tarda)} · ${cambioRitmo(d, t)}`);
      if (d >= 0.05) b.dataset.delta = d === best ? "best" : "up";
      else if (d <= -0.05) b.dataset.delta = "down";
      return b;
    }));
    const acciones = creaNodo("div", "arz-chips");
    acciones.append(boton("arz-boton", "todas", () => siembra(partida.parcelas.map((_, i) => [i, vista])), t.enTodas));
    if (nivelDe(partida, "mezcla")) acciones.append(boton("arz-boton", "mezclar", () => siembra(mezcla(partida)), t.mezclar));
    const { scrollLeft = 0 } = semillas.firstChild ?? {};
    rehaz(semillas, fila, filaPasiva(vista), acciones);
    fila.scrollLeft = scrollLeft;
  }

  function pintaPedido() {
    const t = textos();
    const p = partida.pedido;
    pedido.classList.toggle("hidden", !p);
    encargo = null;
    if (!p) return;
    const premio = creaNodo("span", "arz-premio", plantilla(t.pedidoPremio, { n: grano(premioPedido(partida)) }));
    const titulo = creaNodo("strong", "", t.pedido);
    if (!p.elegido) {
      const lados = creaNodo("div", "arz-chips");
      lados.append(...p.lados.map((c) => chip(c, `bando-${c}`, false, () => {
        if (eligePedido(partida, c)) cambio();
      }, por(REGLAS.pedidoElegido))));
      rehaz(pedido, titulo, lados, premio);
      return;
    }
    encargo = { avance: barra(), lleva: creaNodo("span", "arz-premio") };
    rehaz(pedido, titulo, planta(p.elegido), creaNodo("span", "arz-premio", `${nombreDe(p.elegido)} ${por(REGLAS.pedidoElegido)}`), encargo.avance, encargo.lleva, premio);
  }

  const apunta = (id) => {
    if (!partida.pistas.includes(id)) partida.pistas.push(id);
  };

  function pistaDe() {
    const sinVer = (id) => !partida.pistas.includes(id);
    const { parcelas } = partida;
    if (partida.vida < MEJORAS.resiembra.coste) {
      if (parcelas.some((p) => p.viva && p.lista <= partida.t)) return "cosecha";
      return parcelas.some((p) => p.viva) ? "crece" : "planta";
    }
    if (partida.fisura.abierta && fisuraFija(partida)) return "fisura";
    if (partida.visita && !Object.keys(partida.album).length) return "visita";
    if (!cuentaEdificios(partida) && partida.grano >= NUMEROS.edificios.base[NUMEROS.orden[0]].coste) return "compra";
    if (nivelDe(partida, "arrastre") && sinVer("arrastre")) return "arrastre";
    const variado = new Set(parcelas.map((p) => p.c)).size > 1;
    if (desbloqueados(partida).length > 1 && !variado && sinVer("semilla")) return "semilla";
    if (partida.pedido && !partida.pedido.elegido && !partida.pedidos) return "pedido";
    if (partida.rango >= RANGO_MAXIMO && !partida.formas) return "forma";
    return null;
  }

  function pintaCartel(ahora) {
    const t = textos();
    const id = pistaDe();
    if (id !== pista.id) pista = { id, desde: ahora };
    else if (PASAJERAS.has(id) && ahora - pista.desde > PISTA_MS) apunta(id);
    const fijo = conForma ? t.formaToca : ensayo ? `${nombreDe(probada)}${recibe(ensayo.ayudas[elegida])}` : null;
    if (noticia && ahora > noticia.hasta) noticia = null;
    if (!noticia?.c && !noticia?.ropa && (estrenos.length || prendas.length)) {
      if (estrenos.length) {
        const c = estrenos.shift();
        noticia = { c, texto: `${plantilla(t.nueva, { n: nombreDe(c) })}. ${t.pasivas[c]}`, hasta: ahora + PASIVA_MS };
      } else {
        const id = prendas.shift();
        noticia = { ropa: id, texto: plantilla(t.ropaNueva, { n: t.piezas[id] }), hasta: ahora + NOTICIA_MS };
      }
    }
    if (!noticia) loto.avisa();
    const claveIcono = !fijo ? (noticia?.c ? `c:${noticia.c}` : noticia?.ropa ? `r:${noticia.ropa}` : "") : "";
    if ((cartel.dataset.icono ?? "") !== claveIcono) {
      cartel.dataset.icono = claveIcono;
      cartelIcono.replaceChildren(...(!fijo && noticia?.c ? [icono(`pasiva${noticia.c}`)] : !fijo && noticia?.ropa ? [iconoPieza(noticia.ropa)] : []));
    }
    const aviso = fijo ?? noticia?.texto ?? (id ? t.pistas[id] : null);
    const libre = !aviso;
    escribe(cartelTexto, aviso ?? "");
    cartel.classList.toggle("arz-avisa", Boolean(aviso));
    cartel.classList.toggle("hidden", libre);
    loto.pinta(libre);
  }

  function pintaMarcador() {
    const t = textos();
    const real = Math.max(0, partida.grano - pendiente);
    visto = quieta() || Math.abs(real - visto) < 1 ? real : visto + (real - visto) * 0.25;
    escribe(cifra, total(visto));
    escribe(ritmo, porMinuto >= 1 ? plantilla(t.porMinuto, { n: grano(porMinuto) }) : "");
    escribe(sellos, partida.pedidos ? plantilla(t.sellos, { n: fmtNumero(partida.sellos) }) : "");
    const sig = siguienteCultivo(partida);
    if (metaDibujo.dataset.c !== (sig ?? "forma")) {
      metaDibujo.dataset.c = sig ?? "forma";
      metaDibujo.replaceChildren(sig ? planta(sig) : icono("forma"));
    }
    const todas = todasParcelas(partida);
    const polos = todas.filter((p) => p.polo).length;
    const precio = sig ? NUMEROS.edificios.base[sig].coste : 0;
    llena(metaBarra, sig ? partida.grano / precio : polos / todas.length);
    meta.setAttribute("aria-label", sig ? plantilla(t.siguiente, { n: grano(partida.grano), m: grano(precio) }) : plantilla(t.todas, { n: polos, m: todas.length }));
  }

  function pintaIntruso() {
    const t = textos();
    escena.trae(partida.visita, piezas);
    const lugar = partida.visita && escena.sitioIntruso();
    intruso.classList.toggle("hidden", !lugar);
    extras.pintaDebil(intruso, lugar ? partida.visita : null);
    if (!lugar) return;
    const { c, paleta, especial, golpes } = partida.visita;
    const nombre = plantilla(t.visitaPaleta[paleta], { n: (especial ? t.visitaEspecial : t.visitaSoldado)[c] });
    escribe(intrusoNombre, nombre);
    intruso.dataset.paleta = paleta;
    intruso.setAttribute("aria-label", plantilla(t.espantar, { n: nombre }));
    if (intrusoGolpes.childElementCount !== golpes) intrusoGolpes.replaceChildren(...Array.from({ length: golpes }, () => creaNodo("i")));
    const lado = `${lugar.lado * sitio.escala}px`;
    Object.assign(intruso.style, { width: lado, height: lado, transform: `translate(${lugar.x * sitio.escala}px, ${lugar.y * sitio.escala}px)` });
  }

  function simula() {
    const ahora = Date.now();
    const habiaMad = partida.vacio?.mad > 0;
    const res = avanza(partida, ahora, { visitan: Object.keys(piezas?.facciones ?? {}) });
    if (habiaMad && !(partida.vacio?.mad > 0)) { sucio = true; medido = 0; }
    procesa(res, true);
    fisura.pasa(res.ms);
    if (loto.pasa(res.ms)) cambio();
    if (sosten && !probada && ahora - sosten.t >= SOSTEN_MS) {
      sosten.t = ahora;
      pulsa(sosten.i);
    }
    if (ahora - guardado >= GUARDA_MS) guarda();
  }

  function pinta() {
    latidos++;
    const ahora = Date.now();
    pintaMarcador();
    pintaParcelas();
    pintaCartel(ahora);
    pintaIntruso();
    fisura.pinta();
    vacio.pinta();
    extras.pinta();
    if (encargo && partida.pedido) {
      const lleva = partida.pedido.lleva / partida.pedido.meta;
      llena(encargo.avance, lleva);
      escribe(encargo.lleva, plantilla(textos().pedidoLleva, { n: fmtNumero(Math.floor(100 * lleva)) }));
    }
    if (latidos % TIENDA_CADA === 0) tienda.actualiza();
    if (sucio && ahora - medido >= MIDE_MS) {
      sucio = false;
      medido = ahora;
      porMinuto = produccionAhora(partida);
    }
  }

  function filaAlbum(c) {
    const t = textos();
    const cuentas = partida.album[c];
    const tr = creaNodo("tr", cuentas ? "" : "arz-por-ver");
    const th = creaNodo("th");
    th.scope = "row";
    th.append(planta(c), creaNodo("span", "", cuentas ? nombreDe(c) : t.porVer));
    tr.append(th, ...t.albumPaletas.map((_, k) => creaNodo("td", "", fmtNumero(cuentas?.[k] ?? 0))));
    return tr;
  }

  function abreMenu() {
    const t = textos();
    const ventana = creaVentana(t.menu, t.cerrar, "arz-ventana");
    const tabla = creaNodo("table", "arz-tabla");
    const cabeza = creaNodo("tr");
    cabeza.append(creaNodo("td"), ...t.albumPaletas.map((n) => {
      const th = creaNodo("th", "", n);
      th.scope = "col";
      return th;
    }));
    tabla.append(cabeza, ...ORDEN_CULTIVOS.map(filaAlbum));
    const archivo = creaNodo("input");
    archivo.type = "file";
    archivo.accept = "application/json,.json";
    archivo.hidden = true;
    archivo.addEventListener("change", () => importa(archivo, ventana));
    const acciones = creaNodo("div", "arz-chips");
    acciones.append(
      boton("arz-boton", "exportar", exporta, t.exportar),
      boton("arz-boton", "importar", () => archivo.click(), t.importar),
      boton("arz-boton", "borrar", () => {
        ventana.cerrar();
        showCustomConfirm(t.borrarConfirma, () => empieza(partidaNueva(Date.now())));
      }, t.borrar),
      archivo,
    );
    ventana.caja.append(tabla, loto.ficha(), fisura.ficha(), acciones);
    ventana.mostrar();
  }

  function empieza(nueva) {
    partida = nueva;
    limpiaRopaVoidy(partida.ropa);
    limpiaCampo();
    loto.empieza();
    tienda.marcaRopa(false);
    recoge();
    cambio();
    escena.cargaEscenario();
  }

  function exporta() {
    guarda();
    const url = URL.createObjectURL(new Blob([futura ?? JSON.stringify(partida)], { type: "application/json" }));
    const a = creaNodo("a");
    a.href = url;
    a.download = `voidstonks_arrozal_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importa(archivo, ventana) {
    const [fichero] = archivo.files;
    archivo.value = "";
    if (!fichero) return;
    const texto = await fichero.text();
    const nueva = abrePartida(texto);
    if (!nueva) {
      showToast(esPartidaFutura(texto) ? textos().importarFutura : textos().importarMal, "error");
      return;
    }
    ventana.cerrar();
    showCustomConfirm(textos().importarConfirma, () => {
      empieza(nueva);
      di(textos().importado);
    });
  }

  function rotula() {
    const t = textos();
    lienzo.setAttribute("aria-label", t.escena);
    menu.setAttribute("aria-label", t.menu);
    cifra.setAttribute("aria-label", t.grano);
    pintaSemillas();
    pintaPedido();
    tienda.traduce();
    fisura.traduce();
    vacio.traduce();
    extras.traduce();
    avisaFutura();
  }

  function avisaFutura() {
    zonaTienda.classList.toggle("hidden", Boolean(futura));
    for (const nodo of [campo, marcador, vacio.nodo, extras.nodo, semillas, pedido]) nodo.inert = Boolean(futura);
    if (!futura) return;
    const t = textos();
    vuelta.classList.remove("hidden");
    rehaz(vuelta, creaNodo("p", "arz-futura", sinCopia ? t.sinCopia : t.futura), boton("arz-boton", "exportar", exporta, t.exportar));
  }

  function carga() {
    const { partida: leida, rota, futura: ajena, sinCopia: faltaEspacio } = cargaArrozal();
    partida = leida;
    futura = ajena;
    sinCopia = faltaEspacio;
    guardado = Date.now();
    recoge();
    if (futura) { pulso.para(); escena.para(); fisura.cierra(); }
    else limpiaRopaVoidy(partida.ropa);
    visto = partida.grano;
    sucio = true;
    if (rota) di(textos().rota);
  }

  function recarga() {
    carga();
    limpiaCampo();
    loto.empieza();
    mide();
    rotula();
    escena.cargaEscenario();
    if (abierto && !futura) { fisura.abre(); pulso.arranca(); escena.arranca(); }
  }

  const alCambiarOtra = (ev) => { if (ev.key === CLAVE_ARROZAL || ev.key === null) recarga(); };
  const suelta = () => {
    if (sosten) acercaChip();
    sosten = null;
  };
  const fueraCampo = (ev) => {
    if (!campo.contains(ev.target)) rayas = 0;
  };
  const alTecla = (ev) => {
    if (ev.key === "Escape") rayas = 0;
  };

  campo.addEventListener("pointerdown", (ev) => {
    const i = parcelaEn(ev);
    if (i < 0 || ev.button) return;
    if (!conForma) sosten = { i, t: Date.now() + SOSTEN_MS };
    pulsa(i);
  });
  campo.addEventListener("pointermove", (ev) => {
    if (!sosten) return;
    const i = parcelaEn(ev);
    if (i < 0 || i === sosten.i || !nivelDe(partida, "arrastre")) return;
    sosten = { i, t: Date.now() };
    apunta("arrastre");
    pulsa(i);
  });
  campo.addEventListener("contextmenu", (ev) => ev.preventDefault());
  campo.addEventListener("keydown", (ev) => {
    const giro = FLECHAS[ev.key];
    const i = botones.indexOf(document.activeElement);
    if (!giro || i < 0) return;
    ev.preventDefault();
    const [x, y] = POSICIONES[i];
    botones[POSICIONES.findIndex(([a, b]) => a === x + giro[0] && b === y + giro[1])]?.focus();
  });
  alTocar(intruso, golpea);

  carga();
  host.replaceChildren(raiz);
  mide();
  rotula();
  const globales = { storage: alCambiarOtra, resize: () => { if (abierto) mide(); }, pointerup: suelta, pointercancel: suelta, pointerdown: fueraCampo, keydown: alTecla };
  for (const [tipo, fn] of Object.entries(globales)) globalThis.addEventListener(tipo, fn);
  cargaPiezasArrozal()
    .then((p) => (piezas = p))
    .catch((error) => console.warn("[arrozal]", error));

  function cierra() {
    abierto = false;
    tienda.pausa();
    fisura.cierra();
    escena.para();
    if (!pulso.para()) return;
    suelta();
    guarda();
    avisa("arrozal-cerrado");
  }

  return {
    abre() {
      abierto = true;
      mide();
      tienda.abre();
      if (futura) return;
      fisura.abre();
      pulso.arranca();
      escena.arranca();
    },
    cierra,
    recarga,
    traduce: rotula,
    desmonta() {
      cierra();
      extras.desmonta();
      tienda.desmonta();
      escena.desmonta();
      for (const [tipo, fn] of Object.entries(globales)) globalThis.removeEventListener(tipo, fn);
      raiz.remove();
    },
  };
}
