import csv
import json
import math
import os
import statistics
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
ENTRADA_DEFECTO = RAIZ / "recientes" / "anuncios.csv"
SALIDA_DEFECTO = RAIZ.parents[1] / "deploy" / "assets" / "ml" / "comparables.json"
PRECIO_MAX = 25000
MAX_FILAS_ARMA = 200
MIN_FILAS_ARMA = 5
COLUMNAS_POS = (
    ("stat_pos1", "mag_pos1"),
    ("stat_pos2", "mag_pos2"),
    ("stat_pos3", "mag_pos3"),
)
MULTIPLICADORES = frozenset({
    "Damage Vs Grineer",
    "Damage Vs Corpus",
    "Damage Vs Infested",
    "Damage To Orokin",
    "Damage To Techrot",
    "Damage To Scaldra",
})


def numero(texto):
    if texto is None:
        return None
    texto = str(texto).strip()
    if not texto:
        return None
    try:
        valor = float(texto)
    except ValueError:
        return None
    return valor if math.isfinite(valor) else None


def limpiar_stat(texto):
    valor = (texto or "").strip()
    return "" if not valor or valor == "None" else valor


def parsear_fecha(texto):
    texto = (texto or "").strip()
    if not texto:
        return None
    try:
        dt = datetime.fromisoformat(texto.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def normalizar_magnitud(stat, valor, positivo):
    if valor is None:
        return None
    if stat in MULTIPLICADORES:
        if abs(valor) > 2:
            valor = 1 + valor / 100 if positivo else 1 - abs(valor) / 100
        elif not positivo:
            valor = abs(valor)
        valor = round(valor, 3)
    else:
        valor = round(valor if positivo else abs(valor), 1)
    return 0.0 if valor == 0 else valor


def leer_filas(ruta):
    filas = []
    with open(ruta, encoding="utf-8-sig", newline="") as archivo:
        for cruda in csv.DictReader(archivo):
            arma = (cruda.get("weapon") or "").strip()
            if not arma:
                continue
            precio = numero(cruda.get("precio_ultimo"))
            if precio is None:
                precio = numero(cruda.get("precio_primero"))
            if precio is None or precio <= 0 or precio > PRECIO_MAX:
                continue
            precio_int = int(round(precio))
            if precio_int <= 0 or precio_int > PRECIO_MAX:
                continue
            positivos = []
            for col_stat, col_mag in COLUMNAS_POS:
                stat = limpiar_stat(cruda.get(col_stat))
                if stat:
                    mag = normalizar_magnitud(stat, numero(cruda.get(col_mag)), True)
                    positivos.append((stat, mag))
            if not positivos:
                continue
            positivos.sort(key=lambda p: (p[0], p[1] is None, 0.0 if p[1] is None else p[1]))
            stat_neg = limpiar_stat(cruda.get("stat_neg"))
            negativo = (stat_neg, normalizar_magnitud(stat_neg, numero(cruda.get("mag_neg")), False)) if stat_neg else None
            creado = parsear_fecha(cruda.get("created")) or parsear_fecha(cruda.get("primera_fecha")) or parsear_fecha(cruda.get("inicio"))
            if creado is None:
                continue
            tiradas_num = numero(cruda.get("tiradas"))
            tiradas = int(round(tiradas_num)) if tiradas_num is not None else 0
            filas.append({
                "arma": arma,
                "precio": precio_int,
                "tiradas": tiradas,
                "creado": creado,
                "positivos": tuple(positivos),
                "negativo": negativo,
            })
    return filas


def deduplicar(filas):
    por_clave = {}
    for fila in filas:
        clave = (fila["arma"], fila["positivos"], fila["negativo"], fila["tiradas"])
        previa = por_clave.get(clave)
        if previa is None or fila["creado"] > previa["creado"]:
            por_clave[clave] = fila
    return list(por_clave.values())


def compactar_num(valor):
    if valor is None:
        return None
    if isinstance(valor, float) and valor.is_integer():
        return int(valor)
    return valor


def codificar_mag(valor, es_mult):
    if valor is None:
        return None
    if es_mult:
        return compactar_num(valor)
    return int(round(valor * 10))


def codificar_rle(valores):
    if not valores:
        return []
    salida = []
    actual = valores[0]
    cuenta = 1
    for valor in valores[1:]:
        if valor == actual:
            cuenta += 1
        else:
            salida.extend((actual, cuenta))
            actual = valor
            cuenta = 1
    salida.extend((actual, cuenta))
    return salida


def destilar(filas):
    unicas = deduplicar(filas)
    if not unicas:
        return {
            "version": 2,
            "f": "",
            "s": [],
            "c": [],
            "w": [],
            "k": [],
            "rk": [],
            "ri": [],
            "rv": [],
            "p": [],
            "t": [],
            "e": [],
            "g": [],
            "n": [],
            "m": [],
        }
    fecha_max = max(fila["creado"].date() for fila in unicas)
    por_arma = defaultdict(list)
    for fila in unicas:
        por_arma[fila["arma"]].append(fila)
    conservadas = {}
    nombres_stats = set()
    for arma, grupo in sorted(por_arma.items()):
        if len(grupo) < MIN_FILAS_ARMA:
            continue
        grupo.sort(key=lambda f: f["creado"], reverse=True)
        grupo = grupo[:MAX_FILAS_ARMA]
        conservadas[arma] = grupo
        for fila in grupo:
            for stat, _ in fila["positivos"]:
                nombres_stats.add(stat)
            if fila["negativo"] is not None:
                nombres_stats.add(fila["negativo"][0])
    stats = sorted(nombres_stats)
    indice = {stat: i for i, stat in enumerate(stats)}
    n_stats = len(stats)
    conteo_pos = Counter()
    for grupo in conservadas.values():
        for fila in grupo:
            conteo_pos[tuple(indice[stat] for stat, _ in fila["positivos"])] += 1
    combos = [list(combo) for combo in sorted(conteo_pos, key=lambda c: (-conteo_pos[c], c))]
    combo_idx = {tuple(combo): i for i, combo in enumerate(combos)}
    armas_nombres = []
    cuentas = []
    ref_cuentas = []
    ref_indices = []
    ref_valores = []
    precios = []
    tiradas = []
    edades = []
    combo_col = []
    neg_col = []
    mags = [[] for _ in range(2 * n_stats)]
    for arma, grupo in conservadas.items():
        valores_ref = defaultdict(list)
        armas_nombres.append(arma)
        cuentas.append(len(grupo))
        for fila in grupo:
            pos_ids = []
            for stat, mag in fila["positivos"]:
                idx = indice[stat]
                es_mult = stat in MULTIPLICADORES
                pos_ids.append(idx)
                mags[idx].append(codificar_mag(mag, es_mult))
                if mag is not None:
                    valores_ref[idx].append(abs(mag - 1) if es_mult else abs(mag))
            if fila["negativo"] is not None:
                stat, mag = fila["negativo"]
                idx = indice[stat]
                es_mult = stat in MULTIPLICADORES
                neg_col.append(idx + 1)
                mags[n_stats + idx].append(codificar_mag(mag, es_mult))
                if mag is not None:
                    valores_ref[idx].append(abs(mag - 1) if es_mult else abs(mag))
            else:
                neg_col.append(0)
            precios.append(fila["precio"])
            tiradas.append(fila["tiradas"])
            edades.append((fecha_max - fila["creado"].date()).days)
            combo_col.append(combo_idx[tuple(pos_ids)])
        n_ref = 0
        for idx in sorted(valores_ref):
            mediana = round(statistics.median(valores_ref[idx]), 3)
            if mediana > 0:
                ref_indices.append(idx)
                ref_valores.append(compactar_num(mediana))
                n_ref += 1
        ref_cuentas.append(n_ref)
    return {
        "version": 2,
        "f": fecha_max.isoformat(),
        "s": stats,
        "c": combos,
        "w": armas_nombres,
        "k": cuentas,
        "rk": ref_cuentas,
        "ri": ref_indices,
        "rv": ref_valores,
        "p": precios,
        "t": tiradas,
        "e": codificar_rle(edades),
        "g": combo_col,
        "n": neg_col,
        "m": mags,
    }


def main(argv=None):
    args = sys.argv[1:] if argv is None else argv
    entrada = Path(args[0]) if args else ENTRADA_DEFECTO
    destino_env = os.environ.get("VOIDSTONKS_COMPARABLES", "").strip()
    salida = Path(destino_env) if destino_env else SALIDA_DEFECTO
    datos = destilar(leer_filas(entrada))
    contenido = json.dumps(datos, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_bytes(contenido)
    print(f"armas={len(datos['w'])} filas={len(datos['p'])} bytes={len(contenido)}")


if __name__ == "__main__":
    main()
