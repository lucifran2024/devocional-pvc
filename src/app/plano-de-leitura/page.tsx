'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import {
    Book, Calendar, ArrowLeft, Loader2,
    RotateCcw, GraduationCap, Search,
    Rocket, Zap, MessageSquare, ClipboardList, ArrowRight,
    Heart, Copy, Share2, Lightbulb, Palette, StickyNote, X,
    ZoomIn, ZoomOut, BookOpen, ListChecks, Check, AlignLeft, AlignCenter, AlignRight,
    Info, ChevronDown, Sparkles
} from 'lucide-react';
import {
    supabase,
    getDataHoje,
    salvarInteracaoBiblia,
    removerInteracaoBiblia,
    removerInteracaoPorVersiculoETipo,
    getInteracoesPorCapitulo,
    atualizarNotaBiblia,
    type BibliaInteracao
} from '@/lib/supabase';
import { VERSOES_BIBLIA, versaoValida, lerVersaoPlano, salvarVersaoPlano } from '@/lib/versoes-biblia';
import { getPassagemDoDia, getTeseCentral, type PassagemSecao6 } from '@/lib/secao6';
import { CosmicBackground } from '@/components/ui/CosmicBackground';
import { BackButton } from '@/components/ui/BackButton';
import { useToast } from '@/hooks/useToast';
import { ToastContainer } from '@/components/ui/ToastContainer';
import ReactMarkdown from 'react-markdown';
import { useSearchParams } from 'next/navigation'; // Added imports
import { Suspense } from 'react'; // Added Suspense
import { buscarPassagem, formatarVersiculosParte, parseReferencia, getAbrevFromId, type Versiculo } from '@/lib/bible-api';
import { getPericopes } from '@/lib/bible-pericopes';
import { getIntroducaoLivro } from '@/lib/bible-introducoes';
import { montarPedidoExplicacaoParte } from '@/lib/explicacao-local';
import { formatarExplicacao } from '@/lib/explicacao-apresentacao';
import { completarLigacoes, completarVersoParaGuardar } from '@/lib/explicacao-ligacoes';
import { marcarParteLida, marcarPartesAteLida, desmarcarParteLida, getLeituraDia, getProgressoLeituraAnual, type ProgressoLeituraAnual, type LeituraDia } from '@/lib/leitura-diaria';
import { BibleAudioPlayer } from '@/components/BibleAudioPlayer';
import { FimDaParte } from '@/components/leitura/FimDaParte';
import { LeituraPorTestamento, PainelExplicacaoTestamento } from '@/components/leitura/ExplicacaoTestamento';
import { ExplicacaoAudioPlayer } from '@/components/leitura/ExplicacaoAudioPlayer';
import { TiraDeLeitura } from '@/components/ui/TiraDeLeitura';
import { Interruptor } from '@/components/ui/Interruptor';
import { PLANO_TELA_ACESA_KEY, guardarPreferencia, lerPreferencia } from '@/lib/biblia-preferencias';
import { telaAcesaSuportada, useTelaAcesa } from '@/lib/tela-acesa';
import { NOME_TESTAMENTO, contextoDoTestamento, montarPedidoTestamento, opcoesDeTestamento, testamentoDoCapitulo, textoDosCapitulos, type Testamento } from '@/lib/explicacao-testamento';
import { getDiaDoPlano, getPrimeiroDiaDoPlano, concluirDiaLeitura, getMinhasInscricoes, marcarDiaConcluido } from '@/lib/plans'; // Added plans lib
import type { InscricaoPlano, Plano } from '@/lib/types/plans';

// Cores para destacar versículos
const CORES_DESTAQUE_PLANO: { id: string; nome: string; bg: string; border: string }[] = [
    { id: 'yellow', nome: 'Amarelo', bg: 'bg-yellow-500/20', border: 'border-yellow-500/40' },
    { id: 'blue', nome: 'Azul', bg: 'bg-blue-500/20', border: 'border-blue-500/40' },
    { id: 'green', nome: 'Verde', bg: 'bg-green-500/20', border: 'border-green-500/40' },
    { id: 'pink', nome: 'Rosa', bg: 'bg-pink-500/20', border: 'border-pink-500/40' },
];

const DEFAULT_READING_FONT_SIZE = 20;
const MIN_READING_FONT_SIZE = 16;
const MAX_READING_FONT_SIZE = 30;
const READING_FONT_SIZE_KEY = 'plano-reading-font-size';
const DEFAULT_READING_LINE_HEIGHT = 1.85;
const MIN_READING_LINE_HEIGHT = 1.4;
const MAX_READING_LINE_HEIGHT = 2.6;
const READING_LINE_HEIGHT_KEY = 'plano-reading-line-height';
const READING_ALIGN_KEY = 'plano-reading-align';
type ReadingAlign = 'left' | 'center' | 'right';
const NOVO_TESTAMENTO_ANCHOR_ID = 'plano-novo-testamento';

function limitarFonteLeitura(size: number) {
    return Math.min(MAX_READING_FONT_SIZE, Math.max(MIN_READING_FONT_SIZE, size));
}

// Mapa de interações por versículo
interface InteracoesMapPlano {
    destaques: Record<number, BibliaInteracao>;
    favoritos: Record<number, BibliaInteracao>;
    notas: Record<number, BibliaInteracao>;
}

// Capitaliza nomes de livros vindos em minúsculo da API (ex.: "deuteronômio" -> "Deuteronômio")
function capitalizarLivro(nome: string): string {
    if (!nome) return nome;
    return nome.split(' ').map(p => (p ? p.charAt(0).toUpperCase() + p.slice(1) : p)).join(' ');
}

// Componente de versículos interativos para o Plano de Leitura
// Destaca as palavras-chave do dia (lexico_do_dia) dentro do texto do versículo.
// Retorna nós React, marcando cada ocorrência com a classe keyword-highlight.
function destacarLexico(texto: string, lexico?: string[]): React.ReactNode {
    if (!lexico || lexico.length === 0) return texto;
    const termos = lexico
        .map(t => t.trim())
        .filter(t => t.length >= 3)
        .map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (termos.length === 0) return texto;
    try {
        const re = new RegExp(`(${termos.join('|')})`, 'gi');
        const partes = texto.split(re);
        return partes.map((parte, i) =>
            re.test(parte)
                ? <mark key={i} className="keyword-highlight">{parte}</mark>
                : <span key={i}>{parte}</span>
        );
    } catch {
        return texto;
    }
}

function VersiculosInterativos({
    versiculos,
    referencia,
    livroAbrev,
    livroNome,
    capitulo,
    livroId,
    readingFontSize,
    readingLineHeight,
    readingAlign,
    lexico,
    versiculosChave,
    versao = 'NTLH',
}: {
    versiculos: Versiculo[];
    referencia: string;
    livroAbrev: string;
    livroNome: string;
    capitulo: number;
    livroId?: number;
    readingFontSize: number;
    readingLineHeight: number;
    readingAlign: ReadingAlign;
    lexico?: string[];
    versiculosChave?: Map<string, string>;
    versao?: string;
}) {
    // Índice no array de versículos (único mesmo com capítulos repetidos)
    const [versiculoSelecionadoIdx, setVersiculoSelecionadoIdx] = useState<number | null>(null);
    // Seleção múltipla para copiar/compartilhar vários versículos de uma vez
    const [selecaoCopia, setSelecaoCopia] = useState<Set<number>>(new Set());
    const [modoCopiaMultipla, setModoCopiaMultipla] = useState(false);
    const [ultimoTapIdx, setUltimoTapIdx] = useState<number | null>(null);
    const [mostrarCores, setMostrarCores] = useState(false);
    const [mostrarNota, setMostrarNota] = useState(false);
    const [textoNota, setTextoNota] = useState('');
    const [interacoesMap, setInteracoesMap] = useState<Record<string, InteracoesMapPlano>>({});
    const [estudoAberto, setEstudoAberto] = useState(false);
    const [estudoTexto, setEstudoTexto] = useState('');
    const [estudoLoading, setEstudoLoading] = useState(false);
    const [estudoVersiculo, setEstudoVersiculo] = useState<Versiculo | null>(null);
    // Versículo atualmente narrado pelo player de áudio (destaque tipo legenda)
    const [audioVerse, setAudioVerse] = useState<{ verse: number; chapter: number } | null>(null);
    const toolbarRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const versiculoAnteriorRef = useRef<number | null>(null);
    const { toasts, removeToast, success } = useToast();

    // Helper: capítulo real de um versículo (usa v.chapter ou fallback para prop)
    const getCapitulo = (v: Versiculo) => v.chapter ?? capitulo;

    // Helper para acessar interações de um versículo
    const getInteracoesDoVersiculo = (v: Versiculo) => {
        const cap = getCapitulo(v);
        const capMap = interacoesMap[String(cap)] || { destaques: {}, favoritos: {}, notas: {} };
        return capMap;
    };

    // Carregar interações de todos os capítulos presentes nos versículos
    const carregarInteracoes = useCallback(async () => {
        const caps = [...new Set(versiculos.map(v => v.chapter ?? capitulo))];
        const novoMap: Record<string, InteracoesMapPlano> = {};
        for (const cap of caps) {
            const dados = await getInteracoesPorCapitulo(livroAbrev, cap);
            const map: InteracoesMapPlano = { destaques: {}, favoritos: {}, notas: {} };
            dados.forEach((item: BibliaInteracao) => {
                if (item.tipo === 'destaque') map.destaques[item.versiculo] = item;
                else if (item.tipo === 'favorito') map.favoritos[item.versiculo] = item;
                else if (item.tipo === 'nota') map.notas[item.versiculo] = item;
            });
            novoMap[String(cap)] = map;
        }
        setInteracoesMap(novoMap);
    }, [livroAbrev, capitulo, versiculos]);

    useEffect(() => { carregarInteracoes(); }, [carregarInteracoes]);

    // Acompanha a narração: rola suavemente até o versículo sendo lido
    useEffect(() => {
        if (audioVerse == null) return;
        const el = document.getElementById(`plano-verse-${audioVerse.chapter}-${audioVerse.verse}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [audioVerse]);

    // Fechar toolbar ao clicar fora
    useEffect(() => {
        const handleClickFora = (e: MouseEvent) => {
            if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
                const target = e.target as HTMLElement;
                const versiculoDiv = target.closest('[id^="plano-verse-"]');
                if (!versiculoDiv) {
                    setVersiculoSelecionadoIdx(null);
                    setMostrarCores(false);
                    setMostrarNota(false);
                    versiculoAnteriorRef.current = null;
                }
            }
        };
        document.addEventListener('mousedown', handleClickFora);
        return () => document.removeEventListener('mousedown', handleClickFora);
    }, []);

    const handleVersiculoClick = (idx: number) => {
        if (modoCopiaMultipla) {
            toggleSelecaoCopia(idx);
            return;
        }
        // Tocar em OUTRO versículo (com um já selecionado) entra direto no modo "copiar vários"
        if (versiculoSelecionadoIdx != null && versiculoSelecionadoIdx !== idx) {
            setModoCopiaMultipla(true);
            setSelecaoCopia(new Set([versiculoSelecionadoIdx, idx]));
            setUltimoTapIdx(idx);
            setVersiculoSelecionadoIdx(null);
            setMostrarCores(false);
            setMostrarNota(false);
            versiculoAnteriorRef.current = null;
            return;
        }
        if (versiculoAnteriorRef.current === idx) {
            setVersiculoSelecionadoIdx(null);
            setMostrarCores(false);
            setMostrarNota(false);
            versiculoAnteriorRef.current = null;
            return;
        }
        setVersiculoSelecionadoIdx(idx);
        versiculoAnteriorRef.current = idx;
        setMostrarCores(false);
        setMostrarNota(false);
        const v = versiculos[idx];
        if (v) {
            const capMap = getInteracoesDoVersiculo(v);
            const notaExistente = capMap.notas[v.verse];
            setTextoNota(notaExistente?.nota || '');
        }
    };

    const getCorClasse = (v: Versiculo): string => {
        const capMap = getInteracoesDoVersiculo(v);
        const destaque = capMap.destaques[v.verse];
        if (!destaque) return '';
        const cor = CORES_DESTAQUE_PLANO.find(c => c.id === destaque.cor);
        return cor ? `${cor.bg} ${cor.border} border-l-2` : '';
    };
    const isFavorito = (v: Versiculo) => !!getInteracoesDoVersiculo(v).favoritos[v.verse];
    const temNota = (v: Versiculo) => !!getInteracoesDoVersiculo(v).notas[v.verse];

    const handleDestacar = async (cor: string) => {
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        const capMap = getInteracoesDoVersiculo(v);
        const existente = capMap.destaques[v.verse];
        if (existente && existente.cor === cor) {
            await removerInteracaoBiblia(existente.id!);
            success('Destaque removido');
        } else {
            if (existente) await removerInteracaoBiblia(existente.id!);
            await salvarInteracaoBiblia({
                tipo: 'destaque', livro_abrev: livroAbrev, livro_nome: livroNome,
                capitulo: cap, versiculo: v.verse, texto_versiculo: v.text, cor
            });
            success('Versículo destacado!');
        }
        await carregarInteracoes();
        setMostrarCores(false);
    };

    const handleFavoritar = async () => {
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        const capMap = getInteracoesDoVersiculo(v);
        const existente = capMap.favoritos[v.verse];
        if (existente) {
            await removerInteracaoBiblia(existente.id!);
            success('Removido dos favoritos');
        } else {
            await salvarInteracaoBiblia({
                tipo: 'favorito', livro_abrev: livroAbrev, livro_nome: livroNome,
                capitulo: cap, versiculo: v.verse, texto_versiculo: v.text
            });
            success('Salvo nos favoritos!');
        }
        await carregarInteracoes();
    };

    const handleCopiar = async () => {
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        const texto = `"${v.text}" — ${livroNome} ${cap}:${v.verse} (${versaoValida(versao).nome})`;
        await navigator.clipboard.writeText(texto);
        success('Versículo copiado!');
    };

    // ===== Seleção múltipla (copiar/compartilhar vários de uma vez) =====
    const toggleSelecaoCopia = (idx: number) => {
        setUltimoTapIdx(idx);
        setSelecaoCopia(prev => {
            const next = new Set(prev);
            if (next.has(idx)) next.delete(idx); else next.add(idx);
            return next;
        });
    };

    const entrarModoCopiaMultipla = () => {
        const inicial = versiculoSelecionadoIdx;
        setModoCopiaMultipla(true);
        setSelecaoCopia(inicial == null ? new Set() : new Set([inicial]));
        setUltimoTapIdx(inicial);
        setVersiculoSelecionadoIdx(null);
        setMostrarCores(false);
        setMostrarNota(false);
        versiculoAnteriorRef.current = null;
    };

    const sairModoCopiaMultipla = () => {
        setModoCopiaMultipla(false);
        setSelecaoCopia(new Set());
        setUltimoTapIdx(null);
    };

    // Referência compacta agrupando por capítulo e juntando faixas contíguas.
    // Ex.: "Gênesis 1:3-5; 2:1,4"
    const montarReferenciaSelecao = (vs: Versiculo[]): string => {
        const porCapitulo = new Map<number, number[]>();
        for (const v of vs) {
            const c = getCapitulo(v);
            if (!porCapitulo.has(c)) porCapitulo.set(c, []);
            porCapitulo.get(c)!.push(v.verse);
        }
        const blocos = [...porCapitulo.keys()].sort((a, b) => a - b).map(c => {
            const versos = [...new Set(porCapitulo.get(c)!)].sort((a, b) => a - b);
            const faixas: string[] = [];
            let ini = versos[0];
            let fim = versos[0];
            for (let i = 1; i < versos.length; i++) {
                if (versos[i] === fim + 1) {
                    fim = versos[i];
                } else {
                    faixas.push(ini === fim ? `${ini}` : `${ini}-${fim}`);
                    ini = fim = versos[i];
                }
            }
            faixas.push(ini === fim ? `${ini}` : `${ini}-${fim}`);
            return `${c}:${faixas.join(',')}`;
        });
        return `${livroNome} ${blocos.join('; ')}`;
    };

    const montarTextoSelecao = (): string => {
        const vs = [...selecaoCopia].sort((a, b) => a - b).map(i => versiculos[i]).filter(Boolean);
        const corpo = vs.map(v => `${v.verse} ${v.text}`).join('\n');
        return `${montarReferenciaSelecao(vs)} (${versaoValida(versao).nome})\n\n${corpo}`;
    };

    const handleCopiarSelecao = async () => {
        const n = selecaoCopia.size;
        if (n === 0) return;
        await navigator.clipboard.writeText(montarTextoSelecao());
        success(`${n} versículo${n === 1 ? '' : 's'} copiado${n === 1 ? '' : 's'}!`);
        sairModoCopiaMultipla();
    };

    const handleCompartilharSelecao = async () => {
        if (selecaoCopia.size === 0) return;
        const texto = montarTextoSelecao();
        const vs = [...selecaoCopia].sort((a, b) => a - b).map(i => versiculos[i]).filter(Boolean);
        if (navigator.share) {
            try { await navigator.share({ title: montarReferenciaSelecao(vs), text: texto }); } catch { /* cancelado */ }
        } else {
            await navigator.clipboard.writeText(texto);
            success('Copiado para compartilhar!');
        }
        sairModoCopiaMultipla();
    };

    const handleCompartilhar = async () => {
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        const texto = `"${v.text}"\n— ${livroNome} ${cap}:${v.verse} (${versaoValida(versao).nome})`;
        if (navigator.share) {
            try { await navigator.share({ title: `${livroNome} ${cap}:${v.verse}`, text: texto }); } catch { /* cancelled */ }
        } else {
            await navigator.clipboard.writeText(texto);
            success('Copiado para compartilhar!');
        }
    };

    // Visitante lê sem conta; o que usa IA pede login (15/11/2026)
    const { exigirConta: exigirContaVersiculo } = useAuth();
    const handleEstudar = async () => {
        if (!exigirContaVersiculo()) return;
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        setEstudoVersiculo(v);
        setEstudoAberto(true);
        setEstudoLoading(true);
        setEstudoTexto('');
        setVersiculoSelecionadoIdx(null);
        versiculoAnteriorRef.current = null;
        try {
            const { data, error: invokeError } = await supabase.functions.invoke('execute', {
                body: {
                    modo_id: 'explicar_passagem',
                    versao,
                    data: new Date().toISOString().split('T')[0],
                    referencia: `${livroNome} ${cap}:${v.verse}`,
                    versiculos: `(${v.verse}) ${v.text}`,
                    parte: 1
                }
            });
            if (invokeError) throw new Error(invokeError.context?.message || invokeError.message || 'Erro ao invocar função');
            if (data.ok && data.resultado) setEstudoTexto(data.resultado);
            else setEstudoTexto('Erro ao gerar explicação. Tente novamente.');
        } catch { setEstudoTexto('Erro de conexão. Tente novamente.'); }
        finally { setEstudoLoading(false); }
    };

    const handleRemoverNota = async () => {
        if (versiculoSelecionadoIdx == null) return;
        const v = versiculos[versiculoSelecionadoIdx];
        const cap = getCapitulo(v);
        await removerInteracaoPorVersiculoETipo('nota', livroAbrev, cap, v.verse);
        success('Nota removida');
        setMostrarNota(false);
        await carregarInteracoes();
    };

    const handleSalvarNota = async () => {
        if (versiculoSelecionadoIdx == null || !textoNota.trim()) return;
        const v = versiculos[versiculoSelecionadoIdx];
        if (!v) return;
        const cap = getCapitulo(v);
        const capMap = getInteracoesDoVersiculo(v);
        const existente = capMap.notas[v.verse];
        if (existente) {
            await atualizarNotaBiblia(existente.id!, textoNota.trim());
        } else {
            await salvarInteracaoBiblia({
                tipo: 'nota', livro_abrev: livroAbrev, livro_nome: livroNome,
                capitulo: cap, versiculo: v.verse, texto_versiculo: v.text, nota: textoNota.trim()
            });
        }
        success('Nota salva!');
        setMostrarNota(false);
        await carregarInteracoes();
    };

    return (
        <>
            {/* Player de áudio opcional — narração profissional da parte atual */}
            {livroId ? (
                <div className="mb-4">
                    <BibleAudioPlayer
                        key={`${livroId}-${capitulo}-${versao}`}
                        versao={versaoValida(versao).nome}
                        versiculos={versiculos}
                        capitulo={capitulo}
                        livroId={livroId}
                        livroNome={livroNome}
                        onVerseChange={(verse, chapter) =>
                            setAudioVerse(verse == null ? null : { verse, chapter: chapter ?? capitulo })
                        }
                        className="flex flex-col items-start"
                    />
                </div>
            ) : null}
            {/* Legenda dos destaques inteligentes (só quando a IA marcou algo desta parte) */}
            {versiculosChave && versiculos.some(v => versiculosChave.has(`${getCapitulo(v)}:${v.verse}`)) && (
                <div className="flex items-center gap-1.5 mb-2 text-[11px] font-semibold text-amber-700/90 dark:text-amber-400/80">
                    <Sparkles className="w-3.5 h-3.5" />
                    Versículos-chave da passagem destacados
                </div>
            )}
            <div className="space-y-1 relative" ref={containerRef}>
                {versiculos.map((v, idx) => {
                    const cap = getCapitulo(v);
                    const prevCap = idx > 0 ? getCapitulo(versiculos[idx - 1]) : cap;
                    const mostrarHeaderCapitulo = idx === 0 || cap !== prevCap;
                    const capMap = getInteracoesDoVersiculo(v);
                    // Destaque inteligente: só quando o usuário não pintou o versículo
                    const tipoChave = !capMap.destaques[v.verse] ? versiculosChave?.get(`${cap}:${v.verse}`) : undefined;
                    const primeiroVersiculoNovoTestamento = Boolean(v.livroId && v.livroId >= 40)
                        && !versiculos.slice(0, idx).some(vv => vv.livroId && vv.livroId >= 40);

                    // Pericope header check
                    const pericopes = livroId ? getPericopes(livroId, cap) : [];
                    const pericope = pericopes.find(p => p.verse === v.verse);

                    return (
                        <div key={`${cap}-${v.verse}`} id={primeiroVersiculoNovoTestamento ? NOVO_TESTAMENTO_ANCHOR_ID : undefined}>
                            {/* Separador de capítulo - só mostra quando há múltiplos capítulos */}
                            {mostrarHeaderCapitulo && new Set(versiculos.map(vv => getCapitulo(vv))).size > 1 && (
                                <div className="mb-2 mt-10 border-t border-border-subtle pt-8">
                                    <span
                                        className="reading-serif block font-medium leading-tight tracking-[-0.02em] text-text-primary"
                                        style={{ fontSize: `${Math.max(26, readingFontSize + 8)}px` }}
                                    >
                                        {livroNome} {cap}
                                    </span>
                                </div>
                            )}
                            {/* Perícope - cabeçalho do acontecimento (escala com a fonte de leitura) */}
                            {pericope && (
                                <div className="mt-7 mb-2 first:mt-0">
                                    <h4
                                        className="reading-serif font-semibold leading-snug tracking-tight text-text-primary"
                                        style={{ fontSize: `${Math.max(16, readingFontSize - 2)}px` }}
                                    >
                                        {pericope.title}
                                    </h4>
                                </div>
                            )}
                            <div
                                id={`plano-verse-${cap}-${v.verse}`}
                                onClick={() => handleVersiculoClick(idx)}
                                className={`relative pl-3 rounded-lg p-2 -ml-3 transition-all cursor-pointer select-none break-words
                                    ${getCorClasse(v)}
                                    ${tipoChave ? 'bg-amber-400/10 border-l-2 border-amber-400/70' : ''}
                                    ${audioVerse && audioVerse.chapter === cap && audioVerse.verse === v.verse ? 'bg-amber-500/15' : ''}
                                    ${selecaoCopia.has(idx) ? 'bg-amber-500/15' : versiculoSelecionadoIdx === idx ? 'bg-surface-2' : 'hover:bg-surface-2'}
                                `}
                                style={{ textAlign: readingAlign }}
                            >
                                <p className="inline text-text-primary reading-serif break-words" style={{ fontSize: `${readingFontSize}px`, lineHeight: readingLineHeight }}>
                                    <span className="verse-num select-none">{v.verse}</span>
                                    {destacarLexico(v.text, lexico)}
                                </p>
                                <span className="inline-flex items-center gap-1 ml-1.5">
                                    {modoCopiaMultipla && selecaoCopia.has(idx) && <Check className="w-3.5 h-3.5 text-amber-500 inline" />}
                                    {isFavorito(v) && <Heart className="w-3.5 h-3.5 text-red-400 fill-red-400 inline" />}
                                    {temNota(v) && <StickyNote className="w-3.5 h-3.5 text-amber-500 inline" />}
                                    {tipoChave && (
                                        <span title={`Versículo-chave: ${tipoChave}`}>
                                            <Sparkles className="w-3.5 h-3.5 text-amber-500 inline" />
                                        </span>
                                    )}
                                </span>

                                {/* Barra de copiar vários — flutua acima do versículo que você está tocando */}
                                {modoCopiaMultipla && ultimoTapIdx === idx && (
                                    <div className="absolute -top-16 left-1/2 -translate-x-1/2 z-40 animate-in fade-in slide-in-from-bottom-2 duration-150" onClick={e => e.stopPropagation()}>
                                        <div className="flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-1 p-1.5 px-3 shadow-xl dark:border-transparent dark:bg-surface-2">
                                            <span className="text-xs text-text-secondary px-1 whitespace-nowrap">{selecaoCopia.size} marcado{selecaoCopia.size === 1 ? '' : 's'}</span>
                                            <button onClick={handleCopiarSelecao} disabled={selecaoCopia.size === 0} className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold">
                                                <Copy className="w-3.5 h-3.5" /> Copiar
                                            </button>
                                            <button onClick={handleCompartilharSelecao} disabled={selecaoCopia.size === 0} className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-semibold">
                                                <Share2 className="w-3.5 h-3.5" /> Enviar
                                            </button>
                                            <button onClick={sairModoCopiaMultipla} title="Cancelar" className="p-1.5 rounded-xl hover:bg-surface-2 text-text-muted hover:text-red-400 transition-colors">
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                                {/* MINI-TOOLBAR */}
                                {versiculoSelecionadoIdx === idx && (
                                    <div ref={toolbarRef} className="absolute -top-16 left-1/2 -translate-x-1/2 z-30 animate-in fade-in slide-in-from-bottom-2 duration-150" onClick={e => e.stopPropagation()}>
                                        <div className="flex items-center rounded-full bg-campo p-1 font-sans text-campo-texto shadow-xl">
                                            <button onClick={() => setMostrarCores(!mostrarCores)} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" title="Destacar">
                                                <Palette className="w-5 h-5" />
                                            </button>
                                            <button onClick={handleFavoritar} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" aria-pressed={isFavorito(v)} title="Favoritar">
                                                <Heart className={`w-5 h-5 ${isFavorito(v) ? 'fill-[var(--campo-marca)] text-[var(--campo-marca)]' : ''}`} />
                                            </button>
                                            <button onClick={handleCopiar} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" title="Copiar">
                                                <Copy className="w-5 h-5" />
                                            </button>
                                            <button onClick={entrarModoCopiaMultipla} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" title="Selecionar vários para copiar">
                                                <ListChecks className="w-5 h-5" />
                                            </button>
                                            <button onClick={handleCompartilhar} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" title="Compartilhar">
                                                <Share2 className="w-5 h-5" />
                                            </button>
                                            <button onClick={handleEstudar} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque" title="Estudar">
                                                <Lightbulb className="w-5 h-5" />
                                            </button>
                                            <button onClick={() => setMostrarNota(!mostrarNota)} className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-campo-toque ${temNota(v) ? 'bg-campo-toque' : ''}`} title="Nota">
                                                <StickyNote className="w-5 h-5" />
                                            </button>
                                        </div>

                                        {mostrarCores && (
                                            <div className="mt-1.5 flex items-center justify-center gap-1.5 rounded-full border border-border-subtle bg-surface-1 p-2 shadow-lg dark:border-transparent dark:bg-surface-2">
                                                {CORES_DESTAQUE_PLANO.map(cor => (
                                                    <button key={cor.id} onClick={() => handleDestacar(cor.id)}
                                                        className={`w-9 h-9 rounded-full border-2 transition-all hover:border-amber-400 ${cor.bg} ${cor.border} ${capMap.destaques[v.verse]?.cor === cor.id ? 'ring-2 ring-amber-500 dark:ring-white scale-110' : ''}`}
                                                        title={cor.nome} />
                                                ))}
                                                {capMap.destaques[v.verse] && (
                                                    <button onClick={() => handleDestacar(capMap.destaques[v.verse].cor || 'yellow')}
                                                        className="p-1.5 rounded-lg hover:bg-red-500/20 text-text-muted hover:text-red-400" title="Remover destaque">
                                                        <X className="w-5 h-5" />
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {/* A anotação agora abre num painel grande (modal) — ver "Modal de Anotação" abaixo */}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Modal de Estudo IA */}
            {estudoAberto && (
                <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-surface-0/90 animate-in fade-in duration-200" onClick={() => setEstudoAberto(false)}>
                    <div className="glass-panel rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[85vh] flex flex-col overflow-hidden border border-border-subtle">
                        <div className="p-4 border-b border-border-subtle flex items-center justify-between bg-surface-2">
                            <div className="flex items-center gap-2">
                                <Lightbulb className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                                <span className="font-bold text-text-primary text-base">Estudo — {livroNome} {estudoVersiculo ? getCapitulo(estudoVersiculo) : capitulo}:{estudoVersiculo?.verse}</span>
                            </div>
                            <button onClick={() => setEstudoAberto(false)} className="p-2 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary"><X className="w-5 h-5" /></button>
                        </div>
                        {estudoVersiculo && (
                            <div className="px-4 py-3 bg-amber-500/10 border-b border-amber-500/20">
                                <p className="text-amber-800 dark:text-amber-200 text-base italic">&ldquo;{estudoVersiculo.text}&rdquo;</p>
                            </div>
                        )}
                        <div className="flex-1 overflow-y-auto p-4">
                            {estudoLoading ? (
                                <div className="flex flex-col items-center justify-center py-12 gap-3">
                                    <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                                    <p className="text-text-muted text-sm">Gerando explicação...</p>
                                </div>
                            ) : (
                                <div className="text-text-primary text-base leading-relaxed whitespace-pre-wrap">{estudoTexto}</div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de Anotação — painel grande, fácil de escrever */}
            {mostrarNota && versiculoSelecionadoIdx != null && (() => {
                const vNota = versiculos[versiculoSelecionadoIdx];
                if (!vNota) return null;
                const capNota = getCapitulo(vNota);
                const notaExistente = getInteracoesDoVersiculo(vNota).notas[vNota.verse];
                return (
                    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-surface-0/90 animate-in fade-in duration-200" onClick={() => setMostrarNota(false)}>
                        <div className="glass-panel rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg max-h-[88vh] flex flex-col overflow-hidden border border-border-subtle" onClick={e => e.stopPropagation()}>
                            <div className="p-4 border-b border-border-subtle flex items-center justify-between bg-surface-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <StickyNote className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0" />
                                    <span className="font-bold text-text-primary text-base truncate">Anotação — {livroNome} {capNota}:{vNota.verse}</span>
                                </div>
                                <button onClick={() => setMostrarNota(false)} className="p-2 rounded-lg hover:bg-surface-2 text-text-muted hover:text-text-primary shrink-0"><X className="w-5 h-5" /></button>
                            </div>
                            <div className="px-4 py-3 bg-amber-500/10 border-b border-amber-500/20">
                                <p className="text-text-secondary text-sm italic">&ldquo;{vNota.text}&rdquo;</p>
                            </div>
                            <div className="flex-1 overflow-y-auto p-4">
                                <textarea value={textoNota} onChange={e => setTextoNota(e.target.value)}
                                    placeholder="Escreva sua anotação..."
                                    className="w-full min-h-[180px] bg-surface-1 border border-border-strong rounded-xl px-4 py-3 text-text-primary text-base placeholder-text-muted focus:outline-none focus:border-amber-500/50 resize-none"
                                    rows={8} autoFocus />
                            </div>
                            <div className="p-4 border-t border-border-subtle flex justify-end gap-2 bg-surface-2/50">
                                {notaExistente && (
                                    <button onClick={handleRemoverNota} className="px-4 py-2.5 text-sm rounded-xl bg-red-500/20 text-red-400 hover:bg-red-500/30 font-medium">
                                        Apagar
                                    </button>
                                )}
                                <button onClick={handleSalvarNota} disabled={!textoNota.trim()}
                                    className="px-5 py-2.5 text-sm rounded-xl bg-amber-500 text-amber-950 font-bold hover:bg-amber-400 disabled:opacity-50">
                                    Salvar
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            <ToastContainer toasts={toasts} removeToast={removeToast} />
        </>
    );
}

// ===========================================
// TIPOS
// ===========================================

interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
}

type MenuOption = '1' | '2' | '3' | '4' | null;

// ===========================================
// MENU OPTIONS CONFIG
// ===========================================

const MENU_OPTIONS = [
    { id: '1', icon: Book, label: 'Ler Passagem', desc: 'Texto bíblico puro, leitura rápida.' },
    { id: '2', icon: Search, label: 'Entender a Passagem', desc: 'A leitura de hoje, capítulo por capítulo.' },
    { id: '3', icon: Rocket, label: 'Meditar e Viver', desc: 'Verso-chave, perguntas e um desafio para hoje.' },
    { id: '4', icon: Zap, label: 'Fixar em 1 Minuto', desc: 'Resumo, 3 pontos e teste rápido para lembrar.' },
] as const;

// ===========================================
// COMPONENTES PREMIUM
// ===========================================

function PremiumOptionCard({ option, onClick, disabled }: {
    option: typeof MENU_OPTIONS[number];
    onClick: () => void;
    disabled: boolean;
}) {
    const Icon = option.icon;
    // 14/11/2026: linha de lista (ícone solto em ouro, nome e descrição), no
    // lugar do cartão alto com o ícone dentro de um quadradinho.
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className="group flex min-h-[72px] w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50 md:px-6"
        >
            <Icon className="h-[22px] w-[22px] shrink-0 text-amber-700 dark:text-amber-400" />
            <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-snug text-text-primary">{option.label}</span>
                <span className="mt-0.5 block text-sm leading-snug text-text-muted">{option.desc}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        </button>
    );
}

// ===========================================
// CONTEXTO DA PARTE (sem IA) — introdução do livro + seções do capítulo.
// Aparece ao carregar cada parte (capítulo) da leitura pessoal.
// ===========================================
function ContextoDaParte({ livroId, capitulo, livroNome }: {
    livroId?: number;
    capitulo: number;
    livroNome: string;
}) {
    const [aberto, setAberto] = useState(false);

    if (!livroId) return null;
    const intro = getIntroducaoLivro(livroId);
    const secoes = getPericopes(livroId, capitulo);
    if (!intro && secoes.length === 0) return null;

    const nome = livroNome
        ? livroNome.charAt(0).toUpperCase() + livroNome.slice(1).toLowerCase()
        : '';

    // 14/11/2026: uma linha só (livro, capítulo e tema). O que estava sempre
    // aberto ("Neste capítulo") empurrava o texto para baixo; agora abre junto
    // com a introdução do livro, num toque.
    const abre = !!intro || secoes.length > 0;
    return (
        <div className="mb-5 overflow-hidden rounded-[20px] border border-border-subtle bg-surface-1 dark:border-transparent">
            <button
                type="button"
                onClick={() => abre && setAberto((v) => !v)}
                aria-expanded={aberto}
                className={`flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left ${abre ? 'transition-colors hover:bg-surface-2/60' : 'cursor-default'}`}
            >
                <Info className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-amber-700 dark:text-amber-400">Contexto da leitura</span>
                    <span className="block truncate text-sm text-text-primary">
                        {nome} {capitulo}
                        {intro && <span className="text-text-muted"> · {intro.tema}</span>}
                    </span>
                </span>
                {abre && (
                    <ChevronDown className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
                )}
            </button>

            {aberto && (
                <div className="space-y-3 px-4 pb-4">
                    {intro && (
                        <>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                                <span><span className="font-semibold text-text-secondary">Categoria:</span> {intro.categoria}</span>
                                <span><span className="font-semibold text-text-secondary">Autor:</span> {intro.autor}</span>
                                <span><span className="font-semibold text-text-secondary">Época:</span> {intro.epoca}</span>
                            </div>
                            <p className="reading-serif text-[0.9375rem] leading-relaxed text-text-secondary">
                                {intro.resumo}
                            </p>
                        </>
                    )}
                    {secoes.length > 0 && (
                        <div>
                            <p className="mb-1.5 text-xs font-semibold text-text-secondary">Neste capítulo</p>
                            <ul className="flex flex-wrap gap-1.5">
                                {secoes.map((s, i) => (
                                    <li key={i} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-text-secondary">
                                        {s.title}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function ChatBubble({ message, versiculosInterativos, livroInfo, readingFontSize, readingLineHeight, readingAlign, lexico, mostrarContexto, versiculosChave, versao = 'NTLH' }: {
    message: ChatMessage;
    versiculosInterativos?: Versiculo[];
    livroInfo?: { abrev: string; nome: string; capitulo: number; livroId?: number };
    readingFontSize: number;
    readingLineHeight: number;
    readingAlign: ReadingAlign;
    lexico?: string[];
    mostrarContexto?: boolean;
    versiculosChave?: Map<string, string>;
    versao?: string;
}) {
    const isUser = message.role === 'user';
    const temVersiculosInterativos = message.content.includes('%%VERSICULOS_INTERATIVOS%%') && versiculosInterativos && versiculosInterativos.length > 0 && livroInfo;

    // Mensagens do assistente - sem bolha, tela toda para leitura
    if (!isUser) {
        if (temVersiculosInterativos) {
            const partes = message.content.split('%%VERSICULOS_INTERATIVOS%%');
            return (
                <div className="animate-enter mb-4">
                    {/* Texto antes dos versículos */}
                    {partes[0] && (
                        // Abertura da parte, como numa página: o capítulo em letra
                        // grande com serifa e a posição na leitura embaixo. A
                        // mensagem continua a mesma ("**Capítulo**" + "*Parte…*");
                        // só o desenho mudou (14/11/2026).
                        <div
                            data-abertura-parte
                            className="mb-4 [&_em]:hidden [&_hr]:hidden [&_p]:m-0 [&_strong]:block [&_strong]:text-[2rem] [&_strong]:font-medium [&_strong]:leading-[1.1] [&_strong]:tracking-[-0.02em] [&_strong]:text-text-primary [&_strong]:[font-family:var(--font-reading),Georgia,serif]"
                        >
                            <ReactMarkdown>{partes[0]}</ReactMarkdown>
                        </div>
                    )}

                    {/* Contexto da parte (sem IA) — só na leitura pessoal */}
                    {mostrarContexto && (
                        <ContextoDaParte
                            livroId={livroInfo!.livroId}
                            capitulo={livroInfo!.capitulo}
                            livroNome={livroInfo!.nome}
                        />
                    )}

                    {/* Versículos interativos - sem container extra */}
                    <VersiculosInterativos
                        key={`${livroInfo!.livroId}-${livroInfo!.capitulo}-${versao}`}
                        versiculos={versiculosInterativos!}
                        referencia={`${livroInfo!.nome} ${livroInfo!.capitulo}`}
                        livroAbrev={livroInfo!.abrev}
                        livroNome={livroInfo!.nome}
                        capitulo={livroInfo!.capitulo}
                        livroId={livroInfo!.livroId}
                        readingFontSize={readingFontSize}
                        readingLineHeight={readingLineHeight}
                        readingAlign={readingAlign}
                        lexico={lexico}
                        versiculosChave={versiculosChave}
                        versao={versao}
                    />

                    {/* Texto depois dos versículos (a explicação, quando pedida) */}
                    {partes[1]?.replace('%%EXPLICACAO_SLOT%%', '').trim() && (
                        <div
                            data-explicacao
                            className="mt-6 scroll-mt-28 rounded-2xl border border-border-subtle bg-surface-1 px-5 py-5 leading-relaxed break-words text-text-secondary [&_h3]:mb-1 [&_h3]:text-[13px] [&_h3]:font-medium [&_h3]:text-text-muted [&_h4]:mt-5 [&_h4]:font-semibold [&_h4]:leading-snug [&_h4]:text-text-primary [&_p]:mt-1.5 [&_strong]:font-semibold [&_strong]:text-text-primary [&_hr]:hidden"
                            style={{ fontSize: `${Math.max(16, readingFontSize - 2)}px` }}
                        >
                            <ExplicacaoAudioPlayer texto={partes[1].replace('%%EXPLICACAO_SLOT%%', '')} />
                            <ReactMarkdown>{partes[1].replace('%%EXPLICACAO_SLOT%%', '')}</ReactMarkdown>
                        </div>
                    )}
                </div>
            );
        }

        // Remove placeholders que não foram renderizados
        const conteudoLimpo = message.content.replace('%%VERSICULOS_INTERATIVOS%%', '').replace('%%EXPLICACAO_SLOT%%', '');

        // Explicação dos testamentos (Entender a Passagem): títulos e parágrafos,
        // com o mesmo respiro do cartão de explicação da leitura
        if (conteudoLimpo.trimStart().startsWith('### ')) {
            return (
                <div className="animate-enter mb-4">
                    <div
                        data-explicacao-leitura
                        className="leading-relaxed break-words text-text-secondary [&_h3]:mt-9 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-text-primary [&_h3:first-child]:mt-0 [&_h4]:mt-5 [&_h4]:font-semibold [&_h4]:leading-snug [&_h4]:text-text-primary [&_p]:mt-1.5 [&_strong]:font-semibold [&_strong]:text-text-primary [&_hr]:hidden"
                        style={{ fontSize: `${Math.max(16, readingFontSize - 2)}px` }}
                    >
                        {/(?:^|\n)###\s+(?:Antigo|Novo) Testamento\b/.test(conteudoLimpo) && (
                            <ExplicacaoAudioPlayer texto={conteudoLimpo} />
                        )}
                        <ReactMarkdown>{conteudoLimpo}</ReactMarkdown>
                    </div>
                </div>
            );
        }

        return (
            <div className="animate-enter mb-4">
                <div className="whitespace-pre-wrap leading-relaxed prose dark:prose-invert [&_hr]:border-border-subtle prose-p:my-2 prose-strong:text-amber-700 dark:prose-strong:text-amber-300 prose-headings:text-amber-800 dark:prose-headings:text-amber-200 prose-headings:font-bold max-w-none break-words" style={{ fontSize: `${Math.max(16, readingFontSize - 2)}px` }}>
                    <ReactMarkdown>{conteudoLimpo}</ReactMarkdown>
                </div>
            </div>
        );
    }

    // Mensagens do usuário mantêm o estilo de bolha (compactas)
    return (
        <div className="flex justify-end animate-enter mb-3">
            <div className="max-w-[80%] rounded-[20px] rounded-br-md bg-surface-2 px-4 py-2.5 text-text-primary">
                <div className="text-sm md:text-base whitespace-pre-wrap leading-relaxed">
                    <ReactMarkdown>{message.content}</ReactMarkdown>
                </div>
            </div>
        </div>
    );
}

// ===========================================
// PÁGINA PRINCIPAL
// ===========================================

// ===========================================
// PÁGINA PRINCIPAL (WRAPPER)
// ===========================================

export default function PlanoLeituraPage() {
    return (
        <Suspense fallback={
            <CosmicBackground className="min-h-screen flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
            </CosmicBackground>
        }>
            <PlanoLeituraContent />
        </Suspense>
    );
}

function PlanoLeituraContent() {
    const searchParams = useSearchParams();
    const planoId = searchParams.get('plano_id');
    const diaQuery = searchParams.get('dia');
    const { exigirConta } = useAuth();
    const lerDirect = searchParams.get('ler') === '1'; // ?ler=1 -> abre direto "Ler Passagem"
    const isPlanoMode = Boolean(planoId);

    const [passagem, setPassagem] = useState<PassagemSecao6 | null>(null);
    const [loading, setLoading] = useState(true);
    // Se ?ler=1, já começa no modo "Ler Passagem" (1) para pular o menu
    const [activeOption, setActiveOption] = useState<MenuOption>(lerDirect ? '1' : null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [inputValue, setInputValue] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);  // Track reading progress
    const currentPageRef = useRef(1);  // Ref for immediate access
    const [bibleData, setBibleData] = useState<{ textoFormatado: string; versiculos: Versiculo[]; capitulosCarregados: number[]; capitulosFaltantes?: string[] } | null>(null);
    const [versao, setVersao] = useState('NTLH');
    const [versaoPronta, setVersaoPronta] = useState(false);
    const [carregandoTexto, setCarregandoTexto] = useState(false);
    const [erroTexto, setErroTexto] = useState(false);
    useEffect(() => { setVersao(lerVersaoPlano()); setVersaoPronta(true); }, []);
    const [reloadTextoTick, setReloadTextoTick] = useState(0); // recarrega capítulos que falharam
    const [versiculosPaginaAtual, setVersiculosPaginaAtual] = useState<Versiculo[]>([]);
    const [livroInfoAtual, setLivroInfoAtual] = useState<{ abrev: string; nome: string; capitulo: number; livroId?: number }>({ abrev: '', nome: '', capitulo: 0 });
    const [inscricaoAtiva, setInscricaoAtiva] = useState<(InscricaoPlano & { plano: Plano }) | null>(null);
    const [diaExibido, setDiaExibido] = useState<number>(1);
    const [leituraDiaConcluida, setLeituraDiaConcluida] = useState(false);
    const [isLoadingExplicacao, setIsLoadingExplicacao] = useState(false);
    const [erroExplicacao, setErroExplicacao] = useState(false);
    // Explicação do testamento inteiro (03/10/2026): painel aberto e o que já foi pedido, por referência
    const [explicacaoTestamento, setExplicacaoTestamento] = useState<{
        testamento: Testamento; referencia: string; conteudo: string | null; carregando: boolean; erro: boolean;
    } | null>(null);
    const explicacoesTestamentoRef = useRef(new Map<string, Promise<string>>());
    const [readingFontSize, setReadingFontSize] = useState(DEFAULT_READING_FONT_SIZE);
    const [readingLineHeight, setReadingLineHeight] = useState(DEFAULT_READING_LINE_HEIGHT);
    const [readingAlign, setReadingAlign] = useState<ReadingAlign>('left');
    const [mostrarAjustesLeitura, setMostrarAjustesLeitura] = useState(false);
    // 14/11/2026 (função nova): manter a tela acesa durante a leitura
    const [telaAcesa, setTelaAcesa] = useState(false);
    const [podeManterTela, setPodeManterTela] = useState(false);
    useEffect(() => {
        setTelaAcesa(lerPreferencia(PLANO_TELA_ACESA_KEY));
        setPodeManterTela(telaAcesaSuportada());
    }, []);
    useTelaAcesa(telaAcesa);
    // Progresso anual da leitura diária (só no modo diário)
    const [progressoAnual, setProgressoAnual] = useState<ProgressoLeituraAnual | null>(null);
    const [leuHoje, setLeuHoje] = useState(false);
    const [leituraDia, setLeituraDia] = useState<LeituraDia | null>(null);
    const [marcandoLeitura, setMarcandoLeitura] = useState(false);
    // Capítulo em foco na rolagem (etiqueta discreta fixa que acompanha a leitura)
    const [capituloFoco, setCapituloFoco] = useState<number | null>(null);
    const [montado, setMontado] = useState(false);
    const [cabecalhoVisivel, setCabecalhoVisivel] = useState(true);
    const cabecalhoRef = useRef<HTMLDivElement>(null);
    const chatEndRef = useRef<HTMLDivElement>(null);
    const chatStartRef = useRef<HTMLDivElement>(null);
    const pendingScrollRef = useRef<'top' | 'bottom' | 'restore' | 'novo-testamento' | 'inicio-ultima' | null>(null);
    const isRestoringScrollRef = useRef(false);

    const dataHoje = getDataHoje();

    // Carregar passagem (Do dia ou do Plano)
    useEffect(() => {
        async function loadPassagem() {
            setLoading(true);
            try {
                if (planoId) {
                    // MODO PLANO ESPECÍFICO
                    const inscricoes = await getMinhasInscricoes();
                    const inscricao = inscricoes.find(i => i.plano_id === planoId) || null;
                    setInscricaoAtiva(inscricao);

                    const parsedDia = diaQuery ? Number.parseInt(diaQuery, 10) : NaN;
                    const diaPreferido = Number.isFinite(parsedDia) && parsedDia > 0
                        ? parsedDia
                        : (inscricao?.dia_atual ?? 1);

                    let diaData = await getDiaDoPlano(planoId, diaPreferido);
                    let diaCarregado = diaPreferido;

                    if (!diaData) {
                        const primeiroDia = await getPrimeiroDiaDoPlano(planoId);
                        if (primeiroDia) {
                            diaData = primeiroDia;
                            diaCarregado = primeiroDia.dia_numero;
                        }
                    }

                    if (diaData) {
                        setDiaExibido(diaCarregado);

                        // Adaptar para PassagemSecao6
                        const passagemAdaptada: PassagemSecao6 = {
                            data: dataHoje,
                            referencia: diaData.referencia,
                            arquetipo_maestro: 'Leitura do Plano',
                            lexico_do_dia: [],
                            estrutura_dinamica: [],
                            insights_pre_minerados: [{
                                familia: 'Contexto',
                                tese: diaData.titulo_dia || 'Leitura Diaria',
                                verso_suporte: '',
                                voz_performance: 'Mentor'
                            }],
                        };
                        setPassagem(passagemAdaptada);
                        console.log('[PLANO] Carregado dia', diaCarregado, ':', diaData.referencia);
                    } else {
                        console.warn('[PLANO] Nenhum dia disponivel para o plano:', planoId);
                        setPassagem(null);
                    }
                } else {
                    // MODO DIÁRIO (Original)
                    setInscricaoAtiva(null);
                    setDiaExibido(1);
                    const { getPassagemUnificada } = await import('@/lib/supabase');
                    const dados = await getPassagemUnificada(dataHoje);

                    if (dados) {
                        console.log('✅ [PLANO] Passagem carregada com sucesso:', dados.referencia);
                        setPassagem(dados);
                    } else {
                        console.error('❌ [PLANO] Falha total: getPassagemUnificada retornou null para', dataHoje);

                        // Tentativa de auto-reparo: buscar explicitamente 2026-02-04 se for a data de hoje
                        if (dataHoje === '2026-02-04') {
                            console.log('🔄 [PLANO] Tentando forçar recarga...');
                        }
                    }
                }
            } catch (error) {
                console.error('Erro ao carregar passagem:', error);
                // Último recurso
                const dataLocal = getPassagemDoDia(dataHoje);
                setPassagem(dataLocal);
            } finally {
                setLoading(false);
            }
        }
        loadPassagem();
    }, [dataHoje, planoId, diaQuery]);

    // Progresso anual da leitura diária (só no modo diário / leitura pessoal).
    // "Lido" agora é POR PARTE: o dia entra no progresso anual quando todas
    // as partes foram marcadas (registros antigos sem partes contam inteiros).
    useEffect(() => {
        if (isPlanoMode) return;
        let ativo = true;
        (async () => {
            const [prog, dia] = await Promise.all([
                getProgressoLeituraAnual(),
                passagem?.data ? getLeituraDia(passagem.data) : Promise.resolve(null),
            ]);
            if (!ativo) return;
            setProgressoAnual(prog);
            setLeituraDia(dia);
            setLeuHoje(passagem?.data ? prog.datasLidas.includes(passagem.data) : false);
        })();
        return () => { ativo = false; };
    }, [isPlanoMode, passagem?.data]);

    // Uma parte específica está lida? (registro legado sem partes = dia inteiro)
    const parteEstaLida = (parte: number): boolean => {
        if (!leituraDia?.existe) return false;
        if (leituraDia.partesLidas === null) return true;
        return leituraDia.partesLidas.includes(parte);
    };

    const handleToggleLido = async () => {
        const alvo = passagem?.data;
        if (marcandoLeitura || !alvo || !bibleData || carregandoTexto || bibleData.capitulosFaltantes?.length) return;
        const totalPartes = getTotalPartesLeitura();
        const parte = Math.min(Math.max(currentPage, 1), totalPartes);
        const jaLida = parteEstaLida(parte);
        setMarcandoLeitura(true);
        const ok = jaLida
            ? await desmarcarParteLida(alvo, parte, totalPartes)
            : await marcarParteLida(alvo, parte, totalPartes);
        if (ok) {
            const [prog, dia] = await Promise.all([getProgressoLeituraAnual(), getLeituraDia(alvo)]);
            setProgressoAnual(prog);
            setLeituraDia(dia);
            setLeuHoje(prog.datasLidas.includes(alvo));
        }
        setMarcandoLeitura(false);
    };

    // Marca a leitura ATÉ a parte recém-lida (cumulativo: 1..N) e atualiza o
    // card "Sua leitura no ano" na hora. Chamada ao avançar/concluir a leitura
    // (não só pelo botão manual), para que o progresso anual evolua sozinho.
    // Cumulativo porque a restauração de progresso ("Seu progresso fica salvo")
    // reabre direto na parte onde parou, pulando as transições — marcando só a
    // parte atual, as do meio nunca eram registradas e o dia jamais completava
    // (contador preso em "3 de 307" por uma semana; banco com [5]/[1,5] de 5).
    // Estar na parte N = a leitura chegou até ali; Concluir fecha o dia inteiro.
    // Roda em segundo plano para não travar o avanço da leitura (inclusive
    // offline) e é idempotente — só adiciona partes, nunca desmarca.
    const marcarParteAutomaticamente = async (parte: number, totalPartes: number) => {
        const alvo = passagem?.data;
        if (!alvo) return;
        const parteAlvo = Math.min(Math.max(parte, 1), totalPartes);
        const todasAteJaLidas = Array.from({ length: parteAlvo }, (_, i) => i + 1)
            .every(p => parteEstaLida(p));
        if (todasAteJaLidas) return; // nada novo a registrar — evita escrita redundante
        try {
            const ok = await marcarPartesAteLida(alvo, parteAlvo, totalPartes);
            if (!ok) return;
            const [prog, dia] = await Promise.all([getProgressoLeituraAnual(), getLeituraDia(alvo)]);
            setProgressoAnual(prog);
            setLeituraDia(dia);
            setLeuHoje(prog.datasLidas.includes(alvo));
        } catch (e) {
            console.error('Erro ao marcar partes lidas automaticamente:', e);
        }
    };

    useEffect(() => {
        if (!isPlanoMode) {
            setLeituraDiaConcluida(false);
            return;
        }
        setLeituraDiaConcluida(lerLeituraConcluidaLocal());
    }, [isPlanoMode, planoId, diaExibido, dataHoje]);

    useEffect(() => {
        if (!isPlanoMode) return;
        setMessages([]);
        setVersiculosPaginaAtual([]);
        setActiveOption(null);
        setCurrentPage(1);
        currentPageRef.current = 1;
        setLivroInfoAtual({ abrev: '', nome: '', capitulo: 0 });
    }, [isPlanoMode, planoId, diaExibido]);

    // A troca preserva a parte lida, mas nunca apresenta texto/explicação da versão anterior.
    const trocarVersaoLeitura = (codigo: string) => {
        if (codigo === versao || isProcessing || isLoadingExplicacao) return;
        const escolhida = versaoValida(codigo).codigo;
        salvarVersaoPlano(escolhida);
        setVersiculosPaginaAtual([]);
        setVersiculosChave(new Map());
        chaveDisparadoRef.current = null;
        setBibleData(null);
        setExplicacaoTestamento(null);
        setErroExplicacao(false);
        setMessages(prev => prev.map(m => m.content.includes('%%VERSICULOS_INTERATIVOS%%')
            ? { ...m, content: m.content.split('%%VERSICULOS_INTERATIVOS%%')[0] + '%%VERSICULOS_INTERATIVOS%%\n\n%%EXPLICACAO_SLOT%%' }
            : m));
        setVersao(escolhida);
    };

    useEffect(() => {
        if (!passagem?.referencia || !versaoPronta) return;
        let cancelado = false;
        setCarregandoTexto(true);
        setErroTexto(false);
        buscarPassagem(passagem.referencia, versao).then(data => {
            if (cancelado) return;
            setBibleData(data);
            if (!data) setErroTexto(true);
        }).catch(() => {
            if (!cancelado) { setBibleData(null); setErroTexto(true); }
        }).finally(() => { if (!cancelado) setCarregandoTexto(false); });
        return () => { cancelado = true; };
    }, [passagem?.referencia, reloadTextoTick, versao, versaoPronta]);


    // Re-sync versículos quando bibleData carrega (corrige race condition)
    useEffect(() => {
        if (bibleData && (activeOption === '1' || isPlanoMode) && currentPage > 0) {
            atualizarContextoVersiculos(currentPage);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bibleData]);

    // Scroll automático no chat
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const saved = Number(localStorage.getItem(READING_FONT_SIZE_KEY));
        if (Number.isFinite(saved)) {
            setReadingFontSize(limitarFonteLeitura(saved));
        }
        const savedLh = Number(localStorage.getItem(READING_LINE_HEIGHT_KEY));
        if (Number.isFinite(savedLh) && savedLh > 0) {
            setReadingLineHeight(Math.min(MAX_READING_LINE_HEIGHT, Math.max(MIN_READING_LINE_HEIGHT, savedLh)));
        }
        const savedAlign = localStorage.getItem(READING_ALIGN_KEY);
        if (savedAlign === 'left' || savedAlign === 'center' || savedAlign === 'right') {
            setReadingAlign(savedAlign);
        }
    }, []);

    const alterarFonteLeitura = (delta: number) => {
        setReadingFontSize(prev => {
            const next = limitarFonteLeitura(prev + delta);
            if (typeof window !== 'undefined') {
                localStorage.setItem(READING_FONT_SIZE_KEY, String(next));
            }
            return next;
        });
    };

    const resetarFonteLeitura = () => {
        setReadingFontSize(DEFAULT_READING_FONT_SIZE);
        if (typeof window !== 'undefined') {
            localStorage.setItem(READING_FONT_SIZE_KEY, String(DEFAULT_READING_FONT_SIZE));
        }
    };

    const alterarEspacamento = (delta: number) => {
        setReadingLineHeight(prev => {
            const next = Math.min(MAX_READING_LINE_HEIGHT, Math.max(MIN_READING_LINE_HEIGHT, Math.round((prev + delta) * 100) / 100));
            if (typeof window !== 'undefined') {
                localStorage.setItem(READING_LINE_HEIGHT_KEY, String(next));
            }
            return next;
        });
    };

    const definirAlinhamento = (align: ReadingAlign) => {
        setReadingAlign(align);
        if (typeof window !== 'undefined') {
            localStorage.setItem(READING_ALIGN_KEY, align);
        }
    };

    // Acompanha a rolagem e descobre o capítulo do versículo perto do topo da tela
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const alvos = Array.from(document.querySelectorAll<HTMLElement>('[id^="plano-verse-"]'));
        if (alvos.length === 0) { setCapituloFoco(null); return; }

        const tops = new Map<Element, number>();
        const obs = new IntersectionObserver((entries) => {
            for (const e of entries) {
                if (e.isIntersecting) tops.set(e.target, e.boundingClientRect.top);
                else tops.delete(e.target);
            }
            let melhorEl: HTMLElement | null = null;
            let menorTop = Infinity;
            tops.forEach((top, el) => {
                if (top < menorTop) { menorTop = top; melhorEl = el as HTMLElement; }
            });
            const m = melhorEl ? (melhorEl as HTMLElement).id.match(/^plano-verse-(\d+)-/) : null;
            if (m) {
                const cap = parseInt(m[1], 10);
                setCapituloFoco(prev => (prev === cap ? prev : cap));
            }
        }, { rootMargin: '-100px 0px -70% 0px', threshold: 0 });

        alvos.forEach(a => obs.observe(a));
        return () => obs.disconnect();
    }, [versiculosPaginaAtual, messages.length]);

    // Habilita o portal (so no cliente, apos montar)
    useEffect(() => { setMontado(true); }, []);

    // Observa o cabecalho: quando ele sai da tela ao rolar, mostramos a etiqueta de capitulo
    useEffect(() => {
        const el = cabecalhoRef.current;
        if (!el) return;
        const obs = new IntersectionObserver(
            ([entry]) => setCabecalhoVisivel(entry.isIntersecting),
            { threshold: 0 }
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, [messages.length]);

    // Formatar data
    const formatarDataExtenso = (dataStr: string) => {
        return new Date(dataStr + 'T12:00:00').toLocaleDateString('pt-BR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    };

    const getPlanoProgressKey = () => {
        if (!planoId) return null;
        return `plano-progress:${planoId}:${diaExibido}`;
    };

    const getPlanoScrollKey = () => {
        if (!planoId) return null;
        return `plano-scroll:${planoId}:${diaExibido}`;
    };

    const getPlanoCompletedKey = () => {
        if (!planoId) return null;
        return `plano-completed:${planoId}:${diaExibido}`;
    };

    const getLeituraDiariaProgressKey = () => {
        if (isPlanoMode || !passagem?.referencia) return null;
        return `daily-reading-progress:${passagem.referencia}`;
    };

    const getLeituraDiariaScrollKey = () => {
        if (isPlanoMode || !passagem?.referencia) return null;
        return `daily-reading-scroll:${passagem.referencia}`;
    };

    // Chave permanente para salvar lista de dias concluídos no localStorage
    const getDiasConcluidosLocalKey = () => {
        if (!planoId) return null;
        return `plano-dias-concluidos:${planoId}`;
    };

    const salvarDiaConcluidoLocal = (dia: number) => {
        const key = getDiasConcluidosLocalKey();
        if (!key || typeof window === 'undefined') return;
        const raw = localStorage.getItem(key);
        const dias: number[] = raw ? JSON.parse(raw) : [];
        if (!dias.includes(dia)) {
            dias.push(dia);
            localStorage.setItem(key, JSON.stringify(dias));
        }
    };

    // Agrupa versículos por capítulo: [[cap14 versos], [cap15 versos], ...]
    const getCapitulosAgrupados = (): Versiculo[][] => {
        if (!bibleData) return [];
        const grupos: Versiculo[][] = [];
        let grupoAtual: Versiculo[] = [];
        let capAtual: number | undefined;
        let livroAtual: number | undefined;
        for (const v of bibleData.versiculos) {
            const cap = v.chapter ?? 0;
            const livro = v.livroId ?? 0;
            if ((cap !== capAtual || livro !== livroAtual) && grupoAtual.length > 0) {
                grupos.push(grupoAtual);
                grupoAtual = [];
            }
            capAtual = cap;
            livroAtual = livro;
            grupoAtual.push(v);
        }
        if (grupoAtual.length > 0) grupos.push(grupoAtual);
        return grupos;
    };

    const getTotalPartesLeitura = () => {
        const grupos = getCapitulosAgrupados();
        return Math.max(1, grupos.length);
    };

    // Retorna os versículos da parte (capítulo) indicada
    const getVersiculosDaParte = (parte: number): Versiculo[] => {
        const grupos = getCapitulosAgrupados();
        if (grupos.length === 0) return [];
        const idx = Math.min(Math.max(parte - 1, 0), grupos.length - 1);
        return grupos[idx];
    };

    const atualizarContextoVersiculos = (parte: number) => {
        if (!bibleData || !passagem) return;

        // No modo plano, mostra TODOS os capítulos desde o início até a parte atual
        if (isPlanoMode) {
            const grupos = getCapitulosAgrupados();
            const endIdx = Math.min(parte, grupos.length);
            const slice = grupos.slice(0, endIdx).flat();
            setVersiculosPaginaAtual(slice);
        } else {
            const slice = getVersiculosDaParte(parte);
            setVersiculosPaginaAtual(slice);
        }

        const versiculosDaParte = getVersiculosDaParte(parte);
        const primeiroVersiculoDaParte = versiculosDaParte[0];

        if (primeiroVersiculoDaParte?.livroId) {
            const livroIdParte = primeiroVersiculoDaParte.livroId;
            setLivroInfoAtual({
                abrev: getAbrevFromId(livroIdParte),
                nome: primeiroVersiculoDaParte.livro || passagem.referencia,
                capitulo: primeiroVersiculoDaParte.chapter ?? 0,
                livroId: livroIdParte
            });
            return;
        }

        const primeiraParte = passagem.referencia.split(';')[0].trim();
        const parsed = parseReferencia(primeiraParte);
        if (parsed) {
            const abrev = getAbrevFromId(parsed.livroId);
            const refParts = primeiraParte.match(/^(.+?)\s+\d/);
            const nomeOriginal = refParts ? refParts[1] : parsed.livro;
            setLivroInfoAtual({ abrev, nome: nomeOriginal, capitulo: parsed.capituloInicio, livroId: parsed.livroId });
        }
    };

    const salvarProgressoPlanoLocal = (parte: number) => {
        const progressKey = getPlanoProgressKey();
        if (!isPlanoMode || !progressKey || typeof window === 'undefined') return;

        const payload = {
            data: dataHoje,
            parte: Math.max(1, parte)
        };
        localStorage.setItem(progressKey, JSON.stringify(payload));
    };

    const salvarProgressoLeituraDiariaLocal = (parte: number) => {
        const progressKey = getLeituraDiariaProgressKey();
        if (!progressKey || typeof window === 'undefined') return;

        localStorage.setItem(progressKey, JSON.stringify({
            referencia: passagem?.referencia,
            parte: Math.max(1, parte)
        }));
    };

    const salvarLeituraConcluidaLocal = () => {
        const completedKey = getPlanoCompletedKey();
        if (!isPlanoMode || !completedKey || typeof window === 'undefined') return;
        localStorage.setItem(completedKey, '1');
    };

    const lerLeituraConcluidaLocal = () => {
        const completedKey = getPlanoCompletedKey();
        if (!isPlanoMode || !completedKey || typeof window === 'undefined') return false;
        return localStorage.getItem(completedKey) === '1';
    };

    const lerProgressoPlanoLocal = () => {
        const progressKey = getPlanoProgressKey();
        if (!isPlanoMode || !progressKey || typeof window === 'undefined') return 1;

        const raw = localStorage.getItem(progressKey);
        if (!raw) return 1;

        try {
            // A chave já identifica plano+dia, então o progresso não expira à
            // meia-noite — quem parou na parte 3 ontem continua da parte 3.
            const parsed = JSON.parse(raw) as { data?: string; parte?: number };
            const parte = Number(parsed?.parte ?? 1);
            if (!Number.isFinite(parte) || parte < 1) return 1;

            return Math.min(parte, getTotalPartesLeitura());
        } catch {
            return 1;
        }
    };

    const lerProgressoLeituraDiariaLocal = () => {
        const progressKey = getLeituraDiariaProgressKey();
        if (!progressKey || typeof window === 'undefined') return 1;

        const raw = localStorage.getItem(progressKey);
        if (!raw) return 1;

        try {
            const parsed = JSON.parse(raw) as { referencia?: string; parte?: number };
            if (!parsed?.referencia || parsed.referencia !== passagem?.referencia) {
                localStorage.removeItem(progressKey);
                return 1;
            }

            const parte = Number(parsed?.parte ?? 1);
            if (!Number.isFinite(parte) || parte < 1) return 1;

            return Math.min(parte, getTotalPartesLeitura());
        } catch {
            return 1;
        }
    };

    const salvarScrollPlanoLocal = (y: number) => {
        const scrollKey = getPlanoScrollKey();
        if (!isPlanoMode || !scrollKey || typeof window === 'undefined') return;
        localStorage.setItem(scrollKey, JSON.stringify({
            data: dataHoje,
            y: Math.max(0, Math.round(y)),
            parte: currentPageRef.current
        }));
    };

    const salvarScrollLeituraDiariaLocal = (y: number) => {
        const scrollKey = getLeituraDiariaScrollKey();
        if (!scrollKey || typeof window === 'undefined') return;

        localStorage.setItem(scrollKey, JSON.stringify({
            referencia: passagem?.referencia,
            y: Math.max(0, Math.round(y)),
            parte: currentPageRef.current
        }));
    };

    const lerScrollPlanoLocal = () => {
        const scrollKey = getPlanoScrollKey();
        if (!isPlanoMode || !scrollKey || typeof window === 'undefined') return 0;

        const raw = localStorage.getItem(scrollKey);
        if (!raw) return 0;

        try {
            const parsed = JSON.parse(raw) as { data?: string; y?: number };
            if (parsed?.data !== dataHoje) {
                localStorage.removeItem(scrollKey);
                return 0;
            }

            const y = Number(parsed?.y ?? 0);
            return Number.isFinite(y) && y > 0 ? y : 0;
        } catch {
            return 0;
        }
    };

    const lerScrollLeituraDiariaLocal = () => {
        const scrollKey = getLeituraDiariaScrollKey();
        if (!scrollKey || typeof window === 'undefined') return 0;

        const raw = localStorage.getItem(scrollKey);
        if (!raw) return 0;

        try {
            const parsed = JSON.parse(raw) as { referencia?: string; y?: number };
            if (!parsed?.referencia || parsed.referencia !== passagem?.referencia) {
                localStorage.removeItem(scrollKey);
                return 0;
            }

            const y = Number(parsed?.y ?? 0);
            return Number.isFinite(y) && y > 0 ? y : 0;
        } catch {
            return 0;
        }
    };

    const getParteNovoTestamento = () => {
        if (!bibleData) return null;
        const grupos = getCapitulosAgrupados();
        const idx = grupos.findIndex(grupo => grupo.some(v => v.livroId && v.livroId >= 40));
        return idx >= 0 ? idx + 1 : null;
    };


    const getParteVelhoTestamento = () => {
        if (!bibleData) return null;
        const grupos = getCapitulosAgrupados();
        const idx = grupos.findIndex(grupo => grupo.some(v => !v.livroId || v.livroId < 40));
        return idx >= 0 ? idx + 1 : null;
    };


    // Quadro dos testamentos da leitura de hoje (Ler / Explicar) e qual está sendo lido
    const opcoesTestamento = bibleData ? opcoesDeTestamento(getCapitulosAgrupados(), livroInfoAtual.nome) : [];
    const versiculosDaParteAtual = bibleData ? getVersiculosDaParte(currentPage) : [];
    const testamentoAtual: Testamento | null = versiculosDaParteAtual.length ? testamentoDoCapitulo(versiculosDaParteAtual) : null;

    useEffect(() => {
        const action = pendingScrollRef.current;
        if (!action || typeof window === 'undefined') return;
        pendingScrollRef.current = null;

        window.requestAnimationFrame(() => {
            if (action === 'bottom') {
                chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                return;
            }

            // Início da última mensagem: ao CONTINUAR (ou gerar estudo), o leitor
            // deve aterrissar no COMEÇO da nova parte — não no fim dela.
            if (action === 'inicio-ultima') {
                window.setTimeout(() => {
                    document.getElementById('msg-ultima')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 50);
                return;
            }

            if (action === 'novo-testamento') {
                window.setTimeout(() => {
                    const target = document.getElementById(NOVO_TESTAMENTO_ANCHOR_ID);
                    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 50);
                return;
            }

            if (action === 'restore') {
                const y = isPlanoMode ? lerScrollPlanoLocal() : lerScrollLeituraDiariaLocal();
                isRestoringScrollRef.current = true;
                if (y > 0) {
                    window.scrollTo({ top: y, behavior: 'auto' });
                } else {
                    chatStartRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
                }
                window.setTimeout(() => {
                    isRestoringScrollRef.current = false;
                }, 500);
                return;
            }

            chatStartRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messages, versiculosPaginaAtual]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (isPlanoMode) {
            let timer: number | null = null;
            const handleScroll = () => {
                if (isRestoringScrollRef.current) return;
                if (timer) window.clearTimeout(timer);
                timer = window.setTimeout(() => {
                    salvarScrollPlanoLocal(window.scrollY);
                }, 200);
            };

            window.addEventListener('scroll', handleScroll, { passive: true });
            return () => {
                if (timer) window.clearTimeout(timer);
                window.removeEventListener('scroll', handleScroll);
            };
        }

        if (activeOption !== '1') return;

        let timer: number | null = null;
        const handleScroll = () => {
            if (isRestoringScrollRef.current) return;
            if (timer) window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                salvarScrollLeituraDiariaLocal(window.scrollY);
            }, 200);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            if (timer) window.clearTimeout(timer);
            window.removeEventListener('scroll', handleScroll);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPlanoMode, planoId, diaExibido, dataHoje, activeOption, passagem?.referencia]);

    const gerarLeituraParte = (parteDesejada: number): string => {
        if (!passagem) return '';

        const totalPartes = getTotalPartesLeitura();
        const parteAtual = Math.min(Math.max(parteDesejada, 1), totalPartes);

        currentPageRef.current = parteAtual;
        setErroExplicacao(false);
        setCurrentPage(parteAtual);
        atualizarContextoVersiculos(parteAtual);
        if (isPlanoMode) {
            salvarProgressoPlanoLocal(parteAtual);
        } else {
            salvarProgressoLeituraDiariaLocal(parteAtual);
        }

        const versiculosDaParte = getVersiculosDaParte(parteAtual);
        const primeiroVersiculoDaParte = versiculosDaParte[0];
        const capDaParte = primeiroVersiculoDaParte?.chapter ?? null;
        const nomeLivroDaParte = capitalizarLivro(primeiroVersiculoDaParte?.livro || livroInfoAtual.nome || passagem.referencia);
        const tituloCapitulo = capDaParte ? `${nomeLivroDaParte} ${capDaParte}` : passagem.referencia;

        // A mensagem termina nos versículos (e na explicação, quando pedida).
        // Onde o leitor está, o que vem a seguir e as ações ficam no bloco
        // <FimDaParte> logo abaixo — sem frases de instrução no texto.
        return `**${tituloCapitulo}**
*Parte ${parteAtual} de ${totalPartes} · ${passagem.referencia}*

---

%%VERSICULOS_INTERATIVOS%%

%%EXPLICACAO_SLOT%%`;
    };

    // Gerar resposta do menu inicial
    const gerarRespostaMenuInicial = (): string => {
        if (!passagem) return 'Preparando ambiente de estudo...';

        return `Que bom ter você aqui.

Como você deseja mergulhar na passagem de hoje (**${passagem.referencia}**)?

---

Escolha uma das opções abaixo:

1. **Ler Passagem** — Texto bíblico puro
2. **Entender a Passagem** — Contexto e explicação simples
3. **Meditar e Viver** — Perguntas e desafio para hoje
4. **Fixar em 1 Minuto** — Resumo e teste rápido

Escolha o caminho e comece quando quiser.`;
    };

    // Processar comando do usuário
    const processarComando = async (comando: string) => {
        const cmdLower = comando.toLowerCase().trim();

        // Comandos de navegação
        if (['menu', 'voltar', 'voltar ao menu'].includes(cmdLower)) {
            if (isPlanoMode) {
                setActiveOption('1');
                return gerarLeituraParte(lerProgressoPlanoLocal());
            }
            setActiveOption(null);
            setCurrentPage(1);
            currentPageRef.current = 1;
            setVersiculosPaginaAtual([]);
            return gerarRespostaMenuInicial();
        }

        // Números do menu
        const numMatch = cmdLower.match(/^[1-4]$/);
        if (numMatch) {
            if (isPlanoMode) {
                return 'Neste plano, toque no botão **Continuar** abaixo para seguir a leitura do dia.';
            }
            const optionId = numMatch[0] as MenuOption;
            setActiveOption(optionId);
            setCurrentPage(1);
            currentPageRef.current = 1;  // Reset ref too
            return await gerarRespostaOpcao(optionId);
        }


        // Comando continuar
        if (['continuar', 'próximo', 'proximo', 'seguir', 'leia mais'].includes(cmdLower)) {
            return await processarContinuar();
        }

        // Comando EXPLICAR (funciona na leitura e no plano)
        if (['explicar', 'explicação', 'explicacao', 'contexto'].includes(cmdLower)) {
            if (isPlanoMode || activeOption === '1') {
                // Disparar explicação sob demanda (embute na mensagem da Parte)
                handleExplicar();
                return 'Gerando explicação... aguarde um momento.';
            }
            return 'O comando **EXPLICAR** só funciona na opção 1 (Ler Passagem).';
        }

        // Comando não reconhecido
        if (isPlanoMode) {
            return 'Toque no botão **Continuar** abaixo para avançar na leitura.';
        }
        return `Não entendi. Use os botões abaixo para navegar.`;
    };

    // Gerar resposta para cada opção
    const gerarRespostaOpcao = async (opcao: MenuOption): Promise<string> => {
        if (!passagem) return 'Passagem não carregada.';

        switch (opcao) {
            case '1':
                return gerarLeituraGuiada();
            case '2':
                return await gerarEntenderPassagem();
            case '3':
                return await gerarEstudoNovo('aplicacao_pratica', 'Meditar e Viver');
            case '4':
                return await gerarEstudoNovo('sintese_rapida', 'Fixar em 1 Minuto');
            default:
                return 'Opção não reconhecida.';
        }
    };

    // Opção 1: Leitura Pura (Sem Explicação)
    const gerarLeituraGuiada = (): string => {
        const parteInicial = isPlanoMode ? lerProgressoPlanoLocal() : lerProgressoLeituraDiariaLocal();
        return gerarLeituraParte(parteInicial);
    };

    // Explica somente o bloco de versículos exibido na parte atual, pelo método
    // novo de 03/10/2026 (conforme o tipo de texto). Sem reserva local: se a IA
    // falhar, a tela pede para tentar de novo em vez de mostrar texto genérico.
    const gerarExplicacaoConteudo = async (): Promise<string> => {
        if (!passagem) return '';

        const page = currentPageRef.current;
        const versiculosDaParte = getVersiculosDaParte(page);
        const primeiro = versiculosDaParte[0];
        const livroId = primeiro?.livroId ?? livroInfoAtual.livroId;
        const capitulo = primeiro?.chapter ?? livroInfoAtual.capitulo;
        const pedido = montarPedidoExplicacaoParte({
            referenciaPassagem: passagem.referencia,
            parte: page,
            versiculos: versiculosDaParte,
        });

        if (!pedido.versiculos) throw new Error('Parte sem versículos');

        // Contexto que o app já tem (sem IA): introdução do livro, seções do
        // capítulo e a posição na leitura — a explicação parte disso (02/10/2026).
        const intro = livroId ? getIntroducaoLivro(livroId) : null;
        const contexto = {
            livro: capitalizarLivro(primeiro?.livro || livroInfoAtual.nome),
            ...(intro ? { categoria: intro.categoria, autor: intro.autor, epoca: intro.epoca, tema: intro.tema, resumo: intro.resumo } : {}),
            secoes: livroId && capitulo ? getPericopes(livroId, capitulo).map(p => ({ verso: p.verse, titulo: p.title })) : [],
            posicao: `parte ${page} de ${getTotalPartesLeitura()} da leitura de hoje (${passagem.referencia})`,
        };

        const { data, error: invokeError } = await supabase.functions.invoke('execute', {
            body: {
                modo_id: 'explicar_passagem',
                versao,
                data: new Date().toISOString().split('T')[0],
                referencia: pedido.referencia,
                versiculos: pedido.versiculos,
                parte: pedido.parte,
                quantidade_versiculos: pedido.quantidadeVersiculos,
                contexto,
            },
        });

        if (invokeError) throw new Error(invokeError.context?.message || invokeError.message);
        if (!data?.ok || !data?.resultado) throw new Error(data?.error || 'Explicação vazia');
        // A IA só dá a referência das ligações; o texto vem da NTLH real
        return await completarLigacoes(data.resultado);
    };

    // Gerar estudo via IA (Edge Function)
    // Busca o estudo (cache de sessão → servidor). Usado tanto pela ação do
    // usuário quanto pelo prefetch silencioso em background.
    const buscarEstudo = async (tipoEstudo: string): Promise<string | null> => {
        if (!passagem) return null;
        // Estudos novos (03/10/2026): um cabeçalho por capítulo ("### Salmos 96"),
        // para a IA saber de que capítulo é cada versículo da leitura do dia
        const estudoNovo = tipoEstudo === 'aplicacao_pratica' || tipoEstudo === 'sintese_rapida';
        const versiculosTexto = !bibleData ? '' : estudoNovo
            ? textoDosCapitulos(getCapitulosAgrupados(), livroInfoAtual.nome)
            : bibleData.versiculos.map(v => `${v.verse}. ${v.text?.replace(/<[^>]*>/g, '') || ''}`).join('\n');
        if (!versiculosTexto) return null;

        // Cache de sessão (instantâneo na 2ª vez no mesmo aparelho); v2 = estudos novos
        const cacheKey = `estudo:${estudoNovo ? 'v2:' : ''}${passagem.referencia}:${tipoEstudo}:${versao}`;
        if (typeof window !== 'undefined') {
            const local = sessionStorage.getItem(cacheKey);
            if (local) return local;
        }

        const { data, error: invokeError } = await supabase.functions.invoke('execute', {
            body: {
                modo_id: 'estudo_biblico',
                versao,
                data: new Date().toISOString().split('T')[0],
                referencia: passagem.referencia,
                versiculos: versiculosTexto,
                tipo_estudo: tipoEstudo
            }
        });
        if (invokeError) throw new Error(invokeError.context?.message || invokeError.message || 'Erro ao invocar função');
        if (!data.ok || !data.resultado) throw new Error(data.error || 'Erro ao gerar estudo');

        if (typeof window !== 'undefined') {
            try { sessionStorage.setItem(cacheKey, data.resultado); } catch { /* quota */ }
        }
        return data.resultado;
    };

    // Opções 3 e 4 (Meditar e Viver, Fixar em 1 Minuto), refeitas em 03/10/2026:
    // geradas ao tocar, o verso para guardar com o texto exato da NTLH e o mesmo
    // visual das explicações.
    const gerarEstudoNovo = async (tipoEstudo: 'aplicacao_pratica' | 'sintese_rapida', rotulo: string): Promise<string> => {
        if (!passagem) return 'Passagem não carregada.';
        if (!bibleData) return 'Os versículos ainda estão carregando. Tente novamente em instantes.';
        try {
            const bruto = await buscarEstudo(tipoEstudo);
            if (!bruto) return 'Os versículos ainda estão carregando. Tente novamente em instantes.';
            const comVerso = await completarVersoParaGuardar(bruto);
            return formatarExplicacao(comVerso, `${rotulo} · ${passagem.referencia}`) || bruto;
        } catch (error) {
            console.error(`Erro ao gerar ${rotulo}:`, error);
            return 'Não foi possível preparar agora. Volte ao menu e toque de novo.';
        }
    };

    // ==========================================
    // DESTAQUES INTELIGENTES: a IA escolhe os versículos-chave da passagem
    // e o Ler Passagem pinta esses versículos ao abrir. Cache em 2 níveis:
    // sessionStorage (aparelho) + estudo_cache no servidor (todo mundo).
    // ==========================================
    const [versiculosChave, setVersiculosChave] = useState<Map<string, string>>(new Map());
    const chaveDisparadoRef = useRef<string | null>(null);

    useEffect(() => {
        if (!passagem?.referencia || !bibleData) return;
        const chaveVersao = `${passagem.referencia}:${versao}`;
        if (chaveDisparadoRef.current === chaveVersao) return;
        chaveDisparadoRef.current = chaveVersao;
        setVersiculosChave(new Map());

        // Converte a resposta JSON da IA em Map "cap:verso" → tipo
        const parseChaves = (raw: string): Map<string, string> => {
            const map = new Map<string, string>();
            try {
                const limpo = raw.replace(/```json|```/g, '').trim();
                const ini = limpo.indexOf('{');
                const fim = limpo.lastIndexOf('}');
                if (ini < 0 || fim <= ini) return map;
                const obj = JSON.parse(limpo.slice(ini, fim + 1));
                if (Array.isArray(obj?.chave)) {
                    for (const item of obj.chave.slice(0, 6)) {
                        const c = Number(item?.c), v = Number(item?.v);
                        if (c > 0 && v > 0) map.set(`${c}:${v}`, String(item?.tipo || 'chave'));
                    }
                }
            } catch { /* resposta fora do formato — leitura segue sem destaques */ }
            return map;
        };

        let cancelado = false;
        (async () => {
            try {
                const cacheKey = `estudo:${passagem.referencia}:versiculos_chave:${versao}`;
                let raw = typeof window !== 'undefined' ? sessionStorage.getItem(cacheKey) : null;

                if (!raw) {
                    const capFallback = livroInfoAtual.capitulo || 1;
                    const versiculosTexto = bibleData.versiculos
                        .map(v => `${v.chapter ?? capFallback}:${v.verse}. ${(v.text || '').replace(/<[^>]*>/g, '')}`)
                        .join('\n');
                    if (!versiculosTexto) return;

                    const { data } = await supabase.functions.invoke('execute', {
                        body: {
                            modo_id: 'estudo_biblico',
                            versao,
                            data: new Date().toISOString().split('T')[0],
                            referencia: passagem.referencia,
                            versiculos: versiculosTexto,
                            tipo_estudo: 'versiculos_chave'
                        }
                    });
                    if (data?.ok && data.resultado) {
                        raw = data.resultado as string;
                        try { sessionStorage.setItem(cacheKey, raw); } catch { /* quota */ }
                    }
                }

                if (!cancelado && raw) setVersiculosChave(parseChaves(raw));
            } catch { /* silencioso — sem destaques automáticos desta vez */ }
        })();
        return () => { cancelado = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [passagem?.referencia, bibleData, versao]);

    // Sem pré-carregamento (03/10/2026): os estudos do menu são gerados só ao
    // tocar e ficam guardados para todos, como o Explicar (decisão de 02/10).

    // Processar comando CONTINUAR
    const processarContinuar = async (): Promise<string> => {
        if (!passagem) return 'Passagem não carregada.';

        const page = currentPageRef.current;  // Use ref for immediate value

        // Sem os versículos carregados, o total de partes seria 1 e o dia
        // poderia ser concluído por engano — espera o carregamento.
        if ((isPlanoMode || activeOption === '1') && (!bibleData || bibleData.capitulosFaltantes?.length)) {
            return 'A leitura ainda não está completa. Carregue todos os capítulos antes de continuar.';
        }

        // OPÇÃO 1: LEITURA GUIADA (Paginação Dinâmica)
        if (activeOption === '1' || isPlanoMode) {
            const totalPartes = getTotalPartesLeitura();

            // Leitura pessoal ("Ler Passagem"): marca a parte recém-lida ao
            // avançar E ao concluir, para que "Sua leitura no ano" evolua sozinho
            // conforme o usuário lê — sem depender de tocar em cada parte. Ao
            // concluir a última parte, isso completa o dia no progresso anual.
            // (No modo plano a conclusão do dia tem lógica própria, abaixo.)
            if (!isPlanoMode && activeOption === '1') {
                void marcarParteAutomaticamente(page, totalPartes);
            }

            console.log('📖 Opção 1 - Página atual:', page, 'Total partes:', totalPartes);

            // Se já estamos na última página ou além, mostra conclusão
            if (page >= totalPartes) {
                // LOGICA DE CONCLUSÃO DO PLANO
                if (isPlanoMode && !leituraDiaConcluida) {
                    setLeituraDiaConcluida(true);
                    salvarLeituraConcluidaLocal();
                    salvarDiaConcluidoLocal(diaExibido);

                    if (planoId) {
                        // Tentar salvar no banco (funciona se logado)
                        marcarDiaConcluido(planoId, diaExibido)
                            .then(ok => {
                                if (ok) console.log('✅ Dia concluído salvo no banco');
                                else console.log('⚠️ Dia concluído salvo apenas localmente (sem login)');
                            })
                            .catch(() => console.log('⚠️ Dia concluído salvo apenas localmente'));
                    }

                    if (planoId && inscricaoAtiva) {
                        // Atualizar dia_atual da inscrição
                        concluirDiaLeitura(inscricaoAtiva.id, inscricaoAtiva.user_id, diaExibido + 1, planoId, diaExibido)
                            .then(() => {
                                console.log('✅ Progresso da inscrição atualizado');
                                setInscricaoAtiva(prev => {
                                    if (!prev) return prev;
                                    return {
                                        ...prev,
                                        dia_atual: Math.max(prev.dia_atual, diaExibido + 1)
                                    };
                                });
                            })
                            .catch(e => console.error('❌ Erro ao salvar progresso', e));
                    }
                }

                const proximoDiaMsg = planoId
                    ? `\n\n**[Ver todos os dias](/plano-detalhes?plano_id=${planoId})**\n\n**[Ir para o próximo dia →](/plano-de-leitura?plano_id=${planoId}&dia=${diaExibido + 1})**`
                    : '';

                return `**Leitura concluída**

---

Você completou a leitura de **${passagem.referencia}**. Medite sobre o que leu e deixe a Palavra transformar o seu coração.

**Sugestão de oração:**

*"Senhor, obrigado por Tua Palavra. Que ela habite ricamente em mim e guie meus passos hoje. Em nome de Jesus. Amém."*${proximoDiaMsg}`;
            }

            // Avança para próxima página
            const nextPage = page + 1;
            return gerarLeituraParte(nextPage);
        }

        // Para outras opções (2-4 = IA), não tem paginação
        return `Este estudo já está completo. Volte ao menu para explorar outra opção.`;
    };

    // Gerar explicação sob demanda (botão Explicar) - embute na última mensagem da Parte
    // A explicação entra entre os versículos e o fim da parte; leva o leitor até ela
    const rolarParaExplicacao = () => {
        window.setTimeout(() => {
            const blocos = document.querySelectorAll('[data-explicacao]');
            blocos[blocos.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
    };

    const handleExplicar = async () => {
        if (!exigirConta()) return;
        if (isLoadingExplicacao) return;
        // Parte já explicada: não chama a IA de novo, só volta até a explicação
        const ultimaParte = [...messages].reverse().find(m => m.role === 'assistant' && m.content.includes('%%VERSICULOS_INTERATIVOS%%'));
        const jaExplicada = Boolean(ultimaParte) && !ultimaParte!.content.includes('%%EXPLICACAO_SLOT%%');
        if (jaExplicada) {
            rolarParaExplicacao();
            return;
        }
        setErroExplicacao(false);
        setIsLoadingExplicacao(true);
        try {
            const conteudo = await gerarExplicacaoConteudo();
            const page = currentPageRef.current;
            const versiculosDaParte = getVersiculosDaParte(page);
            const primeiro = versiculosDaParte[0];
            const ultimo = versiculosDaParte[versiculosDaParte.length - 1];
            const faixa = primeiro?.chapter
                ? `${capitalizarLivro(primeiro.livro || livroInfoAtual.nome)} ${primeiro.chapter}:${primeiro.verse}${ultimo && ultimo.verse !== primeiro.verse ? `-${ultimo.verse}` : ''}`
                : passagem?.referencia || '';
            const explicacaoFormatada = formatarExplicacao(conteudo, `Explicação de ${faixa}`);
            if (!explicacaoFormatada) throw new Error('Explicação vazia');

            setMessages(prev => {
                const updated = [...prev];
                // Encontra a última mensagem da Parte (com versículos)
                for (let i = updated.length - 1; i >= 0; i--) {
                    if (updated[i].role === 'assistant' && updated[i].content.includes('%%VERSICULOS_INTERATIVOS%%')) {
                        if (updated[i].content.includes('%%EXPLICACAO_SLOT%%')) {
                            // Substituir o slot pela explicação
                            updated[i] = {
                                ...updated[i],
                                content: updated[i].content.replace('%%EXPLICACAO_SLOT%%', explicacaoFormatada)
                            };
                        }
                        break;
                    }
                }
                return updated;
            });
            rolarParaExplicacao();
        } catch (error) {
            console.error('Erro ao explicar a parte:', error);
            // Mantém o espaço da explicação livre para tentar de novo
            setErroExplicacao(true);
        } finally {
            setIsLoadingExplicacao(false);
        }
    };

    // Explica o Antigo ou o Novo Testamento inteiro da leitura de hoje, para o dia
    // em que não der para ler tudo (03/10/2026). Fica guardada no servidor para
    // todos; aqui, o mesmo pedido em andamento não é repetido.
    const buscarExplicacaoTestamento = (testamento: Testamento): { referencia: string; pendente: Promise<string> } | null => {
        if (!passagem || !bibleData || carregandoTexto || bibleData.capitulosFaltantes?.length) return null;
        const grupos = getCapitulosAgrupados();
        const pedido = montarPedidoTestamento(grupos, testamento, livroInfoAtual.nome);
        if (!pedido) return null;
        const chave = `${pedido.referencia}:${versao}`;

        let pendente = explicacoesTestamentoRef.current.get(chave);
        if (!pendente) {
            pendente = (async () => {
                const { data, error: invokeError } = await supabase.functions.invoke('execute', {
                    body: {
                        modo_id: 'explicar_testamento',
                        versao,
                        passagem_unica: opcoesTestamento.length === 1,
                        data: new Date().toISOString().split('T')[0],
                        testamento,
                        referencia: pedido.referencia,
                        versiculos: pedido.versiculos,
                        quantidade_versiculos: pedido.quantidadeVersiculos,
                        contexto: contextoDoTestamento(grupos, testamento, passagem.referencia, livroInfoAtual.nome),
                    },
                });
                if (invokeError) throw new Error(invokeError.context?.message || invokeError.message);
                if (!data?.ok || !data?.resultado) throw new Error(data?.error || 'Explicação vazia');
                // A IA só dá a referência das ligações; o texto vem da NTLH real
                const formatada = formatarExplicacao(await completarLigacoes(data.resultado), `Explicação de ${pedido.referencia}`);
                if (!formatada) throw new Error('Explicação vazia');
                return formatada;
            })();
            explicacoesTestamentoRef.current.set(chave, pendente);
            pendente.catch(() => explicacoesTestamentoRef.current.delete(chave));
        }
        return { referencia: pedido.referencia, pendente };
    };

    const handleExplicarTestamento = async (testamento: Testamento) => {
        if (!exigirConta()) return;
        const busca = buscarExplicacaoTestamento(testamento);
        if (!busca) return;
        const { referencia: chave, pendente } = busca;
        setExplicacaoTestamento({ testamento, referencia: chave, conteudo: null, carregando: true, erro: false });

        try {
            const conteudo = await pendente;
            setExplicacaoTestamento(atual => (atual?.referencia === chave ? { ...atual, conteudo, carregando: false } : atual));
        } catch (error) {
            console.error('Erro ao explicar o testamento:', error);
            setExplicacaoTestamento(atual => (atual?.referencia === chave ? { ...atual, carregando: false, erro: true } : atual));
        }
    };

    const fecharExplicacaoTestamento = useCallback(() => setExplicacaoTestamento(null), []);

    // Opção 2 do menu (Entender a Passagem): o Antigo e o Novo Testamento de hoje
    // explicados capítulo por capítulo — os mesmos textos dos botões da leitura.
    const gerarEntenderPassagem = async (): Promise<string> => {
        if (!bibleData) return 'Os versículos ainda estão carregando. Tente novamente em instantes.';
        const buscas = (['AT', 'NT'] as Testamento[]).flatMap(t => {
            const busca = buscarExplicacaoTestamento(t);
            return busca ? [{ t, busca }] : [];
        });
        const partes = await Promise.all(buscas.map(async ({ t, busca }) => {
            const titulo = buscas.length === 1 ? `### ${busca.referencia}` : `### ${NOME_TESTAMENTO[t]} · ${busca.referencia}`;
            try {
                // o título de cada testamento substitui o "Explicação de …" do formatador
                return `${titulo}\n\n${(await busca.pendente).replace(/^### .*\n+/, '')}`;
            } catch (error) {
                console.error('Erro ao explicar o testamento no menu:', error);
                return `${titulo}\n\nNão foi possível preparar esta explicação agora. Volte ao menu e toque de novo em Entender a Passagem.`;
            }
        }));
        return partes.length ? partes.join('\n\n') : 'Os versículos ainda estão carregando. Tente novamente em instantes.';
    };

    // Inicia uma opção do menu (usada pelo CTA do hero e pelos cards)
    const iniciarOpcao = (optionId: MenuOption) => {
        if (!passagem || isProcessing) return;
        // Ler é livre; os estudos (que usam IA) pedem conta
        if (optionId !== '1' && !exigirConta()) return;
        const option = MENU_OPTIONS.find(o => o.id === optionId);
        if (!option) return;
        setActiveOption(optionId);
        const parteSalva = optionId === '1' ? lerProgressoLeituraDiariaLocal() : 1;
        setMessages([{ role: 'user', content: `Quero ver: ${option.label}`, timestamp: new Date() }]);
        setIsProcessing(true);
        (async () => {
            const resp = await gerarRespostaOpcao(optionId);
            pendingScrollRef.current = optionId === '1'
                ? (parteSalva > 1 ? 'restore' : 'top')
                : 'bottom';
            setMessages(prev => [...prev, { role: 'assistant', content: resp, timestamp: new Date() }]);
            setIsProcessing(false);
        })();
    };

    // Enviar mensagem (Lógica central)
    const submitMessage = async (text: string) => {
        if (!text.trim() || isProcessing) return;

        const userMessage: ChatMessage = {
            role: 'user',
            content: text.trim(),
            timestamp: new Date()
        };

        setMessages(prev => [...prev, userMessage]);
        setInputValue('');
        setIsProcessing(true);

        try {
            const resposta = await processarComando(userMessage.content);

            const assistantMessage: ChatMessage = {
                role: 'assistant',
                content: resposta,
                timestamp: new Date()
            };

            // Conteúdo longo (leitura/estudo) → começa do início; resto → fim
            pendingScrollRef.current = resposta.includes('%%VERSICULOS_INTERATIVOS%%') || resposta.length > 600
                ? 'inicio-ultima'
                : 'bottom';
            setMessages(prev => [...prev, assistantMessage]);
        } catch (error) {
            const errorMessage: ChatMessage = {
                role: 'assistant',
                content: 'Desculpe, ocorreu um erro. Tente novamente.',
                timestamp: new Date()
            };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsProcessing(false);
        }
    };

    // Handler do Input de Texto
    const handleSend = () => {
        submitMessage(inputValue);
    };

    // Handler dos Botões de Ação Rápida
    const handleIrParaNovoTestamento = () => {
        const parteNovoTestamento = getParteNovoTestamento();
        if (!parteNovoTestamento || !passagem) return;

        setActiveOption('1');
        const content = gerarLeituraParte(parteNovoTestamento);
        pendingScrollRef.current = 'novo-testamento';
        setMessages(prev => {
            const updated = [...prev];
            for (let i = updated.length - 1; i >= 0; i--) {
                if (updated[i].role === 'assistant' && updated[i].content.includes('%%VERSICULOS_INTERATIVOS%%')) {
                    updated[i] = { ...updated[i], content, timestamp: new Date() };
                    return updated;
                }
            }
            return [...updated, { role: 'assistant', content, timestamp: new Date() }];
        });
    };

    const handleIrParaVelhoTestamento = () => {
        const parteVelhoTestamento = getParteVelhoTestamento();
        if (!parteVelhoTestamento || !passagem) return;

        setActiveOption('1');
        const content = gerarLeituraParte(parteVelhoTestamento);
        pendingScrollRef.current = 'inicio-ultima';
        setMessages(prev => {
            const updated = [...prev];
            for (let i = updated.length - 1; i >= 0; i--) {
                if (updated[i].role === 'assistant' && updated[i].content.includes('%%VERSICULOS_INTERATIVOS%%')) {
                    updated[i] = { ...updated[i], content, timestamp: new Date() };
                    return updated;
                }
            }
            return [...updated, { role: 'assistant', content, timestamp: new Date() }];
        });
    };

    const handleQuickAction = (action: string) => {
        submitMessage(action);
    };

    // Selecionar opção do menu visual
    const handleMenuClick = async (optionId: string) => {
        const userMessage: ChatMessage = {
            role: 'user',
            content: optionId,
            timestamp: new Date()
        };

        setMessages(prev => [...prev, userMessage]);
        setIsProcessing(true);

        try {
            const resposta = await processarComando(optionId);

            const assistantMessage: ChatMessage = {
                role: 'assistant',
                content: resposta,
                timestamp: new Date()
            };

            pendingScrollRef.current = resposta.includes('%%VERSICULOS_INTERATIVOS%%') || resposta.length > 600
                ? 'inicio-ultima'
                : 'bottom';
            setMessages(prev => [...prev, assistantMessage]);
        } finally {
            setIsProcessing(false);
        }
    };

    // Iniciar com mensagem de boas-vindas
    useEffect(() => {
        if (!loading && passagem && messages.length === 0) {
            if (isPlanoMode) {
                if (!bibleData) return;
                setActiveOption('1');
                const parteSalva = isPlanoMode ? lerProgressoPlanoLocal() : lerProgressoLeituraDiariaLocal();
                const primeiraMensagemPlano: ChatMessage = {
                    role: 'assistant',
                    content: gerarLeituraParte(parteSalva),
                    timestamp: new Date()
                };
                pendingScrollRef.current = 'restore';
                setMessages([primeiraMensagemPlano]);
                return;
            }

            // Se vier ?ler=1, pulamos a mensagem de boas-vindas — o useEffect dedicado
            // abaixo trata do fluxo direto para "Ler Passagem".
            if (lerDirect) return;

            const welcomeMessage: ChatMessage = {
                role: 'assistant',
                content: gerarRespostaMenuInicial(),
                timestamp: new Date()
            };
            setMessages([welcomeMessage]);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading, passagem, messages.length, isPlanoMode, bibleData, lerDirect]);

    // Modo direto ?ler=1: abre imediatamente "Ler Passagem" sem passar pelo menu.
    // Espera passagem + bibleData carregarem para que os versículos apareçam
    // corretamente na primeira renderização.
    useEffect(() => {
        if (!lerDirect) return;
        if (isPlanoMode) return;
        if (loading || !passagem || !bibleData) return;
        if (messages.length > 0) return;

        setActiveOption('1');
        const parteSalva = lerProgressoLeituraDiariaLocal();
        pendingScrollRef.current = parteSalva > 1 ? 'restore' : 'top';
        setMessages([
            { role: 'user', content: 'Quero ver: Ler Passagem', timestamp: new Date() },
        ]);
        setIsProcessing(true);
        (async () => {
            const resp = await gerarRespostaOpcao('1');
            pendingScrollRef.current = parteSalva > 1 ? 'restore' : 'top';
            setMessages(prev => [...prev, { role: 'assistant', content: resp, timestamp: new Date() }]);
            setIsProcessing(false);
        })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lerDirect, isPlanoMode, loading, passagem, bibleData, messages.length]);

    // O endereço manda na mesma página (03/10/2026): "Leitura" (?ler=1) abre a
    // leitura e "Estudar a leitura do dia" (sem ?ler) volta ao menu. Sem isto a
    // página só olhava o endereço ao abrir, e trocar entre os dois não fazia nada.
    const lerDirectAnteriorRef = useRef(lerDirect);
    useEffect(() => {
        if (lerDirectAnteriorRef.current === lerDirect) return;
        lerDirectAnteriorRef.current = lerDirect;
        if (lerDirect) iniciarOpcao('1');
        else setActiveOption(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lerDirect]);

    // ===========================================
    // RENDER
    // ===========================================

    if (!loading && isPlanoMode && !passagem) {
        return (
            <CosmicBackground className="min-h-screen px-6 py-10">
                <div className="max-w-3xl mx-auto space-y-6">
                    <Link href="/planos" className="btn-glass px-4 py-2 rounded-full inline-flex items-center gap-2 text-sm font-medium">
                        <ArrowLeft className="w-4 h-4" />
                        Voltar aos Planos
                    </Link>
                    <div className="glass-panel rounded-3xl p-8 border border-amber-500/20">
                        <h1 className="reading-serif text-2xl md:text-3xl font-semibold text-text-primary mb-3">Plano sem leitura cadastrada</h1>
                        <p className="text-text-secondary leading-relaxed">
                            Este plano ainda não possui conteúdo do dia para abrir.
                            Assim que os dias forem cadastrados, ele passa a funcionar normalmente.
                        </p>
                    </div>
                </div>
            </CosmicBackground>
        );
    }

    // 14/11/2026 — leitura direta (a "Leitura de hoje" do início e da barra): sem
    // o botão de voltar solto nem o título grande "Plano de Leitura"; o texto
    // bíblico só aparecia a 913 px do topo. O cabeçalho da leitura já tem a seta.
    const leituraDireta = !!activeOption && !isPlanoMode;
    const lendoTexto = isPlanoMode || activeOption === '1';

    return (
        <CosmicBackground className="min-h-screen pb-20 overflow-x-hidden selection:bg-amber-500/30">

            {/* Navbar Placeholder (or Back Button) */}
            {!leituraDireta && (
            <div className="w-full max-w-7xl mx-auto pt-6 px-4 mb-6 flex justify-between items-center z-10 relative">
                <BackButton href={planoId ? "/planos" : "/"} label={planoId ? "Planos" : "Início"} />
                {planoId && (
                    <Link href={`/plano-detalhes?plano_id=${planoId}`} className="btn-glass px-4 py-2 rounded-full flex items-center gap-2 text-sm font-medium group">
                        <Calendar className="w-4 h-4" />
                        Ver Todos os Dias
                    </Link>
                )}
            </div>
            )}

            {/* w-full é ESSENCIAL: sem ele, mx-auto num pai flex-col vira fit-content e
                conteúdo sem quebra (ex.: referência longa com truncate) infla a página
                inteira além da tela no celular, cortando o fim das linhas. */}
            <div className={`w-full max-w-7xl mx-auto px-3 sm:px-6 z-10 relative ${leituraDireta ? 'pt-[max(0.5rem,env(safe-area-inset-top))]' : ''}`}>

                {/* Header Section - compacto no modo plano */}
                {isPlanoMode ? (
                    <div className="text-center mb-6 animate-enter">
                        <h1 className="reading-serif text-2xl md:text-3xl font-semibold text-text-primary mb-1 tracking-tight">
                            {inscricaoAtiva?.plano?.titulo || 'Plano de Leitura'}
                        </h1>
                        <p className="text-text-secondary text-sm">
                            {inscricaoAtiva
                                ? `Dia ${diaExibido} de ${inscricaoAtiva.plano.duracao_dias}`
                                : "Mergulhe nas Escrituras"}
                        </p>
                    </div>
                ) : !leituraDireta ? (
                    <div className="mb-7 animate-enter">
                        <h1 className="reading-serif text-[2rem] md:text-5xl font-medium leading-[1.1] text-text-primary tracking-tight">
                            {inscricaoAtiva?.plano ? inscricaoAtiva.plano.titulo : 'Plano de Leitura'}
                        </h1>
                        <p className="mt-2 max-w-2xl text-base text-text-secondary">
                            {inscricaoAtiva
                                ? `Dia ${diaExibido} de ${inscricaoAtiva.plano.duracao_dias} • ${inscricaoAtiva.plano.descricao}`
                                : "Mergulhe nas Escrituras com profundidade, contexto e aplicação prática."
                            }
                        </p>
                    </div>
                ) : null}

                {!activeOption && !isPlanoMode ? (
                    // -------------------------------------------
                    // VISTA INICIAL (MENU GRID)
                    // -------------------------------------------
                    <div className="animate-enter" style={{ animationDelay: '0.1s' }}>

                        {/* Passagem de hoje: o bloco invertido da tela, com a ação principal */}
                        <div className="campo relative mb-8 flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-8">
                            <span className="fita-marcadora" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <h2 className="mb-2 text-sm font-semibold">
                                    <span className="text-campo-suave">{inscricaoAtiva ? `Leitura do dia ${diaExibido}` : `Passagem de hoje · ${formatarDataExtenso(dataHoje)}`}</span>
                                </h2>

                                {loading ? (
                                    <div className="h-10 w-56 animate-pulse rounded-full bg-campo-toque"></div>
                                ) : passagem ? (
                                    <h3 className="reading-serif text-[2rem] md:text-5xl font-medium leading-[1.1] tracking-tight text-balance">
                                        <span className="text-campo-texto">{passagem.referencia}</span>
                                    </h3>
                                ) : (
                                    <p className="text-[0.9375rem] leading-relaxed text-campo-texto">
                                        A leitura de hoje ainda não está disponível. Verifique sua conexão e tente novamente em instantes.
                                    </p>
                                )}
                            </div>

                            <button
                                onClick={() => iniciarOpcao('1')}
                                disabled={loading || !passagem}
                                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-campo-texto px-6 text-base font-semibold text-campo transition-[opacity,transform] hover:opacity-90 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 md:self-auto"
                            >
                                <Book className="h-5 w-5" />
                                Começar Leitura
                            </button>
                        </div>

                        {/* Options Grid */}
                        <ul className="cartao overflow-hidden divide-y divide-border-subtle">
                            {MENU_OPTIONS.map((option) => (
                                <li key={option.id}>
                                    <PremiumOptionCard
                                        option={option}
                                        disabled={loading || !passagem}
                                        onClick={() => iniciarOpcao(option.id as MenuOption)}
                                    />
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : (
                    // -------------------------------------------
                    // VISTA CHAT (INTERATIVA) - Sem bolha externa para maximizar leitura
                    // -------------------------------------------
                    <div className="w-full max-w-4xl mx-auto animate-enter flex flex-col min-h-[70vh]">

                        {/* Cabeçalho da leitura — 14/11/2026: liso (sem vidro fosco), com a
                            seta, o capítulo em serifa, a posição na leitura e um botão só
                            de ajustes (Aa): tamanho, espaçamento, alinhamento e tela acesa.
                            Antes eram quatro ícones e um rótulo cortado. */}
                        <div ref={cabecalhoRef} className="sticky top-0 z-20 -mx-3 flex flex-col gap-3 bg-surface-0 px-3 pb-3 sm:-mx-6 sm:px-6">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1">
                                    <button
                                        onClick={() => setActiveOption(null)}
                                        aria-label="Voltar ao menu"
                                        className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-2 hover:text-text-primary"
                                    >
                                        <ArrowLeft className="w-5 h-5" />
                                    </button>
                                    <div className="min-w-0">
                                        <h2 className="truncate text-base font-semibold leading-tight text-text-primary">
                                            {lendoTexto && !isPlanoMode
                                                ? 'Leitura de hoje'
                                                : isPlanoMode
                                                    ? 'Leitura do Plano'
                                                    : MENU_OPTIONS.find(o => o.id === activeOption)?.label}
                                        </h2>
                                        <p className="truncate text-sm leading-5 text-text-muted">
                                            {lendoTexto && getTotalPartesLeitura() > 1
                                                ? `Parte ${currentPage} de ${getTotalPartesLeitura()}`
                                                : passagem?.referencia}
                                        </p>
                                    </div>
                                </div>

                                {lendoTexto && (
                                    <label className="flex shrink-0 items-center gap-1">
                                        <span className="sr-only">Versão da Bíblia</span>
                                        <select aria-label="Versão da Bíblia" value={versao}
                                            disabled={isProcessing || isLoadingExplicacao || Boolean(explicacaoTestamento?.carregando)}
                                            onChange={e => trocarVersaoLeitura(e.target.value)}
                                            className="min-h-11 rounded-full bg-surface-2 px-2 text-base font-semibold text-text-primary">
                                            {VERSOES_BIBLIA.map(v => <option key={v.codigo} value={v.codigo}>{v.nome}</option>)}
                                        </select>
                                    </label>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setMostrarAjustesLeitura(v => !v)}
                                    aria-label="Ajustes de leitura"
                                    aria-expanded={mostrarAjustesLeitura}
                                    title="Tamanho, espaçamento e alinhamento"
                                    className={`-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${mostrarAjustesLeitura ? 'bg-surface-2 text-text-primary' : 'text-text-secondary hover:bg-surface-2 hover:text-text-primary'}`}
                                >
                                    <span aria-hidden="true" className="reading-serif text-[1.1875rem] font-semibold leading-none">A<span className="text-[0.78em]">a</span></span>
                                </button>
                            </div>

                            {/* Barra fina de progresso da leitura */}
                            {lendoTexto && getTotalPartesLeitura() > 1 && (
                                <div className="h-0.5 w-full overflow-hidden rounded-full bg-border-subtle" aria-hidden="true">
                                    <div
                                        className="h-full bg-amber-500 transition-all duration-300"
                                        style={{ width: `${Math.min(100, Math.round((currentPage / getTotalPartesLeitura()) * 100))}%` }}
                                    />
                                </div>
                            )}

                            {mostrarAjustesLeitura && (
                                <div className="cartao flex flex-col gap-1 px-4 py-2">
                                    <div className="flex min-h-11 items-center justify-between gap-3">
                                        <span className="text-xs font-semibold text-text-secondary">Tamanho da letra</span>
                                        <div className="flex items-center gap-1.5">
                                            <button type="button" onClick={() => alterarFonteLeitura(-2)} disabled={readingFontSize <= MIN_READING_FONT_SIZE} aria-label="Diminuir a letra" title="Diminuir fonte" className="flex h-11 w-11 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-40">
                                                <ZoomOut className="w-[18px] h-[18px]" />
                                            </button>
                                            <button type="button" onClick={resetarFonteLeitura} aria-label="Voltar ao tamanho padrão" title="Restaurar fonte" className="flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums text-text-secondary hover:bg-surface-2 hover:text-text-primary">
                                                {readingFontSize}
                                            </button>
                                            <button type="button" onClick={() => alterarFonteLeitura(2)} disabled={readingFontSize >= MAX_READING_FONT_SIZE} aria-label="Aumentar a letra" title="Aumentar fonte" className="flex h-11 w-11 items-center justify-center rounded-full text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-40">
                                                <ZoomIn className="w-[18px] h-[18px]" />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex min-h-11 items-center justify-between gap-3">
                                        <span className="text-xs font-semibold text-text-secondary">Espaçamento</span>
                                        <div className="flex items-center gap-1.5">
                                            <button type="button" onClick={() => alterarEspacamento(-0.15)} disabled={readingLineHeight <= MIN_READING_LINE_HEIGHT} aria-label="Diminuir espaçamento" className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold leading-none text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-40">−</button>
                                            <span className="w-9 text-center text-xs tabular-nums text-text-secondary">{readingLineHeight.toFixed(2)}</span>
                                            <button type="button" onClick={() => alterarEspacamento(0.15)} disabled={readingLineHeight >= MAX_READING_LINE_HEIGHT} aria-label="Aumentar espaçamento" className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold leading-none text-text-secondary hover:bg-surface-2 hover:text-text-primary disabled:opacity-40">+</button>
                                        </div>
                                    </div>
                                    <div className="flex min-h-11 items-center justify-between gap-3">
                                        <span className="text-xs font-semibold text-text-secondary">Alinhamento</span>
                                        <div className="flex items-center gap-1.5">
                                            <button type="button" onClick={() => definirAlinhamento('left')} aria-label="Alinhar à esquerda" aria-pressed={readingAlign === 'left'} className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${readingAlign === 'left' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'hover:bg-surface-2 text-text-secondary'}`} title="Esquerda"><AlignLeft className="w-4 h-4" /></button>
                                            <button type="button" onClick={() => definirAlinhamento('center')} aria-label="Alinhar ao centro" aria-pressed={readingAlign === 'center'} className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${readingAlign === 'center' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'hover:bg-surface-2 text-text-secondary'}`} title="Centro"><AlignCenter className="w-4 h-4" /></button>
                                            <button type="button" onClick={() => definirAlinhamento('right')} aria-label="Alinhar à direita" aria-pressed={readingAlign === 'right'} className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${readingAlign === 'right' ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'hover:bg-surface-2 text-text-secondary'}`} title="Direita"><AlignRight className="w-4 h-4" /></button>
                                        </div>
                                    </div>
                                    {podeManterTela && (
                                        <Interruptor
                                            rotulo="Manter a tela acesa"
                                            ligado={telaAcesa}
                                            onMudar={(ligar) => { setTelaAcesa(ligar); guardarPreferencia(PLANO_TELA_ACESA_KEY, ligar); }}
                                        />
                                    )}
                                </div>
                            )}

                            {/* Um quadro só para os dois testamentos (03/10/2026): Ler e Explicar
                                com o mesmo estilo; antes eram 4 botões de dois jeitos diferentes */}
                            {lendoTexto && (
                                <LeituraPorTestamento
                                    opcoes={opcoesTestamento}
                                    atual={testamentoAtual}
                                    onLer={(t) => (t === 'AT' ? handleIrParaVelhoTestamento() : handleIrParaNovoTestamento())}
                                    onExplicar={handleExplicarTestamento}
                                />
                            )}
                        </div>

                        {explicacaoTestamento && (
                            <PainelExplicacaoTestamento
                                testamento={explicacaoTestamento.testamento}
                                passagemUnica={opcoesTestamento.length === 1}
                                referencia={explicacaoTestamento.referencia}
                                conteudo={explicacaoTestamento.conteudo}
                                carregando={explicacaoTestamento.carregando}
                                erro={explicacaoTestamento.erro}
                                fontSize={readingFontSize}
                                onFechar={fecharExplicacaoTestamento}
                                onTentarDeNovo={() => handleExplicarTestamento(explicacaoTestamento.testamento)}
                            />
                        )}

                        {/* Tira do capítulo (por portal: escapa do transform do animate-enter).
                            Aparece ao rolar, quando o cabeçalho sai da tela. Era um selo
                            transparente que cobria a primeira linha do texto. Tocar volta
                            ao topo da leitura (testamentos e ajustes). */}
                        {montado && !cabecalhoVisivel && capituloFoco != null && livroInfoAtual.nome && (
                            <TiraDeLeitura
                                titulo={`${capitalizarLivro(livroInfoAtual.nome)} ${capituloFoco}`}
                                progresso={getTotalPartesLeitura() > 1 ? Math.min(1, currentPage / getTotalPartesLeitura()) : undefined}
                                rotulo={`${capitalizarLivro(livroInfoAtual.nome)} ${capituloFoco}. Voltar ao topo da leitura`}
                                onTocar={() => cabecalhoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                            />
                        )}
                        {/* Messages Area - sem padding extra, direto no conteúdo */}
                        <div className="flex-1 min-w-0 w-full max-w-3xl mx-auto overflow-y-auto overflow-x-hidden px-1 sm:px-4 pt-3 pb-4 space-y-3">
                            <div ref={chatStartRef} />

                            {/* 15/11/2026: sem a passagem do dia a tela ficava vazia, sem
                                explicação (acontecia sem internet). Agora diz o que houve. */}
                            {!loading && !passagem && (
                                <div data-leitura-indisponivel className="cartao px-5 py-6">
                                    <p className="reading-serif text-[1.375rem] font-medium leading-snug text-text-primary">
                                        A leitura de hoje não abriu
                                    </p>
                                    <p className="mt-2 text-[0.9375rem] leading-relaxed text-text-secondary">
                                        O app não conseguiu saber qual é a leitura de hoje. Isso acontece sem internet, quando o calendário de leitura ainda não foi guardado neste aparelho. Abra esta tela uma vez com internet e ela passa a funcionar sem rede.
                                    </p>
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => window.location.reload()}
                                            className="inline-flex h-11 items-center rounded-full bg-campo px-5 text-sm font-semibold text-campo-texto transition-opacity hover:opacity-90"
                                        >
                                            Tentar de novo
                                        </button>
                                        <Link
                                            href="/biblioteca"
                                            className="inline-flex h-11 items-center rounded-full bg-surface-2 px-5 text-sm font-semibold text-text-primary transition-colors hover:bg-border-strong/50"
                                        >
                                            Abrir a Bíblia
                                        </Link>
                                    </div>
                                </div>
                            )}

                            {/* Aviso: capítulos que falharam ao carregar (rede fraca) —
                                sem isso a leitura encolhia em silêncio e o dia "completava" cedo */}
                            {bibleData && bibleData.capitulosFaltantes && bibleData.capitulosFaltantes.length > 0 && (
                                <div data-capitulos-faltando className="cartao flex flex-col gap-3 px-4 py-4">
                                    <div className="flex items-start gap-3">
                                        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[0.9375rem] font-semibold leading-snug text-text-primary">
                                                Faltou carregar: {bibleData.capitulosFaltantes.join(', ')}
                                            </p>
                                            <p className="mt-1 text-sm leading-snug text-text-secondary">
                                                A leitura de hoje está incompleta. Sem internet, só abrem os capítulos já guardados no aparelho (menu da Bíblia, «Ler sem internet»).
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setReloadTextoTick(t => t + 1)}
                                        className="inline-flex h-11 items-center self-start rounded-full bg-campo px-5 text-sm font-semibold text-campo-texto transition-opacity hover:opacity-90"
                                    >
                                        Tentar de novo
                                    </button>
                                </div>
                            )}
                            {carregandoTexto && <p role="status" className="px-3 py-4 text-sm text-text-secondary">Carregando {versaoValida(versao).nome}…</p>}
                            {erroTexto && <div role="alert" className="cartao px-4 py-4"><p>Não foi possível carregar {versaoValida(versao).nome}. Nenhuma outra tradução foi exibida no lugar.</p><button className="min-h-11 mt-2 font-semibold" onClick={() => setReloadTextoTick(t => t + 1)}>Tentar de novo</button></div>}
                            {messages.map((msg, idx) => {
                                // Na leitura do texto, a "fala" do leitor ("Quero ver: Ler
                                // Passagem", "Continuar") é só o comando interno: não aparece.
                                if (lendoTexto && msg.role === 'user') return null;
                                const temPlaceholder = msg.content.includes('%%VERSICULOS_INTERATIVOS%%');
                                if (temPlaceholder && (!bibleData || carregandoTexto)) return null;
                                const ehUltima = idx === messages.length - 1 && msg.role === 'assistant';
                                return (
                                    <div key={idx} id={ehUltima ? 'msg-ultima' : undefined} className="scroll-mt-28">
                                        <ChatBubble
                                            message={msg}
                                            versiculosInterativos={temPlaceholder ? versiculosPaginaAtual : undefined}
                                            livroInfo={temPlaceholder ? livroInfoAtual : undefined}
                                            readingFontSize={readingFontSize}
                                            readingLineHeight={readingLineHeight}
                                            readingAlign={readingAlign}
                                            lexico={passagem?.lexico_do_dia}
                                            mostrarContexto={!isPlanoMode}
                                            versiculosChave={versiculosChave}
                                            versao={versao}
                                        />
                                    </div>
                                );
                            })}

                            {isProcessing && (
                                <div className="flex justify-start animate-pulse">
                                    <div className="px-4 py-2 rounded-xl flex items-center gap-2 bg-surface-2">
                                        <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />
                                        <span className="text-sm text-text-muted">Carregando...</span>
                                    </div>
                                </div>
                            )}
                            <div ref={chatEndRef} />
                        </div>

                        {/* Fim da parte: onde o leitor está, o que vem a seguir e as ações.
                            Fica no fim do conteúdo (a antiga barra "fixa" nunca grudava:
                            o fundo com overflow-x-hidden anula o sticky). */}
                        {(isPlanoMode || activeOption === '1') ? (bibleData && passagem && (() => {
                            const totalPartesUI = getTotalPartesLeitura();
                            const parteUI = Math.min(Math.max(currentPage, 1), totalPartesUI);
                            const atual = getVersiculosDaParte(parteUI)[0];
                            const seguinte = parteUI < totalPartesUI ? getVersiculosDaParte(parteUI + 1)[0] : undefined;
                            const nomeCapitulo = (v?: Versiculo) => (v?.chapter
                                ? `${capitalizarLivro(v.livro || livroInfoAtual.nome)} ${v.chapter}`
                                : passagem.referencia);
                            const secaoSeguinte = seguinte?.livroId && seguinte.chapter
                                ? getPericopes(seguinte.livroId, seguinte.chapter)[0]?.title
                                : undefined;
                            const todasAsPartes = Array.from({ length: totalPartesUI }, (_, i) => i + 1);
                            // Plano: as partes anteriores já foram percorridas; leitura pessoal: registro do banco
                            const partesLidas = isPlanoMode
                                ? todasAsPartes.filter(p => leituraDiaConcluida || p < parteUI)
                                : todasAsPartes.filter(parteEstaLida);
                            return (
                                <div className="px-1 sm:px-4 pt-2 pb-6 max-w-3xl mx-auto w-full">
                                    {isLoadingExplicacao && (
                                        <div role="status" className="mb-6 rounded-2xl border border-border-subtle bg-surface-1 px-5 py-5">
                                            <p className="text-[13px] font-medium text-text-muted">Preparando a explicação desta parte…</p>
                                            <p className="mt-1 text-[13px] text-text-muted">Na primeira vez leva uns 20 segundos; depois fica guardada para todos.</p>
                                            <div className="mt-4 space-y-2.5 animate-pulse" aria-hidden="true">
                                                <div className="h-3 w-2/5 rounded-full bg-surface-2" />
                                                <div className="h-3 rounded-full bg-surface-2" />
                                                <div className="h-3 w-11/12 rounded-full bg-surface-2" />
                                                <div className="h-3 w-4/5 rounded-full bg-surface-2" />
                                            </div>
                                        </div>
                                    )}
                                    {erroExplicacao && !isLoadingExplicacao && (
                                        <p role="alert" className="mb-6 rounded-2xl border border-border-subtle bg-surface-1 px-5 py-4 text-sm text-text-secondary">
                                            Não foi possível preparar a explicação agora. Toque em Explicar para tentar de novo.
                                        </p>
                                    )}
                                    <FimDaParte
                                        parte={parteUI}
                                        totalPartes={totalPartesUI}
                                        partesLidas={partesLidas}
                                        capituloAtual={nomeCapitulo(atual)}
                                        proxima={seguinte ? { capitulo: nomeCapitulo(seguinte), secao: secaoSeguinte } : null}
                                        passagem={passagem.referencia}
                                        concluida={isPlanoMode ? leituraDiaConcluida : leuHoje}
                                        ocupado={isProcessing || isLoadingExplicacao || carregandoTexto || Boolean(bibleData.capitulosFaltantes?.length)}
                                        explicando={isLoadingExplicacao}
                                        onContinuar={() => submitMessage('Continuar')}
                                        onExplicar={handleExplicar}
                                        marcacao={!isPlanoMode && passagem.data
                                            ? { lida: parteEstaLida(parteUI), carregando: marcandoLeitura || carregandoTexto || Boolean(bibleData.capitulosFaltantes?.length), onAlternar: handleToggleLido }
                                            : null}
                                        anual={!isPlanoMode && progressoAnual
                                            ? { lidos: progressoAnual.lidos, total: progressoAnual.total, pct: progressoAnual.pct }
                                            : null}
                                    />
                                </div>
                            );
                        })()) : (
                            /* Demais opções (estudos por IA): só o botão Continuar */
                            <div className="sticky bottom-0 border-t border-border-subtle bg-surface-0 px-4 py-3">
                                <button
                                    type="button"
                                    onClick={() => submitMessage('Continuar')}
                                    className="w-full btn-premium min-h-12 flex items-center justify-center gap-2 disabled:opacity-50"
                                    disabled={isProcessing || isLoadingExplicacao}
                                >
                                    <ArrowRight className="w-5 h-5" />
                                    Continuar
                                </button>
                            </div>
                        )}

                    </div>
                )}
            </div>
        </CosmicBackground>
    );
}
