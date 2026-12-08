const hayJuego = (juegoEnX11) => {
  try {
    return !!juegoEnX11();
  } catch {
    return false;
  }
};

export function creaEligeFuente({ plataforma, env, juegoEnX11, listaFuentes }) {
  const sesionWayland = plataforma === "linux" && String(env.XDG_SESSION_TYPE || "").startsWith("wayland");
  const conXwayland = sesionWayland && !!env.DISPLAY;
  let motor = null;

  const pideFuentes = async (m) => {
    if (m !== "x11") return listaFuentes();
    const sesion = env.XDG_SESSION_TYPE;
    env.XDG_SESSION_TYPE = "x11";
    try {
      return await listaFuentes();
    } finally {
      env.XDG_SESSION_TYPE = sesion;
    }
  };

  return async function eligeFuente() {
    const m = motor || (conXwayland && hayJuego(juegoEnX11) ? "x11" : "sistema");
    const fuentes = motor ? await listaFuentes() : await pideFuentes(m);
    const wf = fuentes?.find((f) => f.name === "Warframe");
    if (!motor && (m === "x11" || !conXwayland || wf)) {
      console.log(`[captura] motor ${m}`);
      motor = m;
    }
    if (!fuentes?.length) return null;
    if (wf) return wf;
    if (m === "sistema" && sesionWayland) {
      return fuentes.find((f) => f.id.startsWith("screen:")) || fuentes[0];
    }
    return null;
  };
}
