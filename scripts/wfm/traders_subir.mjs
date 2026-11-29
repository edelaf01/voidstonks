const API = process.env.API || "https://shrill-brook-d8aa.edelamf0.workers.dev";
const ORIGEN = "https://api.warframestat.us/pc";
const INTENTOS = 3;
const PAUSA_MS = 4000;
const TIMEOUT_MS = 20000;

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function pedirJson(url, opciones = {}) {
  const res = await fetch(url, { ...opciones, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function conReintentos(url) {
  let ultimo;
  for (let i = 1; i <= INTENTOS; i++) {
    try {
      const doc = await pedirJson(url);
      if (!doc || typeof doc !== "object" || Array.isArray(doc) || typeof doc.expiry !== "string") throw new Error(`forma inesperada ${url}`);
      return doc;
    } catch (e) {
      ultimo = e;
      console.error(`intento ${i}/${INTENTOS}: ${e.message}`);
      if (i < INTENTOS) await espera(PAUSA_MS * i);
    }
  }
  console.error(`sin datos de ${url}: ${ultimo?.message}`);
  return null;
}

async function previos() {
  try {
    return await pedirJson(`${API}/?type=traders&_cb=${Date.now()}`, { cache: "no-store" });
  } catch (e) {
    console.error(`sin valor previo en el worker: ${e.message}`);
    return null;
  }
}

async function main() {
  const secreto = process.env.PRECIOS_SECRET;
  if (!secreto) throw new Error("Falta PRECIOS_SECRET");

  const [vault, baro] = await Promise.all([
    conReintentos(`${ORIGEN}/vaultTrader?language=en`),
    conReintentos(`${ORIGEN}/voidTrader?language=en`),
  ]);
  if (!vault && !baro) throw new Error("warframestat no responde ni a vaultTrader ni a voidTrader");

  let cuerpo = { vault, baro };
  if (!vault || !baro) {
    const previo = await previos();
    cuerpo = { vault: vault || previo?.vault || null, baro: baro || previo?.baro || null };
  }

  const res = await fetch(`${API}/?type=traders_subir`, {
    method: "POST",
    headers: { "X-Precios-Secret": secreto, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`subida ${res.status}: ${texto.slice(0, 200)}`);
  console.log(`subido vault=${!!cuerpo.vault} baro=${!!cuerpo.baro} (nuevos: vault=${!!vault} baro=${!!baro})`);
  if (!vault || !baro) process.exitCode = 1;
}

main().catch((e) => { console.error(e.message); process.exit(1); });
