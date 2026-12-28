export async function preparaVentaArcano(spec, deps) {
    const {
        t,
        link,
        fetchMarketBatch,
        esCaducada,
        sesionCaducada,
        openSessionWarning,
        avisoPublicar,
        openSellModal,
    } = deps;
    const { slug, maxRank = 5, qty = 1, rangosMax = 0, accion = "", precioR0 = 0, precioMax = 0 } = spec;
    const name = spec.name || spec.nombre || slug;

    const [ids, market] = await Promise.all([
        link.resolveIds([slug]),
        fetchMarketBatch([slug])
    ]);

    const meta = ids[slug];
    if (!meta?.id) {
        globalThis.showToast?.(t.errPublish);
        return;
    }

    const reciente = market[slug]?.reciente;
    const sugR0 = reciente?.[0]?.mediana != null
        ? Math.round(reciente[0].mediana)
        : (precioR0 > 0 ? Math.round(precioR0) : null);
    const sugMax = reciente?.[maxRank]?.mediana != null
        ? Math.round(reciente[maxRank].mediana)
        : (precioMax > 0 ? Math.round(precioMax) : null);

    const rankOptions = [];
    if (qty > 0 || rangosMax < 1) {
        rankOptions.push({ rank: 0, label: `R0 (${t.rankUnranked})`, qty: Math.max(1, qty), suggested: sugR0 });
    }
    if (maxRank > 0 && rangosMax >= 1) {
        rankOptions.push({ rank: maxRank, label: `R${maxRank} (${t.rankMax})`, qty: rangosMax, suggested: sugMax });
    }

    const preferredRank = (accion === "sell_max" && rangosMax >= 1 && maxRank > 0) ? maxRank : 0;
    let chosen = rankOptions.find((o) => o.rank === preferredRank) || rankOptions[0];

    const previas = await link.yaPublicado({ itemId: meta.id, slug, rank: chosen.rank });
    if (esCaducada(previas)) {
        sesionCaducada();
        openSessionWarning(t.errExpired, t.sellNoSessionHint);
        return;
    }
    if (!previas.ok) {
        globalThis.showToast?.(avisoPublicar(name, "sin_ordenes"));
        return;
    }
    if (previas.publicado) {
        const otra = rankOptions.find((o) => o.rank !== chosen.rank);
        if (!otra) {
            globalThis.showToast?.(avisoPublicar(name, "ya_publicado"));
            return;
        }
        const prevOtra = await link.yaPublicado({ itemId: meta.id, slug, rank: otra.rank });
        if (esCaducada(prevOtra)) {
            sesionCaducada();
            openSessionWarning(t.errExpired, t.sellNoSessionHint);
            return;
        }
        if (!prevOtra.ok || prevOtra.publicado) {
            globalThis.showToast?.(avisoPublicar(name, prevOtra.ok ? "ya_publicado" : "sin_ordenes"));
            return;
        }
        chosen = otra;
    }

    openSellModal({
        name,
        slug,
        itemId: meta.id,
        thumb: meta.thumb,
        rank: chosen.rank,
        defaultQty: chosen.qty,
        suggested: chosen.suggested,
        rankOptions
    });
}
