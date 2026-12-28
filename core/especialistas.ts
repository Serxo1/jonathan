// Equipe de cada projeto: o arquiteto escolhe as especialidades e escreve o que muda neste projeto; a base de cada uma vem com o app.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lerAgente } from './agentes.ts';
import type { Agente, AgenteProposto, Plano, TarefaPlanejada } from './tipos.ts';

export const BASES = ['frontend', 'backend', 'banco-de-dados', 'mobile', 'infra'] as const;
type Base = (typeof BASES)[number];
const RESERVADOS = new Set(['arquiteto', 'facilitador', 'revisor']);
const texto = { type: 'string' };

export const ESQUEMA_ESPECIALISTAS = {
  type: 'array', description: 'Especialistas que ainda não estão na equipe e que este plano usa. Vazio quando a equipe já cobre. No máximo cinco.',
  items: {
    type: 'object', additionalProperties: false, required: ['nome', 'base', 'descricao', 'adaptacao', 'motivo'],
    properties: {
      nome: { type: 'string', description: 'Minúsculo, com hífens. Ex.: frontend, backend, banco-de-dados, regras-de-imposto.' },
      base: { type: 'string', enum: [...BASES, 'propria'], description: 'A especialidade que o app já traz pronta. propria: um domínio que nenhuma delas cobre.' },
      descricao: { type: 'string', description: 'Uma frase: o que este agente faz neste projeto.' },
      adaptacao: { type: 'string', description: 'O que ele precisa saber DESTE projeto, em Markdown: stack e versões, onde ficam os arquivos, padrões, regras do domínio e cuidados. No frontend, também para quem é e que impressão deve passar. Não repita boas práticas gerais. Com base "propria", escreva as instruções completas (200 caracteres ou mais).' },
      motivo: texto,
    },
  },
};

const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');
export const slugDeAgente = (v: unknown) => linha(v, 100).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '');

function modelo(pasta: string, base: Base): Agente | null {
  const arquivo = join(pasta, 'especialistas', `${base}.md`);
  return existsSync(arquivo) ? lerAgente(readFileSync(arquivo, 'utf8'), arquivo) : null;
}

/** Os que não servem caem um a um; o plano continua valendo com a equipe que existe. */
export function conferirEspecialistas(lista: unknown, pasta: string, atuais: string[]): AgenteProposto[] {
  if (!Array.isArray(lista)) return [];
  const usados = new Set([...RESERVADOS, ...atuais]);
  const feitos: AgenteProposto[] = [];
  for (const a of lista) {
    const nome = slugDeAgente(a?.nome);
    const base = BASES.includes(a?.base) ? modelo(pasta, a.base) : null;
    const adaptacao = typeof a?.adaptacao === 'string' ? a.adaptacao.replace(/\r\n?/g, '\n').trim().slice(0, 6_000) : '';
    if (!nome || usados.has(nome) || (!base && adaptacao.length < 200)) continue;
    usados.add(nome);
    feitos.push({
      nome, descricao: linha(a.descricao, 300) || base?.descricao || nome, motivo: linha(a.motivo, 500),
      instrucoes: base ? `${base.instrucoes}${adaptacao ? `\n\n## Neste projeto\n\n${adaptacao}` : ''}` : adaptacao,
    });
    if (feitos.length === 5) break;
  }
  return feitos;
}

const DE_TELA = /\b(interface|front-?end|telas?|visual|layout|ui|ux|p[áa]ginas?|landing|design (de|da|do) (telas?|interface|produto|site|app))\b/i;
/** Áreas em que "interface" ou "design" não falam do que a pessoa vê. */
const NAO_E_TELA = /\b(api|apis|banco|dados|back-?end|servidor|arquitetura|linha de comando|cli|terminal|infra)\b/i;
const NOME_DE_TELA = /front|interface|mobile|tela|design|\bui\b/;
/** A tarefa muda o que a pessoa vê? Vale o que o arquiteto disse e, na dúvida, a área que ele escreveu. */
export const ehDeTela = (t: Pick<TarefaPlanejada, 'tipo' | 'setor' | 'editaArquivos'>) => t.tipo === 'interface' || (t.editaArquivos && ['implementacao', 'simples'].includes(t.tipo) && DE_TELA.test(t.setor) && !NAO_E_TELA.test(t.setor));

/** A primeira tela define a direção visual (DESIGN.md); as outras esperam por ela, em vez de cada uma inventar a sua. */
function emFila(plano: Plano, telas: TarefaPlanejada[]) {
  const alcanca = (de: string, ate: string, vistas = new Set<string>()): boolean => !vistas.has(de) && !!vistas.add(de)
    && !!plano.tarefas.find((t) => t.id === de)?.dependeDe.some((d) => d === ate || alcanca(d, ate, vistas));
  const primeira = telas.find((t) => !telas.some((o) => o !== t && alcanca(t.id, o.id)));
  if (primeira) for (const t of telas) if (t !== primeira && !alcanca(t.id, primeira.id) && !alcanca(primeira.id, t.id)) t.dependeDe = [...t.dependeDe, primeira.id];
}

/**
 * Projeto com tela sempre tem quem cuide dela: o app não depende de o arquiteto lembrar.
 * Muda o plano recebido e acrescenta o frontend aos especialistas quando falta.
 */
export function garantirFrontend(plano: Plano, especialistas: AgenteProposto[], pasta: string, atuais: string[], temDesign = false): AgenteProposto[] {
  const telas = plano.tarefas.filter(ehDeTela);
  for (const t of telas) t.tipo = 'interface';
  if (!temDesign) emFila(plano, telas);
  const soltas = telas.filter((t) => t.agente === 'implementador');
  if (!soltas.length) return especialistas;
  let nome = [...especialistas.map((e) => e.nome), ...atuais].find((n) => NOME_DE_TELA.test(n));
  let lista = especialistas;
  if (!nome) {
    lista = [...especialistas, ...conferirEspecialistas([{ nome: 'frontend', base: 'frontend', descricao: '', adaptacao: '', motivo: 'O plano tem telas, e elas pedem alguém que cuide do visual.' }], pasta, atuais)];
    nome = lista.find((e) => e.nome === 'frontend')?.nome;
  }
  if (nome) for (const t of soltas) t.agente = nome;
  return lista;
}

export const INSTRUCAO_EQUIPE = `## A equipe é deste projeto

Monte a equipe pela stack e pelo que o plano realmente faz. Os agentes genéricos ficam para o que não tem dono.

- Se o plano mexe em telas, em servidor, em banco de dados, em aplicativo de celular ou em publicação, a tarefa vai para o especialista daquela área. Se ele ainda não está na <equipe>, crie-o em \`especialistas\` e use o nome dele no plano, nesta mesma resposta.
- Tudo o que a pessoa vê é tarefa do tipo \`interface\`: o app escolhe o melhor modelo para visual, fotografa a tela e outro modelo avalia. Não esconda tela dentro de uma tarefa de \`implementacao\`; separe a regra da tela quando as duas forem grandes.
- Não crie especialista sem tarefa neste plano: um site simples só precisa do frontend.
- Em tarefa de \`interface\`, a descrição diz para quem é, o que a pessoa precisa ver primeiro e como fica no computador e no celular. Pelo menos um critério trata do visual, e não só do funcionamento.`;

/** O que toda tarefa de tela recebe, seja qual for o agente ou a IA. */
export function blocoVisual(skills: { nome: string; descricao: string }[]): string {
  const guias = skills.filter((s) => /design|front-?end|\bui\b|\bux\b|visual/i.test(`${s.nome} ${s.descricao}`)).slice(0, 3);
  return [
    '## Visual',
    'Esta tarefa muda o que a pessoa vê, e o visual conta tanto quanto funcionar.',
    `- Leia \`DESIGN.md\` na raiz antes de começar. Se ele não existe, crie-o primeiro, com a direção, as cores, a tipografia, os espaços e o que muda entre celular e computador; as próximas telas vão segui-lo.`,
    ...(guias.length ? [`- Leia também, por inteiro: ${guias.map((s) => `\`.jonathan/skills/${s.nome}/SKILL.md\``).join(', ')}.`] : []),
    '- A tela precisa ficar boa em 1280 px e em 390 px de largura. Em tela larga, aproveite o espaço: uma coluna estreita em um fundo vazio é defeito.',
    '- Depois, o app fotografa as duas larguras e outro modelo dá uma nota ao visual. Abaixo de 7, a tarefa volta.',
  ].join('\n');
}
