export const VERSOES_BIBLIA = [
    { codigo: 'NTLH', nome: 'NTLH', nomeCompleto: 'Nova Tradução na Linguagem de Hoje' },
    { codigo: 'NVIPT', nome: 'NVI', nomeCompleto: 'Nova Versão Internacional' },
    { codigo: 'ARA', nome: 'ARA', nomeCompleto: 'Almeida Revista e Atualizada' },
    { codigo: 'NAA', nome: 'NAA', nomeCompleto: 'Nova Almeida Atualizada' },
    { codigo: 'NVT', nome: 'NVT', nomeCompleto: 'Nova Versão Transformadora' },
    { codigo: 'KJA', nome: 'KJA', nomeCompleto: 'King James Atualizada' },
    { codigo: 'ARC09', nome: 'ARC', nomeCompleto: 'Almeida Revista e Corrigida' },
    { codigo: 'ACF11', nome: 'ACF', nomeCompleto: 'Almeida Corrigida Fiel' },
    { codigo: 'ALM21', nome: 'A21', nomeCompleto: 'Almeida Século 21' },
    { codigo: 'MENS', nome: 'MSG', nomeCompleto: 'A Mensagem' },
];

export const PLANO_VERSAO_KEY = 'plano-versao-biblia';
export function versaoValida(codigo: unknown) {
    return VERSOES_BIBLIA.find(v => v.codigo === codigo) ?? VERSOES_BIBLIA[0];
}
export function lerVersaoPlano() {
    try { return versaoValida(localStorage.getItem(PLANO_VERSAO_KEY)).codigo; } catch { return 'NTLH'; }
}
export function salvarVersaoPlano(codigo: string) {
    try { localStorage.setItem(PLANO_VERSAO_KEY, versaoValida(codigo).codigo); } catch { /* modo privado */ }
}
