import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { hashVersosAudio } from '@/lib/bible-audio-cache';
import { montarPromptExplicar } from '../../supabase/functions/execute/explicar';
import { datasDoCicloAnual, diaDoPlanoAnual } from '@/lib/plano-anual';
describe('regressões da revisão independente', () => {
 it('áudio isolado por tradução e pelo texto, inclusive chamadas legadas', () => {
  const versos=[{verse:1,text:'texto de teste'}];
  const base=hashVersosAudio(versos,1);
  expect(base).toBe(hashVersosAudio(versos,1,'NTLH'));
  expect(base).not.toBe(hashVersosAudio(versos,1,'NVIPT'));
  expect(base).not.toBe(hashVersosAudio([{verse:1,text:'outro texto'}],1,'NTLH'));
  expect(base).not.toBe(hashVersosAudio(versos,2,'NTLH'));
 });
 it('prompt usa a tradução selecionada e edge usa a mesma chave de cache', () => {
  expect(montarPromptExplicar({referencia:'Gn 1',versiculos:'1 teste',quantidade:1,maxPalavras:100,versao:'NVI'})).toContain('na NVI');
  const edge=readFileSync('supabase/functions/execute/index.ts','utf8');
  expect(edge).toMatch(/montarPromptExplicar\(\{[\s\S]*?versao: nomeVersaoLeitura,\s*\}\)/);
  expect(edge).not.toMatch(/versao: nomeVersaoLeitura, maxTokens:/);
  expect(edge).toContain('tipo_estudo: chaveCacheEstudo, resultado }');
 });
 it('calendário empacotado na Edge é idêntico e não volta ao ciclo anterior', () => {
  expect(readFileSync('supabase/functions/execute/plano-livro-a-livro.json')).toEqual(readFileSync('public/plano-livro-a-livro.json'));
  expect(diaDoPlanoAnual('2027-12-05')).toBeNull();
  expect(datasDoCicloAnual(['2026-12-04','2027-12-04'],'2027-12-05')).toEqual(['2027-12-04']);
 });
});
