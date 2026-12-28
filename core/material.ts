// O material de quem desenha: fontes, estilos de referência e a escala. Tudo livre para uso e embutido no app. Sem nada do Node: a prancheta também importa daqui.

export interface Fonte { nome: string; pacote: string; pesos: [number, number]; italico: boolean; papel: string }
/** As fontes vêm dos pacotes do Fontsource, todas com a licença OFL. A Inter já vem com o editor. */
export const FONTES: Fonte[] = [
  { nome: 'Inter', pacote: '', pesos: [100, 900], italico: true, papel: 'neutra, para interface; só quando nenhuma outra servir melhor' },
  { nome: 'Schibsted Grotesk', pacote: '@fontsource-variable/schibsted-grotesk', pesos: [400, 900], italico: true, papel: 'interface com voz de jornal; título e corpo' },
  { nome: 'Hanken Grotesk', pacote: '@fontsource-variable/hanken-grotesk', pesos: [100, 900], italico: true, papel: 'corpo e interface, calma e clara' },
  { nome: 'Public Sans', pacote: '@fontsource-variable/public-sans', pesos: [100, 900], italico: true, papel: 'formulários, dados e serviço público' },
  { nome: 'Atkinson Hyperlegible Next', pacote: '@fontsource-variable/atkinson-hyperlegible-next', pesos: [200, 800], italico: true, papel: 'leitura fácil: saúde, idosos, balcão, pouca luz' },
  { nome: 'Onest', pacote: '@fontsource-variable/onest', pesos: [100, 900], italico: false, papel: 'app moderno e amigável' },
  { nome: 'Wix Madefor Text', pacote: '@fontsource-variable/wix-madefor-text', pesos: [400, 800], italico: true, papel: 'celular e consumo, letra pequena nítida' },
  { nome: 'Mona Sans', pacote: '@fontsource-variable/mona-sans', pesos: [200, 900], italico: true, papel: 'ferramenta técnica com personalidade' },
  { nome: 'Bricolage Grotesque', pacote: '@fontsource-variable/bricolage-grotesque', pesos: [200, 800], italico: false, papel: 'título de cultura, agência e comércio criativo' },
  { nome: 'Big Shoulders', pacote: '@fontsource-variable/big-shoulders', pesos: [100, 900], italico: false, papel: 'título condensado: esporte, evento, oficina, placa' },
  { nome: 'Unbounded', pacote: '@fontsource-variable/unbounded', pesos: [200, 900], italico: false, papel: 'título largo e curto: lançamento, música' },
  { nome: 'Gabarito', pacote: '@fontsource-variable/gabarito', pesos: [400, 900], italico: false, papel: 'título amigável: educação, criança, bairro' },
  { nome: 'Young Serif', pacote: '@fontsource/young-serif', pesos: [400, 400], italico: false, papel: 'título encorpado: comida, artesanato. Os números dela são antigos e desnivelados: preço e quantidade vão em outra fonte' },
  { nome: 'Gloock', pacote: '@fontsource/gloock', pesos: [400, 400], italico: false, papel: 'manchete editorial de alto contraste' },
  { nome: 'Bodoni Moda', pacote: '@fontsource-variable/bodoni-moda', pesos: [400, 900], italico: true, papel: 'título de moda, joia e hotel; nunca em letra pequena' },
  { nome: 'Literata', pacote: '@fontsource-variable/literata', pesos: [200, 900], italico: true, papel: 'texto longo e citação' },
  { nome: 'Brygada 1918', pacote: '@fontsource-variable/brygada-1918', pesos: [400, 700], italico: true, papel: 'institucional, museu, livro' },
  { nome: 'Besley', pacote: '@fontsource-variable/besley', pesos: [400, 900], italico: true, papel: 'serifa firme e acolhedora: saúde, relatório, tradição' },
  { nome: 'Martian Mono', pacote: '@fontsource-variable/martian-mono', pesos: [100, 800], italico: false, papel: 'rótulo técnico curto; larga, nunca em parágrafo' },
  { nome: 'Spline Sans Mono', pacote: '@fontsource-variable/spline-sans-mono', pesos: [300, 700], italico: true, papel: 'números em tabela, código, horário' },
  { nome: 'Shantell Sans', pacote: '@fontsource-variable/shantell-sans', pesos: [300, 800], italico: true, papel: 'anotação à mão, em doses pequenas' },
];

export interface Estilo { nome: string; quando: string; cores: string; letras: string; forma: string; marca: string; evite: string }
/** Pontos de partida, e não moldes: o diretor de arte escolhe, mistura e adapta ao produto. */
export const ESTILOS: Estilo[] = [
  { nome: 'Livro-razão', quando: 'finanças, gestão, relatório', cores: 'fundo #F7F4EC, superfície #FFFDF7, texto #1F1B16, fraco #655C4E, destaque #0F5C4C, fio #D8D0BE', letras: 'Besley no título, Public Sans no resto', forma: 'raio 2, fio de 1, sem sombra, denso', marca: 'fio duplo sob o total e colunas de números tabulares', evite: 'gradiente e pílula' },
  { nome: 'Sala de controle', quando: 'operação, monitoramento, oficina', cores: 'fundo #0D1117, superfície #151B23, texto #E6EDF3, fraco #9AA7B4, destaque #F2B134 com texto #161000, fio #2A3441', letras: 'Mona Sans, dados em Spline Sans Mono', forma: 'raio 4, fio de 1, muito denso', marca: 'uma faixa de estado que atravessa a tela', evite: 'cartão flutuante e roxo' },
  { nome: 'Cartaz', quando: 'evento, lançamento, campanha', cores: 'fundo #F2EBDD, texto #14110F, fraco #4A423B, destaque #C9341A com texto #FFFFFF', letras: 'Big Shoulders 800 enorme, Public Sans no resto', forma: 'raio 0, traço de 3, folgado', marca: 'um título que ocupa um terço da tela e blocos chapados', evite: 'usar em painel de trabalho' },
  { nome: 'Pomar', quando: 'comida, bem-estar, família', cores: 'fundo #FFF6EC, superfície #FFFFFF, texto #33241B, fraco #755F52, destaque #B4461B com texto #FFFFFF, apoio #F2C14E', letras: 'Young Serif no título, Hanken Grotesk no resto', forma: 'raio 20, sombra quente e difusa, folgado', marca: 'foto do produto grande, recortada pela borda', evite: 'cinza frio e canto vivo' },
  { nome: 'Laboratório', quando: 'produto técnico, dados, ciência', cores: 'fundo #F4F7F9, superfície #FFFFFF, texto #0E1B26, fraco #4E6170, destaque #0B63CE com texto #FFFFFF, fio #D3DDE5', letras: 'Schibsted Grotesk, rótulos em Martian Mono', forma: 'raio 8, fio de 1, densidade média', marca: 'grade visível e rótulos curtos em mono', evite: 'enfeite sem função' },
  { nome: 'Vitrine escura', quando: 'joia, hotel, vinho, moda', cores: 'fundo #121110, superfície #1C1A18, texto #F3EEE6, fraco #A89F93, destaque #C9A46A com texto #17120A, fio #343029', letras: 'Bodoni Moda grande e fina, Hanken Grotesk no resto', forma: 'raio 0, fio de 1, muito folgado', marca: 'uma foto dominante e margens largas', evite: 'selo e excesso de botões' },
  { nome: 'Fanzine', quando: 'criadores, cursos, comunidade', cores: 'fundo #FFFFFF, apoio #FFF27A, texto #111111, fraco #3D3D3D, destaque #5B2EE5 com texto #FFFFFF', letras: 'Bricolage Grotesque 800, Onest no resto', forma: 'raio 12, traço de 2, sombra dura deslocada 4 e 4', marca: 'um adesivo levemente inclinado', evite: 'banco e saúde' },
  { nome: 'Jardim botânico', quando: 'plantas, sustentabilidade, conteúdo calmo', cores: 'fundo #EEF1E6, superfície #FBFCF7, texto #1E2A1C, fraco #55634F, destaque #3F6B2A com texto #FFFFFF, fio #CBD4BD', letras: 'Literata no título, Wix Madefor Text no resto', forma: 'raio 14, fio de 1, folgado', marca: 'foto em moldura de arco', evite: 'neon' },
  { nome: 'Caderno técnico', quando: 'ferramenta de programador, documentação', cores: 'fundo #E9E6DF, superfície #F5F3EE, texto #1B1B1B, fraco #55524C, destaque #1F4FD8 com texto #FFFFFF, fio #1B1B1B', letras: 'Spline Sans Mono no título, Public Sans no resto', forma: 'raio 0, fio escuro de 1, denso', marca: 'células coladas, sem espaço entre elas, com seções numeradas', evite: 'sombra' },
  { nome: 'Noite elétrica', quando: 'música, jogo, produto de IA', cores: 'fundo #0B0820, superfície #171233, texto #F4F1FF, fraco #B3AAD6, destaque #7CF2C9 com texto #062018, fio #2F2860', letras: 'Unbounded curto no título, Onest no resto', forma: 'raio 16, fio translúcido, densidade média', marca: 'um brilho radial atrás do que importa', evite: 'formulário longo' },
  { nome: 'Balcão', quando: 'loja, mercado, preço', cores: 'fundo #FFFFFF, superfície #F5F5F4, texto #1C1917, fraco #57534E, destaque #C2185B com texto #FFFFFF, fio #E7E5E4', letras: 'Gabarito 800 no preço e no título, Wix Madefor Text no resto', forma: 'raio 10, fio de 1, densidade média', marca: 'preço grande e produto sobre bloco liso', evite: 'mais de um destaque' },
  { nome: 'Serviço público', quando: 'governo, saúde, formulário', cores: 'fundo #FFFFFF, superfície #F1F4F8, texto #111827, fraco #374151, destaque #14467A com texto #FFFFFF, fio #6B7280', letras: 'Atkinson Hyperlegible Next', forma: 'raio 6, fio forte de 2, folgado', marca: 'passos numerados e foco visível', evite: 'texto claro e ícone sem rótulo' },
  { nome: 'Argila', quando: 'estúdio, arquitetura, portfólio', cores: 'fundo #E8DDD3, superfície #F6EFE8, texto #2E211C, fraco #66524A, destaque #8C3B2E com texto #FFFFFF', letras: 'Gloock no título, Hanken Grotesk no resto', forma: 'raio 24, sem fio, contraste entre superfícies', marca: 'blocos de cor grandes que se encostam', evite: 'tabela densa' },
  { nome: 'Glaciar', quando: 'viagem, hábito, clima, celular', cores: 'fundo #E7EEF4, superfície #F8FBFD, texto #132434, fraco #4A5E70, destaque #0F6E7A com texto #FFFFFF, fio #C5D5E2', letras: 'Onest', forma: 'raio 18, fio branco e sombra difusa, densidade média', marca: 'painéis claros sobre um gradiente frio', evite: 'vidro sobre vidro' },
];

export const fonte = (nome: string) => FONTES.find((f) => f.nome === nome);
const pesos = (f: Fonte) => (f.pesos[0] === f.pesos[1] ? `só ${f.pesos[0]}` : `${f.pesos[0]} a ${f.pesos[1]}`);
export const listaDeFontes = () => FONTES.map((f) => `- "${f.nome}": pesos ${pesos(f)}${f.italico ? ', com itálico' : ', sem itálico'}. ${f.papel}.`).join('\n');
export const listaDeEstilos = () => ESTILOS.map((e) => `- **${e.nome}** (${e.quando}). Cores: ${e.cores}. Letras: ${e.letras}. Forma: ${e.forma}. Marca: ${e.marca}. Evite: ${e.evite}.`).join('\n');
