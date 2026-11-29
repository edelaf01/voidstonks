export const DIAS_PARA_VENDER = {
    TOPE: 60,
};

export function diasParaVender({ volumen, qty } = {}) {
    if (!Number.isFinite(volumen) || volumen <= 0 || !Number.isFinite(qty) || qty <= 0) return null;
    const dias = Math.max(1, Math.ceil(qty / volumen));
    const nivel = dias <= 3 ? "rapido" : dias <= 14 ? "normal" : "lento";
    return { dias, nivel };
}
