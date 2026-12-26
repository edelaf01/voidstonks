const ESPERA_MS = 400;
const LENTO_MS = 240;
const RAPIDO_MS = 75;
const ACELERA = 0.85;
const CALMA_MS = 500;
const MARGEN = 10;

const lejos = (a, ev) => Math.hypot(ev.clientX - a.x, ev.clientY - a.y) > MARGEN;

export function creaCompra(host, { alAcabar, ventana = globalThis }) {
  let ultima = null;
  let sosten = null;
  let repetida = false;

  function para() {
    if (!sosten) return;
    const { b, x, y, reloj, veces } = sosten;
    clearTimeout(reloj);
    for (const [tipo, oye] of Object.entries(ESCUCHAS)) ventana.removeEventListener(tipo, oye);
    sosten = null;
    if (!veces) return;
    ultima = { clave: b.dataset.foco, x, y, t: Date.now() };
    alAcabar();
  }

  function repite() {
    if (!sosten.b.getClientRects().length) {
      para();
      return;
    }
    if (sosten.hacer(true)) {
      sosten.veces++;
      repetida = true;
    }
    sosten.reloj = setTimeout(repite, sosten.ritmo);
    sosten.ritmo = Math.max(RAPIDO_MS, sosten.ritmo * ACELERA);
  }

  function alMover(ev) {
    if (ev.pointerId !== sosten.dedo || !lejos(sosten, ev)) return;
    if ((ev.pointerType !== "mouse" && !sosten.veces) || !sosten.b.contains(document.elementFromPoint(ev.clientX, ev.clientY))) para();
  }

  const ESCUCHAS = { pointermove: alMover, pointerup: para, pointercancel: para, blur: para, visibilitychange: para, wheel: para };

  function mantiene(b, hacer) {
    b.addEventListener("pointerdown", (ev) => {
      if (ev.button || !ev.isPrimary) return;
      para();
      sosten = { b, hacer, dedo: ev.pointerId, x: ev.clientX, y: ev.clientY, veces: 0, ritmo: LENTO_MS, reloj: setTimeout(repite, ESPERA_MS) };
      for (const [tipo, oye] of Object.entries(ESCUCHAS)) ventana.addEventListener(tipo, oye);
    });
    b.addEventListener("contextmenu", (ev) => {
      if (sosten) ev.preventDefault();
    });
  }

  function pulsa(ev, clave, hacer) {
    if (ev.detail && repetida) {
      repetida = false;
      return;
    }
    const t = Date.now();
    if (ultima && ultima.clave !== clave && t - ultima.t < CALMA_MS && !(ev.detail && lejos(ultima, ev))) {
      ultima.t = t;
      return;
    }
    if (hacer(false)) ultima = { clave, x: ev.clientX, y: ev.clientY, t };
  }

  host.addEventListener("pointerdown", () => (repetida = false), true);
  host.addEventListener("keydown", (ev) => {
    if (ev.key === "Tab") ultima = null;
    if (ev.repeat && ev.key === "Enter") ev.preventDefault();
  });

  return { mantiene, pulsa, para };
}
