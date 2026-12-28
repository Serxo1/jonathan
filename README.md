<p align="center"><img src="marca/logo.png" width="300" alt="Um martelo com um crachá escrito: Hello, my name is Jonathan. Em volta, os cursores do arquiteto, de quem programa, do revisor e do testador."></p>

# Jonathan

App de desktop para macOS que coordena uma equipe de agentes de IA usando as assinaturas que você já tem. Ele chama as CLIs oficiais (`claude` e `agy`) com o seu login; não usa chave de API nem lê credenciais.

> Projeto novo e em mudança rápida. Os agentes erram: leia o que eles entregam antes de usar.

![Tela do Jonathan: a conversa com o arquiteto, o menu do projeto e o campo de pedido](marca/tela.png)

## Usar

Precisa de macOS, Node 24, Git e pelo menos uma das CLIs instalada e com login feito: [Claude Code](https://code.claude.com) ou [Antigravity](https://antigravity.google). Para abrir PRs, também do [GitHub CLI](https://cli.github.com).

```bash
npm install
```

```bash
npm run build && npm start
```

## Sozinho ou com você

Em cada projeto você escolhe, e pode trocar quando quiser ao lado do campo de texto:

- **Sozinho**: você faz um pedido e o app planeja, monta a equipe, constrói, testa, revisa e junta na sua branch. Outra IA confere o plano no seu lugar. Se uma tarefa trava, o arquiteto investiga e tenta de novo. Ele faz até 5 planos por pedido e para antes de acabar com a sua cota.
- **Eu aprovo**: ele espera seu ok em cada decisão, plano e entrega.

Mesmo sozinho, ele chama você quando algo custa dinheiro, publica ou expõe dados; quando não há prova de que o trabalho funciona; quando um teste já falhava antes; e quando um PR mudaria a automação do repositório. Só abre PR sem perguntar se você ligar essa opção.

## Como funciona

Tudo acontece em uma conversa. Você pede do seu jeito, e o app chama quem for preciso:

1. **Entender**: se a ideia ainda está vaga, um facilitador faz perguntas, uma por vez, e fecha um resumo. Um pedido claro pula esta etapa.
2. **Planejar**: o arquiteto avalia a fase do projeto, recomenda decisões com alternativas e fontes, mantém o desenho do sistema e propõe um plano. Se o projeto pede, o app sugere agentes e skills sob medida. No modo "Eu aprovo", nada é instalado sem você ler. Sozinho, ele só instala skills publicadas pela empresa dona da tecnologia e que passam em uma checagem de segurança.
3. **Construir**: cada tarefa de código roda em uma cópia isolada (worktree), várias ao mesmo tempo, neste ciclo:

   ```mermaid
   flowchart LR
     I[Implementar] --> V[Verificar] --> T[Testar na tela] --> R[Revisar com outra IA] --> J[Juntar ao plano]
     V -- falhou --> I
     T -- falhou --> I
     R -- reprovou --> I
     J -- conflito --> I
     I -. não passou depois de algumas rodadas .-> P[O arquiteto ou você decide]
   ```

4. **Entregar**: o plano inteiro é verificado junto. Só então ele é juntado na sua branch ou vira um PR.

Se a cota de um modelo acaba ou ele falha, a tarefa passa para o próximo da tabela. A tabela pode ser montada pelo próprio app, que pesquisa e testa os modelos que você tem.

## Testes na tela e artefatos

Quando uma tarefa muda algo visível, um agente escreve roteiros de uso (clicar, preencher, conferir, mudar para tela de celular). O app executa cada um em um navegador isolado, sem internet, e guarda as fotos. Você vê a página ao vivo enquanto o agente a usa. O que falha volta para o agente. O que passa vira teste permanente e roda de novo nos próximos planos, sem gastar cota.

Os agentes também criam páginas, documentos e diagramas. Tudo fica em **Artefatos**.

## Prancheta de design

Antes de alguém escrever código, dá para ver a tela pronta. Peça na conversa: "desenhe a tela inicial".

1. O desenho corre em segundo plano, e a conversa continua livre. Um diretor de arte lê o projeto e escreve a direção, e um designer faz as telas de computador e de celular. Para comparar, peça "duas ideias" ou "três ideias": cada uma sai de um modelo diferente e gasta mais do seu limite. Quem desenha escreve React com peças prontas, 21 fontes livres e fotos de domínio público. A primeira versão aparece logo; em seguida outro modelo critica a foto e o autor corrige só os trechos necessários. O app mede contraste, texto cortado, sobreposição e letra pequena.
2. Com mais de uma versão, uma IA de cada família compara todas sem saber quem fez. Quando fica pronto, o Jonathan avisa e abre a prancheta ao lado da conversa.
3. Você continua falando com ele: "deixe esse botão maior", "a segunda com menos cores", "desfaz". Clique em um pedaço do desenho para o pedido valer só ali, ou mexa com o mouse. Pedidos seguidos entram na fila.
4. Em tela cheia, a prancheta ocupa a janela e a conversa vira a lateral.
5. "Gostei, pode construir", ou o botão **Aprovar e construir**, cria a tarefa do frontend com as fotos, as medidas e o código do desenho. Na revisão, a tela pronta é comparada com o desenho.

As fotos vêm do [Openverse](https://openverse.org), que permite poucas buscas por dia. Para buscar à vontade, crie uma chave gratuita no [Pexels](https://www.pexels.com/api/) e guarde no cofre, para o site `api.pexels.com`. Só as palavras da busca saem do seu computador.

O editor é o [OpenPencil](https://github.com/open-pencil/open-pencil) (MIT), embutido no app. As peças de `prancheta/pecas` são adaptadas do [shadcn/ui](https://ui.shadcn.com) e do [Magic UI](https://magicui.design) (MIT), e viram camadas que você edita. O que as IAs desenham é código, por isso roda em uma página isolada, sem internet, sem seus arquivos e sem acesso ao resto do app.

## Verificações no seu computador

Em Ajustes você escolhe os comandos (testes, tipos, build) que rodam em toda tarefa. Sozinho, o app usa os que o projeto já tem. Eles rodam isolados pelo sandbox do macOS, sem internet, salvo se você permitir. Assim, as tentativas dos agentes não gastam minutos do GitHub Actions, e cada plano vira um PR só. O resultado vai no PR e no status `jonathan/verificacoes` do commit.

## Uma equipe para cada projeto

Junto com o plano, o arquiteto monta a equipe daquele projeto conforme a stack: frontend, backend, banco de dados, celular, publicação ou um domínio próprio. Cada especialista parte de um guia que vem com o app e recebe o que é específico do projeto. Projeto com telas sempre tem alguém de frontend.

O visual também é conferido: o app fotografa a tela no computador e no celular, e um modelo de outra família dá uma nota. Abaixo de 7, a tarefa volta com a crítica, no máximo duas vezes. Em Ajustes, Modelos e cota, a avaliação dos seus modelos inclui uma prova em que todos desenham a mesma tela e os juízes avaliam sem saber de quem é.

## Uso e gasto

Na lateral, um anel em volta de cada assinatura mostra o limite mais perto de acabar. Passe o mouse para ver cada limite do seu plano, como o de 5 horas e o semanal, e quando ele renova.

O resumo do projeto e cada tarefa mostram os tokens usados e quanto eles custariam pela API. Você não paga esse valor: ele já está na assinatura. O Claude informa o valor; para os modelos do Antigravity, o app calcula com a tabela pública de preços, em `core/precos.ts`.

## Cofre de chaves e senhas

Quando um agente precisa de uma chave de API, ele pede na conversa, com um link para o cofre. Você cola o valor uma vez, e ele não aparece mais. A tarefa espera e volta a andar sozinha.

- **O que os agentes sabem:** só o nome da chave. O programa em teste recebe um código provisório, e o app o troca pela chave real apenas no pedido HTTPS ao site que você autorizou. Se o site devolver a chave na resposta, o app a esconde.
- **Onde fica:** cifrada neste Mac, com a proteção das Chaves do macOS. A cada versão nova do app, o macOS pode pedir a sua senha para liberar o acesso.
- **O que ele não impede:** os programas dos agentes podem fazer tudo o que a chave permite, também nos testes automáticos. Use uma chave de teste ou com permissão limitada.
- **Ainda não funciona com:** senhas de banco de dados, chaves privadas, WebSocket, programas em Go e Node anterior ao 24.5 (ou 22.21).

## Suas máquinas

Se você usa [Tailscale](https://tailscale.com), as suas outras máquinas aparecem em Ajustes. Por enquanto o app só as lista e confere se a porta de SSH atende: não entra em nenhuma. Mandar trabalho para elas, como tarefas que pedem GPU, é o próximo passo.

## Memória e travas

- **Memória**: o que um agente aprende fica em Markdown e vale para qualquer IA.
- **Travas**: quando o revisor acha um erro e ele é corrigido, o app tenta criar uma regra ([ast-grep](https://ast-grep.github.io)) para ele não voltar. A regra só vale se acusar a versão com erro e aprovar a corrigida.

## Uso do computador

O app mede processador, memória, temperatura e bateria, e só abre mais trabalho se houver folga. Você escolhe o ritmo: leve, equilibrado ou máximo.

## Onde ficam as coisas

| Lugar | O que é |
|---|---|
| `.jonathan/agentes/*.md` | A equipe do projeto. Edite, apague ou crie agentes. |
| `.jonathan/projeto.md` e `arquitetura.md` | Resumo da ideia e desenho do sistema |
| `.jonathan/decisoes/`, `tarefas/` | Decisões aceitas e relatório de cada tarefa |
| `.jonathan/roteiros/` | Testes na tela que passaram |
| `.jonathan/artefatos/`, `anexos/`, `conversas/`, `desenhos/` | Peças, arquivos que você anexou, conversas antigas e desenhos aprovados. Ficam fora do Git. |
| `.jonathan/memoria/`, `travas/`, `skills/` | O que os agentes aprenderam, regras e skills |
| `~/Library/Application Support/jonathan/` | Conversas, quadro, worktrees, tabela de modelos e memória pessoal |

## Segurança

- Agentes, decisões, skills e travas que vieram com uma pasta, ou que mudaram por fora, só valem depois que você aceita. Enquanto houver algo para conferir, nada roda.
- O que um agente quer lembrar espera o seu aceite ou, no modo sozinho, o julgamento de outra IA. O que vale para todos os seus projetos sempre espera você.
- Um teste na tela só roda se foi o próprio app que o guardou.
- No modo sozinho, a instalação de dependências não executa scripts dos pacotes com internet, e nada com internet lê a sua pasta pessoal além do projeto e das ferramentas.
- As páginas criadas pelos agentes abrem isoladas, sem internet e sem acesso ao app.
- Agentes não executam comandos, não leem arquivos de senha conhecidos (`.env`, chaves privadas e parecidos) e não alteram `.git/`, `.jonathan/` nem a configuração de outras ferramentas.
- Quem altera arquivos não navega na web, mas recebe o resumo das pesquisas: leia-o quando o assunto for delicado.
- O código entregue foi escrito por IA. O sandbox protege as verificações e os testes dentro do app; quando você roda o projeto, ele roda com as suas permissões.

Achou uma falha? Veja [SECURITY.md](SECURITY.md).

### Limites conhecidos

- Mesmo sem internet, o código testado alcança outros serviços abertos no seu computador (`localhost`), como um banco de dados de desenvolvimento.
- Um pacote que só funciona depois de baixar arquivos na instalação pode falhar no modo sozinho.
- Se o PR for juntado com squash, os testes na tela criados nele deixam de rodar.
- Um arquivo de automação que já existe no repositório roda no GitHub o código que os agentes escreveram, com os segredos dele.

## Código

| Pasta | Papel |
|---|---|
| `core/motor.ts` | Conversas, quadro e memória de um projeto |
| `core/oficina.ts` e `ciclo.ts` | Tarefas de código e o ciclo delas, com [LangGraph](https://github.com/langchain-ai/langgraphjs) |
| `core/autonomia.ts` | O que outra IA decide quando ninguém está olhando |
| `core/ordens.ts` | Transforma o que você pede na conversa em ordens para a prancheta |
| `core/estudio.ts`, `prancheta.ts`, `prancheta/` | Quem desenha, e a página isolada com o editor e as peças |
| `core/material.ts`, `guia-de-desenho.ts`, `imagens.ts` | Fontes, estilos, regras de acabamento e busca de fotos |
| `core/roteiro.ts`, `servidor.ts`, `artefatos.ts` | Testes na tela, projeto no ar e peças |
| `core/git.ts`, `verificacoes.ts`, `travas.ts`, `recursos.ts` | Worktrees, comandos isolados, regras e controle do computador |
| `core/provedores/` | Um arquivo por CLI |
| `electron/`, `src/` | Janela e interface em React com [Astryx](https://www.npmjs.com/package/@astryxdesign/core) |

Quer ajudar? Veja [CONTRIBUTING.md](CONTRIBUTING.md). Licença [MIT](LICENSE).

As logos de Claude, Gemini e Antigravity vêm de [lobe-icons](https://github.com/lobehub/lobe-icons) (MIT) e pertencem às respectivas marcas. Este projeto não tem ligação com a Anthropic nem com o Google.
