const URL_ACTUALIZACIONES = "https://api.github.com/repos/edelaf01/voidstonks/releases/latest";
export const URL_RELEASES = "https://voidstonks.com/releases.html";

export function parseSemver(valor) {
  if (typeof valor !== "string") return null;
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(valor.trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] || "",
  };
}

export function esMasNueva(remota, actual) {
  const r = parseSemver(remota);
  const a = parseSemver(actual);
  if (!r || !a || r.prerelease) return false;
  if (r.major !== a.major) return r.major > a.major;
  if (r.minor !== a.minor) return r.minor > a.minor;
  if (r.patch !== a.patch) return r.patch > a.patch;
  return Boolean(a.prerelease);
}

export async function comprobarActualizacion({
  versionActual,
  fetch: pedir = globalThis.fetch,
  url = URL_ACTUALIZACIONES,
  timeoutMs = 8000,
  signal,
} = {}) {
  try {
    const signals = [AbortSignal.timeout(timeoutMs)];
    if (signal) signals.push(signal);
    const res = await pedir(url, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "VoidStonks-Desktop" },
      signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0],
    });
    if (!res?.ok) return null;
    const data = await res.json();
    if (!data || data.draft || data.prerelease || typeof data.tag_name !== "string") return null;
    if (!esMasNueva(data.tag_name, versionActual)) return null;
    const tag = data.tag_name.trim();
    return { version: tag.replace(/^v/i, ""), tag, url: URL_RELEASES };
  } catch {
    return null;
  }
}
