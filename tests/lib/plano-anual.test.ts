import { describe, expect, it, vi } from 'vitest';
import { parseReferencia } from '@/lib/bible-api';
import { PLANO_ANUAL, diaDoPlanoAnual, datasDoCicloAnual, passagemDoPlanoAnual } from '@/lib/plano-anual';
import { lerVersaoPlano, salvarVersaoPlano, versaoValida, VERSOES_BIBLIA } from '@/lib/versoes-biblia';

describe('plano anual livro a livro', () => {
    it('365 datas consecutivas, 66 livros, todos os 1189 capítulos em ordem, uma passagem ao dia', () => {
        const caps = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
        const esperado = caps.flatMap((n,i) => Array.from({length:n},(_,j)=>`${i+1}:${j+1}`));
        const real = PLANO_ANUAL.dias.flatMap(d => Array.from({length:d.fim-d.inicio+1},(_,j)=>`${d.livroId}:${d.inicio+j}`));
        expect(PLANO_ANUAL.dias).toHaveLength(365);
        expect(real).toEqual(esperado);
        expect(real).toHaveLength(1189);
        PLANO_ANUAL.dias.forEach((d,i) => {
            expect(d.data).toBe(new Date(Date.parse(PLANO_ANUAL.inicio)+i*86400000).toISOString().slice(0,10));
            expect(d.referencia).not.toMatch(/[,;]/);
            const parsed = parseReferencia(d.referencia);
            expect([parsed?.livroId, parsed?.capituloInicio, parsed?.capituloFim], d.referencia).toEqual([d.livroId, d.inicio, d.fim]);
        });
        expect(passagemDoPlanoAnual(PLANO_ANUAL.inicio)?.referencia).toBe('Gênesis 1-3');
        expect(PLANO_ANUAL.inicio).toBe('2026-12-05');
        expect(PLANO_ANUAL.fim).toBe('2027-12-04');
        expect(diaDoPlanoAnual('2026-12-06')?.referencia).toBe('Gênesis 4-7');
        expect(diaDoPlanoAnual('2026-12-04')).toBeNull();
    });
    it('filtra progresso do ciclo sem remover histórico',()=>{
        const historico=['2026-12-04','2026-12-05','2027-12-04'];
        expect(datasDoCicloAnual(historico,'2026-12-05')).toEqual(historico.slice(1));
        expect(historico).toHaveLength(3);
    });
});
describe('tradução persistente do leitor',()=>{
    it('mantém NTLH como padrão e salva a escolha entre as versões da biblioteca',()=>{
        const valores = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (k: string) => valores.get(k) ?? null,
            setItem: (k: string, v: string) => valores.set(k, v),
        });
        try {
            expect(lerVersaoPlano()).toBe('NTLH');
            expect(VERSOES_BIBLIA).toHaveLength(9);
            salvarVersaoPlano('ARA');
            expect(lerVersaoPlano()).toBe('ARA');
            // NVI fora da fonte (06/12/2026): a escolha guardada vira NTLH, com o nome certo.
            valores.set('plano-versao-biblia', 'NVIPT');
            expect(lerVersaoPlano()).toBe('NTLH');
            expect(versaoValida('inexistente').codigo).toBe('NTLH');
        } finally { vi.unstubAllGlobals(); }
    });
});
