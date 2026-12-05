import zlib
import numpy as np
import pandas as pd


def es_prueba(tabla):
    combos = tabla[["weapon", "stat_pos1", "stat_pos2", "stat_pos3", "stat_neg"]].fillna("None").astype(str)
    positivos = combos[["stat_pos1", "stat_pos2", "stat_pos3"]].apply(lambda f: ",".join(sorted(f)), axis=1)
    claves = combos["weapon"] + "|" + positivos + "|" + combos["stat_neg"]
    return claves.map(lambda c: zlib.crc32(c.encode()) % 100 < 18).astype(bool)


def imputar_medianas(tabla, prueba, columnas):
    for col in columnas:
        if col not in tabla.columns:
            tabla[col] = np.nan
        tabla[f"{col}_missing"] = tabla[col].isna().astype(int)
        med = tabla.loc[~prueba, col].median()
        tabla[col] = tabla[col].fillna(med if pd.notna(med) else 0.0)
    return tabla


def umbrales_sinergia(tabla, prueba):
    train = tabla.loc[~prueba, "synergy_score"]
    return float(train.quantile(0.60)), float(train.quantile(0.85))
