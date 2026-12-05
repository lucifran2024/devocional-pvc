import calendario from '../../public/plano-livro-a-livro.json';
import type { PassagemSecao6 } from './secao6';

export const PLANO_ANUAL = calendario;
const dias = new Map(calendario.dias.map(d => [d.data, d]));

export function diaDoPlanoAnual(data: string) {
    return dias.get(data) ?? null;
}

export function passagemDoPlanoAnual(data: string): PassagemSecao6 | null {
    const dia = diaDoPlanoAnual(data);
    if (!dia) return null;
    return { data, referencia: dia.referencia, arquetipo_maestro: 'Leitura do Dia', lexico_do_dia: [], estrutura_dinamica: [], insights_pre_minerados: [] };
}

export function datasDoCicloAnual(datas: string[], data: string): string[] {
    return data >= PLANO_ANUAL.inicio ? datas.filter(d => dias.has(d)) : datas;
}
