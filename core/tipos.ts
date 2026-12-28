// Vocabulário compartilhado entre o motor (Node), o Electron e a interface.
import type { Ordem } from './ordens.ts';

export type IdProvedor = 'claude' | 'agy';
export type Familia = 'claude' | 'gemini';

export const TIPOS_TAREFA = ['arquitetura', 'implementacao', 'interface', 'revisao', 'pesquisa', 'escrita', 'simples'] as const;
export type TipoTarefa = (typeof TIPOS_TAREFA)[number];

/** Um modelo possível para um tipo de tarefa. A ordem na tabela é a ordem de fallback. */
export interface OpcaoModelo {
  provedor: IdProvedor;
  modelo: string;
  familia: Familia;
  /** Modelos do mesmo grupo gastam a mesma cota. */
  cota: string;
  esforco?: 'low' | 'medium' | 'high';
}
export type TabelaModelos = Record<TipoTarefa, OpcaoModelo[]>;

export interface Diagnostico {
  fase: 'ideia' | 'mvp' | 'validado' | 'escala' | 'manutencao';
  resumo: string;
  evidencias: string[];
  lacunas: string[];
}

export interface Decisao {
  titulo: string;
  necessidade: string;
  escolha: string;
  abordagem: 'padrao_de_mercado' | 'servico_gerenciado' | 'construir';
  motivo: string;
  alternativas: { nome: string; quando: string }[];
  custo: string;
  quandoRever: string;
  fontes: string[];
}
export interface DecisaoProposta extends Decisao {
  estado: 'proposta' | 'aceita' | 'recusada';
  arquivo?: string;
}

export interface Pergunta { pergunta: string; porque: string; opcoes: string[] }

export interface TarefaPlanejada {
  id: string;
  titulo: string;
  descricao: string;
  setor: string;
  agente: string;
  tipo: TipoTarefa;
  dependeDe: string[];
  criterios: string[];
  editaArquivos: boolean;
  /** Desenho aprovado que esta tarefa constrói. */
  desenho?: string;
}
export interface Plano { objetivo: string; tarefas: TarefaPlanejada[]; /** Especialistas que nascem quando o plano é aprovado. */ equipe?: AgenteProposto[] }

// ---------- documento vivo de arquitetura ----------

export const TIPOS_COMPONENTE = ['interface', 'servico', 'dados', 'fila', 'externo', 'infra'] as const;
export interface Componente {
  /** Curto, minúsculo, sem espaços. Estável entre versões do documento. */
  id: string;
  nome: string;
  tipo: (typeof TIPOS_COMPONENTE)[number];
  tecnologia: string;
  responsabilidade: string;
  porque: string;
  /** O que usar no lugar, e quando. */
  alternativa: string;
  estado: 'existe' | 'proposto' | 'futuro';
}
export interface Ligacao { de: string; para: string; rotulo: string }
export interface Arquitetura {
  visao: string;
  componentes: Componente[];
  ligacoes: Ligacao[];
  riscos: { risco: string; mitigacao: string }[];
  /** Sinais observáveis que pedem uma mudança de desenho. */
  evolucao: { sinal: string; mudanca: string }[];
}

export interface RespostaArquiteto {
  resposta: string;
  diagnostico: Diagnostico | null;
  perguntas: Pergunta[];
  decisoes: Decisao[];
  plano: Plano | null;
  /** Documento completo quando algo mudou; senão, null. */
  arquitetura: Arquitetura | null;
  /** Chaves que faltam no cofre. */
  segredos: PedidoSegredo[];
  /** Ordens para a prancheta de design. */
  prancheta: Ordem[];
  /** A pessoa abandonou o plano que ainda não tinha começado. */
  desistiu: boolean;
}

export interface Mensagem {
  id: string;
  /** app: o próprio Jonathan, no modo autônomo. */
  autor: 'usuario' | 'arquiteto' | 'facilitador' | 'app';
  texto: string;
  em: string;
  diagnostico?: Diagnostico;
  perguntas?: Pergunta[];
  decisoes?: DecisaoProposta[];
  /** `criadas`: as tarefas do quadro que nasceram deste plano. */
  plano?: Plano & { estado: 'proposto' | 'aprovado' | 'substituido'; criadas?: string[] };
  /** Do facilitador: caminhos para comparar e o resumo que fecha a ideia. */
  ideias?: Ideia[];
  resumo?: ResumoProjeto;
  artefatos?: string[];
  /** Caminhos dentro do projeto. */
  anexos?: string[];
  /** O documento de arquitetura foi atualizado nesta resposta. */
  arquiteturaMudou?: boolean;
  /** Chaves que o arquiteto pediu nesta resposta. */
  segredos?: string[];
  /** Desenho que esta mensagem abriu ou aprovou. */
  desenho?: string;
  /** O que aconteceu na prancheta, contado sem ninguém perguntar. `prontas`: mostra as versões. */
  noticia?: 'rascunho' | 'prontas' | 'mudou' | 'falhou';
  /** Conversa sobre desenhos, resolvida na hora: não responde nem esconde o que o arquiteto perguntou. */
  aparte?: boolean;
  /** Abre o painel da prancheta quando chega. */
  abre?: boolean;
  modelo?: string;
  familia?: Familia;
  provedor?: IdProvedor;
  erro?: boolean;
}

export type StatusTarefa = 'aguardando' | 'rodando' | 'atencao' | 'concluida' | 'cancelada';

export interface ResultadoTarefa {
  status: 'concluida' | 'bloqueada';
  resumo: string;
  entregas: string[];
  pendencias: string[];
  /** Chaves que faltam no cofre para continuar. */
  segredos?: PedidoSegredo[];
}
// ---------- ciclo de uma tarefa que altera código ----------

/** Um comando que a pessoa autorizou o app a rodar, isolado, na pasta da tarefa. */
export interface Verificacao {
  id: string;
  nome: string;
  comando: string;
  /** Precisa de internet (ex.: instalar dependências). O padrão é sem rede. */
  rede: boolean;
  /** Roda uma vez ao preparar a pasta, antes de o agente começar. */
  preparo: boolean;
  limiteMin: number;
}
export interface ResultadoVerificacao { id: string; nome: string; ok: boolean; codigo: number | null; duracaoMs: number; saida: string; motivo?: 'tempo' | 'cancelado' | 'falha' }

export interface Problema { gravidade: 'alta' | 'media' | 'baixa'; arquivo: string; linha: number | null; descricao: string; correcao: string }
export interface Parecer { aprovado: boolean; resumo: string; problemas: Problema[]; modelo?: string; familia?: Familia; provedor?: IdProvedor; /** Nota de 0 a 10 de quem olhou as fotos. */ visual?: number; /** Seguiu mesmo com o visual abaixo do mínimo: já tinha voltado o bastante. */ visualFraco?: boolean; /** Por que ninguém avaliou o visual desta tela. */ semVisual?: string }

export type Etapa = 'preparar' | 'implementar' | 'verificar' | 'testar' | 'revisar' | 'integrar' | 'pessoa' | 'fim';
export interface Ciclo {
  etapa: Etapa;
  rodada: number;
  verificacoes: ResultadoVerificacao[];
  /** Testes na tela desta rodada. */
  roteiros?: ResultadoRoteiro[];
  parecer?: Parecer;
  historico: { etapa: Etapa; rodada: number; desfecho: string; em: string }[];
}

/** Trabalho de um plano: tudo é juntado em uma branch própria até a pessoa entregar. */
export interface PlanoEmCurso {
  id: string;
  objetivo: string;
  estado: 'andamento' | 'pronto' | 'entregue' | 'descartado';
  /** Branch em que a pessoa estava e para onde o plano volta. */
  base: string;
  branch: string;
  pr?: string;
  /** Verificações do conjunto, depois que todas as tarefas terminaram. */
  verificacoes?: ResultadoVerificacao[];
  verificando?: boolean;
  entregando?: boolean;
  /** Quantas tarefas de correção o app já abriu sozinho. */
  correcoes?: number;
  problema?: string;
  /** Verificações que já falhavam antes do plano; não dá para cobrá-las dos agentes. */
  ignoradas?: { id: string; nome: string }[];
  /** Ao menos uma verificação de verdade passou no conjunto. */
  provado?: boolean;
}
export interface EstadoGit { usa: boolean; temCommits: boolean; branch?: string; limpo?: boolean; github?: string }
export interface ArquivoAlterado { caminho: string; mais: number; menos: number }
export interface Diferenca { arquivos: ArquivoAlterado[]; texto: string; cortado: boolean }

export interface ConfigProjeto {
  /** Uma worktree por tarefa. Sem isto, as tarefas de código rodam uma por vez na própria pasta. */
  usarGit: boolean;
  verificacoes: Verificacao[];
  revisarCodigo: boolean;
  maxRodadas: number;
  /** Propor uma trava quando o revisor pega um erro que nenhuma verificação pegou. */
  sugerirTravas: boolean;
  /** Pedir ao GitHub que não rode os workflows no envio do plano. */
  economizarActions: boolean;
  /** Abrir o projeto no navegador isolado e testar as tarefas que mexem em tela. */
  testarNaTela: boolean;
  /** Comando que sobe o projeto para o teste. Vazio: o app descobre ou serve os arquivos ele mesmo. */
  comandoServidor: string;
  autonomia: Autonomia;
  aoTerminar: 'juntar' | 'pr' | 'esperar';
}
/** acompanhar: a pessoa aprova cada passo. autonomo: outra IA ou uma prova confere no lugar dela. */
export type Autonomia = 'acompanhar' | 'autonomo';

// ---------- brainstorm, equipe e catálogo ----------

export interface ResumoProjeto {
  nome: string; problema: string; publico: string; proposta: string;
  escopoMvp: string[]; foraDoEscopo: string[]; hipoteses: string[]; criteriosDeSucesso: string[]; restricoes: string[];
}
export interface Ideia { titulo: string; descricao: string; risco: string }
export interface RespostaBrainstorm { resposta: string; perguntas: Pergunta[]; ideias: Ideia[]; resumo: ResumoProjeto | null }
export interface MensagemBrainstorm {
  id: string; autor: 'usuario' | 'facilitador'; texto: string; em: string;
  perguntas?: Pergunta[]; ideias?: Ideia[]; resumo?: ResumoProjeto;
  modelo?: string; familia?: Familia; provedor?: IdProvedor; erro?: boolean;
}

export interface AgenteProposto { nome: string; descricao: string; instrucoes: string; motivo: string }
export interface SkillEncontrada { id: string; nome: string; origem: string; instalacoes: number; url: string; motivo: string; descricao?: string; /** Publicada pela empresa dona da tecnologia. */ oficial?: boolean }
export interface McpEncontrado { nome: string; descricao: string; versao: string; tipo: 'remoto' | 'local'; endereco: string; site?: string; motivo: string }
export interface PropostaEquipe { em: string; agentes: AgenteProposto[]; skills: SkillEncontrada[]; mcps: McpEncontrado[] }
export interface SkillInstalada { nome: string; descricao: string; origem: string; caminho: string }

// ---------- setup de modelos ----------

export interface ModeloDisponivel extends OpcaoModelo { nome: string }
export interface AvaliacaoModelo {
  provedor: IdProvedor;
  modelo: string;
  /** 0 a 10 por tipo de tarefa. */
  notas: Partial<Record<TipoTarefa, number>>;
  /** 1 (quase não gasta cota) a 5 (gasta muito). */
  custo: number;
  resumo: string;
  fontes: string[];
  teste?: { acertos: number; total: number; segundos: number };
  /** Prova de visual: cada modelo faz a mesma tela, e outros a avaliam sem saber de quem é. */
  visual?: { nota: number; comentario: string };
}
export interface EstadoSetup {
  fase: 'parado' | 'descobrindo' | 'pesquisando' | 'testando' | 'pronto' | 'erro';
  detalhe: string;
  modelos: ModeloDisponivel[];
  avaliacoes: AvaliacaoModelo[];
  proposta?: TabelaModelos;
  em?: string;
}

/** Tokens e quanto eles custariam pela API. `entrada` não inclui o que veio do cache. */
export interface Gasto { entrada: number; cache: number; saida: number; usd: number; /** Tokens de modelos sem preço conhecido, fora de `usd`. */ semPreco?: number }

export interface Tentativa { modelo: string; inicio: string; fim: string; desfecho: string }

export interface Tarefa extends TarefaPlanejada {
  status: StatusTarefa;
  resultado?: ResultadoTarefa;
  motivo?: string;
  orientacoes: string[];
  modelo?: string;
  familia?: Familia;
  provedor?: IdProvedor;
  arquivos: string[];
  tentativas: Tentativa[];
  /** Já rodou alguma vez: os arquivos podem ter mudanças pela metade. */
  iniciada?: boolean;
  /** Como terminou a execução anterior, para quem for continuar. */
  resumoAnterior?: string;
  plano?: string;
  /** Pasta isolada (worktree) e branch desta tarefa. */
  pasta?: string;
  branch?: string;
  ciclo?: Ciclo;
  /** O que a pessoa respondeu quando o ciclo parou, até ele ser retomado. */
  resposta?: { acao: 'tentar'; orientacao: string } | { acao: 'aceitar' };
  /** Versão em que o revisor achou um erro, para provar uma trava depois da correção. */
  erroVisto?: { commit: string; texto: string; corrigido?: string };
  /** O que os agentes desta tarefa aprenderam, até ela terminar. */
  aprendizados?: Pick<Memoria, 'texto' | 'porque' | 'tipo' | 'temas'>[];
  temDiferenca?: boolean;
  artefatos?: string[];
  resgates?: number;
  /** O arquiteto está procurando uma saída. */
  resgatando?: boolean;
  /** Usar os modelos mais fortes: os de costume já falharam. */
  reforco?: boolean;
  /** Roteiros de teste na tela criados nesta tarefa, guardados quando ela é integrada. */
  roteiros?: Roteiro[];
  /** Falharam na última rodada: voltam a rodar até passarem, mesmo que o testador os esqueça. */
  reprovados?: Roteiro[];
  /** Guardados que esta tarefa tornou sem sentido. */
  obsoletos?: { id: string; motivo: string }[];
  /** Cancelada só porque dependia desta. */
  canceladaCom?: string;
  /** Pronta para agir, mas esperando vaga no computador. */
  naFila?: boolean;
  /** Modelo que está lendo o trabalho agora, na etapa de revisão. */
  revisor?: { modelo: string; familia: Familia; provedor: IdProvedor };
  /** Esperando a cota voltar. */
  liberaEm?: number;
  esperas?: number;
  /** Quantas vezes o visual já devolveu a tarefa, e a rodada em que essa conta começou. */
  recusasVisuais?: number;
  baseVisual?: number;
  /** Nomes que ela espera a pessoa guardar no cofre. */
  esperaCofre?: string[];
  gasto?: Gasto;
}

/** Um pedido da pessoa sendo levado até o fim no modo autônomo. */
export interface Missao {
  pedido: string;
  planos: number;
  /** O plano atual já voltou uma vez com ajustes da crítica. */
  criticado: boolean;
  situacao: 'planejando' | 'executando' | 'terminada' | 'parada';
  /** Resposta do arquiteto que só segue quando os pedidos ao cofre forem resolvidos. */
  esperaCofre?: string;
}

export interface Estado {
  versao: 1;
  mensagens: Mensagem[];
  tarefas: Tarefa[];
  diagnostico?: Diagnostico;
  pausado: boolean;
  /** A pessoa já escolheu como quer trabalhar neste projeto. */
  modoEscolhido?: boolean;
  roteiros?: Record<string, RoteiroGuardado>;
  missao?: Missao;
  /** Assinatura da equipe que a pessoa aceitou usar. */
  equipeAceita?: string;
  arquitetura?: Arquitetura;
  planos?: PlanoEmCurso[];
  config?: ConfigProjeto;
  /** Formato antigo, com a conversa do facilitador separada. A Loja junta as duas ao abrir. */
  brainstorm?: MensagemBrainstorm[];
  /** Quem conduz a conversa enquanto a ideia ainda está sendo entendida. Ausente: o arquiteto. */
  conduz?: 'facilitador';
  resumo?: ResumoProjeto;
  propostaEquipe?: PropostaEquipe;
  pedidosCofre?: PedidoCofre[];
  desenhos?: Desenho[];
  ultimoDesenho?: number;
  /** Conversa, planejamento e o que não é de uma tarefa só. */
  gastoConversa?: Gasto;
  /** Quando o app começou a contar neste projeto. */
  gastoDesde?: string;
  /** Assinaturas do que a pessoa aceitou, por arquivo. */
  memoriasAceitas?: Record<string, string>;
  travasAceitas?: Record<string, string>;
  /** Decisões, resumo, arquitetura e skills. */
  documentosAceitos?: Record<string, string>;
}

export interface Agente {
  nome: string;
  descricao: string;
  instrucoes: string;
  arquivo: string;
}

/** `de`: quem fez. `n`: contador que só cresce, para a tela perceber cada ação nova. */
export interface Atividade { ferramenta: string; alvo?: string; erro?: string; de?: string; n?: number }

export interface EstadoProvedor { id: IdProvedor; nome: string; caminho: string | null; versao?: string; problema?: string }
/** Um limite do plano. `usado`: 0 a 1. */
export interface JanelaCota { id: '5h' | 'semanal' | (string & {}); nome?: string; usado: number; renovaEm?: number }
export interface EstadoCota { grupo: string; esgotadaAte?: number; restante?: number; janelas?: JanelaCota[] }

// ---------- navegador e artefatos ----------

/** Um passo do roteiro que a IA escreve e o app executa no navegador isolado. `alvo` é o texto visível, o rótulo ou um seletor CSS. */
export type Passo =
  | { acao: 'abrir'; caminho: string }
  | { acao: 'clicar'; alvo: string }
  | { acao: 'escrever'; alvo: string; texto: string }
  | { acao: 'escolher'; alvo: string; texto: string }
  | { acao: 'tecla'; texto: string }
  | { acao: 'esperar'; alvo: string }
  | { acao: 'conferir'; alvo: string; espera: 'visivel' | 'ausente' }
  | { acao: 'conferirTexto'; alvo: string; texto: string }
  | { acao: 'recarregar' }
  | { acao: 'tamanho'; largura: number; altura: number }
  | { acao: 'foto'; nome: string };
export interface Roteiro { id: string; titulo: string; passos: Passo[] }
/** O que o app sabe de um roteiro guardado. Fica fora do projeto: um arquivo que não bate com isto não roda. */
export interface RoteiroGuardado {
  assinatura: string;
  titulo: string;
  /** Só roda onde este commit já entrou: antes dele a tela testada não existe. */
  desde?: string;
  /** A partir deste commit a tela mudou de propósito e o roteiro não vale mais. */
  ate?: string;
}
export interface ResultadoPasso { passo: Passo; ok: boolean; detalhe: string; duracaoMs: number }
export interface ResultadoRoteiro {
  id: string;
  titulo: string;
  ok: boolean;
  passos: ResultadoPasso[];
  /** Erros que a página registrou no console ou pedidos que falharam. */
  erros: string[];
  /** Ids de artefatos do tipo imagem. */
  fotos: string[];
  /** Fotos no computador e no celular, para quem avalia o visual. */
  vistas?: string[];
  /** Texto do que estava na tela no fim, para a IA continuar dali. */
  tela: string;
}

export const TIPOS_ARTEFATO = ['pagina', 'documento', 'imagem', 'diagrama'] as const;
/** Algo feito para ser visto: página HTML, documento em Markdown, imagem (png ou svg) ou diagrama Mermaid. */
export interface Artefato {
  id: string;
  titulo: string;
  tipo: (typeof TIPOS_ARTEFATO)[number];
  arquivo: string;
  autor: string;
  tarefa?: string;
  em: string;
}
export type ArtefatoNovo = Pick<Artefato, 'titulo' | 'tipo'> & { conteudo: string };

// ---------- prancheta ----------

export interface VersaoDesenho {
  id: string;
  nome: string;
  /** A direção que o diretor de arte pediu. */
  ideia: string;
  estado: 'desenhando' | 'pronta' | 'falhou';
  /** O que o agente faz agora, em poucas palavras. */
  passo?: string;
  /** Telas que já dá para ver. */
  telas: ('computador' | 'celular')[];
  /** Cresce quando um agente muda o desenho; o que a pessoa muda já está na tela dela. */
  rev: number;
  /** Cresce a cada mudança, de quem for: a miniatura precisa ser refeita. */
  foto?: number;
  modelo?: string;
  familia?: Familia;
  provedor?: IdProvedor;
  nota?: number;
  comentario?: string;
  /** A melhor, para o diretor de arte. */
  indicada?: boolean;
  /** Defeitos que o app mediu e ficaram. */
  avisos?: string[];
  problema?: string;
  /** Modelos que falharam nesta versão, e por quê. */
  tropecos?: string[];
  /** Dá para voltar ao que era antes da última mudança de um agente. */
  temAnterior?: boolean;
}
/** Um pedido de mudança: na versão inteira ou em um pedaço dela. */
export interface AjusteDesenho { id: string; versao: string; onde?: string; texto: string; em: string; estado: 'esperando' | 'fazendo' | 'feito' | 'falhou'; resposta?: string; familia?: Familia }
export interface Desenho {
  id: string;
  titulo: string;
  pedido: string;
  em: string;
  estado: 'criando' | 'pronto' | 'aprovado';
  passo?: string;
  /** O conteúdo e as regras que valem para todas as versões. */
  contexto?: string;
  versoes: VersaoDesenho[];
  ajustes: AjusteDesenho[];
  escolhida?: string;
  problema?: string;
  /** Imagens que a pessoa anexou como referência. */
  anexos?: string[];
  /** Fotos de acervo aberto que os designers puderam usar. */
  fotos?: { nome: string; hash: string; largura: number; altura: number; titulo: string; origem: string }[];
}

// ---------- memória e travas ----------

export const TIPOS_MEMORIA = ['fato', 'armadilha', 'preferencia'] as const;
/** O que um agente aprendeu e vale para os próximos, seja qual for a IA. */
export interface Memoria {
  id: string;
  texto: string;
  porque: string;
  tipo: (typeof TIPOS_MEMORIA)[number];
  temas: string[];
  origem: string;
  em: string;
  /** Só as aceitas entram nos pedidos. As que vieram com a pasta ou mudaram por fora esperam a pessoa. */
  aceita: boolean;
  /** pessoal: vale em todos os projetos deste computador. */
  alcance: 'projeto' | 'pessoal';
}
/** Regra que acusa, no código, um erro que já aconteceu. Fica em .jonathan/travas/<id>.yml (formato ast-grep). */
export interface Trava {
  id: string;
  mensagem: string;
  linguagem: string;
  regra: string;
  aceita: boolean;
}
export interface ProvaTrava { ok: boolean; motivo: string; antes: number; depois: number }

export type Ritmo = 'leve' | 'equilibrado' | 'maximo';
/** Como o computador está e quanto trabalho o app deixa abrir agora. */
export interface EstadoMaquina {
  ritmo: Ritmo;
  /** 0 a 1. */
  cpu: number;
  memoriaLivre: number;
  agentes: number;
  verificacoes: number;
  esperando: number;
  /** Por que nada novo está abrindo, em linguagem simples. */
  freio?: string;
}

export interface Workspace { id: string; nome: string; pasta: string }

/** O que a interface recebe a cada mudança. */
export interface Retrato {
  workspace: Workspace;
  estado: Estado;
  agentes: Agente[];
  /** Instruções que vieram com a pasta ou mudaram desde a última confirmação. Vazio quando está tudo aceito. */
  paraConferir: string[];
  problema?: string;
  arquitetoPensando: boolean;
  /** Quem está respondendo agora. */
  quemPensa?: 'arquiteto' | 'facilitador' | 'prancheta';
  equipePensando: boolean;
  /** O que o modo autônomo está fazendo entre um passo e outro. */
  fazendo?: string;
  /** Testes na tela que o app repete sozinho. */
  roteiros: { id: string; titulo: string }[];
  git: EstadoGit;
  config: ConfigProjeto;
  skills: SkillInstalada[];
  memorias: Memoria[];
  travas: Trava[];
  artefatos: Artefato[];
  maquina?: EstadoMaquina;
  atividades: Record<string, Atividade[]>;
}

// ---------- máquinas ----------

export interface Maquina {
  id: string;
  nome: string;
  sistema: string;
  /** esta: o computador do app. tailscale: apareceu na rede da pessoa. */
  origem: 'esta' | 'tailscale';
  ligada: boolean;
  /** Aceita conexão SSH? Ausente quando não deu para saber. */
  ssh?: boolean;
  detalhe?: string;
}
export interface ListaMaquinas { maquinas: Maquina[]; tailscale: 'ativo' | 'desligado' | 'ausente' }

/** A página que um agente está usando agora. Não é guardado: cada quadro substitui o anterior. */
export interface AoVivo { projeto: string; tarefa: string; titulo: string; passo: string; /** data: em JPEG. Ausente quando o teste acabou. */ imagem?: string }

// ---------- cofre ----------

/** O que um agente pede: nunca um valor. */
export interface PedidoSegredo {
  /** Nome da variável de ambiente que o código vai ler. */
  nome: string;
  servico: string;
  /** Endereço que recebe a chave, sem https:// (ex.: api.stripe.com). Vazio quando não é um site. */
  site: string;
  paraQue: string;
  /** Onde a pessoa consegue a chave. */
  onde: string;
}
export interface PedidoCofre extends PedidoSegredo {
  id: string;
  /** Quem pediu: arquiteto ou o nome do agente. */
  de: string;
  em: string;
  /** Tarefas paradas até ele ser atendido. */
  tarefas: string[];
  /** recusado: a pessoa mandou seguir sem; não se pergunta de novo. */
  estado: 'aberto' | 'recusado';
}

/** O que a janela sabe de um segredo. O valor nunca sai do processo principal. */
export interface Segredo {
  id: string;
  nome: string;
  servico: string;
  /** Únicos endereços que recebem o valor. */
  sites: string[];
  /** Ids dos projetos que podem usar. */
  projetos: 'todos' | string[];
  /** Cabeçalho próprio do serviço, quando não é um dos conhecidos. */
  cabecalho?: string;
  criadoEm: string;
  usos: number;
  ultimoUso?: UsoSegredo;
  /** Não deu para abrir nesta execução do app: aparece em qualquer projeto, para poder ser trocado ou apagado. */
  fechado?: boolean;
}
export interface UsoSegredo { em: string; id: string; nome: string; projeto: string; tarefa?: string; /** Método e site, sem o endereço completo. */ destino: string; ok: boolean }
export interface NovoSegredo { nome: string; servico: string; sites: string[]; projetos: 'todos' | string[]; cabecalho?: string; valor: string; /** A pessoa leu que é uma chave de produção. */ aceitaProducao?: boolean }
export interface EstadoCofre { segredos: Segredo[]; usos: UsoSegredo[]; /** Por que o cofre não abre agora. */ problema?: string }
