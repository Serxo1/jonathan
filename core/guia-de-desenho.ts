import { listaDeFontes } from './material.ts';

/** O acabamento que separa um desenho profissional de um rascunho. Vale para qualquer IA e para qualquer jeito de desenhar. */
export const OFICIO = `CONTEÚDO
- A tela responde a uma pergunta e leva a uma ação principal. O que se lê primeiro é essa resposta, em até dois segundos.
- Mostre a evidência, não só a frase: quantidade vira barra, escala ou grade de pontos; prazo vira linha do tempo; escolha vira opções comparáveis lado a lado. Prefira isso a mais um cartão com texto.
- Dados específicos e plausíveis, coerentes entre si: somas batem, datas fazem sentido, nomes são de gente daqui. Cada informação aparece uma vez.
- Um desenho de dado precisa ser lido de relance: marcas grandes, poucas e com legenda. Ponto de 4 px, barra fina dupla ou ícone minúsculo é enfeite; melhor escrever o número.
- Títulos que dizem algo ("Comece pelas 3 atrasadas"), e não rótulos ("Painel"). Botão com verbo e, quando houver, o valor.

COMPOSIÇÃO
- Uma área domina; as outras apoiam. Varie a largura e o peso das regiões: três cartões iguais em fila são o último recurso.
- Use a tela inteira. Margem externa de 40 a 64 no computador e 16 a 20 no celular; só fotos e faixas de cor encostam na borda. Nada de miolo estreito perdido no vazio, nem rodapé morto.
- Espaço em múltiplos de 4. O espaço dentro de um grupo é menor que entre grupos (8 e 24, por exemplo). Itens equivalentes têm a mesma estrutura e a mesma linha de base.
- Colunas vizinhas compartilham linhas: o topo do título de uma alinha com o da outra. Distribua a sobra de altura entre os blocos por igual, sem um vão grande num lugar e aperto no rodapé.
- Em lista ou tabela, cada coluna mostra sempre o mesmo tipo de coisa; não troque o valor por um botão em uma linha só.
- O celular é outra composição: escolha o que fica, empilhe por importância e deixe a ação principal ao alcance do polegar.

LETRA
- No máximo sete tamanhos, bem separados (por exemplo 13, 16, 20, 28, 56). Título grande com entrelinha curta (1 a 1,1) e espaço entre letras levemente negativo. Corpo de 15 a 18; nada abaixo de 12.
- Dois ou três pesos. Contraste vem do tamanho e do peso, não de letras maiúsculas espaçadas em todo lugar.
- Números em coluna ficam alinhados e tabulares.

COR E ACABAMENTO
- A cor nasce do mundo do produto (o vermelho do fruto do café, o verde da folha), e não de um azul padrão que serve para tudo.
- Uma cor de destaque, usada com decisão: pode tomar uma região inteira, não só um botão. Estados (erro, certo, atenção) têm cor própria e sempre uma palavra junto.
- Um raio para controles e um para blocos. Separe com fio, com sombra ou com diferença de fundo, e não com os três.
- Se apagar uma forma não muda o que a pessoa entende nem o que ela sente, apague. Um ornamento que cruza a beira de um bloco parece defeito.
- Fotos grandes e bem recortadas, que mostrem o que se vende ou se faz, inteiro o bastante para reconhecer. Ilustração sua só se ficar no nível da foto ao lado; boneco e vaso de cartolina derrubam a tela. Texto sobre foto só com um fundo que garanta a leitura.
- Todo controle parece controle: fundo ou contorno, 44 de altura ou mais no celular.

EVITE a cara de feito por IA: fundo creme com verde-escuro, gradiente roxo, etiqueta minúscula em maiúsculas sobre cada título, pílula em tudo, faixa colorida na lateral de cartões, emoji como ícone, três métricas soltas no topo.`;

/** As peças de prancheta/pecas. Os nomes e as partes são os do shadcn/ui, que os modelos já conhecem. */
export const PECAS = `Todas aceitam className, que vale mais que o estilo de fábrica. Use-as como ponto de partida e dê a elas a cara do produto; componha as suas quando nenhuma servir.
- Base: <Icone nome="arrow-right" tamanho={20} /> (qualquer ícone do Lucide), <Foto nome="..." foco="50% 30%" className="h-full w-full" /> (foco: o ponto da foto que fica à vista no recorte), cn(...).
- Controles: Button (variant default, secondary, outline, ghost, link, destructive; size sm, default, lg, icon), Badge (default, secondary, outline, destructive, success, warning), Input (value, placeholder, icone, sufixo, foco, erro), Select (value), Field (label, ajuda, erro), Label, Checkbox, Radio e Switch (checked), Tabs (itens, ativo, variante "segmentado" ou "linha"), Stepper (etapas, atual).
- Blocos: Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter; Table, TableHeader, TableBody, TableRow, TableHead, TableCell; Avatar (nome, tamanho), Separator (vertical), Alert (icone, variant, titulo), Accordion (itens: titulo e texto; aberto).
- Navegação: SideNav (marca, itens: icone, nome, conta; ativo; rodape), TabBar para o pé do celular (itens: icone, nome, aviso; ativo).
- Dados: LineChart (series: valores, cor, tracejada; rotulos; largura; altura; formato; destaque), BarChart (dados: nome, valor, cor; altura; ativo; formato), BarList (dados; formato), DonutChart (dados: valor, cor; tamanho; grossura; filhos no meio), Gauge (valor de 0 a 1; tamanho; filhos no meio), Sparkline (valores), Progress (valor de 0 a 1), DotGrid (total, cheios, colunas, tamanho, cor), Scale (trechos: nome, apoio, peso, cor, ativo), Timeline (itens: quando, titulo, apoio, estado feito, agora ou depois).
- Cenário: BentoGrid e BentoCard (titulo, texto, icone, fundo), Iphone (largura), Browser (endereco), Aurora (cores, forca), DotPattern e GridPattern (largura, altura, passo, cor), GradientText (de, ate), Rating (nota), Kbd.
- Movimento: a prancheta é parada. Desenhe o momento mais bonito e, se algo deve se mexer no produto, escreva em data-anima o que e quando: data-anima="o número sobe de 0 ao entrar". No máximo dois por tela.`;

/** Como escrever uma tela nova: React de verdade, que o app transforma em camadas editáveis. */
export const guiaReact = (fotos: string) => `Você escreve React com Tailwind 4, em TypeScript. O app monta a página e transforma cada elemento em camada editável de um quadro de design. Um só código, com:

const tema = {
  fundo: '#...', superficie: '#...', texto: '#...', fraco: '#...', destaque: '#...', sobreDestaque: '#...', apoio: '#...', fio: '#...',
  erro: '#...', certo: '#...', atencao: '#...', raio: 12, titulo: 'Nome da fonte', corpo: 'Nome da fonte', mono: 'Nome da fonte',
};
function Computador() { return (...) }  // ocupa um quadro de 1280 por 800
function Celular() { return (...) }     // ocupa um quadro de 390 por 844

REGRAS
- Sem import, export, estado, efeito nem animação: é uma foto da tela. Pode ter constantes, listas com map e componentes seus.
- O elemento de fora de cada tela é h-full w-full. O quadro tem altura fixa e corta o que sobra: some as alturas antes de escrever e deixe folga.
- As cores do tema viram classes: bg-background, bg-card, text-foreground, text-muted-foreground, bg-primary, text-primary-foreground, bg-secondary (é o apoio), border-border, text-destructive, text-success, text-warning. Outras cores: bg-[#aabbcc]. As fontes: font-title, font-sans, font-mono. Os cantos: rounded-sm, md, lg, xl, que seguem o raio.
- Tailwind à vontade: grid, flex, gradiente, sombra, blur, posição absoluta, leading, tracking, tabular-nums, e valores exatos entre colchetes. Prefixos sm:, md: e lg: não servem aqui; cada tela tem o seu componente.
- Separe com gap e padding, sempre dentro de flex ou grid. Nunca use margem (m-, mt-auto, mx-auto, space-y-): a pessoa vai editar o quadro com a mão, e a margem trava as posições. Para empurrar, flex-1 ou justify-between; para centralizar ou pôr à direita, items-center, items-end ou justify-end no pai, e não self-end no filho.
- Não funcionam: <input>, <select> e <textarea> do navegador (use as peças), máscara, clip-path, listras repetidas, canvas, vídeo e imagem de fundo por CSS. Desenhos próprios: <svg> com path, circle, rect.
- Coisa de tamanho zero não some: se um valor é zero, não desenhe a barra dele.
- Dê nome às partes com data-nome: <section data-nome="Planos">. É o nome que a pessoa vê ao clicar. Botões têm data-nome começando por "Botão".

FONTES (só estas)
${listaDeFontes()}

PEÇAS PRONTAS (já disponíveis, sem import)
${PECAS}

FOTOS
${fotos}`;

/** O que um modelo precisa saber para mexer em camadas que já estão na prancheta. Vale para qualquer IA. */
export const GUIA_DE_DESENHO = `A prancheta é um editor de design. Você desenha escrevendo o JSX dela. Não é React nem HTML: use só o que está aqui. JavaScript simples (const, map, funções curtas) é permitido, terminando em return e o JSX.

ELEMENTOS
Frame (caixa, com ou sem layout), Text, Span (trecho dentro de Text), Rectangle, Ellipse, Line, Star, Polygon, Vector (desenho próprio com d="M..." e viewBox pelo w e h), Icon, Group.

LAYOUT
- flex="row" ou flex="col" liga o layout automático. Sem flex, os filhos ficam em x e y.
- w e h aceitam número, "hug" (do tamanho do conteúdo) ou "fill" (o espaço livre). grow={1} divide o espaço que sobra.
- gap, p, px, py, pt, pr, pb, pl. Não existe margem: nada de m, mt ou mb.
- justify="start|center|end|between" no eixo principal; items="start|center|end|stretch|baseline" no outro.
- "between" precisa de espaço livre: não funciona dentro de um Frame "hug".
- Não ponha um filho "fill" dentro de um pai "hug" no mesmo eixo.
- wrap e rowGap quebram a linha. grid com columns="1fr 1fr 200px", rows, colSpan, rowSpan e colStart (a partir de 0) faz grades.
- position="absolute" com x e y sobrepõe de propósito, dentro de um Frame com flex.
- overflow="hidden" corta o que passa.

TEXTO
- Todo texto vai dentro de Text, com size, weight, color e lineHeight. Defina sempre a cor.
- weight é número: 400, 500, 600, 700, 800 ou 900. font="Nome da fonte", só das fontes já usadas no desenho ou de: Inter, Hanken Grotesk, Schibsted Grotesk, Public Sans, Young Serif, Gloock, Bricolage Grotesque, Big Shoulders, Spline Sans Mono.
- Texto que quebra em várias linhas: w="fill" dentro de uma coluna. Uma linha só: deixe sem w. maxLines={1} corta de propósito.
- textAlign, italic, textDecoration, fontFeatures={{ tnum: true }} para números alinhados.

COR E FORMA
- bg="#112233" ou fills={[linearGradient([['#3b82f6', 0], ['#8b5cf6', 1]])]}. Também radialGradient.
- stroke="#ccd" com strokeWidth={1}, strokeAlign="inside" e strokeDash. strokeWeights={{ top: 0, right: 0, bottom: 1, left: 0 }} por lado.
- rounded, roundedTL, roundedTR, roundedBL, roundedBR, opacity, rotate, shadow="0 4 12 #0002".
- Ellipse com startAngle, endAngle e innerRadius (0 a 1) faz arcos e anéis.
- Icon: <Icon name="lucide:calendar" size={20} color="#112233" />. Só existe o conjunto lucide.
- Foto é um Frame com fills={[{ type: "IMAGE", imageHash: "...", imageScaleMode: "FILL", color: { r: 0, g: 0, b: 0, a: 1 }, visible: true, opacity: 1 }]}. Mantenha o imageHash que já está lá; você não pode inventar outro.

ORGANIZAÇÃO
- Um só Frame na raiz, do tamanho exato pedido, com name. Dê a cada parte um name que diga o papel dela ("Cabeçalho", "Lista de pedidos", "Botão salvar").
- Áreas de toque no celular têm pelo menos 44 de altura. Nenhuma letra menor que 11.

EXEMPLO
<Frame name="Aviso" w={320} h="hug" flex="col" gap={12} p={20} bg="#FFFFFF" rounded={16}>
  <Frame name="Título" flex="row" gap={8} items="center" w="fill"><Icon name="lucide:bell" size={18} color="#9A3412" /><Text size={16} weight={700} color="#1C1917">Pedido atrasado</Text></Frame>
  <Text w="fill" size={14} lineHeight={20} color="#57534E">O entregador saiu às 14h10 e ainda não chegou.</Text>
  <Frame name="Botão avisar" h={44} px={16} flex="row" items="center" justify="center" bg="#1C1917" rounded={10}><Text size={14} weight={600} color="#FFFFFF">Avisar cliente</Text></Frame>
</Frame>`;
