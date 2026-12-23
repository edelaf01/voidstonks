import argparse
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import anuncios_recientes as ar

RECIENTES = os.path.join(AQUI, "recientes")
REENTRENOS = os.path.join(AQUI, "reentrenos")
HIST_DEFECTO = "/var/home/ppsoy/Documentos/GitHub/Voidstonks-cron/historial_precios"
DIAS = 7
PRECIO_MAX = 25000
MIN_ANUNCIOS = 5
GIT_TIMEOUT = 120
MAX_DIAS_HISTORIAL = 180
CF_WORKER_URL_DEFECTO = "https://soft-mountain-28fe.edelamf0.workers.dev"


def destino_publicar():
    hist = os.environ.get("VOIDSTONKS_HIST") or HIST_DEFECTO
    return os.path.join(hist, "wfm_semanal.json")


def fecha_registro(contrato):
    fechas = [t for t in (ar.instante(contrato.get("visto")), ar.instante(contrato.get("created"))) if t]
    return max(fechas) if fechas else None


def es_valida(contrato):
    if contrato.get("visible") is False or contrato.get("closed") is True:
        return False
    precio = contrato.get("buyout_price")
    if isinstance(precio, bool) or not isinstance(precio, (int, float)):
        return False
    if not (contrato.get("is_direct_sell") or precio is not None):
        return False
    if not (0 < precio <= PRECIO_MAX):
        return False
    item = contrato.get("item")
    if not isinstance(item, dict):
        return False
    if "type" in item and item["type"] != "riven":
        return False
    arma = item.get("weapon_url_name")
    return isinstance(arma, str) and bool(arma)


def agregar_wfm(carpeta, ahora, dias=DIAS):
    rf = ar.rutas_fuentes(carpeta)
    limite = (ahora - timedelta(days=dias)).strftime("%Y-%m-%dT%H:%M:%S")
    desde_fichero = (ahora - timedelta(days=dias + 1)).strftime("%Y-%m-%d")
    rutas = [r for r in rf.get("recolector", []) if os.path.basename(r)[:10] >= desde_fichero]
    rutas.extend(rf.get("barrido", []))

    leidas = 0
    en_ventana = 0
    por_id = {}
    for ruta in rutas:
        filas, _ = ar.leer_jsonl(ruta)
        leidas += len(filas)
        for c in filas:
            ts = fecha_registro(c)
            if ts is None or ts < limite:
                continue
            en_ventana += 1
            cid = c["id"]
            prev = por_id.get(cid)
            if prev is None or ts >= prev[0]:
                por_id[cid] = (ts, c)

    por_arma = defaultdict(list)
    validas = 0
    for _, c in por_id.values():
        if not es_valida(c):
            continue
        validas += 1
        por_arma[c["item"]["weapon_url_name"]].append(c["buyout_price"])

    fecha = ahora.strftime("%Y-%m-%d")
    resultado = {}
    for arma in sorted(por_arma):
        precios = por_arma[arma]
        if len(precios) < MIN_ANUNCIOS:
            continue
        resultado[arma] = {
            "wfm_avg": round(sum(precios) / len(precios)),
            "web_min": round(min(precios)),
            "web_max": round(max(precios)),
            "wfm_market_sample": len(precios),
            "wfm_fecha": fecha,
        }
    return resultado, {"leidas": leidas, "ventana": en_ventana, "unicas": len(por_id), "validas": validas}


def historial_wfm(carpeta, ahora, dias=DIAS, max_dias=MAX_DIAS_HISTORIAL):
    rf = ar.rutas_fuentes(carpeta)
    hoy = ahora.strftime("%Y-%m-%d")
    por_dia = defaultdict(lambda: defaultdict(dict))
    for ruta in rf.get("recolector", []) + rf.get("barrido", []):
        for c in ar.leer_jsonl(ruta)[0]:
            ts = fecha_registro(c)
            if ts is None or ts[:10] > hoy or not es_valida(c):
                continue
            anuncios = por_dia[ts[:10]][c["item"]["weapon_url_name"]]
            prev = anuncios.get(c["id"])
            if prev is None or ts >= prev[0]:
                anuncios[c["id"]] = (ts, c["buyout_price"])
    if not por_dia:
        return {}

    fin = datetime.strptime(hoy, "%Y-%m-%d")
    primero = datetime.strptime(min(por_dia), "%Y-%m-%d") + timedelta(days=dias - 1)
    dia = max(primero, fin - timedelta(days=max_dias - 1))
    historial = defaultdict(dict)
    while dia <= fin:
        ventana = defaultdict(dict)
        for atras in range(dias - 1, -1, -1):
            clave = (dia - timedelta(days=atras)).strftime("%Y-%m-%d")
            for arma, anuncios in por_dia.get(clave, {}).items():
                ventana[arma].update(anuncios)
        for arma, anuncios in ventana.items():
            if len(anuncios) >= MIN_ANUNCIOS:
                media = sum(precio for _, precio in anuncios.values()) / len(anuncios)
                historial[arma][dia.strftime("%Y-%m-%d")] = [round(media), len(anuncios)]
        dia += timedelta(days=1)
    return {arma: historial[arma] for arma in sorted(historial)}


def enviar_historial(historial, fecha):
    secreto = os.environ.get("CF_WORKER_SECRET")
    if not historial or not secreto:
        print(f"aviso: historial wfm no enviado ({'falta CF_WORKER_SECRET' if historial else 'sin datos'})")
        return 1
    base = (os.environ.get("CF_WORKER_URL") or CF_WORKER_URL_DEFECTO).rstrip("/")
    cuerpo = json.dumps({"generated": fecha, "weapons": historial}, separators=(",", ":")).encode("utf-8")
    try:
        peticion = urllib.request.Request(
            f"{base}/update_wfm_history",
            data=cuerpo,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {secreto}",
                "User-Agent": "voidstonks-reentrenar",
            },
            method="POST",
        )
        with urllib.request.urlopen(peticion, timeout=60) as resp:
            respuesta = json.loads(resp.read())
        if respuesta.get("weapons") != len(historial):
            raise RuntimeError("respuesta inesperada del worker")
    except urllib.error.HTTPError as exc:
        print(f"aviso: historial wfm no enviado (HTTP {exc.code})")
        return 1
    except Exception as exc:
        print(f"aviso: historial wfm no enviado ({type(exc).__name__})")
        return 1
    print(f"historial wfm enviado: {len(historial)} armas")
    return 0


def escribir_json(ruta, datos):
    os.makedirs(os.path.dirname(os.path.abspath(ruta)), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, indent=2, ensure_ascii=False)
    os.replace(tmp, ruta)


def subir_git(destino, fecha):
    def ejecutar(cwd, *args, ok=(0,)):
        res = subprocess.run(
            ["git", "-C", cwd, *args],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=GIT_TIMEOUT,
        )
        if res.returncode not in ok:
            msg = (res.stderr or "").strip() or (res.stdout or "").strip()
            raise RuntimeError(f"git {args[0]}: {msg or f'codigo {res.returncode}'}")
        return res

    try:
        carpeta = os.path.dirname(os.path.abspath(destino))
        repo = ejecutar(carpeta, "rev-parse", "--show-toplevel").stdout.strip()
        if not repo:
            raise RuntimeError("git rev-parse: ruta vacia")
        rel = os.path.relpath(os.path.realpath(destino), os.path.realpath(repo))

        ejecutar(repo, "add", "--", rel)
        diff = ejecutar(repo, "diff", "--cached", "--quiet", "--", rel, ok=(0, 1))
        if diff.returncode == 0:
            print("wfm_semanal sin cambios; no se sube")
            return 0

        ejecutar(repo, "commit", "-m", f"weekly wfm riven listings {fecha}", "--", rel)
        ejecutar(repo, "pull", "--rebase", "--autostash")
        ejecutar(repo, "push")
    except Exception as exc:
        print(f"aviso: wfm_semanal fallo al subir ({exc})")
        return 1

    print(f"wfm_semanal subido -> {rel}")
    return 0


def argumentos(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--publicar", action="store_true")
    parser.add_argument("--sin-subir", action="store_true")
    parser.add_argument("--solo-historial", action="store_true")
    parser.add_argument("--carpeta", default=RECIENTES)
    parser.add_argument("--salida", default=None)
    parser.add_argument("--dias", type=int, default=DIAS)
    return parser.parse_args(argv)


def main(argv=None, ahora=None):
    args = argumentos(argv)
    ahora = ahora or datetime.now(timezone.utc)
    fecha = ahora.strftime("%Y-%m-%d")
    salida = args.salida or os.path.join(REENTRENOS, fecha, "wfm_semanal.json")
    historial = historial_wfm(args.carpeta, ahora, args.dias)
    salida_historial = os.path.join(os.path.dirname(os.path.abspath(salida)), "wfm_historial.json")
    escribir_json(salida_historial, historial)
    print(f"historial wfm armas={len(historial)} -> {salida_historial}")
    fallo = 0
    if args.publicar and not args.sin_subir:
        fallo = enviar_historial(historial, fecha)
    if args.solo_historial:
        return fallo
    datos, stats = agregar_wfm(args.carpeta, ahora, args.dias)
    escribir_json(salida, datos)
    print(
        f"wfm_semanal fecha={fecha} leidas={stats['leidas']} ventana={stats['ventana']} "
        f"unicas={stats['unicas']} validas={stats['validas']} armas={len(datos)} -> {salida}"
    )
    if args.publicar:
        if not datos:
            print("aviso: wfm_semanal sin armas suficientes; no se publica")
            return 1
        destino = destino_publicar()
        escribir_json(destino, datos)
        print(f"wfm_semanal publicado -> {destino}")
        if not args.sin_subir:
            return subir_git(destino, fecha) or fallo
    return fallo


if __name__ == "__main__":
    sys.exit(main())
