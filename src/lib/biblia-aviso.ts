// Aviso no lugar da Escritura (06/12/2026).
//
// A fonte gratuita da Bíblia (bolls.life) pode responder "200 OK" com um
// aviso repetido em todos os versículos em vez do texto bíblico. Foi o que
// aconteceu com a NVI: a Biblica, dona da tradução, proibiu o uso, e cada
// versículo passou a trazer o protesto do autor do site. Isso não é Bíblia:
// não mostrar, não guardar no aparelho e não aceitar como pacote completo.

const MARCAS_DE_AVISO = ['Biblica, Inc.', 'me proibiu de usar a tradução'];

/**
 * true quando o capítulo recebido é um aviso, não texto bíblico: algum
 * versículo traz a marca do aviso conhecido, ou todos os versículos (2 ou
 * mais) chegaram com o mesmo texto — nenhum capítulo real é assim.
 */
export function capituloEhAviso(versiculos: unknown): boolean {
    if (!Array.isArray(versiculos) || versiculos.length === 0) return false;
    const textos = versiculos.map((v) => {
        const texto = (v as { text?: unknown } | null)?.text;
        return typeof texto === 'string' ? texto.trim() : '';
    });
    if (textos.some((t) => MARCAS_DE_AVISO.some((m) => t.includes(m)))) return true;
    const preenchidos = textos.filter(Boolean);
    return preenchidos.length >= 2 && preenchidos.length === textos.length && new Set(preenchidos).size === 1;
}
