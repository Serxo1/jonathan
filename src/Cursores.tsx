import { useLayoutEffect, useRef, useState } from 'react';
import type { Atividade, Familia, IdProvedor, Retrato, Tarefa } from '../core/tipos.ts';
import { corDe, tintaDe } from './Avatar.tsx';
import { verbo } from './util.ts';

export interface Presente { nome: string; tarefa: string; familia?: Familia; fazendo: string; passo: number }

/** Quem está com a tarefa agora: na revisão, o revisor assume o lugar de quem escreveu. */
export function responsavel(t: Tarefa): { nome: string; modelo?: string; familia?: Familia; provedor?: IdProvedor } {
  if (t.resgatando) return { nome: 'arquiteto' };
  if (t.status === 'rodando' && t.ciclo?.etapa === 'testar') return { nome: 'testador', familia: t.familia };
  return t.status === 'rodando' && t.ciclo?.etapa === 'revisar'
    ? { nome: 'revisor', ...t.revisor }
    : { nome: t.agente, modelo: t.modelo, familia: t.familia, provedor: t.provedor };
}

function frase(t: Tarefa, ultima?: Atividade): string {
  if (t.ciclo?.etapa === 'preparar') return 'preparando a pasta';
  if (t.ciclo?.etapa === 'verificar') return 'rodando as verificações';
  if (t.ciclo?.etapa === 'integrar') return 'juntando ao plano';
  if (!ultima) return t.resgatando ? 'procurando uma saída' : t.ciclo?.etapa === 'testar' ? 'usando o app no navegador' : 'pensando';
  const alvo = ultima.alvo?.split('/').at(-1);
  return `${verbo(ultima.ferramenta).toLowerCase()}${alvo ? ` ${alvo}` : ''}`;
}

/** Só aparece quem está mesmo trabalhando; quem espera vaga no computador fica sem cursor. Cada ação recebida do motor muda `passo`, e só isso move o cursor. */
export function presentes(retrato: Retrato): Presente[] {
  return retrato.estado.tarefas.filter((t) => (t.status === 'rodando' || t.resgatando) && !t.naFila).map((t) => {
    const { nome, familia } = responsavel(t);
    // Só o que este agente fez: a última ação pode ser de quem estava aqui antes.
    const ultima = retrato.atividades[t.id]?.findLast((a) => (a.de ?? t.agente) === nome);
    return { nome, familia, tarefa: t.id, fazendo: frase(t, ultima), passo: (ultima?.n ?? 0) + (t.ciclo?.historico.length ?? 0) * 7 };
  });
}

const REGRAS = `
.cursor-agente { transition: transform 700ms cubic-bezier(.3,.9,.3,1); }
.olhos-atentos { animation: olhar 3.2s ease-in-out infinite; }
@keyframes olhar { 0%,40%,100% { transform: translateX(0) } 50%,65% { transform: translateX(1.6px) } 75%,90% { transform: translateX(-1.6px) } }
@media (prefers-reduced-motion: reduce) { .cursor-agente { transition: none } .olhos-atentos { animation: none } }
`;

/**
 * Cursores dos agentes. Vai dentro de um elemento com `position: relative` que contenha os cartões,
 * e cada cartão precisa de `data-tarefa="T-1"`.
 * É decorativo (a mesma informação está em texto no cartão), então leitores de tela o ignoram.
 */
export function Cursores({ quem }: { quem: Presente[] }) {
  const camada = useRef<SVGSVGElement>(null);
  const [pontos, setPontos] = useState<Record<string, { x: number; y: number }>>({});
  const quemAtual = useRef(quem);
  quemAtual.current = quem;

  useLayoutEffect(() => {
    const raiz = camada.current?.parentElement;
    if (!raiz) return;
    const medir = () => {
      const base = raiz.getBoundingClientRect();
      const novos: typeof pontos = {};
      for (const q of quemAtual.current) {
        const cartao = raiz.querySelector(`[data-tarefa="${CSS.escape(q.tarefa)}"]`)?.getBoundingClientRect();
        if (!cartao) continue;
        // Pontos espalhados pelo cartão, sem sorteio: o mesmo passo cai sempre no mesmo lugar.
        const inicio = cartao.left - base.left;
        // 300 é a largura máxima da etiqueta, que não pode sair pela direita do quadro.
        const x = Math.max(inicio + 8, Math.min(inicio + cartao.width * (0.6 + 0.3 * ((q.passo * 0.618) % 1)), base.width - 300));
        const y = cartao.top - base.top + cartao.height * (0.45 + 0.4 * ((q.passo * 0.382) % 1));
        if (y < 0 || y > base.height || x < 0 || x > base.width) continue; // cartão fora da área visível
        novos[q.tarefa] = { x, y };
      }
      setPontos((v) => (JSON.stringify(v) === JSON.stringify(novos) ? v : novos));
    };
    medir();
    const observar = new ResizeObserver(medir);
    observar.observe(raiz);
    raiz.addEventListener('scroll', medir, true);
    return () => { observar.disconnect(); raiz.removeEventListener('scroll', medir, true); };
  }, [quem]); // `quem` é novo a cada desenho do quadro: filtros e cartões que mudam de lugar também contam

  return (
    <svg ref={camada} aria-hidden width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 2 }}>
      <style>{REGRAS}</style>
      {quem.map((q) => {
        const p = pontos[q.tarefa];
        if (!p) return null;
        const texto = `${q.nome}: ${q.fazendo}`;
        const curto = texto.length > 38 ? `${texto.slice(0, 37)}…` : texto;
        return (
          <g key={q.tarefa} className="cursor-agente" style={{ transform: `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)` }}>
            <path d="M0 0l5.5 15 2.6-6.2L14.5 6z" fill={tintaDe(q.nome)} stroke="var(--color-background-surface)" strokeWidth="1.2" strokeLinejoin="round" />
            <foreignObject x="12" y="13" width="290" height="26">
              <span style={{ display: 'inline-block', maxWidth: '100%', padding: '2px 8px', borderRadius: 'var(--radius-full)', background: corDe(q.nome), color: tintaDe(q.nome), border: `1px solid ${tintaDe(q.nome)}`, fontSize: 11, lineHeight: '16px', fontWeight: 500, whiteSpace: 'nowrap' }}>{curto}</span>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
}
