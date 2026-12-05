import { createHash } from 'node:crypto';
import { versaoValida } from './versoes-biblia';

export function hashVersosAudio(verses: { verse: number; text: string; chapter?: number }[], capitulo: number, versao?: string): string {
    const dados = [versaoValida(versao).codigo, verses.map(v => [Number(v.chapter || capitulo), Number(v.verse), String(v.text || '').normalize('NFC')])];
    return createHash('sha256').update(JSON.stringify(dados)).digest('hex');
}
