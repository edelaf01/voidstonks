import argparse
import csv
from collections import defaultdict
from datetime import date
import json
import math
import os
import statistics
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

from anuncios_recientes import deduplicar, leer_fuentes

ANUNCIOS_CSV = os.path.join(AQUI, "recientes", "anuncios.csv")
CARPETA_FUENTES_DEFECTO = os.path.join(AQUI, "recientes")
NIVEL_JSON = os.path.join(AQUI, "..", "..", "deploy", "assets", "ml", "nivel_y_tirada.json")
SALIDA_JSON = os.path.join(AQUI, "..", "..", "deploy", "assets", "ml", "combinados.json")

MAPA_COMBINADOS = {
    "Ammo Efficiency": "Ammo Efficiency",
    "Blast": "Blast",
    "Corrosive": "Corrosive",
    "Damage To Orokin": "Damage to Orokin",
    "Damage To Scaldra": "Damage to Scaldra",
    "Damage To Techrot": "Damage to Techrot",
    "Gas": "Gas",
    "Heavy Attack Wind Up Speed": "Heavy Attack Wind Up Speed",
    "Magazine Reloaded S When Holstered": "Magazine Reload when Holstered",
    "Magnetic": "Magnetic",
    "Melee Damage On Heavy Attack": "Heavy Attack Damage",
    "Parry Angle": "Parry Angle",
    "Radiation": "Radiation",
    "Slam Attack Damage": "Slam Attack Damage",
    "Status Damage": "Status Damage",
    "Viral": "Viral",
    "Weak Point Critical Chance": "Weak Point Critical Chance",
    "Weak Point Damage": "Weak Point Damage",
}


def cargar_niveles(ruta):
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    niveles = {}
    for arma, info in (datos.get("armas") or {}).items():
        if not isinstance(info, dict):
            continue
        nivel = info.get("nivel")
        if isinstance(nivel, (int, float)) and math.isfinite(nivel):
            precio_base = math.exp(nivel)
            if precio_base > 0:
                niveles[arma] = precio_base
    return niveles


def cargar_vendedores(carpeta_fuentes):
    por_fuente, _, _ = leer_fuentes(carpeta_fuentes)
    unicas, _ = deduplicar(por_fuente)
    vendedores = {}
    for fila in unicas:
        aid = fila.get("id")
        owner = fila.get("owner")
        oid = owner.get("id") if isinstance(owner, dict) else None
        if isinstance(aid, str) and aid and oid not in (None, ""):
            oid_str = str(oid).strip()
            if oid_str:
                vendedores[aid] = oid_str
    return vendedores


def calcular_combinados(ruta_csv, niveles, vendedores_por_anuncio):
    relaciones = defaultdict(lambda: defaultdict(list))
    vendedores = defaultdict(lambda: defaultdict(set))
    with open(ruta_csv, encoding="utf-8", newline="") as f:
        lector = csv.DictReader(f)
        for fila in lector:
            arma = (fila.get("weapon") or "").strip()
            precio_base = niveles.get(arma)
            if not precio_base:
                continue
            try:
                precio = float(fila.get("precio_primero") or "")
            except ValueError:
                continue
            if not math.isfinite(precio) or precio <= 0:
                continue
            stats = set()
            for col in ("stat_pos1", "stat_pos2", "stat_pos3"):
                bruto = (fila.get(col) or "").strip()
                canon = MAPA_COMBINADOS.get(bruto)
                if canon:
                    stats.add(canon)
            if not stats:
                continue
            aid = (fila.get("auction_id") or "").strip()
            vendedor = vendedores_por_anuncio.get(aid)
            ratio = precio / precio_base
            for stat in stats:
                relaciones[arma][stat].append(ratio)
                if vendedor:
                    vendedores[arma][stat].add(vendedor)
    armas_salida = {}
    for arma in sorted(relaciones):
        entrada = {}
        for stat in sorted(relaciones[arma]):
            lista = relaciones[arma][stat]
            if not lista:
                continue
            entrada[stat] = [len(vendedores[arma][stat]), round(float(statistics.median(lista)), 2)]
        if entrada:
            armas_salida[arma] = entrada
    return {"fecha": date.today().isoformat(), "armas": armas_salida}


def escribir_atomico(ruta, datos):
    carpeta = os.path.dirname(os.path.abspath(ruta))
    os.makedirs(carpeta, exist_ok=True)
    fd, temporal = tempfile.mkstemp(prefix=".combinados_", suffix=".tmp", dir=carpeta)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, separators=(",", ":"))
            f.flush()
            os.fsync(f.fileno())
        os.replace(temporal, ruta)
    except BaseException:
        if os.path.exists(temporal):
            os.unlink(temporal)
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--anuncios", default=ANUNCIOS_CSV)
    parser.add_argument("--fuentes", default=CARPETA_FUENTES_DEFECTO)
    parser.add_argument("--nivel", default=NIVEL_JSON)
    parser.add_argument("--salida", default=SALIDA_JSON)
    args = parser.parse_args()
    niveles = cargar_niveles(args.nivel)
    vendedores = cargar_vendedores(args.fuentes)
    resultado = calcular_combinados(args.anuncios, niveles, vendedores)
    escribir_atomico(args.salida, resultado)


if __name__ == "__main__":
    main()
