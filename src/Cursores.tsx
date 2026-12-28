import { useEffect, useRef } from 'react';
import type { Atividade, Familia, IdProvedor, Retrato, Tarefa } from '../core/tipos.ts';
import { corDe, tintaDe } from './Avatar.tsx';
import { verbo } from './util.ts';

export interface Presente { nome: string; tarefa: string; ativo: boolean; fazendo: string; passo: number }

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

/** Todos que já puseram a mão na tarefa, na ordem em que chegaram. Quem começou é sempre o primeiro: a foto do cartão não troca de pessoa. */
export function equipeDa(t: Tarefa): { nome: string; familia?: Familia; ativo: boolean }[] {
  const agora = t.status === 'rodando' || t.resgatando ? responsavel(t).nome : null;
  const passou = (etapa: string) => t.ciclo?.historico.some((h) => h.etapa === etapa && !/pulados|não testado|sem revisão/.test(h.desfecho));
  const todos: { nome: string; familia?: Familia }[] = [{ nome: t.agente, familia: t.familia }];
  if (agora === 'testador' || passou('testar')) todos.push({ nome: 'testador', familia: t.familia });
  if (agora === 'revisor' || passou('revisar')) todos.push({ nome: 'revisor', familia: t.revisor?.familia ?? t.ciclo?.parecer?.familia });
  if (t.resgatando) todos.push({ nome: 'arquiteto' });
  return todos.filter((x, i) => todos.findIndex((y) => y.nome === x.nome) === i).map((x) => ({ ...x, ativo: x.nome === agora }));
}

/** Um cursor por pessoa em cada tarefa que está rodando. Quem espera vaga no computador fica sem. Cada ação recebida do motor muda `passo`, e só isso leva o cursor a outro ponto. */
export function presentes(retrato: Retrato): Presente[] {
  return retrato.estado.tarefas.filter((t) => (t.status === 'rodando' || t.resgatando) && !t.naFila).flatMap((t) => equipeDa(t).map(({ nome, ativo }) => {
    // Só o que este agente fez: a última ação pode ser de quem estava aqui antes.
    const ultima = retrato.atividades[t.id]?.findLast((a) => (a.de ?? t.agente) === nome);
    return { nome, ativo, tarefa: t.id, fazendo: ativo ? frase(t, ultima) : '', passo: (ultima?.n ?? 0) + (t.ciclo?.historico.length ?? 0) * 7 };
  }));
}

const REGRAS = `
.cursor-agente { transition: opacity 600ms ease; will-change: transform; }
.cursor-agente .etiqueta { transition: opacity 400ms ease; }
.olhos-atentos { animation: olhar 3.2s ease-in-out infinite; }
@keyframes olhar { 0%,40%,100% { transform: translateX(0) } 50%,65% { transform: translateX(1.6px) } 75%,90% { transform: translateX(-1.6px) } }
@media (prefers-reduced-motion: reduce) { .cursor-agente, .cursor-agente .etiqueta { transition: none } .olhos-atentos { animation: none } }
`;

interface Corpo { x: number; y: number; vx: number; vy: number; fase: number }
const LARGURA_ETIQUETA = 300;

/**
 * Cursores dos agentes. Vai dentro de um elemento com `position: relative` que contenha os cartões;
 * cada cartão precisa de `data-tarefa="T-1"` e cada foto, de `data-pessoa="nome"`.
 * É decorativo (a mesma informação está em texto no cartão), então leitores de tela o ignoram.
 */
export function Cursores({ quem }: { quem: Presente[] }) {
  const camada = useRef<SVGSVGElement>(null);
  const atual = useRef(quem);
  atual.current = quem;
  const corpos = useRef(new Map<string, Corpo>());
  const algum = quem.length > 0;

  // Fora do React: são dezenas de quadros por segundo, e redesenhar o quadro inteiro a cada um pesaria.
  useEffect(() => {
    const svg = camada.current, raiz = svg?.parentElement;
    if (!svg || !raiz || !algum) return;
    const parado = matchMedia('(prefers-reduced-motion: reduce)');
    let quadro = 0, antes = performance.now();
    const passo = (agora: number) => {
      const dt = Math.min(0.04, (agora - antes) / 1000);
      antes = agora;
      const base = raiz.getBoundingClientRect();
      for (const g of svg.querySelectorAll<SVGGElement>('[data-cursor]')) {
        const id = g.dataset.cursor!;
        const q = atual.current.find((x) => `${x.tarefa}/${x.nome}` === id);
        const cartao = q && raiz.querySelector(`[data-tarefa="${CSS.escape(q.tarefa)}"]`);
        if (!q || !cartao) { g.style.opacity = '0'; continue; }
        const c = cartao.getBoundingClientRect();
        const foto = cartao.querySelector(`[data-pessoa="${CSS.escape(q.nome)}"]`)?.getBoundingClientRect() ?? c;
        const casa = { x: foto.right - base.left - 5, y: foto.bottom - base.top - 5 };
        // Pontos espalhados pelo cartão, sem sorteio: a mesma ação cai sempre no mesmo lugar.
        const alvo = q.ativo ? {
          x: Math.max(c.left - base.left + 8, Math.min(c.left - base.left + c.width * (0.35 + 0.5 * ((q.passo * 0.618) % 1)), base.width - LARGURA_ETIQUETA)),
          y: c.top - base.top + c.height * (0.4 + 0.45 * ((q.passo * 0.382) % 1)),
        } : casa;
        let p = corpos.current.get(id);
        if (!p) { p = { ...casa, vx: 0, vy: 0, fase: [...id].reduce((n, l) => n + l.charCodeAt(0), 0) }; corpos.current.set(id, p); } // cada um sai da própria foto
        if (parado.matches) { p.x = alvo.x; p.y = alvo.y; p.vx = p.vy = 0; } else {
          // Uma mola macia: acelera, faz uma curva leve e assenta. Parada, a mão ainda oscila um pouco.
          const t = agora / 1000 + p.fase, solto = q.ativo ? 1 : 0;
          const dx = alvo.x + solto * 6 * Math.sin(t * 0.9) - p.x, dy = alvo.y + solto * 4 * Math.cos(t * 1.3) - p.y;
          const curva = 0.35 * Math.min(1, Math.hypot(dx, dy) / 120);
          p.vx += ((dx - dy * curva) * 14 - p.vx * 6.6) * dt;
          p.vy += ((dy + dx * curva) * 14 - p.vy * 6.6) * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        const visivel = p.x >= 0 && p.y >= 0 && p.x <= base.width && p.y <= base.height;
        g.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
        g.style.opacity = !visivel ? '0' : q.ativo ? '1' : '0.4';
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [algum]);

  // Quem saiu do quadro começa de novo da própria foto se voltar.
  useEffect(() => { const ids = new Set(quem.map((q) => `${q.tarefa}/${q.nome}`)); for (const id of corpos.current.keys()) if (!ids.has(id)) corpos.current.delete(id); }, [quem]);

  return (
    <svg ref={camada} aria-hidden width="100%" height="100%" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 2 }}>
      <style>{REGRAS}</style>
      {quem.map((q) => {
        const texto = `${q.nome}: ${q.fazendo}`;
        const curto = texto.length > 38 ? `${texto.slice(0, 37)}…` : texto;
        return (
          <g key={`${q.tarefa}/${q.nome}`} data-cursor={`${q.tarefa}/${q.nome}`} className="cursor-agente" style={{ opacity: 0 }}>
            <path d="M0 0l5.5 15 2.6-6.2L14.5 6z" fill={tintaDe(q.nome)} stroke="var(--color-background-surface)" strokeWidth="1.2" strokeLinejoin="round" />
            <foreignObject className="etiqueta" x="12" y="13" width="290" height="26" style={{ opacity: q.ativo ? 1 : 0 }}>
              <span style={{ display: 'inline-block', maxWidth: '100%', padding: '2px 8px', borderRadius: 'var(--radius-full)', background: corDe(q.nome), color: tintaDe(q.nome), border: `1px solid ${tintaDe(q.nome)}`, fontSize: 11, lineHeight: '16px', fontWeight: 500, whiteSpace: 'nowrap' }}>{curto}</span>
            </foreignObject>
          </g>
        );
      })}
    </svg>
  );
}
