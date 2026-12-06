import { afterEach, describe, expect, it, vi } from 'vitest';
import { capituloEhAviso } from '@/lib/biblia-aviso';
import { defeitoDoPacote } from '@/lib/biblia-pacote';
import { buscarCapitulo } from '@/lib/bible-api';
import { VERSOES_BIBLIA, versaoValida } from '@/lib/versoes-biblia';

// Trecho do aviso que a fonte passou a mandar em todos os versículos da NVI (12/2026).
const AVISO = 'A Biblica, Inc. me proibiu de usar a tradução NIV/NVI; eles escolheram os lucros financeiros.';

describe('aviso no lugar da Escritura', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('reconhece o aviso da NVI e o capítulo com todos os versículos iguais', () => {
        expect(capituloEhAviso([1, 2, 3].map((verse) => ({ verse, text: AVISO })))).toBe(true);
        expect(capituloEhAviso([{ verse: 1, text: AVISO }])).toBe(true);
        expect(capituloEhAviso([{ verse: 1, text: 'igual' }, { verse: 2, text: 'igual' }])).toBe(true);
    });

    it('não confunde capítulo real, paráfrase que junta versículos nem lista vazia', () => {
        expect(capituloEhAviso([
            { verse: 1, text: 'No princípio Deus criou os céus e a terra.' },
            { verse: 2, text: 'A terra era sem forma e vazia.' },
        ])).toBe(false);
        // A Mensagem: o bloco fica no primeiro número e os outros vêm vazios.
        expect(capituloEhAviso([{ verse: 1, text: '1-3 Primeiro, Deus.' }, { verse: 2, text: '' }, { verse: 3, text: '' }])).toBe(false);
        expect(capituloEhAviso([{ verse: 1, text: 'Louvem o SENHOR, todas as nações.' }])).toBe(false);
        expect(capituloEhAviso([])).toBe(false);
        expect(capituloEhAviso(null)).toBe(false);
    });

    it('o pacote para ler sem internet com o aviso é recusado', () => {
        const pacote = [{ livroId: 1, capitulo: 1, versiculos: [1, 2].map((verse) => ({ verse, text: AVISO })) }];
        expect(defeitoDoPacote(pacote, { 1: 1 })).toMatch(/aviso no lugar do texto/);
        const bom = [{ livroId: 1, capitulo: 1, versiculos: [{ verse: 1, text: 'No princípio' }, { verse: 2, text: 'A terra' }] }];
        expect(defeitoDoPacote(bom, { 1: 1 })).toBeNull();
    });

    it('o leitor não devolve o aviso como texto da Bíblia', async () => {
        vi.useFakeTimers();
        const fetchFalso = vi.fn(async () => new Response(JSON.stringify([1, 2, 3].map((verse) => ({ pk: verse, verse, text: AVISO }))), { status: 200 }));
        vi.stubGlobal('fetch', fetchFalso);
        const pedido = buscarCapitulo(1, 4, 'ARA');
        await vi.runAllTimersAsync();
        expect(await pedido).toEqual([]);
        expect(fetchFalso).toHaveBeenCalled();
        vi.useRealTimers();
    });

    it('a NVI sai da lista e a escolha antiga vira NTLH', () => {
        expect(VERSOES_BIBLIA.map((v) => v.codigo)).not.toContain('NVIPT');
        expect(versaoValida('NVIPT').codigo).toBe('NTLH');
        expect(VERSOES_BIBLIA[0].codigo).toBe('NTLH');
    });
});
